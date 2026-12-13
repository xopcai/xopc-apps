const app = createRecordApp(['articles'], render);
const LABELS = { todo: '待读', reading: '在读', done: '已读' };
const list = document.getElementById('list');
const titleInput = document.getElementById('title-input');
const urlInput = document.getElementById('url-input');
const tagInput = document.getElementById('tag-input');
const noteInput = document.getElementById('note-input');
const searchInput = document.getElementById('search-input');
const addBtn = document.getElementById('add-article-btn');
const cancelEditBtn = document.getElementById('cancel-article-edit');
const formHeading = document.getElementById('article-form-heading');
const inboxBox = document.getElementById('app-inbox');
const decisionsBox = document.getElementById('app-decisions');
const recipeBar = document.getElementById('recipe-bar');

let filter = 'all';
let editing = null;

function statusOf(record) {
  return Object.hasOwn(LABELS, record.data.status) ? record.data.status : 'todo';
}

function renderRecipes() {
  recipeBar.replaceChildren();
  recipeBar.hidden = !app.bridge.hosted;
  if (!app.bridge.hosted) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'seg-btn';
  btn.dataset.write = '';
  btn.textContent = '✦ AI 汇总已读摘录';
  btn.addEventListener('click', () => app.run(async () => {
    await app.bridge.runRecipe('archive_reading_digest', {});
    app.refresh();
  }, '生成摘录汇总失败'));
  recipeBar.append(btn);
}

function render() {
  renderInboxBanner(inboxBox, app, 'articles', 'title');
  renderDecisionsBanner(decisionsBox, app);
  renderRecipes();

  const articles = app.records('articles');
  const readingCount = articles.filter((r) => statusOf(r) === 'reading').length;
  const doneCount = articles.filter((r) => statusOf(r) === 'done').length;
  document.getElementById('stats').textContent =
    '共 ' + articles.length + ' 篇 · 在读 ' + readingCount + ' 篇 · 已读 ' + doneCount + ' 篇';

  const q = searchInput.value.trim().toLowerCase();
  const visible = articles.filter((record) => {
    if (filter !== 'all' && statusOf(record) !== filter) return false;
    if (q) {
      const hay = [record.data.title, record.data.tag, record.data.note, record.data.url].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.replaceChildren();
  if (!visible.length) showEmpty(list, articles.length ? '当前筛选下没有条目。' : '添加想读的文章或使用浏览器扩展一键剪藏。');

  for (const record of visible) {
    const { title, url, tag, note } = record.data;
    const status = statusOf(record);
    const row = document.createElement('article');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const safe = safeHttpUrl(url);
    if (safe) {
      const anchor = document.createElement('a');
      anchor.href = safe;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.className = 'title link-out';
      anchor.textContent = title + ' ↗';
      top.append(anchor);
    } else {
      const name = document.createElement('span');
      name.className = 'title';
      name.textContent = title;
      top.append(name);
    }

    const topCtrls = document.createElement('div');
    topCtrls.className = 'seg';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'seg-btn';
    editBtn.dataset.write = '';
    editBtn.textContent = '编辑';
    editBtn.addEventListener('click', () => {
      editing = record;
      titleInput.value = title || '';
      urlInput.value = url || '';
      tagInput.value = tag || '';
      noteInput.value = note || '';
      formHeading.textContent = '编辑条目与摘录';
      addBtn.textContent = '保存修改';
      cancelEditBtn.hidden = false;
      titleInput.focus();
    });
    topCtrls.append(editBtn, removeButton('article-delete-' + record.recordId, '删除 ' + title,
      () => app.run(() => app.remove('articles', record))));
    top.append(topCtrls);
    row.append(top);

    if (tag) {
      const tagEl = document.createElement('p');
      tagEl.className = 'caption';
      tagEl.textContent = '#' + tag;
      row.append(tagEl);
    }
    if (note) {
      const noteEl = document.createElement('p');
      noteEl.className = 'muted note';
      noteEl.textContent = note;
      row.append(noteEl);
    }
    if (safe) {
      const urlLink = document.createElement('a');
      urlLink.href = safe;
      urlLink.target = '_blank';
      urlLink.rel = 'noopener noreferrer';
      urlLink.className = 'caption link-out';
      urlLink.textContent = safe;
      row.append(urlLink);
    }

    const footer = document.createElement('div');
    footer.className = 'row record-footer';
    const badge = document.createElement('span');
    badge.className = 'badge' + (status === 'done' ? ' success' : status === 'reading' ? ' accent' : '');
    badge.textContent = LABELS[status];

    const stateBtns = document.createElement('div');
    stateBtns.className = 'seg';
    for (const [nextStatus, label] of Object.entries(LABELS)) {
      if (nextStatus === status) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn' + (nextStatus === 'done' ? ' success' : '');
      btn.dataset.write = '';
      btn.dataset.xopcTestId = 'article-status-' + record.recordId + '-' + nextStatus;
      btn.textContent = '标为' + label;
      btn.addEventListener('click', () => app.run(() => app.upsert('articles', {
        recordId: record.recordId,
        expectedVersion: record.version,
        data: { ...record.data, status: nextStatus },
      })));
      stateBtns.append(btn);
    }
    footer.append(badge, stateBtns);
    row.append(footer);
    list.append(row);
  }
}

function resetForm() {
  editing = null;
  titleInput.value = '';
  urlInput.value = '';
  tagInput.value = '';
  noteInput.value = '';
  formHeading.textContent = '收藏文章或书籍';
  addBtn.textContent = '加入清单';
  cancelEditBtn.hidden = true;
}

bindFields(addBtn, [titleInput, urlInput, tagInput, noteInput], () => app.run(async () => {
  const url = urlInput.value.trim();
  const safe = url ? safeHttpUrl(url) : null;
  if (url && !safe) throw new Error('请填写 http 或 https 链接');
  const payload = {
    title: titleInput.value.trim(),
    status: editing ? statusOf(editing) : 'todo',
    ...(safe ? { url: safe } : {}),
    ...(tagInput.value.trim() ? { tag: tagInput.value.trim() } : {}),
    ...(noteInput.value.trim() ? { note: noteInput.value.trim() } : {}),
  };
  await app.upsert('articles', editing
    ? { recordId: editing.recordId, expectedVersion: editing.version, data: payload }
    : { data: payload });
  resetForm();
}));
cancelEditBtn.addEventListener('click', resetForm);
bindSegments('[data-filter]', (button) => { filter = button.dataset.filter; app.redraw(); });
searchInput.addEventListener('input', app.redraw);
app.start();
