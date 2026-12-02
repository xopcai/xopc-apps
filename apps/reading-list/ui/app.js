const app = createRecordApp(['articles'], render);
const labels = new Map([['todo', '待读'], ['reading', '在读'], ['done', '已读']]);
const nextStatus = { todo: 'reading', reading: 'done', done: 'todo' };
const list = document.getElementById('list');
const titleInput = document.getElementById('title-input');
const urlInput = document.getElementById('url-input');
const tagInput = document.getElementById('tag-input');
const noteInput = document.getElementById('note-input');
let filter = 'all';

function statusOf(record) {
  return labels.has(record.data.status) ? record.data.status : 'todo';
}

function render() {
  const articles = app.records('articles');
  const done = articles.filter((record) => statusOf(record) === 'done').length;
  document.getElementById('stats').textContent = '共 ' + articles.length + ' 篇 · 已读 ' + done + ' 篇';
  const visible = articles.filter((record) => filter === 'all' || statusOf(record) === filter);
  list.replaceChildren();
  if (!visible.length) showEmpty(list, articles.length ? '当前筛选下没有条目。' : '添加想读的文章或书籍。');
  for (const record of visible) {
    const { title, url, tag, note } = record.data;
    const status = statusOf(record);
    const row = document.createElement('div');
    row.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const name = document.createElement('span');
    name.className = 'title';
    name.textContent = title;

    const actions = document.createElement('div');
    actions.className = 'seg';
    const cycle = document.createElement('button');
    cycle.type = 'button';
    cycle.className = 'seg-btn';
    cycle.dataset.write = '';
    cycle.dataset.xopcTestId = 'article-status-' + record.recordId;
    cycle.textContent = labels.get(status);
    const next = nextStatus[status];
    cycle.setAttribute('aria-label', title + ' · ' + labels.get(status) + '，切换为' + labels.get(next));
    cycle.addEventListener('click', () => app.run(() => app.upsert('articles', {
      recordId: record.recordId,
      expectedVersion: record.version,
      data: { ...record.data, status: next },
    })));
    actions.append(cycle, removeButton('article-delete-' + record.recordId, '删除 ' + title,
      () => app.run(() => app.remove('articles', record))));
    top.append(name, actions);
    row.append(top);
    for (const [value, className] of [[tag && '#' + tag, 'caption'], [note, 'muted note'], [url, 'caption source']]) {
      if (!value) continue;
      const detail = document.createElement('p');
      detail.className = className;
      detail.textContent = value;
      row.append(detail);
    }
    list.append(row);
  }
}

bindFields(document.getElementById('add-article-btn'), [titleInput, urlInput, tagInput, noteInput], () => app.run(async () => {
  const title = titleInput.value;
  const url = urlInput.value.trim();
  if (url && !/^https?:\/\//i.test(url)) throw new Error('请填写 http 或 https 链接');
  const tag = tagInput.value.trim();
  const note = noteInput.value.trim();
  const clear = captureFields([titleInput, urlInput, tagInput, noteInput]);
  await app.upsert('articles', { data: {
    title,
    status: 'todo',
    ...(url ? { url } : {}),
    ...(tag ? { tag } : {}),
    ...(note ? { note } : {}),
  } });
  clear();
}));
bindSegments('[data-filter]', (button) => {
  filter = button.dataset.filter;
  app.redraw();
});
app.start();
