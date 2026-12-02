const app = createRecordApp(['priorities'], render);
const titleInput = document.getElementById('new-title');
const list = document.getElementById('list');
let filter = 'all';

function render() {
  const now = new Date();
  const today = localDate(0, now);
  const hour = now.getHours();
  document.getElementById('greeting').textContent = hour < 12 ? '早安 · 今日聚焦'
    : hour < 18 ? '午安 · 今日聚焦' : '晚安 · 今日复盘';
  document.getElementById('date-badge').textContent = today;
  const priorities = app.records('priorities').filter((record) =>
    (record.data.date || localDate(0, new Date(record.updatedAtMs))) === today);
  const complete = priorities.filter((record) => record.data.done).length;
  document.getElementById('summary').textContent = '已完成 ' + complete + ' / ' + priorities.length + ' 项重点任务';
  const progress = priorities.length ? Math.round(100 * complete / priorities.length) : 0;
  const track = document.getElementById('progress-track');
  track.setAttribute('aria-valuenow', String(progress));
  document.getElementById('progress-fill').style.width = progress + '%';

  const visible = priorities.filter((record) => filter === 'all' || (filter === 'done') === Boolean(record.data.done));
  list.replaceChildren();
  if (!visible.length) {
    showEmpty(list, priorities.length ? '当前筛选下没有任务。' : '添加今天最重要的一件事。');
    return;
  }
  for (const record of visible) {
    const { title, done, note } = record.data;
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
    check.title = done ? '标为待完成' : '标为已完成';
    const main = document.createElement('div');
    main.className = 'item-info';
    main.append(check);
    if (note) {
      const description = document.createElement('p');
      description.className = 'muted note';
      description.textContent = note;
      main.append(description);
    }
    row.append(main, removeButton('priority-delete-' + record.recordId, '删除 ' + title,
      () => app.run(() => app.remove('priorities', record))));
    list.append(row);
  }
}

bindFields(document.getElementById('quick-add-btn'), [titleInput], () => app.run(async () => {
  const title = titleInput.value;
  await app.upsert('priorities', { data: { title, done: false, date: localDate() } });
  if (titleInput.value === title) titleInput.value = '';
}));
bindSegments('[data-filter]', (button) => {
  filter = button.dataset.filter;
  app.redraw();
});
watchLocalDay(app.redraw);
app.start();
