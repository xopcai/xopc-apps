const app = createRecordApp(['trips', 'itinerary', 'expenses'], render);
const list = document.getElementById('list');
const itineraryForm = document.getElementById('itinerary-form');
const expenseForm = document.getElementById('expense-form');
const dayInput = document.getElementById('day-input');
const timeInput = document.getElementById('time-input');
const planInput = document.getElementById('plan-input');
const planUrl = document.getElementById('plan-url');
const expenseTitle = document.getElementById('exp-title');
const expenseAmount = document.getElementById('exp-amount');
const expenseCategory = document.getElementById('exp-cat');
const expenseDay = document.getElementById('exp-day');
const categoryTotals = document.getElementById('category-totals');
const tripPills = document.getElementById('trip-pills');
const tripFormCard = document.getElementById('trip-form-card');
const toggleTripFormBtn = document.getElementById('toggle-trip-form');
const cancelTripFormBtn = document.getElementById('cancel-trip-form');
const saveTripBtn = document.getElementById('save-trip-btn');
const tripNameInput = document.getElementById('trip-name');
const tripDestInput = document.getElementById('trip-dest');
const tripStartInput = document.getElementById('trip-start');
const tripBudgetInput = document.getElementById('trip-budget');
const tripCurrencyInput = document.getElementById('trip-currency');
const budgetWrap = document.getElementById('budget-progress-wrap');
const budgetTrack = document.getElementById('budget-progress-track');
const budgetFill = document.getElementById('budget-progress-fill');
const budgetCaption = document.getElementById('budget-caption');
const inboxBox = document.getElementById('app-inbox');

const dayOrder = new Intl.Collator('zh-CN', { numeric: true });
let tab = 'itinerary';
let activeTripId = 'all';

function render() {
  renderInboxBanner(inboxBox, app, 'itinerary', 'title');

  const trips = app.records('trips');
  if (activeTripId !== 'all' && !trips.some((t) => t.recordId === activeTripId)) {
    activeTripId = trips[0]?.recordId ?? 'all';
  }
  const activeTrip = trips.find((t) => t.recordId === activeTripId) ?? null;
  const currency = activeTrip?.data.currency || 'CNY';

  tripPills.replaceChildren();
  if (trips.length) {
    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = 'seg-btn';
    allPill.setAttribute('aria-pressed', String(activeTripId === 'all'));
    allPill.textContent = '全部旅程';
    allPill.addEventListener('click', () => { activeTripId = 'all'; app.redraw(); });
    tripPills.append(allPill);
    for (const trip of trips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.setAttribute('aria-pressed', String(activeTripId === trip.recordId));
      btn.textContent = trip.data.name + (trip.data.destination ? ' · ' + trip.data.destination : '');
      btn.addEventListener('click', () => { activeTripId = trip.recordId; app.redraw(); });
      tripPills.append(btn);
    }
  }

  const allPlans = app.records('itinerary');
  const allExpenses = app.records('expenses');
  const plans = activeTripId === 'all' ? allPlans : allPlans.filter((p) => p.data.tripId === activeTripId);
  const expenses = activeTripId === 'all' ? allExpenses : allExpenses.filter((e) => e.data.tripId === activeTripId);

  const booked = plans.filter(({ data }) => data.booked).length;
  const codes = new Map(trips.map(t => [t.recordId, t.data.currency || 'CNY']));
  const codeFor = data => codes.get(data.tripId) || '未归属';
  const showAmount = (value, code) => code === '未归属' ? '未归属 ' + (value / 100).toFixed(2) : code + ' ' + money(value, code);
  const totals = new Map();
  const byCode = new Map();
  for (const { data } of expenses) {
    const code = codeFor(data);
    const category = data.category || '其他';
    if (!totals.has(code)) totals.set(code, new Map());
    const group = totals.get(code);
    group.set(category, (group.get(category) || 0) + cents(data.amount));
    byCode.set(code, (byCode.get(code) || 0) + cents(data.amount));
  }
  const total = byCode.get(currency) || 0;
  document.getElementById('total-spend').textContent = '总支出 ' +
    ([...byCode].map(([code, value]) => showAmount(value, code)).join(' · ') || '0.00');
  document.getElementById('trip-summary').textContent =
    (activeTrip ? activeTrip.data.name + ' · ' : '')
    + '行程 ' + plans.length + ' 项 · 已预订 ' + booked + ' 项 · 支出 ' + expenses.length + ' 笔';

  const budgetCents = activeTrip?.data.budget > 0 ? cents(activeTrip.data.budget) : 0;
  budgetWrap.hidden = !budgetCents;
  if (budgetCents) {
    const pct = Math.min(100, Math.round((total / budgetCents) * 100));
    const over = total > budgetCents;
    budgetTrack.setAttribute('aria-valuenow', String(pct));
    budgetFill.style.width = pct + '%';
    budgetFill.className = 'progress-fill' + (over ? ' danger' : pct >= 80 ? ' warning' : '');
    budgetCaption.textContent = over
      ? '预算 ' + money(budgetCents, currency) + ' · 已超支 ' + money(total - budgetCents, currency)
      : '预算 ' + money(budgetCents, currency) + ' · 剩余 ' + money(budgetCents - total, currency);
  }

  const isItinerary = tab === 'itinerary';
  itineraryForm.hidden = !isItinerary;
  expenseForm.hidden = isItinerary;
  categoryTotals.hidden = isItinerary || !totals.size;
  document.getElementById('list-heading').textContent = isItinerary ? '行程安排' : '支出明细';
  list.replaceChildren();
  if (isItinerary) renderPlans(plans);
  else renderExpenses(expenses, totals, codeFor, showAmount, trips);
}

