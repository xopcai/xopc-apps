const app = createRecordApp(['itinerary', 'expenses'], render);
const list = document.getElementById('list');
const itineraryForm = document.getElementById('itinerary-form');
const expenseForm = document.getElementById('expense-form');
const dayInput = document.getElementById('day-input');
const planInput = document.getElementById('plan-input');
const expenseTitle = document.getElementById('exp-title');
const expenseAmount = document.getElementById('exp-amount');
const expenseCategory = document.getElementById('exp-cat');
const categoryTotals = document.getElementById('category-totals');
const dayOrder = new Intl.Collator('zh-CN', { numeric: true });
let tab = 'itinerary';

function render() {
  const plans = app.records('itinerary');
  const expenses = app.records('expenses');
  const booked = plans.filter(({ data }) => data.booked).length;
  const totals = new Map();
  for (const { data } of expenses) {
    const category = data.category || '其他';
    totals.set(category, (totals.get(category) ?? 0) + cents(data.amount));
  }
  const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
  document.getElementById('total-spend').textContent = '总支出 ' + money(total);
  document.getElementById('trip-summary').textContent = '行程 ' + plans.length + ' 项 · 已预订 ' + booked + ' 项 · 支出 ' + expenses.length + ' 笔';

  const isItinerary = tab === 'itinerary';
  itineraryForm.hidden = !isItinerary;
  expenseForm.hidden = isItinerary;
  categoryTotals.hidden = isItinerary || !totals.size;
  document.getElementById('list-heading').textContent = isItinerary ? '行程安排' : '支出明细';
  list.replaceChildren();
  if (isItinerary) renderPlans(plans);
  else renderExpenses(expenses, totals);
}

function renderPlans(plans) {
  if (!plans.length) {
    showEmpty(list, '添加第一项行程。');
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
    for (const record of groups.get(day)) {
      const { title, booked, note } = record.data;
      const row = document.createElement('div');
      row.className = 'item';
      const main = document.createElement('div');
      main.className = 'item-info';
      const check = checkButton({
        label: title,
        pressed: Boolean(booked),
        testId: 'plan-toggle-' + record.recordId,
        onClick: () => app.run(() => app.upsert('itinerary', {
          recordId: record.recordId,
          expectedVersion: record.version,
          data: { ...record.data, booked: !booked },
        })),
      });
      check.title = booked ? '取消已预订状态' : '标为已预订';
      main.append(check);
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

function renderExpenses(expenses, totals) {
  const categories = document.getElementById('category-list');
  categories.replaceChildren();
  if (!expenses.length) showEmpty(list, '还没有旅行支出。');
  for (const [category, amount] of [...totals].sort((first, second) => second[1] - first[1])) {
    const item = document.createElement('div');
    item.className = 'row';
    const label = document.createElement('span');
    const value = document.createElement('span');
    label.textContent = category;
    value.textContent = money(amount);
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
    price.textContent = money(cents(amount));
    row.append(info, price, removeButton('expense-delete-' + record.recordId, '删除 ' + title,
      () => app.run(() => app.remove('expenses', record))));
    list.append(row);
  }
}

bindFields(document.getElementById('add-trip-btn'), [dayInput, planInput], () => app.run(async () => {
  const clear = captureFields([planInput]);
  await app.upsert('itinerary', {
    data: { day: dayInput.value.trim() || 'Day 1', title: planInput.value, booked: false },
  });
  clear();
}));
bindFields(document.getElementById('add-exp-btn'), [expenseTitle, expenseAmount, expenseCategory], () => app.run(async () => {
  const clear = captureFields([expenseTitle, expenseAmount]);
  await app.upsert('expenses', {
    data: { title: expenseTitle.value, amount: expenseAmount.valueAsNumber, category: expenseCategory.value },
  });
  clear();
}));
bindSegments('[data-tab]', (button) => {
  tab = button.dataset.tab;
  itineraryForm.hidden = tab !== 'itinerary';
  expenseForm.hidden = tab !== 'expenses';
  app.redraw();
});
app.start();
