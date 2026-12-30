const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function open(t, id) {
  const read = file => fs.readFileSync('apps/' + id + '/ui/' + file, 'utf8');
  const w = new JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://example.org' }).window;
  t.after(() => w.close());
  w.matchMedia = () => ({ addEventListener() {} });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.eval(read('bridge.js') + '\n' + read('app.js') + '\nwindow.testApp=app;');
  await tick();
  const find = selector => w.document.querySelector(selector);
  const fill = (id, value) => {
    const el = find('#' + id);
    el.value = value;
    el.dispatchEvent(new w.Event('input'));
  };
  const click = async selector => { find(selector).click(); await tick(); };
  return { w, app: w.testApp, find, fill, click };
}

test('partial collection stays outstanding after reminder and settles only on payment', async t => {
  const { app, find, click } = await open(t, 'invoice-tracker');
  await app.upsert('payments', { data: { title: '原型', amount: 1500, paidAmount: 500, status: '已到账' } });
  assert.match(find('#record-summary').textContent, /1,000.00/);
  await click('[data-xopc-test-id^="remind-"]');
  assert.match(find('#record-summary').textContent, /1,000.00/);
  await click('[data-xopc-test-id^="collect-"]');
  assert.equal(app.records('payments')[0].data.paidAmount, 1500);
  assert.match(find('#record-summary').textContent, /¥0.00/);
});

test('all trips groups by currency even for the same symbol', async t => {
  const { app, find, w } = await open(t, 'travel-budget');
  for (const currency of ['CNY', 'USD', 'JPY']) {
    const trip = await app.upsert('trips', { data: { name: currency, currency } });
    await app.upsert('expenses', { data: { title: '交通', amount: 100, tripId: trip.recordId } });
  }
  [...w.document.querySelectorAll('button')].find(b => b.textContent === '全部旅程').click();
  for (const code of ['CNY', 'USD', 'JPY']) assert.ok(find('#total-spend').textContent.includes(code));
  assert.doesNotMatch(find('#total-spend').textContent, /300/);
});

test('meeting retry after a lost acknowledgement preserves intentional duplicate titles', async t => {
  const { app, fill, click } = await open(t, 'meeting-notes');
  const write = app.upsert;
  let calls = 0;
  app.upsert = async (...args) => {
    const result = await write(...args);
    if (++calls === 2) throw Error('offline');
    return result;
  };
  fill('meeting-title', '评审');
  fill('meeting-decisions', '通过');
  fill('meeting-actions-bulk', '确认 @甲\n确认 @乙');
  await click('#save-meeting-btn');
  await click('#save-meeting-btn');
  assert.equal(app.records('meetings').length, 1);
  assert.equal(app.records('action_items').length, 2);
  assert.ok(app.records('action_items').every(r => r.version === 1));
});

test('handoffs submit a source reference, survive redraws and require acceptance before invoicing', async t => {
  const { app, find, click, w } = await open(t, 'client-followups');
  const requests = [];
  app.bridge.hosted = true;
  app.bridge.request = async (method, params) => requests.push({ method, params });
  const row = await app.upsert('followups', { data: { title: '原型', client: '甲方', project: '首页' } });
  const work = key => find('[data-xopc-test-id^="work-' + key + '-"]');
  work('minutes').value = '90';
  work('minutes').dispatchEvent(new w.Event('input'));
  app.redraw();
  assert.equal(work('minutes').value, '90');
  work('rate').value = '100';
  await click('[data-xopc-test-id^="handoff-time_entries"]');
  const [{ method, params }] = requests;
  assert.equal(method, 'business.handoff');
  assert.equal(params.recordId, row.recordId);
  assert.equal(params.version, row.version);
  assert.equal(params.work.minutes, 90);
  assert.equal(params.work.rate, 100);
  assert.equal(params.client, undefined);
  assert.equal(find('#transfer-input'), null);
  const review = await open(t, 'delivery-review');
  await review.app.upsert('deliverables', { data: { title: '原型', amount: 150, status: '准备中' } });
  for (const status of ['待验收', '待修改', '待验收', '已验收']) {
    assert.equal(review.find('[data-xopc-test-id^="handoff-payments"]'), null);
    await review.click('[data-xopc-test-id$="-' + status + '"]');
  }
  assert.ok(review.find('[data-xopc-test-id^="handoff-payments"]'));
});

