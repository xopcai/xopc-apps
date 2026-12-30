const definition = {
  "business": true,
  "collection": "time_entries",
  "fields": [
    {
      "key": "title",
      "label": "工作内容",
      "type": "string",
      "required": true
    },
    {
      "key": "client",
      "label": "客户",
      "type": "string",
      "required": false
    },
    {
      "key": "project",
      "label": "项目",
      "type": "string",
      "required": true
    },
    {
      "key": "date",
      "label": "工作日期",
      "type": "date",
      "today": true,
      "required": true
    },
    {
      "key": "minutes",
      "label": "工作分钟数",
      "type": "number",
      "min": 1,
      "max": 1440,
      "required": true
    },
    {
      "key": "rate",
      "label": "小时费率（元）",
      "type": "number",
      "step": "0.01"
    },
    {
      "key": "billed",
      "label": "结算状态",
      "type": "enum",
      "values": [
        "未结算",
        "已结算"
      ]
    },
    {
      "key": "note",
      "label": "备注",
      "type": "string",
      "multiline": true
    }
  ],
  "action": "记录工时",
  "empty": "记录一段项目工时。",
  "summary": {
    "field": "minutes",
    "date": "date",
    "label": "本月工时",
    "unit": "分钟",
    "group": "project"
  },
  "insight": "timesheet",
  "search": true,
  "timer": {
    "title": "工时计时",
    "session": "项目工作",
    "minutes": 60,
    "presets": [
      30,
      60,
      90
    ]
  }
};

