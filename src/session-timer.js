function initializeSessionTimer(spec) {
  const length = document.getElementById('timer-length');
  const title = document.getElementById('timer-label');
  const display = document.getElementById('timer-display');
  const status = document.getElementById('timer-status');
  const start = document.getElementById('timer-start');
  const pause = document.getElementById('timer-pause');
  const reset = document.getElementById('timer-reset');
  const save = document.getElementById('timer-save');
  let deadline = 0;
  let remaining = 0;
  let state = 'idle';
  let session;

  function renderClock(milliseconds) {
    const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
    display.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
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
  }

  function tick() {
    if (state !== 'running') return;
    remaining = Math.max(0, deadline - Date.now());
    renderClock(remaining);
    if (!remaining) {
      session.data.date = localDate();
      state = 'finished';
      showState('计时完成，可以保存本次记录。');
    }
  }

  function goIdle(message) {
    state = 'idle';
    session = undefined;
    renderClock(Number(length.value || spec.minutes) * 60000);
    showState(message);
  }

  start.addEventListener('click', () => {
    if (state === 'idle') {
      if (!length.reportValidity()) return;
      const minutes = length.valueAsNumber;
      remaining = minutes * 60000;
      session = {
        recordId: 'timer-' + Date.now() + '-' + Math.random().toString(36).slice(2),
        data: { title: title.value.trim() || spec.session, minutes },
      };
    }
    deadline = Date.now() + remaining;
    state = 'running';
    showState('计时中');
    tick();
  });
  pause.addEventListener('click', () => {
    tick();
    if (state !== 'running') return;
    state = 'paused';
    showState('已暂停');
  });
  reset.addEventListener('click', () => goIdle(''));
  length.addEventListener('input', () => {
    if (length.validity.valid) renderClock(length.valueAsNumber * 60000);
  });
  save.addEventListener('click', () => app.run(async () => {
    if (!session || state !== 'finished') return;
    await app.upsert(definition.collection, session);
    goIdle('已保存本次记录');
  }));
  setInterval(tick, 200);
  document.addEventListener('visibilitychange', tick);
  goIdle('');
}
