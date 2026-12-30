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
