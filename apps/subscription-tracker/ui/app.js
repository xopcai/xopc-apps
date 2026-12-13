const app = createRecordApp(['subscriptions'], render);
const list = document.getElementById('list');
const nameInput = document.getElementById('sub-name');
const amountInput = document.getElementById('sub-amount');
const cycleInput = document.getElementById('sub-cycle');
const currencyInput = document.getElementById('sub-currency');
const renewInput = document.getElementById('sub-renew');
const decisionInput = document.getElementById('sub-decision');
const urlInput = document.getElementById('sub-url');
const noteInput = document.getElementById('sub-note');
const addBtn = document.getElementById('add-sub-btn');
const cancelEditBtn = document.getElementById('cancel-sub-edit');
const formHeading = document.getElementById('sub-form-heading');
const inboxBox = document.getElementById('app-inbox');
const decisionsBox = document.getElementById('app-decisions');
const recipeBar = document.getElementById('recipe-bar');

const CYCLE_META = {
  weekly: { label: '周', perYear: 52 },
  monthly: { label: '月', perYear: 12 },
  quarterly: { label: '季', perYear: 4 },
  yearly: { label: '年', perYear: 1 },
};
const DECISION_LABELS = { keep: '继续续费', review: '扣费前评估', cancel: '计划取消' };

let filter = 'all';
let editing = null;

function upcomingRenewal(date, cycle, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null;
  const anchor = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(anchor.getTime()) || anchor.toISOString().slice(0, 10) !== date) return null;
  if (date >= today) return date;
  const current = new Date(today + 'T00:00:00Z');
  if (cycle === 'weekly') {
    const diffDays = Math.ceil((current - anchor) / 86400000);
    const weeks = Math.ceil(diffDays / 7);
    const next = new Date(anchor.getTime() + weeks * 7 * 86400000);
    return next.toISOString().slice(0, 10);
  }
  const period = cycle === 'yearly' ? 12 : cycle === 'quarterly' ? 3 : 1;
  const monthsBetween = (current.getUTCFullYear() - anchor.getUTCFullYear()) * 12
    + current.getUTCMonth() - anchor.getUTCMonth();
  const elapsed = Math.floor(monthsBetween / period) * period;
  function advance(months) {
    const first = new Date(anchor);
    first.setUTCDate(1);
    first.setUTCMonth(first.getUTCMonth() + months);
    const last = new Date(first);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    first.setUTCDate(Math.min(anchor.getUTCDate(), last.getUTCDate()));
    return first.toISOString().slice(0, 10);
  }
  const next = advance(elapsed);
  return next < today ? advance(elapsed + period) : next;
}

function renderRecipes() {
  recipeBar.replaceChildren();
  recipeBar.hidden = !app.bridge.hosted;
  if (!app.bridge.hosted) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'seg-btn';
  btn.dataset.write = '';
  btn.textContent = '✦ 生成近期续费决策包';
  btn.addEventListener('click', () => app.run(async () => {
    await app.bridge.runRecipe('renewal_decision_pack', { withinDays: 14 });
    app.refresh();
  }, '生成决策包失败'));
  recipeBar.append(btn);
}

