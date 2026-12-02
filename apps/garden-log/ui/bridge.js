/* Bundled with each official app so it can run in a sandboxed iframe or offline WebView. */
function createBridge() {
  const root = document.documentElement;
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let hasHostTheme = false;
  function applySystemTheme() {
    if (!hasHostTheme) root.dataset.theme = systemTheme.matches ? 'dark' : 'light';
  }
  applySystemTheme();
  systemTheme.addEventListener('change', applySystemTheme);
  const hosted = window.parent !== window || Boolean(window.__XOPC_NATIVE_BRIDGE__)
    || location.protocol === 'xopc-space:' || location.hostname.endsWith('.space.xopc.invalid');
  const pending = new Map();
  const listeners = new Map();
  const demoRecords = new Map();
  let extensionId = '';
  const requestPrefix = 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '_';
  let requestNumber = 0;
  let connection;
  let tokenNames = [];

  function applyTheme(theme) {
    if (!theme) return;
    if (theme.mode === 'light' || theme.mode === 'dark') {
      hasHostTheme = true;
      root.dataset.theme = theme.mode;
    }
    for (const name of tokenNames) root.style.removeProperty(name);
    tokenNames = [];
    for (const [name, value] of Object.entries(theme.tokens ?? {})) {
      if (name.startsWith('--') && typeof value === 'string') {
        root.style.setProperty(name, value);
        tokenNames.push(name);
      }
    }
    if (theme.fontFamily) {
      root.style.setProperty('--app-host-font', theme.fontFamily);
      tokenNames.push('--app-host-font');
    }
  }

  function applyEnvironment(environment) {
    if (!environment) return;
    for (const [name, value] of [
      ['--xopc-safe-top', environment.safeArea?.top],
      ['--xopc-safe-bottom', environment.safeArea?.bottom],
      ['--xopc-tabbar-inset', environment.tabBarInset],
    ]) {
      if (Number.isFinite(value)) root.style.setProperty(name, Math.max(0, value) + 'px');
    }
  }

  function receive(message) {
    if (message?.source !== 'xopc-host') return;
    if (message.type === 'init') {
      extensionId = message.extensionId;
      applyTheme(message.theme);
      applyEnvironment(message.environment);
    } else if (message.type === 'response') {
      const request = pending.get(message.requestId);
      if (!request) return;
      pending.delete(message.requestId);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(message.error.message || '记录请求失败'));
      else request.resolve(message.result);
    } else if (message.type === 'event') {
      if (message.event === 'theme.changed') applyTheme(message.data);
      if (message.event === 'environment.changed') applyEnvironment(message.data);
      listeners.get(message.event)?.forEach((handler) => handler(message.data));
    }
  }

  window.addEventListener('message', (event) => {
    if (hosted && window.parent !== window && event.source === window.parent) receive(event.data);
  });
  window.addEventListener('xopc-native-host-message', (event) => receive(event.detail));

  function post(message) {
    const request = { source: 'xopc-extension', extensionId, ...message };
    const native = window.__XOPC_NATIVE_BRIDGE__;
    if (typeof native?.postMessage === 'function') native.postMessage(JSON.stringify(request));
    else if (window.parent !== window) window.parent.postMessage(request, '*');
  }

  async function connect() {
    const deadline = Date.now() + 5000;
    while (!extensionId && Date.now() < deadline) {
      post({ type: 'event', event: 'ui.connect' });
      if (!extensionId) await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (!extensionId) throw new Error('无法连接 xopc，请重试');
  }

  async function request(method, params) {
    if (!extensionId) {
      connection ??= connect().finally(() => { connection = undefined; });
      await connection;
    }
    return new Promise((resolve, reject) => {
      const requestId = requestPrefix + ++requestNumber;
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error('等待 xopc 响应超时，请重试'));
      }, 10000);
      pending.set(requestId, { resolve, reject, timer });
      try {
        post({ type: 'request', requestId, method, params });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(requestId);
        reject(error);
      }
    });
  }

  function demoCollection(collection) {
    if (!demoRecords.has(collection)) demoRecords.set(collection, new Map());
    return demoRecords.get(collection);
  }

  return {
    hosted,
    async list(collection) {
      if (!hosted) return [...demoCollection(collection).values()];
      const records = new Map();
      let offset = 0;
      while (offset !== null) {
        const page = await request('records.list', { collection, limit: 200, offset });
        for (const record of page.records) records.set(record.recordId, record);
        offset = page.hasMore && page.nextOffset > offset ? page.nextOffset : null;
      }
      return [...records.values()];
    },
    async upsert(collection, input) {
      if (hosted) return (await request('records.upsert', { collection, ...input })).record;
      const records = demoCollection(collection);
      const recordId = input.recordId ?? 'demo_' + ++requestNumber;
      const record = {
        recordId,
        data: input.data,
        version: (records.get(recordId)?.version ?? 0) + 1,
        updatedAtMs: Date.now(),
      };
      records.set(recordId, record);
      return record;
    },
    async remove(collection, recordId, expectedVersion) {
      if (hosted) await request('records.delete', { collection, recordId, expectedVersion });
      else demoCollection(collection).delete(recordId);
    },
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
    },
  };
}

