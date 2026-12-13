const app = createRecordApp(['priorities'], render);
const titleInput = document.getElementById('new-title');
const priorityInput = document.getElementById('new-priority');
const noteInput = document.getElementById('new-note');
const addBtn = document.getElementById('quick-add-btn');
const cancelEditBtn = document.getElementById('cancel-edit-btn');
const formLabel = document.getElementById('form-label');
const list = document.getElementById('list');
const carryoverCard = document.getElementById('carryover-card');
const inboxBox = document.getElementById('app-inbox');
const decisionsBox = document.getElementById('app-decisions');
const recipeBar = document.getElementById('recipe-bar');

const PRIORITY_RANK = { '高': 0, '中': 1, '低': 2 };
let filter = 'all';
let editing = null;

function renderRecipes() {
  recipeBar.replaceChildren();
  recipeBar.hidden = !app.bridge.hosted;
  if (!app.bridge.hosted) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'seg-btn';
  btn.dataset.write = '';
  btn.textContent = '✦ AI 梳理今日三件事';
  btn.addEventListener('click', () => app.run(async () => {
    await app.bridge.runRecipe('daily_focus_synthesis', { date: localDate() });
    app.refresh();
  }, '执行聚焦分析失败'));
  recipeBar.append(btn);
}

function renderCarryover(staleItems, today) {
  carryoverCard.replaceChildren();
  carryoverCard.hidden = staleItems.length === 0;
  if (!staleItems.length) return;
  const head = document.createElement('div');
  head.className = 'row section-head';
  const title = document.createElement('h2');
  title.textContent = '往日未完成（' + staleItems.length + ' 项）';
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'seg-btn primary';
  allBtn.dataset.write = '';
  allBtn.textContent = '全部结转到今天';
  allBtn.addEventListener('click', () => app.run(async () => {
    for (const rec of staleItems) {
      await app.upsert('priorities', {
        recordId: rec.recordId,
        expectedVersion: rec.version,
        data: { ...rec.data, date: today },
      });
    }
  }));
  head.append(title, allBtn);
  carryoverCard.append(head);

  const itemsEl = document.createElement('div');
  itemsEl.className = 'list';
  for (const rec of staleItems.slice(0, 5)) {
    const row = document.createElement('div');
    row.className = 'item';
    const info = document.createElement('div');
    info.className = 'item-info';
    const t = document.createElement('span');
    t.className = 'title';
    t.textContent = rec.data.title;
    const cap = document.createElement('span');
    cap.className = 'caption';
    cap.textContent = '原日期：' + (rec.data.date || '未知');
    info.append(t, cap);
    const moveBtn = document.createElement('button');
    moveBtn.type = 'button';
    moveBtn.className = 'seg-btn';
    moveBtn.dataset.write = '';
    moveBtn.textContent = '移到今天';
    moveBtn.addEventListener('click', () => app.run(() => app.upsert('priorities', {
      recordId: rec.recordId,
      expectedVersion: rec.version,
      data: { ...rec.data, date: today },
    })));
    row.append(info, moveBtn, removeButton('carry-del-' + rec.recordId, '删除 ' + rec.data.title,
      () => app.run(() => app.remove('priorities', rec))));
    itemsEl.append(row);
  }
  carryoverCard.append(itemsEl);
}

function render() {
  const now = new Date();
  const today = localDate(0, now);
  const hour = now.getHours();
  document.getElementById('greeting').textContent = hour < 12 ? '早安 · 今日聚焦'
    : hour < 18 ? '午安 · 今日聚焦' : '晚安 · 今日复盘';
  document.getElementById('date-badge').textContent = today;

  renderInboxBanner(inboxBox, app, 'priorities', 'title');
  renderDecisionsBanner(decisionsBox, app);
  renderRecipes();

  const all = app.records('priorities');
  const stale = all.filter((r) => !r.data.done && r.data.date && r.data.date < today);
  renderCarryover(stale, today);

  const priorities = all
    .filter((record) => (record.data.date || localDate(0, new Date(record.updatedAtMs))) === today)
    .sort((a, b) => Number(Boolean(a.data.done)) - Number(Boolean(b.data.done))
      || (PRIORITY_RANK[a.data.priority] ?? 1) - (PRIORITY_RANK[b.data.priority] ?? 1));

  const complete = priorities.filter((record) => record.data.done).length;
  document.getElementById('summary').textContent = '已完成 ' + complete + ' / ' + priorities.length + ' 项重点任务';
  const progress = priorities.length ? Math.round(100 * complete / priorities.length) : 0;
  const track = document.getElementById('progress-track');
  track.setAttribute('aria-valuenow', String(progress));
  const fill = document.getElementById('progress-fill');
  fill.style.width = progress + '%';
  fill.className = 'progress-fill' + (progress === 100 ? ' success' : '');

  const visible = priorities.filter((record) => filter === 'all' || (filter === 'done') === Boolean(record.data.done));
  list.replaceChildren();
  if (!visible.length) {
    showEmpty(list, priorities.length ? '当前筛选下没有任务。' : '添加今天最重要的一件事。');
    return;
  }
  for (const record of visible) {
    const { title, done, note, priority } = record.data;
    const row = document.createElement('div');
    row.className = done ? 'item completed' : 'item';
    const check = checkButton({
      label: title,
      pressed: Boolean(done),
      testId: 'priority-toggle-' + record.recordId,
      onClick: () => app.run(() => app.upsert('priorities', {
        recordId: record.recordId,
        expectedVersion: record.version,
        data: { ...record.data, date: today, done: !done },
      })),
    });
    const main = document.createElement('div');
    main.className = 'item-info';
    main.append(check);
    if (note) {
      const description = document.createElement('p');
      description.className = 'muted note';
      description.textContent = note;
      main.append(description);
    }
    const right = document.createElement('div');
    right.className = 'seg';
    if (priority === '高') {
      const pBadge = document.createElement('span');
      pBadge.className = 'badge warning';
      pBadge.textContent = '高优';
      right.append(pBadge);
    }
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'seg-btn';
    editBtn.dataset.write = '';
    editBtn.textContent = '编辑';
    editBtn.addEventListener('click', () => {
      editing = record;
      titleInput.value = title || '';
      priorityInput.value = priority || '中';
      noteInput.value = note || '';
      formLabel.textContent = '编辑重点事项';
      addBtn.textContent = '保存修改';
      cancelEditBtn.hidden = false;
      titleInput.focus();
    });
    right.append(editBtn, removeButton('priority-delete-' + record.recordId, '删除 ' + title,
      () => app.run(() => app.remove('priorities', record))));
    row.append(main, right);
    list.append(row);
  }
}

function resetForm() {
  editing = null;
  titleInput.value = '';
  priorityInput.value = '中';
  noteInput.value = '';
  formLabel.textContent = '添加今日重点';
  addBtn.textContent = '添加重点';
  cancelEditBtn.hidden = true;
}

bindFields(addBtn, [titleInput], () => app.run(async () => {
  const payload = {
    title: titleInput.value.trim(),
    priority: priorityInput.value || '中',
    done: editing ? Boolean(editing.data.done) : false,
    date: editing?.data.date || localDate(),
    ...(noteInput.value.trim() ? { note: noteInput.value.trim() } : {}),
  };
  await app.upsert('priorities', editing
    ? { recordId: editing.recordId, expectedVersion: editing.version, data: payload }
    : { data: payload });
  resetForm();
}));
cancelEditBtn.addEventListener('click', resetForm);
bindSegments('[data-filter]', (button) => {
  filter = button.dataset.filter;
  app.redraw();
});
watchLocalDay(app.redraw);
app.start();