function render() {
  const today = localDate();
  renderInboxBanner(inboxBox, app, 'subscriptions', 'name');
  renderDecisionsBanner(decisionsBox, app);
  renderRecipes();

  const entries = app.records('subscriptions').map((record) => {
    const { active, amount, cycle = 'monthly', currency = 'CNY', renewDate, decision = 'keep' } = record.data;
    const date = upcomingRenewal(renewDate, cycle, today);
    const days = date ? Math.round((Date.parse(date) - Date.parse(today)) / 86400000) : Infinity;
    return { record, active: active !== false, amount: cents(amount), cycle, currency, date, days, decision };
  });

  const active = entries.filter((entry) => entry.active);
  const cnyActive = active.filter((entry) => entry.currency === 'CNY');
  const yearly = cnyActive.reduce((total, entry) => total + entry.amount * (CYCLE_META[entry.cycle]?.perYear ?? 12), 0);
  const soon7 = active.filter((entry) => entry.days <= 7);
  const soon30 = active.filter((entry) => entry.days <= 30);
  const foreignCount = active.length - cnyActive.length;

  document.getElementById('monthly-total').textContent = money(Math.round(yearly / 12)) + ' / 月';
  document.getElementById('yearly-total').textContent = '年化 ' + money(yearly) + ' · ' + active.length + ' 项生效中'
    + (foreignCount ? '（另含 ' + foreignCount + ' 项外币订阅）' : '');
  const badge = document.getElementById('soon-badge');
  badge.textContent = soon7.length ? soon7.length + ' 项 7 天内续费' : soon30.length ? soon30.length + ' 项 30 天内续费' : '无近期续费';
  badge.className = 'badge' + (soon7.length ? ' danger' : soon30.length ? ' warning' : '');

  const visible = entries
    .filter((entry) => {
      if (filter === 'soon7') return entry.active && entry.days <= 7;
      if (filter === 'soon30') return entry.active && entry.days <= 30;
      if (filter === 'cancel') return entry.active && (entry.decision === 'cancel' || entry.decision === 'review');
      return true;
    })
    .sort((first, second) => Number(second.active) - Number(first.active) || first.days - second.days);

  list.replaceChildren();
  if (!visible.length) showEmpty(list, entries.length ? '此筛选下没有订阅项。' : '添加一项固定账单来追踪续费。');

  for (const entry of visible) {
    const { record, active: enabled, amount, cycle, currency, date, days, decision } = entry;
    const { name, manageUrl, note } = record.data;
    const cycleMeta = CYCLE_META[cycle] ?? CYCLE_META.monthly;

    const row = document.createElement('article');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = name;
    const price = document.createElement('span');
    price.className = 'bill-amount';
    price.textContent = money(amount, currency) + ' / ' + cycleMeta.label;
    top.append(title, price);
    row.append(top);

    if (note || manageUrl) {
      const subRow = document.createElement('div');
      subRow.className = 'row';
      if (note) {
        const p = document.createElement('span');
        p.className = 'caption';
        p.textContent = note;
        subRow.append(p);
      }
      const safe = safeHttpUrl(manageUrl);
      if (safe) {
        const link = document.createElement('a');
        link.href = safe;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'link-out caption';
        link.textContent = '管理/退订页 ↗';
        subRow.append(link);
      }
      row.append(subRow);
    }

    const bottom = document.createElement('div');
    bottom.className = 'row record-footer';
    const badges = document.createElement('div');
    badges.className = 'seg';
    const meta = document.createElement('span');
    meta.className = enabled && days <= 7 ? 'badge danger' : enabled && days <= 30 ? 'badge warning' : 'badge';
    if (!enabled) meta.textContent = '已停用';
    else if (days === 0) meta.textContent = '今天续费';
    else if (days <= 30) meta.textContent = days + ' 天后续费（' + date + '）';
    else meta.textContent = date ? '下次 ' + date : '未设续费日';
    badges.append(meta);
    if (enabled && decision && decision !== 'keep') {
      const dBadge = document.createElement('span');
      dBadge.className = 'badge ' + (decision === 'cancel' ? 'danger' : 'warning');
      dBadge.textContent = DECISION_LABELS[decision] || decision;
      badges.append(dBadge);
    }

    const actions = document.createElement('div');
    actions.className = 'seg';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'seg-btn';
    editBtn.dataset.write = '';
    editBtn.textContent = '编辑';
    editBtn.addEventListener('click', () => {
      editing = record;
      nameInput.value = name || '';
      amountInput.value = record.data.amount ?? '';
      cycleInput.value = cycle;
      currencyInput.value = currency;
      renewInput.value = record.data.renewDate || '';
      decisionInput.value = decision;
      urlInput.value = manageUrl || '';
      noteInput.value = note || '';
      formHeading.textContent = '编辑订阅';
      addBtn.textContent = '保存修改';
      cancelEditBtn.hidden = false;
      nameInput.focus();
    });
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'seg-btn';
    toggle.dataset.write = '';
    toggle.dataset.xopcTestId = 'subscription-toggle-' + record.recordId;
    toggle.textContent = enabled ? '停用' : '恢复';
    toggle.addEventListener('click', () => app.run(() => app.upsert('subscriptions', {
      recordId: record.recordId,
      expectedVersion: record.version,
      data: { ...record.data, active: !enabled },
    })));
    actions.append(editBtn, toggle, removeButton('subscription-delete-' + record.recordId, '删除 ' + name,
      () => app.run(() => app.remove('subscriptions', record))));
    bottom.append(badges, actions);
    row.append(bottom);
    list.append(row);
  }
}

function resetForm() {
  editing = null;
  nameInput.value = '';
  amountInput.value = '';
  cycleInput.value = 'monthly';
  currencyInput.value = 'CNY';
  renewInput.value = '';
  decisionInput.value = 'keep';
  urlInput.value = '';
  noteInput.value = '';
  formHeading.textContent = '添加订阅';
  addBtn.textContent = '添加订阅';
  cancelEditBtn.hidden = true;
}

bindFields(addBtn, [nameInput, amountInput, cycleInput, renewInput], () => app.run(async () => {
  const urlVal = urlInput.value.trim();
  const safeUrl = urlVal ? safeHttpUrl(urlVal) : null;
  if (urlVal && !safeUrl) throw new Error('管理链接需为 http 或 https 地址');
  const payload = {
    name: nameInput.value.trim(),
    amount: amountInput.valueAsNumber,
    currency: currencyInput.value || 'CNY',
    cycle: cycleInput.value || 'monthly',
    decision: decisionInput.value || 'keep',
    active: editing ? editing.data.active !== false : true,
    ...(renewInput.value ? { renewDate: renewInput.value } : {}),
    ...(safeUrl ? { manageUrl: safeUrl } : {}),
    ...(noteInput.value.trim() ? { note: noteInput.value.trim() } : {}),
  };
  await app.upsert('subscriptions', editing
    ? { recordId: editing.recordId, expectedVersion: editing.version, data: payload }
    : { data: payload });
  resetForm();
}));
cancelEditBtn.addEventListener('click', resetForm);
bindSegments('[data-filter]', (btn) => { filter = btn.dataset.filter; app.redraw(); });
watchLocalDay(app.redraw);
app.start();