function calendarDays(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

function nextAnniversary(date, today) {
  const [, month, day] = date.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  function occurrence(y) {
    const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
    return [y, String(month).padStart(2, '0'), String(Math.min(day, lastDay)).padStart(2, '0')].join('-');
  }
  const current = occurrence(year);
  return current < today ? occurrence(year + 1) : current;
}

const UNIT_FAMILY = {
  '克': { family: 'mass', factor: 1, baseLabel: '500克', baseScale: 500 },
  '千克': { family: 'mass', factor: 1000, baseLabel: '千克', baseScale: 1000 },
  '毫升': { family: 'volume', factor: 1, baseLabel: '500毫升', baseScale: 500 },
  '升': { family: 'volume', factor: 1000, baseLabel: '升', baseScale: 1000 },
  '件': { family: 'count', factor: 1, baseLabel: '件', baseScale: 1 },
  '抽': { family: 'sheet', factor: 1, baseLabel: '100抽', baseScale: 100 },
};

const SRS_STEPS_DAYS = [1, 3, 7, 14, 30, 60];

function nextSrsSchedule(currentStep, rating, today) {
  const step = Number.isInteger(currentStep) && currentStep >= 0 ? currentStep : 0;
  let nextStep = step;
  if (rating === 'forgot') nextStep = 0;
  else if (rating === 'hard') nextStep = Math.max(0, step);
  else nextStep = Math.min(SRS_STEPS_DAYS.length - 1, step + 1);
  const days = rating === 'forgot' ? 1 : SRS_STEPS_DAYS[nextStep];
  const base = new Date(today + 'T00:00:00Z');
  base.setUTCDate(base.getUTCDate() + days);
  return {
    srsStep: nextStep,
    nextReview: base.toISOString().slice(0, 10),
    intervalDays: days,
  };
}

function computeSleepHours(bedtime, wakeTime) {
  if (!/^\d{2}:\d{2}$/.test(bedtime ?? '') || !/^\d{2}:\d{2}$/.test(wakeTime ?? '')) return null;
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  let mins = (wh * 60 + wm) - (bh * 60 + bm);
  if (mins <= 0) mins += 24 * 60;
  return Math.round((mins / 60) * 10) / 10;
}

const unitPriceFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

function recordInsight(kind, data, today, allRecords = []) {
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
      const startYear = Number(data.date.slice(0, 4));
      const nextYear = Number(occurrence.slice(0, 4));
      const years = Number.isFinite(startYear) && nextYear > startYear ? nextYear - startYear : 0;
      const yearLabel = years > 0 ? (data.kind === '生日' ? '满 ' + years + ' 岁' : '第 ' + years + ' 周年') : undefined;
      return {
        text: days > 0 ? '下次 ' + occurrence + '，还有 ' + days + ' 天' : '今天是纪念日',
        ...(yearLabel ? { detail: yearLabel } : {}),
      };
    }
    case 'unit-price': {
      if (!(data.sizeA > 0 && data.sizeB > 0) || !Number.isFinite(data.priceA) || !Number.isFinite(data.priceB)) return;
      const unitA = data.unitA || data.unit || '件';
      const unitB = data.unitB || data.unit || unitA;
      const famA = UNIT_FAMILY[unitA];
      const famB = UNIT_FAMILY[unitB];
      let first;
      let second;
      let displayUnit = unitA;
      if (famA && famB && famA.family === famB.family) {
        const useBase = unitA !== unitB ? famA.baseScale : famA.factor;
        displayUnit = unitA !== unitB ? famA.baseLabel : unitA;
        first = data.priceA / ((data.sizeA * famA.factor) / useBase);
        second = data.priceB / ((data.sizeB * famB.factor) / useBase);
      } else {
        if (unitA !== unitB) return { text: '两个方案计量单位不可换算', detail: unitA + ' 与 ' + unitB + ' 属于不同计量维度' };
        first = data.priceA / data.sizeA;
        second = data.priceB / data.sizeB;
      }
      const same = Math.abs(first - second) < 1e-10;
      const cheaper = first < second ? 'A' : 'B';
      const savePct = same ? 0 : Math.abs(first - second) / Math.max(first, second) * 100;
      const order = same ? '两个方案单价相同' : '方案 ' + cheaper + ' 单价更低';
      return {
        text: order,
        detail: 'A ¥' + unitPriceFormat.format(first) + ' · B ¥' + unitPriceFormat.format(second) + ' / ' + displayUnit
          + (same ? '' : '（省 ' + percentFormat.format(savePct) + '%）'),
      };
    }
    case 'timesheet': {
      if (!Number.isFinite(data.rate) || !Number.isFinite(data.minutes)) return;
      const est = money(Math.round(cents(data.rate) * data.minutes / 60));
      return {
        text: '预估金额 ' + est,
        ...(data.billed === '已结算' ? { detail: '已计入结算' } : {}),
      };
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
      const remaining = Math.max(0, target - saved);
      const progress = Math.min(100, saved / target * 100);
      let detail = '剩余 ' + money(remaining);
      if (remaining > 0 && data.date && today) {
        const days = calendarDays(today, data.date);
        if (Number.isFinite(days) && days > 0) {
          const months = Math.max(1, Math.ceil(days / 30));
          detail += ' · 约需 ' + money(Math.ceil(remaining / months)) + ' / 月';
        }
      }
      return {
        text: saved >= target ? '已达成储蓄目标' : '已存 ' + percentFormat.format(progress) + '%',
        detail,
        progress,
      };
    }
    case 'invoice': {
      if (!Number.isFinite(data.amount)) return;
      const total = cents(data.amount);
      const paid = Math.min(total, cents(data.paidAmount || 0));
      const remaining = Math.max(0, total - paid);
      const progress = total > 0 ? Math.min(100, paid / total * 100) : 0;
      return {
        text: remaining === 0 ? '已全额收齐' : '待收余额 ' + money(remaining),
        detail: '已收 ' + money(paid) + ' / 总额 ' + money(total),
        progress,
      };
    }
    case 'vehicle-fuel': {
      if (!(data.litres > 0) || !(data.odometer > 0)) return;
      const vehicleKey = data.vehicle || '';
      const earlier = (allRecords ?? [])
        .map((r) => r.data ?? r)
        .filter((item) => (item.vehicle || '') === vehicleKey && item.kind === '加油' && item.odometer > 0 && item.odometer < data.odometer)
        .sort((a, b) => b.odometer - a.odometer)[0];
      if (!earlier) return;
      const km = data.odometer - earlier.odometer;
      if (!(km > 0)) return;
      const lPer100 = (data.litres / km) * 100;
      const costPerKm = Number.isFinite(data.amount) ? data.amount / km : null;
      return {
        text: '百公里油耗 ' + percentFormat.format(lPer100) + ' L',
        detail: '行驶 ' + km + ' 公里' + (costPerKm !== null ? ' · ¥' + unitPriceFormat.format(costPerKm) + ' / 公里' : ''),
      };
    }
    case 'training-volume': {
      if (!(data.sets > 0 && data.reps > 0 && data.weightKg > 0)) return;
      const volume = Math.round(data.sets * data.reps * data.weightKg);
      return {
        text: '本次容量 ' + volume + ' kg',
        detail: data.sets + ' 组 × ' + data.reps + ' 次 × ' + data.weightKg + ' kg',
      };
    }
  }
}