function createRecordApp(collections, render) {
  const bridge = createBridge();
  const data = new Map(collections.map((collection) => [collection, new Map()]));
  const loading = document.getElementById('app-loading');
  const error = document.getElementById('app-error');
  const errorMessage = document.getElementById('app-error-message');
  const retry = document.getElementById('app-retry');
  let loaded = false;
  let errorKind;
  let busy = false;
  let refreshQueued = false;

  function setControls() {
    document.querySelectorAll('[data-write]').forEach((button) => {
      button.disabled = busy || !loaded;
    });
    retry.disabled = busy;
  }

  async function run(action, message = '保存失败', clearError = true) {
    if (busy) return;
    const focused = document.activeElement?.dataset.xopcTestId;
    busy = true;
    setControls();
    try {
      await action();
      if (clearError || errorKind === message) {
        error.hidden = true;
        errorKind = undefined;
      }
    } catch (cause) {
      errorKind = message;
      errorMessage.textContent = message + ' · ' + (cause instanceof Error ? cause.message : String(cause));
      error.hidden = false;
    } finally {
      busy = false;
      loading.hidden = true;
      setControls();
      restoreFocus(focused);
      if (refreshQueued) {
        refreshQueued = false;
        refresh();
      }
    }
  }

  function refresh(clearError = false) {
    if (busy) {
      refreshQueued = true;
      return;
    }
    void run(async () => {
      const lists = await Promise.all(collections.map((collection) => bridge.list(collection)));
      collections.forEach((collection, index) => {
        data.set(collection, new Map(lists[index].map((record) => [record.recordId, record])));
      });
      loaded = true;
      redraw();
    }, '读取记录失败', clearError);
  }

  function restoreFocus(testId) {
    if (testId && document.activeElement === document.body) {
      document.querySelector('[data-xopc-test-id="' + CSS.escape(testId) + '"]')?.focus({ preventScroll: true });
    }
  }

  function redraw() {
    if (!loaded) return;
    const focused = document.activeElement?.dataset.xopcTestId;
    render();
    setControls();
    restoreFocus(focused);
  }

  function start() {
    document.getElementById('app-demo').hidden = bridge.hosted;
    retry.addEventListener('click', () => refresh(true));
    for (const collection of collections) bridge.on('records.delta.' + collection, () => refresh());
    bridge.on('connectivity.changed', (state) => { if (state?.state === 'online' && loaded) refresh(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });
    refresh(true);
  }

  return {
    start,
    redraw,
    run,
    records(collection) {
      return [...data.get(collection).values()]
        .filter((record) => !record.deletedAtMs)
        .sort((first, second) => second.updatedAtMs - first.updatedAtMs);
    },
    async upsert(collection, input) {
      const record = await bridge.upsert(collection, input);
      if (!record) throw new Error('xopc 未返回已保存的记录');
      data.get(collection).set(record.recordId, record);
      redraw();
    },
    async remove(collection, record) {
      await bridge.remove(collection, record.recordId, record.version);
      data.get(collection).delete(record.recordId);
      redraw();
    },
  };
}

function localDate(offset = 0, now = new Date()) {
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function watchLocalDay(redraw) {
  let date = localDate();
  setInterval(() => {
    const current = localDate();
    if (current !== date) {
      date = current;
      redraw();
    }
  }, 15000);
}

function bindFields(button, fields, submit) {
  function save() {
    if (button.disabled) return;
    for (const field of fields) {
      if (field.required && field.type === 'text') field.value = field.value.trim();
      if (!field.reportValidity()) return;
    }
    submit();
  }
  button.addEventListener('click', save);
  for (const field of fields) {
    if (field.tagName === 'TEXTAREA' || field.tagName === 'SELECT') continue;
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        save();
      }
    });
  }
}

function bindSegments(selector, onSelect) {
  const buttons = [...document.querySelectorAll(selector)];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      for (const segment of buttons) segment.setAttribute('aria-pressed', String(segment === button));
      onSelect(button);
    });
  }
}

function removeButton(testId, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'del-btn';
  button.dataset.write = '';
  button.dataset.xopcTestId = testId;
  button.setAttribute('aria-label', label);
  button.textContent = '×';
  button.addEventListener('click', onClick);
  return button;
}

function checkButton({ label, pressed, testId, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'item-check';
  button.dataset.write = '';
  button.dataset.xopcTestId = testId;
  button.setAttribute('aria-pressed', String(pressed));
  const icon = document.createElement('span');
  icon.className = 'dot';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = pressed ? '✓' : '';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = label;
  button.append(icon, title);
  button.addEventListener('click', onClick);
  return button;
}

function captureFields(fields) {
  const values = fields.map((field) => field.value);
  return () => fields.forEach((field, index) => {
    if (field.value === values[index]) field.value = '';
  });
}

function showEmpty(list, message) {
  const empty = document.createElement('p');
  empty.className = 'empty';
  empty.textContent = message;
  list.append(empty);
}

const currency = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
function money(amountInCents) {
  return currency.format(amountInCents / 100);
}
function cents(amount) {
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0;
}
