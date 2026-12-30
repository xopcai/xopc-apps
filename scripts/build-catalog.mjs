import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { apps } from '../src/apps.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const check = process.argv.includes('--check');
const read = file => readFileSync(join(root, file), 'utf8');
const categories = JSON.parse(read('categories.json'));
const source = read('src/record-app.js');
const styles = read('src/styles.css');
const insights = read('src/record-insights.js');
const timer = read('src/session-timer.js');
const iconLicense = read('src/lucide-license.txt').trim();
const bridge = read('src/bridge.js');
const json = value => JSON.stringify(value, null, 2) + '\n';
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function emit(path, content) {
  const target = join(root, path);
  if (check) {
    assert.equal(readFileSync(target, 'utf8'), content, 'Regenerate ' + path);
    return;
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function fieldMarkup(field) {
  const id = 'field-' + field.key;
  const flags = 'id="' + id + '" data-xopc-test-id="' + id + '"' + (field.required ? ' required' : '')
    + (field.placeholder ? ' placeholder="' + escape(field.placeholder) + '"' : '');
  let control;
  if (field.multiline) {
    control = '<textarea ' + flags + ' rows="' + (field.rows ?? 2) + '" maxlength="' + (field.maxlength ?? 2000) + '"></textarea>';
  } else if (field.type === 'enum') {
    control = '<select ' + flags + '>' + field.values.map(value => '<option>' + escape(value) + '</option>').join('') + '</select>';
  } else if (field.type === 'number') {
    control = '<input ' + flags + ' type="number" inputmode="decimal" min="' + (field.min ?? 0)
      + '" max="' + (field.max ?? 99999999) + '" step="' + (field.step ?? 1) + '" />';
  } else if (field.type === 'date') {
    control = '<input ' + flags + ' type="date" max="9999-12-31" />';
  } else if (field.input === 'time') {
    control = '<input ' + flags + ' type="time" />';
  } else if (field.input === 'url') {
    control = '<input ' + flags + ' type="url" maxlength="2000" />';
  } else {
    control = '<input ' + flags + ' type="text" maxlength="' + (field.maxlength ?? 200) + '" />';
  }
  return '        <label class="field' + (field.key === 'title' || field.multiline || field.wide ? ' wide' : '') + '"><span>'
    + escape(field.label) + '</span>' + control + '</label>';
}

function timerMarkup(spec) {
  if (!spec) return '';
  const breath = spec.breathing
    ? '\n      <div id="timer-breath-ring" class="breath-ring" aria-hidden="true" hidden>吸气</div>'
    : '';
  const presets = Array.isArray(spec.presets) && spec.presets.length
    ? '\n      <div id="timer-presets" class="seg" role="group" aria-label="快捷时长"></div>'
    : '';
  return `    <section class="card form-stack" aria-label="${escape(spec.title)}">
      <div class="row">
        <p id="timer-display" class="timer-display" aria-label="剩余时间">00:00</p>
        <p id="timer-status" class="muted" role="status"></p>
      </div>${breath}${presets}
      <div class="input-row">
        <label class="field wide">
          <span>本次主题</span>
          <input id="timer-label" type="text" maxlength="160" />
        </label>
        <label class="field narrow">
          <span>分钟</span>
          <input id="timer-length" type="number" inputmode="numeric" step="1" min="1" max="180" value="${spec.minutes}" required />
        </label>
      </div>
      <div class="form-actions">
        <button id="timer-reset" data-xopc-test-id="timer-reset" class="seg-btn" type="button" data-write disabled hidden>重置</button>
        <button id="timer-start" data-xopc-test-id="timer-start" class="btn" type="button" data-write disabled>开始</button>
        <button id="timer-pause" data-xopc-test-id="timer-pause" class="btn" type="button" data-write disabled hidden>暂停</button>
        <button id="timer-save" data-xopc-test-id="timer-save" class="btn" type="button" data-write disabled hidden>保存本次记录</button>
      </div>
    </section>`;
}

function renderIndex(definition) {
  const [title] = definition.names;
  const search = definition.search
    ? '<label class="field record-search"><span>搜索记录</span><input id="record-search" type="search" placeholder="输入关键词搜索…" /></label>'
    : '';
  const filters = [['all', '全部']];
  if (definition.flashcards) filters.push(['review', '今日待复习']);
  if (definition.status) filters.push(['open', '进行中'], ['done', '已完成']);
  if (definition.due) filters.splice(2, 0, ['due', '即将到期']);
  const buttons = filters.length > 1 ? '<div class="seg" role="group" aria-label="筛选">'
    + filters.map(([key, label]) => '<button type="button" class="seg-btn" data-filter="' + key + '" aria-pressed="' + (key === 'all') + '">' + label + '</button>').join('')
    + '</div>' : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escape(title)}</title>
  <link rel="stylesheet" href="./styles.css" />
  <script defer src="./bridge.js"></script>
  <script defer src="./app.js"></script>
</head>
<body>
  <main class="page">
    <header class="hero">
      <h1>${escape(title)}</h1>
      <p id="record-summary" class="muted summary" aria-live="polite"></p>
      <ul id="summary-groups" class="record-summary-groups" hidden></ul>
    </header>
    <p id="app-demo" class="caption" hidden>独立预览 · 记录仅在本页保留</p>
    <section id="app-error" class="card status error" hidden>
      <p id="app-error-message" role="alert"></p>
      <button id="app-retry" type="button" class="seg-btn">重新读取</button>
    </section>
    <section id="app-inbox" class="card inbox-card" hidden></section>
    <div id="app-loading" class="skeleton" role="status" aria-label="正在读取记录"></div>
${timerMarkup(definition.timer)}
    <section class="card form-stack" aria-labelledby="form-heading">
      <h2 id="form-heading">${escape(definition.action)}</h2>
      <div class="record-fields">
${definition.fields.map(fieldMarkup).join('\n')}
      </div>
      <div class="form-actions">
        <button id="cancel-edit" type="button" class="seg-btn" data-write disabled hidden>取消编辑</button>
        <button id="save-record" data-xopc-test-id="save-record" type="button" class="btn" data-write disabled>${escape(definition.action)}</button>
      </div>
    </section>
    <section class="card" aria-label="记录">
      <div class="row section-head"><h2>记录</h2>${buttons}</div>
      <div id="list-extras" class="seg section-head" hidden></div>
${search}
      <div id="record-list" class="list"></div>
    </section>
  </main>
</body>
</html>
`;
}

const generated = new Set();
for (const definition of apps) {
  assert.match(definition.id, /^[a-z][a-z0-9-]+$/);
  assert(!generated.has(definition.id), 'Duplicate app ' + definition.id);
  generated.add(definition.id);
  for (const category of definition.categories) assert(Object.hasOwn(categories, category), 'Unknown category ' + category);

  const [title, englishTitle] = definition.names;
  const [description, englishDescription] = definition.description;
  const dir = 'apps/' + definition.id;
  const dataFields = definition.fields.map(({ key, label, type, required, values }) => ({
    key, label, type, ...(required ? { required } : {}), ...(values ? { values } : {}),
  }));
  if (definition.status) {
    const values = definition.status.values;
    dataFields.push({ key: 'status', label: definition.status.label, type: 'enum', values, default: values[0] });
  }
  if (definition.repeat) {
    dataFields.push({ key: 'lastCompletedDate', label: '上次完成日期', type: 'date' });
    dataFields.push({ key: 'completedCount', label: '累计完成次数', type: 'number' });
  }
  if (definition.flashcards) {
    dataFields.push({ key: 'srsStep', label: '复习阶段', type: 'number' });
    dataFields.push({ key: 'nextReview', label: '下次复习日期', type: 'date' });
  }

  const business = ['followups', 'time_entries', 'deliverables', 'payments'].includes(definition.collection);
  if (business) dataFields.push({ key: 'sourceRef', label: '来源记录', type: 'string' });
  if (definition.collection === 'payments') dataFields.push({ key: 'ledger', label: '收款与联系记录', type: 'string' });
  const uiManifest = {
    main: 'ui/index.html',
    permissions: definition.permissions ?? ['theme', 'storage'],
    ...(definition.recommendedMobilePin ? { recommendedMobilePin: true } : {}),
    collections: [{ name: definition.collection, title, fields: dataFields }],
    ...(definition.memorySlices?.length ? { memorySlices: definition.memorySlices } : {}),
    ...(definition.surfacing?.length ? { surfacing: definition.surfacing } : {}),
    ...(definition.widget ? { widget: definition.widget } : {}),
  };

  emit(dir + '/xopc.extension.json', json({
    id: definition.id,
    name: title,
    version: definition.version ?? (business ? '2.2.0' : '2.1.0'),
    kind: 'utility',
    description,
    branding: { icon: 'assets/icon.png' },
    categories: definition.categories,
    tags: definition.tags ?? definition.categories,
    localizations: {
      'zh-CN': { displayName: title, description },
      en: { displayName: englishTitle, description: englishDescription },
    },
    ui: uiManifest,
    engines: { xopc: '>=0.0.570 <1.0.0' },
  }));

  const fixture = { ...(definition.sample ? { title: definition.sample } : {}), ...definition.fixture };
  for (const field of definition.fields) {
    assert(!field.required || field.today || Object.hasOwn(fixture, field.key), 'Missing acceptance value for ' + definition.id + '/' + field.key);
  }
  const expectedVisible = definition.expectVisible ?? fixture.title ?? Object.values(fixture)[0];
  emit(dir + '/.xopc/acceptance.json', json({
    schemaVersion: 1,
    scenarios: [{
      id: 'save-record',
      name: 'Save a ' + englishTitle + ' record',
      steps: [
        ...Object.entries(fixture).map(([key, value]) => ({ action: 'fill', target: 'field-' + key, value })),
        { action: 'click', target: 'save-record' },
        ...(expectedVisible ? [{ assert: 'text_visible', text: String(expectedVisible) }] : []),
        ...(definition.result ? [{ assert: 'text_visible', text: definition.result }] : []),
        ...(definition.fields[0]?.key === 'title' ? [{ assert: 'value_equals', target: 'field-title', value: '' }] : []),
      ],
    }, ...(definition.timer ? [{
      id: 'pause-timer',
      name: 'Start and pause the countdown',
      steps: [
        { action: 'click', target: 'timer-start' },
        { assert: 'text_visible', text: '计时中' },
        { action: 'click', target: 'timer-pause' },
        { assert: 'text_visible', text: '已暂停' },
        { action: 'click', target: 'timer-start' },
        { assert: 'text_visible', text: '计时中' },
        { action: 'click', target: 'timer-reset' },
      ],
    }] : [])],
  }));
  emit(dir + '/README.md', '# ' + title + ' / ' + englishTitle + '\n\n' + description + '\n\n' + englishDescription
    + '\n\n## Icon attribution\n\nGlyph adapted from [Lucide](https://lucide.dev/).\n\n```text\n'
    + iconLicense + '\n```\n');
  emit(dir + '/ui/index.html', renderIndex(definition));
  emit(dir + '/ui/styles.css', styles);
  emit(dir + '/ui/bridge.js', bridge);
  const {
    collection, fields, action, empty, status, dateSort, timeSort, newestFirst, due, dueWindowDays,
    group, summary, insight, flashcards, repeat, lastDoneField, search, timer: timerSpec,
    quickDelta, clearDone, resetAllStatus, uniqueBy, autoTitleFrom, autoSleepHours,
  } = definition;
  const config = {
    business: business || undefined,
    collection, fields, action, empty, status, dateSort, timeSort, newestFirst, due, dueWindowDays,
    group, summary, insight, flashcards, repeat, lastDoneField, search, timer: timerSpec,
    quickDelta, clearDone, resetAllStatus, uniqueBy, autoTitleFrom, autoSleepHours,
  };
  const needsInsights = Boolean(definition.insight || definition.flashcards || definition.autoSleepHours);
  const extras = (needsInsights ? insights + '\n' : '') + (definition.timer ? timer + '\n' : '');
  emit(dir + '/ui/app.js', 'const definition = ' + json(config).trimEnd() + ';\n\n' + extras + (business ? read('src/business.js') + '\n' : '') + source);
}

