let waterGoal = 2000;
const app = createRecordApp(['hydration_logs', 'workout_logs'], render);
const number = new Intl.NumberFormat('zh-CN');
const logs = document.getElementById('logs');
const week = document.getElementById('week-bars');
const goalSelect = document.getElementById('goal-select');
const kindSelect = document.getElementById('workout-kind');
const undoBtn = document.getElementById('undo-last-btn');
const GOAL_STORAGE_KEY = 'hydration_goal_ml';
let lastCreated = null;

function render() {
  const now = new Date();
  const today = localDate(0, now);
  const water = app.records('hydration_logs');
  const workouts = app.records('workout_logs');
  const totalByDay = new Map();
  for (const { data } of water) {
    totalByDay.set(data.date, (totalByDay.get(data.date) ?? 0) + Math.max(0, Number(data.ml) || 0));
  }
  const todayWater = totalByDay.get(today) ?? 0;
  const todayWorkouts = workouts.filter(({ data }) => data.date === today);
  const minutes = todayWorkouts.reduce((total, { data }) => total + Math.max(0, Number(data.minutes) || 0), 0);

  const weekStart = localDate(-6, now);
  const weekWorkoutMin = workouts
    .filter(({ data }) => data.date >= weekStart && data.date <= today)
    .reduce((total, { data }) => total + Math.max(0, Number(data.minutes) || 0), 0);

  const percent = Math.min(100, Math.round(todayWater / waterGoal * 100));
  document.getElementById('water-total').textContent = number.format(todayWater) + ' / ' + number.format(waterGoal) + ' ml';
  document.getElementById('workout-total').textContent = '今日活动 ' + number.format(minutes) + ' 分钟';
  document.getElementById('week-workout-total').textContent = '近7天累计活动 ' + number.format(weekWorkoutMin) + ' 分钟';
  const pctEl = document.getElementById('water-pct');
  pctEl.textContent = percent + '%';
  pctEl.className = 'badge' + (percent >= 100 ? ' success' : '');
  document.getElementById('water-progress').setAttribute('aria-valuenow', String(percent));
  const barEl = document.getElementById('water-bar');
  barEl.style.width = percent + '%';
  barEl.className = 'progress-fill' + (percent >= 100 ? ' success' : '');
  document.getElementById('today-date').textContent = today;
  undoBtn.hidden = !lastCreated;

  week.replaceChildren();
  for (let offset = -6; offset <= 0; offset++) {
    const date = localDate(offset, now);
    const amount = totalByDay.get(date) ?? 0;
    const column = document.createElement('div');
    column.className = 'week-col';
    const value = document.createElement('span');
    value.className = 'caption';
    value.textContent = number.format(amount);
    const track = document.createElement('div');
    track.className = 'week-bar-wrap';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('div');
    bar.className = 'week-bar';
    bar.style.height = Math.min(100, amount / waterGoal * 100) + '%';
    const day = document.createElement('span');
    day.className = 'caption';
    day.textContent = date.slice(5);
    track.append(bar);
    column.append(value, track, day);
    week.append(column);
  }

  const entries = [
    ...water.filter(({ data }) => data.date === today)
      .map((record) => ({ collection: 'hydration_logs', record, label: '饮水 +' + record.data.ml + ' ml' })),
    ...todayWorkouts.map((record) => ({
      collection: 'workout_logs',
      record,
      label: (record.data.kind || '运动') + ' +' + record.data.minutes + ' 分钟',
    })),
  ].sort((first, second) => second.record.updatedAtMs - first.record.updatedAtMs);
  logs.replaceChildren();
  if (!entries.length) showEmpty(logs, '今天还没有打卡记录。');
  for (const { collection, record, label } of entries) {
    const row = document.createElement('div');
    row.className = 'item';
    const text = document.createElement('span');
    text.className = 'title';
    text.textContent = label;
    row.append(text, removeButton('log-delete-' + collection + '-' + record.recordId, '删除 ' + label,
      () => app.run(async () => {
        await app.remove(collection, record);
        if (lastCreated?.record.recordId === record.recordId) lastCreated = null;
      })));
    logs.append(row);
  }
}

for (const button of document.querySelectorAll('[data-water], [data-workout]')) {
  button.addEventListener('click', () => app.run(async () => {
    const date = localDate();
    if (button.hasAttribute('data-water')) {
      const rec = await app.upsert('hydration_logs', { data: { ml: Number(button.dataset.water), date } });
      lastCreated = { collection: 'hydration_logs', record: rec };
    } else {
      const rec = await app.upsert('workout_logs', {
        data: { minutes: Number(button.dataset.workout), kind: kindSelect.value || '运动', date },
      });
      lastCreated = { collection: 'workout_logs', record: rec };
    }
    app.redraw();
  }));
}

undoBtn.addEventListener('click', () => {
  if (!lastCreated) return;
  const target = lastCreated;
  app.run(async () => {
    await app.remove(target.collection, target.record);
    lastCreated = null;
    app.redraw();
  });
});

goalSelect.addEventListener('change', () => {
  const next = Number(goalSelect.value);
  if (Number.isFinite(next) && next >= 500) {
    waterGoal = next;
    void app.bridge.storageSet(GOAL_STORAGE_KEY, waterGoal);
    app.redraw();
  }
});

void app.bridge.storageGet(GOAL_STORAGE_KEY).then((saved) => {
  const num = Number(saved);
  if (Number.isFinite(num) && num >= 500 && num <= 6000) {
    waterGoal = num;
    goalSelect.value = String(num);
    app.redraw();
  }
});

watchLocalDay(app.redraw);
app.start();
