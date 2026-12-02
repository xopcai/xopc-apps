const definition = {
  "collection": "sleep_entries",
  "fields": [
    {
      "key": "title",
      "label": "睡前习惯",
      "type": "string",
      "required": true
    },
    {
      "key": "date",
      "label": "起床日期",
      "type": "date",
      "today": true,
      "required": true
    },
    {
      "key": "hours",
      "label": "睡眠小时数",
      "type": "number",
      "required": true,
      "min": 0.1,
      "max": 24,
      "step": "0.1"
    },
    {
      "key": "rating",
      "label": "醒来感受",
      "type": "enum",
      "values": [
        "精神",
        "一般",
        "疲倦"
      ]
    },
    {
      "key": "note",
      "label": "备注",
      "type": "string",
      "multiline": true
    }
  ],
  "action": "记录睡眠",
  "empty": "记录昨晚的睡眠。",
  "summary": {
    "field": "hours",
    "date": "date",
    "label": "本月平均睡眠",
    "unit": "小时",
    "average": true
  }
};

// The generator provides the immutable app definition before this code.
const app = createRecordApp([definition.collection], render);
const fields = definition.fields.map(field => ({ ...field, input: document.getElementById('field-' + field.key) }));
const list = document.getElementById('record-list');
const summary = document.getElementById('record-summary');
const summaryGroups = document.getElementById('summary-groups');
const heading = document.getElementById('form-heading');
const save = document.getElementById('save-record');
const cancel = document.getElementById('cancel-edit');
let editing = null;
let filter = 'all';

function statusOf(record) {
  if (!definition.status) return 0;
  const index = definition.status.values.indexOf(record.data.status);
  return Math.max(0, index);
}

function isDone(record) {
  return definition.status && statusOf(record) === definition.status.values.length - 1;
}

function format(value) {
  const spec = definition.summary;
  return spec.unit ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value) + ' ' + spec.unit : money(value);
}

function renderSummary(records, today) {
  const spec = definition.summary;
  const done = records.filter(isDone).length;
  const due = definition.due
    ? records.filter(record => !isDone(record) && record.data[definition.due] && record.data[definition.due] <= today).length
    : 0;
  summaryGroups.replaceChildren();
  summaryGroups.hidden = true;
  if (!spec) {
    summary.textContent = definition.status
      ? '共 ' + records.length + ' 项 · 已完成 ' + done + ' 项' + (due ? ' · ' + due + ' 项待处理' : '')
      : '共 ' + records.length + ' 条记录';
    return;
  }
  const scoped = records.filter(record => (!spec.outstanding || !isDone(record))
    && (!spec.date || record.data[spec.date]?.slice(0, 7) === today.slice(0, 7)));
  const totals = new Map();
  let sum = 0;
  for (const record of scoped) {
    const amount = Number(record.data[spec.field]);
    if (!Number.isFinite(amount)) continue;
    const value = spec.unit ? amount : cents(amount);
    sum += value;
    if (spec.group) {
      const key = record.data[spec.group] || '其他';
      totals.set(key, (totals.get(key) || 0) + value);
    }
  }
  if (spec.average && scoped.length) sum /= scoped.length;
  summary.textContent = spec.label + ' ' + format(sum) + ' · ' + scoped.length + ' 条记录';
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

function render() {
  const today = localDate();
  const records = app.records(definition.collection);
  renderSummary(records, today);
  const visible = records.filter(record => {
    if (filter === 'open') return !isDone(record);
    if (filter === 'done') return isDone(record);
    if (filter === 'due') return !isDone(record) && record.data[definition.due] && record.data[definition.due] <= today;
    return true;
  });
  const dateKey = definition.due || definition.dateSort;
  if (dateKey) {
    visible.sort((first, second) => Number(Boolean(isDone(first))) - Number(Boolean(isDone(second)))
      || (first.data[dateKey] || '9999').localeCompare(second.data[dateKey] || '9999'));
  }
  list.replaceChildren();
  if (!visible.length) {
    showEmpty(list, records.length ? '此筛选下暂无记录。' : definition.empty);
    return;
  }

  if (!definition.group) {
    for (const record of visible) list.append(renderRecord(record, today));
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
    groups.get(label).append(renderRecord(record, today));
  }
}

function action(label, title, id, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'seg-btn';
  button.dataset.write = '';
  button.dataset.xopcTestId = id;
  button.textContent = label;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', handler);
  return button;
}

function renderRecord(record, today) {
  const { recordId, data } = record;
  const card = document.createElement('article');
  card.className = 'item item-col';
  const top = document.createElement('div');
  top.className = 'row';
  const name = document.createElement('h3');
  name.textContent = data.title;
  const controls = document.createElement('div');
  controls.className = 'seg';
  controls.append(action('编辑', '编辑 ' + data.title, 'edit-' + recordId, () => {
    editing = record;
    for (const field of fields) field.input.value = data[field.key] ?? '';
    syncEditor();
    fields[0].input.focus();
  }));
  controls.append(removeButton('delete-' + recordId, '删除 ' + data.title, () => app.run(async () => {
    await app.remove(definition.collection, record);
    if (editing?.recordId === recordId) resetEditor();
  })));
  top.append(name, controls);
  card.append(top);

  const detail = document.createElement('dl');
  detail.className = 'record-detail';
  for (const field of fields.slice(1)) {
    const value = data[field.key];
    if (value === undefined || value === '' || value === null) continue;
    const fieldRow = document.createElement('div');
    const label = document.createElement('dt');
    const content = document.createElement('dd');
    label.textContent = field.label;
    content.textContent = field.key === 'amount' ? money(cents(value)) : String(value);
    fieldRow.append(label, content);
    detail.append(fieldRow);
  }
  if (detail.childElementCount) card.append(detail);

  if (definition.status) {
    const footer = document.createElement('div');
    footer.className = 'row record-footer';
    const status = statusOf(record);
    const values = definition.status.values;
    const next = values[(status + 1) % values.length];
    const badge = document.createElement('span');
    const date = definition.due && data[definition.due];
    const warning = !isDone(record) && date && date <= today;
    badge.className = 'badge' + (isDone(record) ? ' success' : warning ? ' warning' : '');
    badge.textContent = values[status];
    footer.append(badge, action('标为' + next, '将 ' + data.title + ' 标为' + next, 'status-' + recordId, () => app.run(async () => {
      await app.upsert(definition.collection, {
        recordId,
        expectedVersion: record.version,
        data: { ...data, status: next },
      });
      if (editing?.recordId === recordId) resetEditor();
    })));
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
  for (const field of fields) {
    field.input.value = field.today ? localDate() : field.values?.[0] ?? '';
  }
  syncEditor();
}

bindFields(save, fields.map(field => field.input), () => app.run(async () => {
  const record = editing;
  const data = { ...record?.data };
  for (const field of fields) {
    const { value } = field.input;
    if (!value.trim()) delete data[field.key];
    else data[field.key] = field.type === 'number' ? field.input.valueAsNumber : value.trim();
  }
  if (!record && definition.status) data.status = definition.status.values[0];
  await app.upsert(definition.collection, {
    data,
    ...(record ? { recordId: record.recordId, expectedVersion: record.version } : {}),
  });
  resetEditor();
}));
cancel.addEventListener('click', resetEditor);
bindSegments('[data-filter]', button => {
  filter = button.dataset.filter;
  app.redraw();
});
resetEditor();
if (definition.due || definition.summary?.date) watchLocalDay(app.redraw);
app.start();