const STANDALONE_APPS = [
  'habit-streak',
  'hydration-fitness',
  'meeting-notes',
  'morning-brief',
  'reading-list',
  'subscription-tracker',
  'travel-budget',
];
for (const slug of STANDALONE_APPS) {
  emit('apps/' + slug + '/ui/styles.css', styles);
  emit('apps/' + slug + '/ui/bridge.js', bridge + (['meeting-notes', 'morning-brief'].includes(slug) ? read('src/tasks.js') : ''));
}

const iconHashes = new Set();
for (const entry of readdirSync(join(root, 'apps'), { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
  const dir = join('apps', entry.name);
  const manifest = JSON.parse(read(join(dir, 'xopc.extension.json')));
  assert.equal(manifest.branding?.icon, 'assets/icon.png', entry.name + ' needs an icon');
  const bytes = readFileSync(join(root, dir, manifest.branding.icon));
  assert(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), entry.name + ' needs a PNG');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert(width === height && width >= 96 && bytes.length <= 128 * 1024, entry.name + ' has an invalid icon size');
  const sha = createHash('sha256').update(bytes).digest('hex');
  assert(!iconHashes.has(sha), entry.name + ' reuses another app icon');
  iconHashes.add(sha);
}
console.log(generated.size + ' catalog apps ' + (check ? 'verified' : 'generated') + '; ' + iconHashes.size + ' distinct PNG icons');
