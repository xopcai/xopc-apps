const definition = {
  "business": true,
  "collection": "deliverables",
  "fields": [
    {
      "key": "title",
      "label": "交付物",
      "type": "string",
      "required": true
    },
    {
      "key": "project",
      "label": "项目",
      "type": "string",
      "required": false
    },
    {
      "key": "client",
      "label": "客户",
      "type": "string",
      "required": false
    },
    {
      "key": "amount",
      "label": "验收金额（元）",
      "type": "number",
      "required": false,
      "step": "0.01",
      "money": true
    },
    {
      "key": "revision",
      "label": "版本（如 v1.2）",
      "type": "string",
      "required": false
    },
    {
      "key": "due",
      "label": "交付日期",
      "type": "date"
    },
    {
      "key": "artifactUrl",
      "label": "交付物链接",
      "type": "string",
      "input": "url",
      "wide": true
    },
    {
      "key": "note",
      "label": "评审反馈与待改事项",
      "type": "string",
      "multiline": true
    }
  ],
  "action": "添加交付物",
  "empty": "添加第一个待验收的交付物。",
  "status": {
    "label": "验收状态",
    "values": [
      "准备中",
      "待验收",
      "待修改",
      "已验收"
    ],
    "doneValues": [
      "已验收"
    ],
    "transitions": {
      "准备中": [
        {
          "label": "提交验收",
          "to": "待验收",
          "tone": "primary"
        }
      ],
      "待验收": [
        {
          "label": "验收通过",
          "to": "已验收",
          "tone": "success"
        },
        {
          "label": "退回修改",
          "to": "待修改",
          "tone": "danger"
        }
      ],
      "待修改": [
        {
          "label": "重新提交验收",
          "to": "待验收",
          "tone": "primary"
        }
      ],
      "已验收": [
        {
          "label": "重新打开",
          "to": "准备中"
        }
      ]
    }
  },
  "due": "due",
  "group": "project",
  "search": true
};

const routes = {
  followups: { time_entries: '项目工时', deliverables: '交付验收台' },
  time_entries: { deliverables: '交付验收台' },
  deliverables: { payments: '收款追踪' },
};
function invoiceState(data) {
  const paid = cents(data.paidAmount);
  return paid >= cents(data.amount) ? '已到账' : paid ? '部分到账' : '待收款';
}

function prepareBusiness(data, record) {
  if (definition.collection !== 'payments') return;
  if (!cents(data.amount) || cents(data.paidAmount) > cents(data.amount)) throw Error('请核对应收总额和已收金额');
  data.status = invoiceState(data);
  const before = cents(record?.data.paidAmount);
  const paid = cents(data.paidAmount);
  if (record?.data.status === '已催收' && !data.ledger) data.ledger = '历史记录 · 已催收';
  if (paid !== before) {
    const event = record ? '更正累计到账 ' + money(before) + ' → ' : '期初已收 ';
    data.ledger = [data.ledger, localDate() + ' ' + event + money(paid)].filter(Boolean).join('\n');
  }
}

// A records.delta echo may redraw the list while a user is entering hours or a receipt.
const businessDrafts = new Map();
function keepInput(node, draft, key) {
  if (draft.has(key)) node.value = draft.get(key);
  node.addEventListener('input', () => draft.set(key, node.value));
}

let arrivalChecked = false;
async function focusArrival() {
  if (arrivalChecked) return;
  arrivalChecked = true;
  if (!app.bridge.hosted || definition.collection === 'followups') return;
  const incoming = await app.bridge.request('business.arrival', {}).catch(() => null);
  if (!incoming?.recordId) return;
  const edit = [...list.querySelectorAll('button')].find(b => b.dataset.xopcTestId === 'edit-' + incoming.recordId);
  const card = edit?.closest('article');
  if (!card) return;
  const marker = document.createElement('span');
  marker.className = 'badge success';
  marker.textContent = '已定位交接记录';
  card.prepend(marker);
  card.scrollIntoView({ block: 'center' });
}

