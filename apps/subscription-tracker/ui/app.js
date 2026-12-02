const app = createRecordApp(['subscriptions'], render);
const list = document.getElementById('list');
const nameInput = document.getElementById('sub-name');
const amountInput = document.getElementById('sub-amount');
const cycleInput = document.getElementById('sub-cycle');
const renewInput = document.getElementById('sub-renew');

function upcomingRenewal(date, cycle, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null;
  const anchor = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(anchor.getTime()) || anchor.toISOString().slice(0, 10) !== date) return null;
  if (date >= today) return date;
  const current = new Date(today + 'T00:00:00Z');
  const period = cycle === 'yearly' ? 12 : 1;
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

function render() {
  const today = localDate();
  const entries = app.records('subscriptions').map((record) => {
    const { active, amount, cycle, renewDate } = record.data;
    const date = upcomingRenewal(renewDate, cycle, today);
    const days = date ? (Date.parse(date) - Date.parse(today)) / 86400000 : Infinity;
    return { record, active: active !== false, amount: cents(amount), cycle, date, days };
  });
  const active = entries.filter((entry) => entry.active);
  const yearly = active.reduce((total, entry) => total + entry.amount * (entry.cycle === 'yearly' ? 1 : 12), 0);
  const soon = active.filter((entry) => entry.days <= 7);
  document.getElementById('monthly-total').textContent = money(Math.round(yearly / 12)) + ' / 月';
  document.getElementById('yearly-total').textContent = '年化 ' + money(yearly) + ' · ' + active.length + ' 项生效中';
  const badge = document.getElementById('soon-badge');
  badge.textContent = soon.length ? soon.length + ' 项 7 天内续费' : '无近期续费';
  badge.classList.toggle('warning', soon.length > 0);

  list.replaceChildren();
  if (!entries.length) showEmpty(list, '添加一项固定账单来追踪续费。');
  entries.sort((first, second) => Number(second.active) - Number(first.active) || first.days - second.days);
  for (const entry of entries) {
    const { record, active: enabled, amount, cycle, date, days } = entry;
    const { name } = record.data;
    const row = document.createElement('div');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = name;
    const price = document.createElement('span');
    price.className = 'bill-amount';
    price.textContent = money(amount) + (cycle === 'yearly' ? ' / 年' : ' / 月');
    top.append(title, price);

    const bottom = document.createElement('div');
    bottom.className = 'row';
    const meta = document.createElement('span');
    meta.className = enabled && days <= 7 ? 'badge warning' : 'caption';
    if (!enabled) meta.textContent = '已停用';
    else if (days === 0) meta.textContent = '今天续费';
    else if (days <= 7) meta.textContent = days + ' 天后续费';
    else meta.textContent = date ? '下次续费 ' + date : '未设续费日期';

    const actions = document.createElement('div');
    actions.className = 'seg';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'seg-btn';
    toggle.dataset.write = '';
    toggle.dataset.xopcTestId = 'subscription-toggle-' + record.recordId;
    toggle.textContent = enabled ? '停用' : '恢复';
    toggle.setAttribute('aria-label', toggle.textContent + ' ' + name);
    toggle.addEventListener('click', () => app.run(() => app.upsert('subscriptions', {
      recordId: record.recordId,
      expectedVersion: record.version,
      data: { ...record.data, active: !enabled },
    })));
    actions.append(toggle, removeButton('subscription-delete-' + record.recordId, '删除 ' + name,
      () => app.run(() => app.remove('subscriptions', record))));
    bottom.append(meta, actions);
    row.append(top, bottom);
    list.append(row);
  }
}

bindFields(document.getElementById('add-sub-btn'), [nameInput, amountInput, cycleInput, renewInput], () => app.run(async () => {
  const clear = captureFields([nameInput, amountInput, renewInput]);
  const renewDate = renewInput.value;
  await app.upsert('subscriptions', { data: {
    name: nameInput.value,
    amount: amountInput.valueAsNumber,
    cycle: cycleInput.value,
    ...(renewDate ? { renewDate } : {}),
    active: true,
  } });
  clear();
}));
watchLocalDay(app.redraw);
app.start();
