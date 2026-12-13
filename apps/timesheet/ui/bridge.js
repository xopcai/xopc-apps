/* Bundled with each official Living Space app for sandboxed iframe or offline WebView execution. */
function newClientId(prefix = 'rec') {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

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
  const demoPending = new Map();
  const demoStorage = new Map();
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
      if (message.error) {
        const err = new Error(message.error.message || '请求失败');
        err.code = message.error.code;
        request.reject(err);
      } else {
        request.resolve(message.result);
      }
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

  function demoCollection(map, collection) {
    if (!map.has(collection)) map.set(collection, new Map());
    return map.get(collection);
  }

  return {
    hosted,
    request,
    async list(collection, options = {}) {
      const reviewState = options.reviewState;
      if (!hosted) {
        const source = reviewState === 'pending' ? demoPending : demoRecords;
        return [...demoCollection(source, collection).values()];
      }
      const records = new Map();
      let offset = 0;
      while (offset !== null) {
        const params = { collection, limit: 200, offset };
        if (reviewState) params.reviewState = reviewState;
        const page = await request('records.list', params);
        for (const record of page.records ?? []) records.set(record.recordId, record);
        offset = page.hasMore && page.nextOffset > offset ? page.nextOffset : null;
      }
      return [...records.values()];
    },
    async upsert(collection, input) {
      const payload = {
        ...input,
        recordId: input.recordId ?? newClientId('rec'),
        clientMutationId: input.clientMutationId ?? newClientId('mut'),
      };
      if (hosted) return (await request('records.upsert', { collection, ...payload })).record;
      const records = demoCollection(demoRecords, collection);
      const prev = records.get(payload.recordId);
      if (payload.expectedVersion !== undefined && prev && prev.version !== payload.expectedVersion) {
        throw new Error('版本冲突，请刷新后确认最新内容');
      }
      const record = {
        recordId: payload.recordId,
        data: payload.data,
        version: (prev?.version ?? 0) + 1,
        updatedAtMs: Date.now(),
        reviewState: 'accepted',
      };
      records.set(payload.recordId, record);
      return record;
    },
    async remove(collection, recordId, expectedVersion, clientMutationId) {
      if (hosted) {
        await request('records.delete', {
          collection,
          recordId,
          expectedVersion,
          clientMutationId: clientMutationId ?? newClientId('del'),
        });
      } else {
        demoCollection(demoRecords, collection).delete(recordId);
      }
    },
    async review(collection, recordId, decision, options = {}) {
      if (hosted) {
        return request('records.review', {
          collection,
          recordId,
          decision,
          patchData: options.patchData,
          expectedVersion: options.expectedVersion,
          clientMutationId: options.clientMutationId ?? newClientId('rev'),
        });
      }
      const pendingMap = demoCollection(demoPending, collection);
      const item = pendingMap.get(recordId);
      pendingMap.delete(recordId);
      if (item && decision === 'accept') {
        const accepted = { ...item, data: { ...item.data, ...(options.patchData ?? {}) }, reviewState: 'accepted', updatedAtMs: Date.now() };
        demoCollection(demoRecords, collection).set(recordId, accepted);
        return { record: accepted, deduplicated: false, pendingInboxCount: pendingMap.size };
      }
      return { record: item ?? null, deduplicated: false, pendingInboxCount: pendingMap.size };
    },
    async listRecipes() {
      if (!hosted) return { recipes: [], declaredOnly: [] };
      try {
        return await request('recipes.list');
      } catch {
        return { recipes: [], declaredOnly: [] };
      }
    },
    async runRecipe(recipeId, input = {}) {
      if (!hosted) throw new Error('独立预览模式暂不支持执行 AI Recipe');
      return request('recipes.run', { recipeId, input, triggerKind: 'manual' });
    },
    async listDecisions(status = 'pending') {
      if (!hosted) return { packs: [], pendingCount: 0 };
      try {
        return await request('decisions.list', { status });
      } catch {
        return { packs: [], pendingCount: 0 };
      }
    },
    async openDecisionReview(packId) {
      if (!hosted) return;
      return request('decisions.openReview', { packId });
    },
    async listFeeds() {
      if (!hosted) return { feeds: [], declaredOnly: [] };
      try {
        return await request('feeds.list');
      } catch {
        return { feeds: [], declaredOnly: [] };
      }
    },
    async syncFeed(feedId) {
      if (!hosted) throw new Error('独立预览模式暂不支持同步数据源');
      return request('feeds.syncNow', { feedId });
    },
    async getMemorySlice(slices) {
      if (!hosted) return { grantedSlices: [], slices: {} };
      try {
        return await request('context.getMemorySlice', { slices });
      } catch {
        return { grantedSlices: [], slices: {} };
      }
    },
    async storageGet(key) {
      if (hosted) {
        try {
          return await request('storage.get', { key });
        } catch {
          return undefined;
        }
      }
      if (demoStorage.has(key)) return demoStorage.get(key);
      try {
        const raw = localStorage.getItem('xopc_demo_' + key);
        return raw ? JSON.parse(raw) : undefined;
      } catch {
        return undefined;
      }
    },
    async storageSet(key, value) {
      if (hosted) {
        try {
          await request('storage.set', { key, value });
        } catch {
          // Non-fatal in preview or restricted contexts.
        }
        return;
      }
      demoStorage.set(key, value);
      try {
        localStorage.setItem('xopc_demo_' + key, JSON.stringify(value));
      } catch {
        // Ignore storage quota errors in sandboxed preview.
      }
    },
    async storageRemove(key) {
      if (hosted) {
        try {
          await request('storage.remove', { key });
        } catch {
          // Non-fatal.
        }
        return;
      }
      demoStorage.delete(key);
      try {
        localStorage.removeItem('xopc_demo_' + key);
      } catch {
        // Ignore.
      }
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
  const pendingInbox = new Map(collections.map((collection) => [collection, []]));
  let pendingDecisions = [];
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
    if (retry) retry.disabled = busy;
  }

  async function run(action, message = '保存失败', clearError = true) {
    if (busy) return;
    const focused = document.activeElement?.dataset.xopcTestId;
    busy = true;
    setControls();
    try {
      await action();
      if (clearError || errorKind === message) {
        if (error) error.hidden = true;
        errorKind = undefined;
      }
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      const isConflict = /conflict|version|版本冲突/i.test(detail);
      errorKind = message;
      if (errorMessage) {
        errorMessage.textContent = isConflict
          ? '记录已在其他设备更新，已保留你的当前输入并刷新最新内容，确认后可再次保存。'
          : message + ' · ' + detail;
      }
      if (error) error.hidden = false;
      if (isConflict) refreshQueued = true;
    } finally {
      busy = false;
      if (loading) loading.hidden = true;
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
      if (bridge.hosted) {
        const pendingLists = await Promise.all(collections.map(async (collection) => {
          try {
            return await bridge.list(collection, { reviewState: 'pending' });
          } catch {
            return [];
          }
        }));
        collections.forEach((collection, index) => {
          pendingInbox.set(collection, pendingLists[index].filter((r) => !r.deletedAtMs));
        });
        const decisionRes = await bridge.listDecisions('pending');
        pendingDecisions = Array.isArray(decisionRes?.packs) ? decisionRes.packs : [];
      }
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
    const demoEl = document.getElementById('app-demo');
    if (demoEl) demoEl.hidden = bridge.hosted;
    retry?.addEventListener('click', () => refresh(true));
    for (const collection of collections) bridge.on('records.delta.' + collection, () => refresh());
    bridge.on('connectivity.changed', (state) => { if (state?.state === 'online' && loaded) refresh(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });
    refresh(true);
  }

  return {
    bridge,
    start,
    redraw,
    refresh,
    run,
    records(collection) {
      return [...(data.get(collection)?.values() ?? [])]
        .filter((record) => !record.deletedAtMs)
        .sort((first, second) => second.updatedAtMs - first.updatedAtMs);
    },
    pending(collection) {
      return [...(pendingInbox.get(collection) ?? [])];
    },
    decisions() {
      return [...pendingDecisions];
    },
    async upsert(collection, input) {
      const record = await bridge.upsert(collection, input);
      if (!record) throw new Error('xopc 未返回已保存的记录');
      data.get(collection).set(record.recordId, record);
      redraw();
      return record;
    },
    async remove(collection, record) {
      await bridge.remove(collection, record.recordId, record.version);
      data.get(collection).delete(record.recordId);
      redraw();
    },
    async review(collection, record, decision, patchData) {
      const res = await bridge.review(collection, record.recordId, decision, {
        patchData,
        expectedVersion: record.version,
      });
      pendingInbox.set(
        collection,
        (pendingInbox.get(collection) ?? []).filter((item) => item.recordId !== record.recordId),
      );
      if (decision === 'accept' && res?.record) {
        data.get(collection).set(res.record.recordId, res.record);
      }
      redraw();
      return res;
    },
    async openDecisionReview(packId) {
      await bridge.openDecisionReview(packId);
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

function safeHttpUrl(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function copyText(text, triggerButton) {
  if (!text) return;
  const finish = () => {
    if (!triggerButton) return;
    const prev = triggerButton.textContent;
    triggerButton.textContent = '已复制';
    setTimeout(() => { triggerButton.textContent = prev; }, 1400);
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(finish, () => {});
  }
}

function renderInboxBanner(container, app, collection, titleKey = 'title') {
  if (!container) return;
  const items = app.pending(collection);
  container.replaceChildren();
  container.hidden = items.length === 0;
  if (!items.length) return;
  const head = document.createElement('div');
  head.className = 'row section-head';
  const heading = document.createElement('h2');
  heading.textContent = '待确认收件箱';
  const badge = document.createElement('span');
  badge.className = 'badge accent';
  badge.textContent = items.length + ' 条待审';
  head.append(heading, badge);
  container.append(head);

  const listEl = document.createElement('div');
  listEl.className = 'list';
  for (const record of items.slice(0, 6)) {
    const row = document.createElement('div');
    row.className = 'inbox-item';
    const top = document.createElement('div');
    top.className = 'row';
    const title = document.createElement('strong');
    title.className = 'title';
    title.textContent = String(record.data[titleKey] || record.data.name || record.recordId);
    const source = document.createElement('span');
    source.className = 'caption';
    source.textContent = record.sourceOrigin?.guestName
      ? '访客 · ' + record.sourceOrigin.guestName
      : record.sourceOrigin?.sourceKind || '自动捕获';
    top.append(title, source);

    const actions = document.createElement('div');
    actions.className = 'seg';
    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'seg-btn primary';
    acceptBtn.dataset.write = '';
    acceptBtn.dataset.xopcTestId = 'inbox-accept-' + record.recordId;
    acceptBtn.textContent = '接纳';
    acceptBtn.addEventListener('click', () => app.run(() => app.review(collection, record, 'accept'), '确认失败'));

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'seg-btn';
    dismissBtn.dataset.write = '';
    dismissBtn.dataset.xopcTestId = 'inbox-dismiss-' + record.recordId;
    dismissBtn.textContent = '忽略';
    dismissBtn.addEventListener('click', () => app.run(() => app.review(collection, record, 'dismiss'), '忽略失败'));

    actions.append(acceptBtn, dismissBtn);
    row.append(top);
    if (record.sourceOrigin?.excerpt) {
      const excerpt = document.createElement('p');
      excerpt.className = 'caption';
      excerpt.textContent = record.sourceOrigin.excerpt;
      row.append(excerpt);
    }
    row.append(actions);
    listEl.append(row);
  }
  container.append(listEl);
}

function renderDecisionsBanner(container, app) {
  if (!container) return;
  const packs = app.decisions();
  container.replaceChildren();
  container.hidden = packs.length === 0;
  if (!packs.length) return;
  const head = document.createElement('div');
  head.className = 'row section-head';
  const title = document.createElement('h2');
  title.textContent = '待审批行动提案';
  const badge = document.createElement('span');
  badge.className = 'badge warning';
  badge.textContent = packs.length + ' 项待确认';
  head.append(title, badge);
  container.append(head);

  const listEl = document.createElement('div');
  listEl.className = 'list';
  for (const pack of packs.slice(0, 4)) {
    const row = document.createElement('div');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const name = document.createElement('strong');
    name.className = 'title';
    name.textContent = pack.title;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn primary';
    btn.textContent = '去宿主审批';
    btn.addEventListener('click', () => app.run(() => app.openDecisionReview(pack.id), '打开审批失败'));
    top.append(name, btn);
    row.append(top);
    if (pack.summary) {
      const summary = document.createElement('p');
      summary.className = 'caption';
      summary.textContent = pack.summary;
      row.append(summary);
    }
    listEl.append(row);
  }
  container.append(listEl);
}

function bindFields(button, fields, submit) {
  function save() {
    if (button.disabled) return;
    for (const field of fields) {
      if (field.required && (field.type === 'text' || field.type === 'url')) field.value = field.value.trim();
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

const currencyFormatters = new Map();
function money(amountInCents, code = 'CNY') {
  const key = code || 'CNY';
  if (!currencyFormatters.has(key)) {
    try {
      currencyFormatters.set(key, new Intl.NumberFormat('zh-CN', { style: 'currency', currency: key }));
    } catch {
      currencyFormatters.set(key, new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }));
    }
  }
  return currencyFormatters.get(key).format(amountInCents / 100);
}
function cents(amount) {
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0;
}