function renderBusiness(card, record) {
  const { data: d, recordId } = record;
  const previous = businessDrafts.get(recordId);
  const draft = previous?.version === record.version ? previous.values : new Map();
  businessDrafts.set(recordId, { version: record.version, values: draft });
  if (definition.collection === 'payments') return renderPayment(card, record, draft);
  if ((definition.collection === 'deliverables' && d.status !== '已验收') ||
      (definition.collection === 'time_entries' && d.billed !== '未结算')) return;
  for (const [target, label] of Object.entries(routes[definition.collection])) {
    const panel = document.createElement('details');
    const heading = document.createElement('summary');
    heading.textContent = '转到「' + label + '」';
    panel.open = draft.get(target) || false;
    panel.addEventListener('toggle', () => draft.set(target, panel.open));
    panel.append(heading);
    const inputs = new Map();
    if (target === 'time_entries') {
      const row = document.createElement('div');
      row.className = 'input-row';
      for (const [key, caption, type, value] of [
        ['project', '项目', 'text', d.project || ''], ['date', '工作日期', 'date', localDate()],
        ['minutes', '工作分钟数', 'number', ''], ['rate', '小时费率（元）', 'number', ''],
      ]) {
        const field = document.createElement('label');
        field.className = 'field';
        const input = document.createElement('input');
        input.type = type;
        input.value = value;
        input.required = true;
        input.dataset.xopcTestId = 'work-' + key + '-' + recordId;
        keepInput(input, draft, key);
        if (key === 'minutes') { input.min = '1'; input.max = '1440'; }
        if (key === 'rate') { input.min = '0'; input.step = '0.01'; input.max = '99999999'; }
        field.append(caption, input);
        row.append(field);
        inputs.set(key, input);
      }
      panel.append(row);
    }
    const send = action('核对并前往' + label, '核对并前往' + label, 'handoff-' + target + '-' + recordId, () => app.run(async () => {
      if (!app.bridge.hosted) throw Error('请在主程序内打开已安装的商务应用');
      if (target === 'payments' && !cents(d.amount)) throw Error('请先编辑交付物，填写验收金额');
      if (definition.collection === 'time_entries' && !Number.isFinite(d.rate)) throw Error('请先补充小时费率');
      const params = { target, recordId, version: record.version };
      if (inputs.size) {
        if ([...inputs.values()].some(input => !input.reportValidity())) return;
        params.work = Object.fromEntries([...inputs].map(([key, input]) =>
          [key, input.type === 'number' ? input.valueAsNumber : input.value.trim()]));
      }
      try {
        await app.bridge.request('business.handoff', params);
      } catch (error) {
        if (/Unknown method|not supported/i.test(error.message)) throw Error('请更新主程序并在 Web 控制台中打开商务应用');
        throw error;
      }
    }, '商务交接失败'), 'primary');
    panel.append(send);
    card.append(panel);
  }
}

function renderPayment(card, record, draft) {
  const { data, recordId } = record;
  const state = invoiceState(data);
  const paid = cents(data.paidAmount);
  const remaining = cents(data.amount) - paid;
  const badge = document.createElement('span');
  const mismatch = (data.status === '已到账' && remaining > 0) || remaining < 0;
  badge.className = 'badge' + (mismatch || (remaining && data.due < localDate()) ? ' danger' : '');
  badge.textContent = state + (mismatch ? ' · 历史金额与状态待核对' : '') +
    (remaining > 0 && data.due < localDate() ? ' · 已逾期' : '');
  card.append(badge);
  if (data.ledger || data.status === '已催收') {
    const history = document.createElement('p');
    history.className = 'caption';
    history.style.whiteSpace = 'pre-line';
    history.textContent = data.ledger || '历史记录 · 已催收';
    card.append(history);
  }
  if (remaining <= 0) return;
  const amount = document.createElement('input');
  amount.type = 'number';
  amount.min = amount.step = '0.01';
  amount.max = amount.value = (remaining / 100).toFixed(2);
  amount.required = true;
  amount.setAttribute('aria-label', '本次到账金额');
  const date = document.createElement('input');
  date.type = 'date';
  date.required = true;
  date.max = date.value = localDate();
  date.setAttribute('aria-label', '到账或催收日期');
  keepInput(amount, draft, 'amount');
  keepInput(date, draft, 'date');
  const saveEvent = collect => app.run(async () => {
    if (!date.reportValidity() || (collect && !amount.reportValidity())) return;
    const delta = collect ? cents(amount.valueAsNumber) : 0;
    const ledger = [data.ledger || (data.status === '已催收' ? '历史记录 · 已催收' : ''),
      date.value + (collect ? ' 到账 ' + money(delta) : ' 已催收')].filter(Boolean).join('\n');
    const next = { ...data, paidAmount: (paid + delta) / 100, ledger };
    next.status = invoiceState(next);
    await app.upsert('payments', { recordId, expectedVersion: record.version, data: next });
    if (editing?.recordId === recordId) resetEditor();
  });
  const row = document.createElement('div');
  row.className = 'input-row';
  const dateLabel = document.createElement('label');
  dateLabel.className = 'field';
  dateLabel.append('发生日期', date);
  const paidLabel = document.createElement('label');
  paidLabel.className = 'field';
  paidLabel.append('本次到账（元）', amount);
  row.append(dateLabel, paidLabel, action('登记到账', '登记到账', 'collect-' + recordId, () => saveEvent(true), 'primary'),
    action('记录催收', '记录催收', 'remind-' + recordId, () => saveEvent(false)));
  card.append(row);
}

