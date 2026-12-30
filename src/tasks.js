
// Descriptors are fixed for the installed release. The host rechecks grants on every call.
const descriptions = new Map();
async function capability(id, input, idempotencyKey) {
  if (!descriptions.has(id)) descriptions.set(id, await app.bridge.request('capability.describe', { id }));
  const { majorVersion, descriptorDigest } = descriptions.get(id);
  const result = await app.bridge.request('capability.call', {
    id, call: { majorVersion, descriptorDigest, input, ...(idempotencyKey ? { idempotencyKey } : {}) },
  });
  if (result?.status !== 'succeeded' || result.data?.ok === false) throw Error('请核对任务权限后重试');
  return result.data;
}

async function listAuthorized(id) {
  const items = [];
  do {
    const page = await capability(id, { limit: 100, offset: items.length });
    items.push(...page.items);
    if (!page.items.length || items.length >= page.total) return items;
  } while (true);
}

function taskButton(label, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'seg-btn';
  button.textContent = label;
  button.dataset.write = '';
  button.addEventListener('click', () => app.run(handler, '任务操作失败'));
  return button;
}

function openTask(id) {
  return app.bridge.request('ui.navigate', { path: '/tasks?task=' + encodeURIComponent(id) });
}

function taskToolbar(label, refresh) {
  const panel = document.getElementById('task-panel');
  panel.hidden = false;
  const header = document.createElement('div');
  header.className = 'row';
  const title = document.createElement('strong');
  title.textContent = label;
  header.append(title, taskButton('刷新任务', refresh),
    taskButton('授权范围', () => app.bridge.request('ui.reviewPermissions', {})));
  panel.replaceChildren(header);
  return panel;
}

async function workflowValue(key, value) {
  if (!app.bridge.hosted) return value === undefined ? app.bridge.storageGet(key) : app.bridge.storageSet(key, value);
  return value === undefined ? app.bridge.request('storage.get', { key }) : app.bridge.request('storage.set', { key, value });
}
