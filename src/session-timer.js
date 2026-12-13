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
