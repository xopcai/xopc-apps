const app = createRecordApp(['habits', 'checkins'], render);
const nameInput = document.getElementById('habit-name');
const targetInput = document.getElementById('habit-target');
const list = document.getElementById('list');

function render() {
  const now = new Date();
  const today = localDate(0, now);
  const yesterday = localDate(-1, now);
  const days14 = Array.from({ length: 14 }, (_, index) => localDate(index - 13, now));
  const last7 = days14.slice(-7);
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
    showEmpty(list, '添加一个每天或每周想坚持的小习惯。');
    return;
  }

  for (const habit of habits) {
    const { name } = habit.data;
    const targetPerWeek = Math.max(1, Math.min(7, Number(habit.data.targetPerWeek) || 7));
    const id = habit.recordId;
    const checkedToday = checkins.get(id + ':' + today);
    const checkedYesterday = checkins.get(id + ':' + yesterday);
    const weekDone = last7.filter((d) => checkins.has(id + ':' + d)).length;

    let offset = checkedToday ? 0 : -1;
    let streak = 0;
    while (checkins.has(id + ':' + localDate(offset, now))) {
      streak++;
      offset--;
    }

    const row = document.createElement('article');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const check = checkButton({
      label: name,
      pressed: Boolean(checkedToday),
      testId: 'habit-toggle-' + id,
      onClick: () => app.run(async () => {
        if (checkedToday) {
          for (const record of checkedToday) await app.remove('checkins', record);
        } else {
          await app.upsert('checkins', {
            recordId: id.length <= 110 ? id + '_' + today : undefined,
            data: { habitId: id, date: today },
          });
        }
      }),
    });
    const actions = document.createElement('div');
    actions.className = 'seg';
    const badge = document.createElement('span');
    const goalMet = weekDone >= targetPerWeek;
    badge.className = 'badge' + (goalMet || checkedToday ? ' success' : '');
    badge.textContent = targetPerWeek < 7
      ? '近7天 ' + weekDone + '/' + targetPerWeek
      : '连续 ' + streak + ' 天';
    if (!checkedYesterday) {
      const backfill = document.createElement('button');
      backfill.type = 'button';
      backfill.className = 'seg-btn';
      backfill.dataset.write = '';
      backfill.textContent = '补昨日';
      backfill.addEventListener('click', () => app.run(() => app.upsert('checkins', {
        recordId: id.length <= 110 ? id + '_' + yesterday : undefined,
        data: { habitId: id, date: yesterday },
      })));
      actions.append(backfill);
    }
    actions.append(badge, removeButton('habit-delete-' + id, '删除 ' + name,
      () => app.run(() => app.remove('habits', habit))));
    top.append(check, actions);

    const history = document.createElement('div');
    history.className = 'dots-row';
    history.setAttribute('role', 'img');
    const labels = [];
    for (const day of days14) {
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
  const name = nameInput.value.trim();
  const targetPerWeek = Number(targetInput.value) || 7;
  await app.upsert('habits', { data: { name, targetPerWeek } });
  nameInput.value = '';
}));
watchLocalDay(app.redraw);
app.start();