function renderPlans(plans) {
  if (!plans.length) {
    showEmpty(list, '添加第一项行程，或用浏览器多标签直接升格。');
    return;
  }
  const groups = new Map();
  for (const record of plans) {
    const day = record.data.day || 'Day 1';
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(record);
  }
  for (const day of [...groups.keys()].sort(dayOrder.compare)) {
    const group = document.createElement('section');
    group.className = 'list-group';
    const heading = document.createElement('h3');
    heading.textContent = day;
    group.append(heading);
    const sorted = groups.get(day).sort((a, b) => (a.data.time || '24:00').localeCompare(b.data.time || '24:00'));
    for (const record of sorted) {
      const { title, booked, note, time, url } = record.data;
      const row = document.createElement('div');
      row.className = 'item' + (booked ? ' completed' : '');
      const main = document.createElement('div');
      main.className = 'item-info';
      const check = checkButton({
        label: (time ? time + ' · ' : '') + title,
        pressed: Boolean(booked),
        testId: 'plan-toggle-' + record.recordId,
        onClick: () => app.run(() => app.upsert('itinerary', {
          recordId: record.recordId,
          expectedVersion: record.version,
          data: { ...record.data, booked: !booked },
        })),
      });
      main.append(check);
      const safe = safeHttpUrl(url);
      if (safe) {
        const link = document.createElement('a');
        link.href = safe;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'link-out caption';
        link.textContent = '打开预订/攻略 ↗';
        main.append(link);
      }
      if (note) {
        const description = document.createElement('p');
        description.className = 'muted note';
        description.textContent = note;
        main.append(description);
      }
      row.append(main, removeButton('plan-delete-' + record.recordId, '删除 ' + title,
        () => app.run(() => app.remove('itinerary', record))));
      group.append(row);
    }
    list.append(group);
  }
}