// The generator provides the immutable app definition before this code.
const app = createRecordApp([definition.collection], render);
const fields = definition.fields.map(field => ({ ...field, input: document.getElementById('field-' + field.key) }));
const list = document.getElementById('record-list');
const summary = document.getElementById('record-summary');
const summaryGroups = document.getElementById('summary-groups');
const inboxBox = document.getElementById('app-inbox');
const toolbarExtras = document.getElementById('list-extras');
const heading = document.getElementById('form-heading');
const save = document.getElementById('save-record');
const cancel = document.getElementById('cancel-edit');
const search = document.getElementById('record-search');
const revealed = new Set();
let editing = null;
let pendingCreateDraft = null;
let filter = 'all';

function statusOf(record) {
  if (!definition.status) return 0;
  const index = definition.status.values.indexOf(record.data.status);
  return Math.max(0, index);
}

function isDone(record) {
  if (definition.insight === 'invoice') return invoiceState(record.data) === '已到账';
  if (!definition.status) return false;
  const doneValues = definition.status.doneValues ?? [definition.status.values[definition.status.values.length - 1]];
  return doneValues.includes(record.data.status);
}

function isUpcomingDue(record, today, soonDate) {
  if (!definition.due || isDone(record)) return false;
  const val = record.data[definition.due];
  return Boolean(val && val <= soonDate);
}

function format(value) {
  const spec = definition.summary;
  return spec.unit ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value) + ' ' + spec.unit : money(value);
}

function renderSummary(records, today, soonDate) {
  const spec = definition.summary;
  const done = records.filter(isDone).length;
  const upcoming = definition.due ? records.filter(r => isUpcomingDue(r, today, soonDate)).length : 0;
  const dueReview = definition.flashcards
    ? records.filter(r => !r.data.nextReview || r.data.nextReview <= today).length
    : 0;
  summaryGroups.replaceChildren();
  summaryGroups.hidden = true;
  if (!spec) {
    if (definition.flashcards) {
      summary.textContent = '共 ' + records.length + ' 张卡片 · 今日待复习 ' + dueReview + ' 张 · 已掌握 ' + done + ' 张';
    } else {
      summary.textContent = definition.status
        ? '共 ' + records.length + ' 项 · 已完成 ' + done + ' 项' + (upcoming ? ' · ' + upcoming + ' 项近期到期' : '')
        : '共 ' + records.length + ' 条记录';
    }
    return;
  }
  const scoped = records.filter(record => (!spec.outstanding || !isDone(record))
    && (!spec.date || record.data[spec.date]?.slice(0, 7) === today.slice(0, 7)));
  const totals = new Map();
  let sum = 0;
  for (const record of scoped) {
    const amount = Number(record.data[spec.field]);
    if (!Number.isFinite(amount)) continue;
    const paidOffset = spec.subtractField ? Math.min(amount, Math.max(0, Number(record.data[spec.subtractField]) || 0)) : 0;
    const net = Math.max(0, amount - paidOffset);
    const value = spec.unit ? net : Math.max(0, cents(amount) - cents(paidOffset));
    sum += value;
    if (spec.group) {
      const key = record.data[spec.group] || '其他';
      totals.set(key, (totals.get(key) || 0) + value);
    }
  }
  if (spec.average && scoped.length) sum /= scoped.length;
  summary.textContent = spec.label + ' ' + format(sum) + ' · ' + scoped.length + ' 条记录'
    + (upcoming ? ' · ' + upcoming + ' 项近期到期' : '');
  summaryGroups.hidden = !totals.size;
  for (const [label, value] of [...totals].sort((first, second) => second[1] - first[1])) {
    const item = document.createElement('li');
    item.className = 'row caption';
    const name = document.createElement('span');
    const total = document.createElement('span');
    name.textContent = label;
    total.textContent = format(value);
    item.append(name, total);
    summaryGroups.append(item);
  }
}

