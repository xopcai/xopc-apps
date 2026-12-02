const definition = {
  "collection": "comparisons",
  "fields": [
    {
      "key": "title",
      "label": "商品",
      "type": "string",
      "required": true
    },
    {
      "key": "unit",
      "label": "统一单位",
      "type": "enum",
      "values": [
        "千克",
        "克",
        "升",
        "毫升",
        "件"
      ]
    },
    {
      "key": "priceA",
      "label": "方案 A 价格（元）",
      "type": "number",
      "step": "0.01",
      "required": true
    },
    {
      "key": "sizeA",
      "label": "方案 A 数量",
      "type": "number",
      "min": 0.01,
      "step": "0.01",
      "required": true
    },
    {
      "key": "priceB",
      "label": "方案 B 价格（元）",
      "type": "number",
      "step": "0.01",
      "required": true
    },
    {
      "key": "sizeB",
      "label": "方案 B 数量",
      "type": "number",
      "min": 0.01,
      "step": "0.01",
      "required": true
    }
  ],
  "action": "记录比价",
  "empty": "开始比较两种同类商品。",
  "insight": "unit-price"
};

function calendarDays(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

function nextAnniversary(date, today) {
  const [, month, day] = date.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  function occurrence(year) {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return [year, String(month).padStart(2, '0'), String(Math.min(day, lastDay)).padStart(2, '0')].join('-');
  }
  const current = occurrence(year);
  return current < today ? occurrence(year + 1) : current;
}

const unitPriceFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

function recordInsight(kind, data, today) {
  switch (kind) {
    case 'countdown': {
      if (!data.date) return;
      const days = calendarDays(today, data.date);
      if (!Number.isFinite(days)) return;
      return { text: days > 0 ? '还有 ' + days + ' 天' : days < 0 ? '已过去 ' + -days + ' 天' : '就在今天' };
    }
    case 'annual': {
      if (!data.date) return;
      const occurrence = nextAnniversary(data.date, today);
      const days = calendarDays(today, occurrence);
      if (!Number.isFinite(days)) return;
      return { text: days > 0 ? '下次 ' + occurrence + '，还有 ' + days + ' 天' : '今天是纪念日' };
    }
    case 'unit-price': {
      if (!(data.sizeA > 0 && data.sizeB > 0) || !Number.isFinite(data.priceA) || !Number.isFinite(data.priceB)) return;
      // Choose using the unrounded unit prices.
      const first = data.priceA / data.sizeA;
      const second = data.priceB / data.sizeB;
      const order = Math.abs(first - second) < 1e-10 ? '两个方案单价相同' : '方案 ' + (first < second ? 'A' : 'B') + ' 单价更低';
      return {
        text: order,
        detail: 'A ¥' + unitPriceFormat.format(first) + ' · B ¥' + unitPriceFormat.format(second) + ' / ' + data.unit,
      };
    }
    case 'timesheet': {
      if (!Number.isFinite(data.rate) || !Number.isFinite(data.minutes)) return;
      return { text: '预估金额 ' + money(Math.round(cents(data.rate) * data.minutes / 60)) };
    }
    case 'split': {
      if (!Number.isInteger(data.people) || data.people < 2 || !Number.isFinite(data.amount)) return;
      const total = cents(data.amount);
      const share = Math.floor(total / data.people);
      const extras = total % data.people;
      return {
        text: extras
          ? extras + ' 人各付 ' + money(share + 1) + '，' + (data.people - extras) + ' 人各付 ' + money(share)
          : '每人 ' + money(share),
      };
    }
    case 'savings': {
      if (!(data.target > 0) || !Number.isFinite(data.saved)) return;
      const saved = cents(data.saved);
      const target = cents(data.target);
      const progress = Math.min(100, saved / target * 100);
      return {
        text: saved >= target ? '已达成储蓄目标' : '已存 ' + percentFormat.format(progress) + '%',
        detail: '剩余 ' + money(Math.max(0, target - saved)),
        progress,
      };
    }
  }
}

// The generator provides the immutable app definition before this code.
const app = createRecordApp([definition.collection], render);
const fields = definition.fields.map(field => ({ ...field, input: document.getElementById('field-' + field.key) }));
const list = document.getElementById('record-list');
const summary = document.getElementById('record-summary');
const summaryGroups = document.getElementById('summary-groups');
const heading = document.getElementById('form-heading');
const save = document.getElementById('save-record');
const cancel = document.getElementById('cancel-edit');
const search = document.getElementById('record-search');
const revealed = new Set();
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
  const query = search?.value.trim().toLocaleLowerCase();
  const visible = records.filter(record => {
    if (query && !fields.some(field => !(definition.flashcards && field.key === 'answer')
      && String(record.data[field.key] ?? '').toLocaleLowerCase().includes(query))) return false;
    if (filter === 'open') return !isDone(record);
    if (filter === 'done') return isDone(record);
    if (filter === 'due') return !isDone(record) && record.data[definition.due] && record.data[definition.due] <= today;
    return true;
  });
  const dateKey = definition.due || definition.dateSort;
  if (definition.insight === 'annual') {
    const next = record => record.data.date ? nextAnniversary(record.data.date, today) : '9999';
    visible.sort((first, second) => next(first).localeCompare(next(second)));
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
    if (definition.flashcards && field.key === 'answer' && !revealed.has(recordId)) continue;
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

  if (definition.insight) {
    const insight = recordInsight(definition.insight, data, today);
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
        progress.setAttribute('aria-label', data.title + '的储蓄进度');
        result.append(progress);
      }
      card.append(result);
    }
  }

  if (definition.status) {
    const footer = document.createElement('div');
    footer.className = 'row record-footer';
    const status = statusOf(record);
    const values = definition.status.values;
    const next = values[(status + 1) % values.length];
    const interval = Number(data[definition.repeat]);
    const repeats = isDone(record) && Number.isInteger(interval) && interval >= 1 && interval <= 365;
    const badge = document.createElement('span');
    const date = definition.due && data[definition.due];
    const warning = !isDone(record) && date && date <= today;
    badge.className = 'badge' + (isDone(record) ? ' success' : warning ? ' warning' : '');
    badge.textContent = values[status];
    const actions = document.createElement('div');
    actions.className = 'seg';
    if (definition.flashcards) {
      const flip = action(revealed.has(recordId) ? '遮住答案' : '翻看答案', '翻转 ' + data.title, 'flip-' + recordId, () => {
        if (revealed.has(recordId)) revealed.delete(recordId);
        else revealed.add(recordId);
        app.redraw();
      });
      flip.setAttribute('aria-pressed', String(revealed.has(recordId)));
      actions.append(flip);
    }
    const label = repeats ? '排下次' : '标为' + next;
    actions.append(action(label, data.title + ' · ' + label, 'status-' + recordId, () => app.run(async () => {
      await app.upsert(definition.collection, {
        recordId,
        expectedVersion: record.version,
        data: { ...data, status: next, ...(repeats ? { [definition.due]: localDate(interval) } : {}) },
      });
      if (editing?.recordId === recordId) resetEditor();
    })));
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
    else data[field.key] = field.type === 'number' ? field.input.valueAsNumber : value.trim();
  }
  if (!record && definition.status) data.status = definition.status.values[0];
  await app.upsert(definition.collection, {
    data,
    ...(record ? { recordId: record.recordId, expectedVersion: record.version } : {}),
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
if (definition.due || definition.summary?.date || definition.insight === 'annual' || definition.insight === 'countdown') {
  watchLocalDay(app.redraw);
}
if (definition.timer) initializeSessionTimer(definition.timer);
app.start();