test('confirmed meeting task appears in brief, focus is a reference, completion flows back', async t => {
  const meeting = await open(t, 'meeting-notes');
  const brief = await open(t, 'morning-brief');
  let task;
  const storage = new Map();
  let revoked = false;
  for (const page of [meeting, brief]) {
    page.app.bridge.hosted = true;
    page.app.bridge.request = async (method, params) => {
      if (method === 'storage.get') return storage.get(params.key);
      if (method === 'storage.set') return storage.set(params.key, params.value);
      if (method === 'capability.describe') return { majorVersion: 1, descriptorDigest: 'a'.repeat(64) };
      if (revoked) throw Error('revoked');
      const { id, call } = params;
      let data;
      if (id === 'xopc.projects.list') data = { items: [{ id: 'p', name: '首页' }], total: 1 };
      if (id === 'xopc.tasks.create') {
        assert.ok(call.idempotencyKey);
        assert.equal(call.input.projectId, 'p');
        assert.equal(call.input.activation.mode, 'capture');
        task = { ...call.input, id: 'task1', status: 'queued' };
        data = { model: { task } };
      }
      if (id === 'xopc.tasks.list') data = { items: [{ task }], total: 1 };
      if (id === 'xopc.tasks.get') data = { task };
      return { status: 'succeeded', data };
    };
  }
  const press = async (page, label) => {
    const button = [...page.w.document.querySelectorAll('button')].find(b => b.textContent === label);
    assert.ok(button, label);
    button.click();
    await tick();
  };
  await meeting.app.upsert('action_items', { data: { title: '交原型', meetingTitle: '周会', dueDate: '2025-01-01', status: '待跟进' } });
  await press(meeting, '转为我的任务');
  meeting.find('[aria-label="任务项目"]').value = 'p';
  meeting.app.redraw();
  assert.equal(meeting.find('[aria-label="任务项目"]').value, 'p');
  assert.equal(task, undefined);
  await press(meeting, '确认创建任务');
  assert.equal(meeting.app.records('action_items')[0].data.taskId, 'task1');
  await brief.app.bridge.onRefresh();
  assert.match(brief.find('#task-panel').textContent, /来源会议：周会/);
  await press(brief, '选为今日重点');
  assert.equal(storage.get('taskFocus').ids[0], task.id);
  assert.equal(brief.app.records('priorities').length, 0);
  revoked = true;
  await brief.app.bridge.onRefresh();
  assert.doesNotMatch(brief.find('#task-panel').textContent, /交原型/);
  revoked = false;
  task.status = 'completed';
  await brief.app.bridge.onRefresh();
  await meeting.app.bridge.onRefresh();
  assert.doesNotMatch(brief.find('#task-panel').textContent, /交原型/);
  assert.match(meeting.find('#summary').textContent, /0 项待跟进/);
});

for (const id of fs.readdirSync('apps').filter(name => !name.startsWith('.'))) {
  test('packaged UI scenarios · ' + id, async t => {
    const { find, w } = await open(t, id);
    for (const scenario of require('../apps/' + id + '/.xopc/acceptance.json').scenarios) {
      for (const step of scenario.steps) {
        const el = step.target && find('[data-xopc-test-id="' + step.target + '"]');
        if (step.action === 'fill') {
          el.value = step.value;
          el.dispatchEvent(new w.Event('input', { bubbles: true }));
          el.dispatchEvent(new w.Event('change', { bubbles: true }));
        } else if (step.action === 'click') {
          assert.equal(el.disabled, false, step.target);
          el.click();
          await tick();
        } else if (step.assert === 'value_equals') assert.equal(el.value, step.value);
        else if (step.assert === 'text_visible') {
          const copy = w.document.body.cloneNode(true);
          copy.querySelectorAll('[hidden],script,style').forEach(node => node.remove());
          assert.ok(copy.textContent.includes(step.text), step.text);
        } else assert.fail(JSON.stringify(step));
      }
    }
  });
}

test('reopening a meeting resumes the unsaved action without rewriting the first', async t => {
  const storage = new Map();
  const records = { meetings: new Map(), action_items: new Map() };
  let failed = false;
  async function reconnect() {
    const page = await open(t, 'meeting-notes');
    const { bridge } = page.app;
    bridge.hosted = true;
    bridge.request = async (method, params) => {
      if (method === 'storage.get') return storage.get(params.key);
      if (method === 'storage.set') return storage.set(params.key, JSON.parse(JSON.stringify(params.value)));
      throw Error(method);
    };
    bridge.list = async (key, options) => options?.reviewState ? [] : [...records[key].values()];
    bridge.upsert = async (key, input) => {
      if (!failed && input.data.owner === '乙') {
        failed = true;
        throw Error('connection lost');
      }
      assert.ok(!records[key].has(input.recordId));
      const record = { ...input, version: 1, updatedAtMs: Date.now() };
      records[key].set(record.recordId, record);
      return record;
    };
    page.app.refresh();
    await tick();
    return page;
  }
  const first = await reconnect();
  first.fill('meeting-title', '周会');
  first.fill('meeting-decisions', '发版');
  first.fill('meeting-actions-bulk', '确认 @甲\n跟进 @乙');
  await first.click('#save-meeting-btn');
  assert.equal(records.action_items.size, 1);
  const second = await reconnect();
  await second.click('#batch-recovery button');
  assert.equal(records.meetings.size, 1);
  assert.equal(records.action_items.size, 2);
  assert.equal(storage.get('meetingBatch'), false);
});