function renderToolbarExtras(records) {
  if (!toolbarExtras) return;
  toolbarExtras.replaceChildren();
  if (definition.clearDone) {
    const doneItems = records.filter(isDone);
    if (doneItems.length) {
      const btn = action('清除已完成 (' + doneItems.length + ')', '清除已完成记录', 'clear-done', () => app.run(async () => {
        for (const rec of doneItems) await app.remove(definition.collection, rec);
      }));
      toolbarExtras.append(btn);
    }
  }
  if (definition.resetAllStatus && definition.status) {
    const doneItems = records.filter(isDone);
    if (doneItems.length) {
      const firstStatus = definition.status.values[0];
      const btn = action('一键重置全部为' + firstStatus, '重置全部状态', 'reset-all-status', () => app.run(async () => {
        for (const rec of doneItems) {
          await app.upsert(definition.collection, {
            recordId: rec.recordId,
            expectedVersion: rec.version,
            data: { ...rec.data, status: firstStatus },
          });
        }
      }));
      toolbarExtras.append(btn);
    }
  }
  toolbarExtras.hidden = toolbarExtras.childElementCount === 0;
}

function render() {
  const today = localDate();
  const soonDate = localDate(definition.dueWindowDays ?? 7);
  const records = app.records(definition.collection);
  renderInboxBanner(inboxBox, app, definition.collection, 'title');
  renderSummary(records, today, soonDate);
  renderToolbarExtras(records);

  const query = search?.value.trim().toLocaleLowerCase();
  const visible = records.filter(record => {
    if (query && !fields.some(field => !(definition.flashcards && field.key === 'answer')
      && String(record.data[field.key] ?? '').toLocaleLowerCase().includes(query))) return false;
    if (filter === 'open') return !isDone(record);
    if (filter === 'done') return isDone(record);
    if (filter === 'due') return isUpcomingDue(record, today, soonDate);
    if (filter === 'review') return !record.data.nextReview || record.data.nextReview <= today;
    return true;
  });

  const dateKey = definition.due || definition.dateSort;
  if (definition.insight === 'annual') {
    const next = record => record.data.date ? nextAnniversary(record.data.date, today) : '9999';
    visible.sort((first, second) => next(first).localeCompare(next(second)));
  } else if (definition.flashcards) {
    visible.sort((a, b) => (a.data.nextReview || '0000').localeCompare(b.data.nextReview || '0000'));
  } else if (dateKey) {
    const direction = definition.newestFirst ? -1 : 1;
    visible.sort((first, second) => Number(Boolean(isDone(first))) - Number(Boolean(isDone(second)))
      || direction * (first.data[dateKey] || '9999').localeCompare(second.data[dateKey] || '9999')
      || (definition.timeSort
        ? (first.data[definition.timeSort] || '24:00').localeCompare(second.data[definition.timeSort] || '24:00') : 0));
  }

  list.replaceChildren();
  if (!visible.length) {
    showEmpty(list, records.length ? '此筛选下暂无记录。' : definition.empty);
    return;
  }

  if (!definition.group) {
    for (const record of visible) list.append(renderRecord(record, today, soonDate, records));
    return;
  }
  const groups = new Map();
  for (const record of visible) {
    const label = record.data[definition.group] || '未分类';
    if (!groups.has(label)) {
      const group = document.createElement('section');
      group.className = 'list-group';
      const title = document.createElement('h3');
      title.textContent = label;
      group.append(title);
      groups.set(label, group);
      list.append(group);
    }
    groups.get(label).append(renderRecord(record, today, soonDate, records));
  }
}

function action(label, title, id, handler, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'seg-btn' + (extraClass ? ' ' + extraClass : '');
  button.dataset.write = '';
  button.dataset.xopcTestId = id;
  button.textContent = label;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', handler);
  return button;
}

