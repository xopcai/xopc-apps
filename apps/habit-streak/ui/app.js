const app = createRecordApp(['habits', 'checkins'], render);
const nameInput = document.getElementById('habit-name');
const list = document.getElementById('list');

function render() {
  const now = new Date();
  const today = localDate(0, now);
  const days = Array.from({ length: 7 }, (_, index) => localDate(index - 6, now));
  const habits = app.records('habits');
  const checkins = new Map();
  for (const record of app.records('checkins')) {
    const key = record.data.habitId + ':' + record.data.date;
    if (!checkins.has(key)) checkins.set(key, []);
    checkins.get(key).push(record);
  }

  const count = habits.filter((habit) => checkins.has(habit.recordId + ':' + today)).length;
  document.getElementById('summary').textContent = '今日已完成 ' + count + ' / ' + habits.length + ' 项习惯';
  document.getElementById('today-badge').textContent = today;
  list.replaceChildren();
  if (!habits.length) {
    showEmpty(list, '添加一个每天都能做的小习惯。');
    return;
  }
  for (const habit of habits) {
    const { name } = habit.data;
    const id = habit.recordId;
    const checked = checkins.get(id + ':' + today);
    let offset = checked ? 0 : -1;
    let streak = 0;
    while (checkins.has(id + ':' + localDate(offset, now))) {
      streak++;
      offset--;
    }

    const row = document.createElement('div');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const check = checkButton({
      label: name,
      pressed: Boolean(checked),
      testId: 'habit-toggle-' + id,
      onClick: () => app.run(async () => {
        if (checked) {
          for (const record of checked) await app.remove('checkins', record);
        } else {
          await app.upsert('checkins', {
            recordId: id.length <= 117 ? id + '_' + today : undefined,
            data: { habitId: id, date: today },
          });
        }
      }),
    });
    check.title = checked ? '取消今日打卡' : '完成今日打卡';
    const actions = document.createElement('div');
    actions.className = 'seg';
    const badge = document.createElement('span');
    badge.className = 'badge' + (checked ? ' success' : '');
    badge.textContent = '连续 ' + streak + ' 天';
    actions.append(badge, removeButton('habit-delete-' + id, '删除 ' + name,
      () => app.run(() => app.remove('habits', habit))));
    top.append(check, actions);

    const history = document.createElement('div');
    history.className = 'dots-row';
    history.setAttribute('role', 'img');
    const labels = [];
    for (const day of days) {
      const complete = checkins.has(id + ':' + day);
      const dot = document.createElement('span');
      dot.className = complete ? 'heat-dot on' : 'heat-dot';
      dot.title = day + (complete ? ' 已打卡' : ' 未打卡');
      labels.push(dot.title);
      history.append(dot);
    }
    history.setAttribute('aria-label', labels.join('，'));
    row.append(top, history);
    list.append(row);
  }
}

bindFields(document.getElementById('add-habit-btn'), [nameInput], () => app.run(async () => {
  const name = nameInput.value;
  await app.upsert('habits', { data: { name } });
  if (nameInput.value === name) nameInput.value = '';
}));
watchLocalDay(app.redraw);
app.start();