function initializeSessionTimer(spec) {
  const length = document.getElementById('timer-length');
  const title = document.getElementById('timer-label');
  const display = document.getElementById('timer-display');
  const status = document.getElementById('timer-status');
  const start = document.getElementById('timer-start');
  const pause = document.getElementById('timer-pause');
  const reset = document.getElementById('timer-reset');
  const save = document.getElementById('timer-save');
  const presetsEl = document.getElementById('timer-presets');
  const breathRing = document.getElementById('timer-breath-ring');
  const STORAGE_KEY = 'timer_state_v2';
  let deadline = 0;
  let remaining = 0;
  let state = 'idle';
  let session;
  let breathPhase = 'inhale';

  function renderClock(milliseconds) {
    const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
    display.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }

  function persist() {
    if (state === 'idle') {
      void app.bridge.storageRemove(STORAGE_KEY);
      return;
    }
    void app.bridge.storageSet(STORAGE_KEY, {
      state,
      deadline,
      remaining,
      session,
      lengthValue: length.value,
      labelValue: title.value,
    });
  }

  function showState(message) {
    const idle = state === 'idle';
    length.disabled = !idle;
    title.disabled = !idle;
    start.hidden = state === 'running' || state === 'finished';
    start.textContent = state === 'paused' ? '继续' : '开始';
    pause.hidden = state !== 'running';
    reset.hidden = idle;
    save.hidden = state !== 'finished';
    status.textContent = message;
    if (breathRing) {
      breathRing.hidden = state !== 'running';
    }
  }

  function tick() {
    if (state !== 'running') return;
    remaining = Math.max(0, deadline - Date.now());
    renderClock(remaining);
    if (!remaining) {
      session.data.date = localDate();
      state = 'finished';
      showState('计时完成，可以保存本次记录。');
      persist();
    }
  }

  function goIdle(message) {
    state = 'idle';
    session = undefined;
    deadline = 0;
    remaining = 0;
    renderClock(Number(length.value || spec.minutes) * 60000);
    showState(message);
    persist();
  }

  if (presetsEl && Array.isArray(spec.presets)) {
    for (const mins of spec.presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = mins + ' 分钟';
      btn.addEventListener('click', () => {
        if (state !== 'idle') return;
        length.value = String(mins);
        renderClock(mins * 60000);
      });
      presetsEl.append(btn);
    }
  }

  if (breathRing) {
    setInterval(() => {
      if (state !== 'running') return;
      breathPhase = breathPhase === 'inhale' ? 'exhale' : 'inhale';
      breathRing.classList.toggle('inhale', breathPhase === 'inhale');
      breathRing.classList.toggle('exhale', breathPhase === 'exhale');
      breathRing.textContent = breathPhase === 'inhale' ? '吸气' : '呼气';
    }, 4000);
  }

  start.addEventListener('click', () => {
    if (state === 'idle') {
      if (!length.reportValidity()) return;
      const minutes = length.valueAsNumber;
      remaining = minutes * 60000;
      const id = newClientId('timer');
      session = {
        recordId: id,
        clientMutationId: 'mut_' + id,
        data: { title: title.value.trim() || spec.session, minutes },
      };
    }
    deadline = Date.now() + remaining;
    state = 'running';
    showState('计时中');
    persist();
    tick();
  });
  pause.addEventListener('click', () => {
    tick();
    if (state !== 'running') return;
    state = 'paused';
    showState('已暂停');
    persist();
  });
  reset.addEventListener('click', () => goIdle(''));
  length.addEventListener('input', () => {
    if (state === 'idle' && length.validity.valid) renderClock(length.valueAsNumber * 60000);
  });
  save.addEventListener('click', () => app.run(async () => {
    if (!session || state !== 'finished') return;
    await app.upsert(definition.collection, session);
    goIdle('已保存本次记录');
  }));

  setInterval(tick, 250);
  document.addEventListener('visibilitychange', tick);
  goIdle('');

  void app.bridge.storageGet(STORAGE_KEY).then((saved) => {
    if (!saved || typeof saved !== 'object' || !saved.session) return;
    if (saved.lengthValue) length.value = String(saved.lengthValue);
    if (saved.labelValue) title.value = String(saved.labelValue);
    session = saved.session;
    if (saved.state === 'running') {
      deadline = Number(saved.deadline) || 0;
      remaining = Math.max(0, deadline - Date.now());
      if (remaining > 0) {
        state = 'running';
        renderClock(remaining);
        showState('计时中（已恢复）');
      } else {
        session.data.date = localDate();
        state = 'finished';
        renderClock(0);
        showState('计时完成，可以保存本次记录。');
        persist();
      }
    } else if (saved.state === 'paused') {
      remaining = Math.max(0, Number(saved.remaining) || 0);
      state = 'paused';
      renderClock(remaining);
      showState('已暂停（已恢复）');
    } else if (saved.state === 'finished') {
      state = 'finished';
      renderClock(0);
      showState('计时完成，可以保存本次记录。');
    }
  });
}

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