function renderRecord(record, today, soonDate, allRecords) {
  const { recordId, data } = record;
  const card = document.createElement('article');
  card.className = 'item item-col';
  const top = document.createElement('div');
  top.className = 'row';
  const name = document.createElement('h3');
  name.textContent = data.title || data.date || '未命名记录';
  const controls = document.createElement('div');
  controls.className = 'seg';
  controls.append(action('编辑', '编辑 ' + name.textContent, 'edit-' + recordId, () => {
    editing = record;
    pendingCreateDraft = null;
    for (const field of fields) field.input.value = data[field.key] ?? '';
    syncEditor();
    fields[0].input.focus();
  }));
  controls.append(removeButton('delete-' + recordId, '删除 ' + name.textContent, () => app.run(async () => {
    await app.remove(definition.collection, record);
    if (editing?.recordId === recordId) resetEditor();
  })));
  top.append(name, controls);
  card.append(top);

  const detail = document.createElement('dl');
  detail.className = 'record-detail';
  for (const field of fields.slice(1)) {
    if (definition.flashcards && field.key === 'answer' && !revealed.has(recordId)) continue;
    const value = data[field.key];
    if (value === undefined || value === '' || value === null) continue;
    const fieldRow = document.createElement('div');
    const label = document.createElement('dt');
    const content = document.createElement('dd');
    label.textContent = field.label;
    if (field.input === 'url') {
      const safe = safeHttpUrl(String(value));
      if (safe) {
        const anchor = document.createElement('a');
        anchor.href = safe;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.className = 'link-out';
        anchor.textContent = safe.replace(/^https?:\/\//, '').slice(0, 64);
        content.append(anchor);
      } else {
        content.textContent = String(value);
      }
    } else if (field.copyable) {
      const chip = document.createElement('span');
      chip.className = 'code-chip';
      chip.textContent = String(value);
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'seg-btn';
      copyBtn.textContent = '复制';
      copyBtn.addEventListener('click', () => copyText(String(value), copyBtn));
      content.append(chip, ' ', copyBtn);
    } else if (field.money || field.key === 'amount' || field.key === 'paidAmount') {
      content.textContent = money(cents(Number(value)));
    } else {
      content.textContent = String(value);
    }
    fieldRow.append(label, content);
    detail.append(fieldRow);
  }
  if (data.lastCompletedDate) {
    const histRow = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = '完成留痕';
    dd.textContent = '上次 ' + data.lastCompletedDate + (data.completedCount ? ' · 累计 ' + data.completedCount + ' 次' : '');
    histRow.append(dt, dd);
    detail.append(histRow);
  }
  if (definition.flashcards && data.nextReview) {
    const revRow = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = '下次复习';
    dd.textContent = data.nextReview <= today ? '今日到期（' + data.nextReview + '）' : data.nextReview;
    revRow.append(dt, dd);
    detail.append(revRow);
  }
  if (detail.childElementCount) card.append(detail);

  if (definition.insight) {
    const insight = recordInsight(definition.insight, data, today, allRecords);
    if (insight) {
      const result = document.createElement('div');
      result.className = 'record-insight';
      const text = document.createElement('p');
      text.className = 'title';
      text.textContent = insight.text;
      result.append(text);
      if (insight.detail) {
        const caption = document.createElement('p');
        caption.className = 'caption';
        caption.textContent = insight.detail;
        result.append(caption);
      }
      if (insight.progress !== undefined) {
        const progress = document.createElement('progress');
        progress.className = 'record-progress';
        progress.max = 100;
        progress.value = insight.progress;
        progress.setAttribute('aria-label', name.textContent + '的进度');
        result.append(progress);
      }
      card.append(result);
    }
  }

  if (definition.quickDelta) {
    const { field: deltaField, steps, min = 0 } = definition.quickDelta;
    const bar = document.createElement('div');
    bar.className = 'seg';
    for (const step of steps) {
      const sign = step > 0 ? '+' : '';
      bar.append(action(sign + step, name.textContent + ' ' + sign + step, 'delta-' + recordId + '-' + step, () => app.run(async () => {
        const current = Number(data[deltaField]) || 0;
        const nextVal = Math.max(min, Math.round((current + step) * 100) / 100);
        await app.upsert(definition.collection, {
          recordId,
          expectedVersion: record.version,
          data: { ...data, [deltaField]: nextVal },
        });
      })));
    }
    card.append(bar);
  }

  if (definition.business) renderBusiness(card, record);
  if (definition.status && definition.insight !== 'invoice') {
    const footer = document.createElement('div');
    footer.className = 'row record-footer';
    const currentStatus = data.status || definition.status.values[0];
    const badge = document.createElement('span');
    const dueVal = definition.due && data[definition.due];
    const overdue = !isDone(record) && dueVal && dueVal < today;
    const dueSoon = !isDone(record) && dueVal && dueVal >= today && dueVal <= soonDate;
    badge.className = 'badge' + (isDone(record) ? ' success' : overdue ? ' danger' : dueSoon ? ' warning' : '');
    badge.textContent = currentStatus + (overdue ? ' · 已逾期' : dueSoon ? ' · 即将到期' : '');

    const actions = document.createElement('div');
    actions.className = 'seg';

    if (definition.flashcards) {
      const flip = action(revealed.has(recordId) ? '遮住答案' : '翻看答案', '翻转 ' + name.textContent, 'flip-' + recordId, () => {
        if (revealed.has(recordId)) revealed.delete(recordId);
        else revealed.add(recordId);
        app.redraw();
      });
      flip.setAttribute('aria-pressed', String(revealed.has(recordId)));
      actions.append(flip);
      if (revealed.has(recordId)) {
        for (const [rating, lbl, cls] of [['forgot', '忘了(1天)', 'danger'], ['hard', '模糊', ''], ['good', '记住了', 'success']]) {
          actions.append(action(lbl, name.textContent + ' · ' + lbl, 'srs-' + rating + '-' + recordId, () => app.run(async () => {
            const sched = nextSrsSchedule(data.srsStep, rating, today);
            revealed.delete(recordId);
            await app.upsert(definition.collection, {
              recordId,
              expectedVersion: record.version,
              data: {
                ...data,
                status: rating === 'good' && sched.srsStep >= 2 ? '已掌握' : '待复习',
                srsStep: sched.srsStep,
                nextReview: sched.nextReview,
                lastCompletedDate: today,
                completedCount: (Number(data.completedCount) || 0) + 1,
              },
            });
          }), cls));
        }
      }
    } else if (definition.status.transitions && definition.status.transitions[currentStatus]) {
      for (const tr of definition.status.transitions[currentStatus]) {
        actions.append(action(tr.label, name.textContent + ' · ' + tr.label, 'status-' + recordId + '-' + tr.to, () => app.run(async () => {
          await app.upsert(definition.collection, {
            recordId,
            expectedVersion: record.version,
            data: { ...data, status: tr.to },
          });
          if (editing?.recordId === recordId) resetEditor();
        }), tr.tone || ''));
      }
    } else if (definition.status.pick) {
      for (const option of definition.status.values) {
        if (option === currentStatus) continue;
        actions.append(action(option, name.textContent + ' · ' + option, 'status-' + recordId + '-' + option, () => app.run(async () => {
          await app.upsert(definition.collection, {
            recordId,
            expectedVersion: record.version,
            data: { ...data, status: option },
          });
          if (editing?.recordId === recordId) resetEditor();
        })));
      }
    } else {
      const idx = statusOf(record);
      const values = definition.status.values;
      const interval = Number(data[definition.repeat]);
      const hasRepeat = Boolean(definition.repeat && Number.isInteger(interval) && interval >= 1 && interval <= 365);
      if (hasRepeat && !isDone(record)) {
        actions.append(action('完成并排下次', name.textContent + ' · 完成并排下次', 'status-' + recordId, () => app.run(async () => {
          await app.upsert(definition.collection, {
            recordId,
            expectedVersion: record.version,
            data: {
              ...data,
              status: values[0],
              [definition.due]: localDate(interval),
              ...(definition.lastDoneField ? { [definition.lastDoneField]: today } : {}),
              lastCompletedDate: today,
              completedCount: (Number(data.completedCount) || 0) + 1,
            },
          });
          if (editing?.recordId === recordId) resetEditor();
        }), 'primary'));
      } else if (isDone(record)) {
        actions.append(action('重新打开', name.textContent + ' · 重新打开', 'status-' + recordId, () => app.run(async () => {
          await app.upsert(definition.collection, {
            recordId,
            expectedVersion: record.version,
            data: { ...data, status: values[0] },
          });
          if (editing?.recordId === recordId) resetEditor();
        })));
      } else {
        const next = values[idx + 1];
        actions.append(action('标为' + next, name.textContent + ' · 标为' + next, 'status-' + recordId, () => app.run(async () => {
          await app.upsert(definition.collection, {
            recordId,
            expectedVersion: record.version,
            data: {
              ...data,
              status: next,
              ...(idx + 1 === values.length - 1 ? { lastCompletedDate: today, completedCount: (Number(data.completedCount) || 0) + 1 } : {}),
            },
          });
          if (editing?.recordId === recordId) resetEditor();
        }), idx + 1 === values.length - 1 ? 'success' : ''));
      }
    }

    footer.append(badge, actions);
    card.append(footer);
  }
  return card;
}

function syncEditor() {
  heading.textContent = editing ? '编辑记录' : definition.action;
  save.textContent = editing ? '保存修改' : definition.action;
  cancel.hidden = !editing;
}

function resetEditor() {
  editing = null;
  pendingCreateDraft = null;
  for (const field of fields) {
    field.input.value = field.today ? localDate() : field.values?.[0] ?? '';
  }
  syncEditor();
}

bindFields(save, fields.map(field => field.input), () => app.run(async () => {
  const record = editing;
  const data = { ...record?.data };
  const submitted = fields.map(field => field.input.value);
  for (const field of fields) {
    const { value } = field.input;
    if (field.required && !value.trim()) throw new Error('请填写' + field.label);
    if (!value.trim()) delete data[field.key];
    else if (field.input === 'url') {
      const safe = safeHttpUrl(value);
      if (!safe) throw new Error(field.label + '需为 http 或 https 链接');
      data[field.key] = safe;
    } else {
      data[field.key] = field.type === 'number' ? field.input.valueAsNumber : value.trim();
    }
  }
  if (!data.title && definition.autoTitleFrom) {
    const parts = definition.autoTitleFrom.map(k => data[k]).filter(Boolean);
    data.title = parts.length ? String(parts.join(' · ')).slice(0, 60) : (data.date || localDate());
  }
  if (definition.autoSleepHours && !Number.isFinite(data.hours) && data.bedtime && data.wakeTime) {
    const computed = computeSleepHours(data.bedtime, data.wakeTime);
    if (computed !== null) data.hours = computed;
  }
  if (definition.uniqueBy && !record) {
    const keyVals = definition.uniqueBy.map(k => String(data[k] ?? '').trim().toLowerCase());
    if (keyVals.every(Boolean)) {
      const dup = app.records(definition.collection).find(existing =>
        definition.uniqueBy.every((k, i) => String(existing.data[k] ?? '').trim().toLowerCase() === keyVals[i]),
      );
      if (dup) throw new Error('已存在相同编号/系列的记录：' + dup.data.title);
    }
  }
  if (!record && definition.status) data.status = definition.status.values[0];

  if (definition.business) prepareBusiness(data, record);
  const draftSignature = JSON.stringify(data);
  if (!record) {
    if (!pendingCreateDraft || pendingCreateDraft.signature !== draftSignature) {
      pendingCreateDraft = {
        signature: draftSignature,
        recordId: newClientId('rec'),
        clientMutationId: newClientId('mut'),
      };
    }
  }

  await app.upsert(definition.collection, {
    data,
    ...(record
      ? { recordId: record.recordId, expectedVersion: record.version }
      : { recordId: pendingCreateDraft.recordId, clientMutationId: pendingCreateDraft.clientMutationId }),
  });

  const editsWhileSaving = fields.map((field, index) => field.input.value === submitted[index] ? null : field.input.value);
  resetEditor();
  fields.forEach((field, index) => {
    if (editsWhileSaving[index] !== null) field.input.value = editsWhileSaving[index];
  });
  if (!record && filter !== 'all') {
    filter = 'all';
    for (const segment of document.querySelectorAll('[data-filter]')) {
      segment.setAttribute('aria-pressed', String(segment.dataset.filter === 'all'));
    }
    app.redraw();
  }
}));

cancel.addEventListener('click', resetEditor);
bindSegments('[data-filter]', button => {
  filter = button.dataset.filter;
  app.redraw();
});
search?.addEventListener('input', app.redraw);
resetEditor();
if (definition.business) app.bridge.onRefresh = focusArrival;
if (definition.due || definition.summary?.date || definition.insight === 'annual' || definition.insight === 'countdown' || definition.flashcards) {
  watchLocalDay(app.redraw);
}
if (definition.timer) initializeSessionTimer(definition.timer);
app.start();