function renderExpenses(expenses, totals, codeFor, showAmount, trips) {
  const categories = document.getElementById('category-list');
  categories.replaceChildren();
  if (!expenses.length) showEmpty(list, '还没有旅行支出。');
  for (const [code, group] of totals) for (const [category, amount] of [...group].sort((first, second) => second[1] - first[1])) {
    const item = document.createElement('div');
    item.className = 'row';
    const label = document.createElement('span');
    const value = document.createElement('span');
    label.textContent = category;
    value.textContent = showAmount(amount, code);
    item.append(label, value);
    categories.append(item);
  }
  for (const record of expenses) {
    const { title, category, amount, day } = record.data;
    const row = document.createElement('div');
    row.className = 'item';
    const info = document.createElement('div');
    info.className = 'item-info';
    const name = document.createElement('div');
    name.className = 'title';
    name.textContent = title;
    const meta = document.createElement('div');
    meta.className = 'caption';
    meta.textContent = [category, day].filter(Boolean).join(' · ');
    info.append(name, meta);
    const price = document.createElement('span');
    price.className = 'bill-amount';
    price.textContent = showAmount(cents(amount), codeFor(record.data));
    if (codeFor(record.data) === '未归属' && trips.length) {
      const select = document.createElement('select');
      select.append(new Option('选择所属旅程', ''), ...trips.map(t => new Option(t.data.name + ' · ' + t.data.currency, t.recordId)));
      const assign = document.createElement('button');
      assign.className = 'seg-btn';
      assign.dataset.write = '';
      assign.textContent = '确认归属';
      assign.addEventListener('click', () => app.run(async () => {
        if (!select.value) throw Error('请先选择旅程');
        await app.upsert('expenses', { recordId: record.recordId, expectedVersion: record.version, data: { ...record.data, tripId: select.value } });
      }));
      info.append(select, assign);
    }
    row.append(info, price, removeButton('expense-delete-' + record.recordId, '删除 ' + title,
      () => app.run(() => app.remove('expenses', record))));
    list.append(row);
  }
}

toggleTripFormBtn.addEventListener('click', () => {
  tripFormCard.hidden = !tripFormCard.hidden;
  if (!tripFormCard.hidden) tripNameInput.focus();
});
cancelTripFormBtn.addEventListener('click', () => { tripFormCard.hidden = true; });

bindFields(saveTripBtn, [tripNameInput], () => app.run(async () => {
  const created = await app.upsert('trips', {
    data: {
      name: tripNameInput.value.trim(),
      ...(tripDestInput.value.trim() ? { destination: tripDestInput.value.trim() } : {}),
      ...(tripStartInput.value ? { startDate: tripStartInput.value } : {}),
      ...(tripBudgetInput.value ? { budget: tripBudgetInput.valueAsNumber } : {}),
      currency: tripCurrencyInput.value || 'CNY',
    },
  });
  activeTripId = created.recordId;
  tripNameInput.value = '';
  tripDestInput.value = '';
  tripStartInput.value = '';
  tripBudgetInput.value = '';
  tripFormCard.hidden = true;
  app.redraw();
}));

bindFields(document.getElementById('add-trip-btn'), [dayInput, planInput], () => app.run(async () => {
  const urlVal = planUrl.value.trim();
  const safe = urlVal ? safeHttpUrl(urlVal) : null;
  if (urlVal && !safe) throw new Error('链接需为 http 或 https 地址');
  const clear = captureFields([planInput, timeInput, planUrl]);
  await app.upsert('itinerary', {
    data: {
      ...(activeTripId !== 'all' ? { tripId: activeTripId } : {}),
      day: dayInput.value.trim() || 'Day 1',
      ...(timeInput.value ? { time: timeInput.value } : {}),
      title: planInput.value.trim(),
      ...(safe ? { url: safe } : {}),
      booked: false,
    },
  });
  clear();
}));

bindFields(document.getElementById('add-exp-btn'), [expenseTitle, expenseAmount, expenseCategory], () => app.run(async () => {
  const clear = captureFields([expenseTitle, expenseAmount, expenseDay]);
  await app.upsert('expenses', {
    data: {
      ...(activeTripId !== 'all' ? { tripId: activeTripId } : {}),
      ...(expenseDay.value.trim() ? { day: expenseDay.value.trim() } : {}),
      title: expenseTitle.value.trim(),
      amount: expenseAmount.valueAsNumber,
      category: expenseCategory.value,
    },
  });
  clear();
}));

bindSegments('[data-tab]', (button) => {
  tab = button.dataset.tab;
  app.redraw();
});
app.start();
