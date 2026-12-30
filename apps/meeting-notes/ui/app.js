const app = createRecordApp(['meetings', 'action_items'], render);

const meetingForm = document.getElementById('meeting-form');
const actionForm = document.getElementById('action-form');
const meetingTitle = document.getElementById('meeting-title');
const meetingDate = document.getElementById('meeting-date');
const meetingParticipants = document.getElementById('meeting-participants');
const meetingDecisions = document.getElementById('meeting-decisions');
const meetingActionsBulk = document.getElementById('meeting-actions-bulk');
const saveMeetingBtn = document.getElementById('save-meeting-btn');
const cancelMeetingEdit = document.getElementById('cancel-meeting-edit');
const meetingFormHeading = document.getElementById('meeting-form-heading');

const actionTitle = document.getElementById('action-title');
const actionMeeting = document.getElementById('action-meeting');
const actionOwner = document.getElementById('action-owner');
const actionDue = document.getElementById('action-due');
const actionStatus = document.getElementById('action-status');
const saveActionBtn = document.getElementById('save-action-btn');
const cancelActionEdit = document.getElementById('cancel-action-edit');

const searchInput = document.getElementById('search-input');
const actionList = document.getElementById('action-list');
const meetingList = document.getElementById('meeting-list');
const clearMeetingFilterBtn = document.getElementById('clear-meeting-filter');
const inboxBox = document.getElementById('app-inbox');

let mode = 'meeting';
let filter = 'open';
let selectedMeetingId = null;
let editingMeeting = null;
let editingAction = null;

function parseActionLine(rawLine) {
  let text = rawLine.replace(/^\s*(?:[-*•]|\d+[.)、])?\s*/, '').trim();
  if (!text) return null;
  let dueDate;
  const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (dateMatch) {
    dueDate = dateMatch[1];
    text = text.replace(dateMatch[0], '').trim();
  }
  let owner;
  const ownerMatch = text.match(/@([^\s@]+)/);
  if (ownerMatch) {
    owner = ownerMatch[1];
    text = text.replace(ownerMatch[0], '').trim();
  }
  if (!text) return null;
  const status = owner && /客户|对方|外部/.test(owner) ? '等对方回复' : '待跟进';
  return { title: text, owner, dueDate, status };
}

const actionPreview = document.createElement('div');
actionPreview.className = 'form-stack';
actionPreview.setAttribute('aria-live', 'polite');
meetingActionsBulk.closest('label').after(actionPreview);
function previewActions() {
  const lines = meetingActionsBulk.value.split('\n');
  actionPreview.replaceChildren();
  actionPreview.hidden = !meetingActionsBulk.value.trim();
  for (const [index, line] of lines.entries()) {
    const item = parseActionLine(line);
    if (!line.trim()) continue;
    const row = document.createElement('div');
    row.className = 'row caption';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'seg-btn';
    skip.textContent = '移除';
    skip.addEventListener('click', () => {
      meetingActionsBulk.value = lines.filter((_, i) => i !== index).join('\n');
      previewActions();
    });
    row.append(item ? [item.title, item.owner || '待分配', item.dueDate || '日期待定', item.status].join(' · ') : '缺少行动内容，请修改或移除', skip);
    actionPreview.append(row);
  }
}
meetingActionsBulk.addEventListener('input', previewActions);

function syncMeetingOptions(meetings) {
  const current = actionMeeting.value;
  actionMeeting.replaceChildren();
  const none = document.createElement('option');
  none.value = '';
  none.textContent = '未关联具体会议';
  actionMeeting.append(none);
  for (const m of meetings) {
    const opt = document.createElement('option');
    opt.value = m.recordId;
    opt.textContent = (m.data.date ? m.data.date + ' · ' : '') + m.data.title;
    actionMeeting.append(opt);
  }
  if (current && meetings.some((m) => m.recordId === current)) {
    actionMeeting.value = current;
  } else if (selectedMeetingId && meetings.some((m) => m.recordId === selectedMeetingId)) {
    actionMeeting.value = selectedMeetingId;
  }
}

function followDate(data) {
  return data.status === '等对方回复' && data.nextCheckDate ? data.nextCheckDate : data.dueDate;
}

function render() {
  const today = localDate();
  const soonDate = localDate(3);
  const meetings = app.records('meetings').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const actions = app.records('action_items').map(record => {
    const d = record.data;
    const task = taskState.get(d.taskId);
    if (!task || task.status === 'unavailable') return record;
    const field = d.taskKind === 'check' ? 'nextCheckDate' : 'dueDate';
    return { ...record, data: { ...d,
      [field]: task.dueAt == null ? undefined : localDate(0, new Date(task.dueAt)),
      ...(d.taskKind === 'own' && task.status === 'completed' ? { status: '已完成' } : {}),
    } };
  });
  const query = searchInput.value.trim().toLowerCase();

  renderInboxBanner(inboxBox, app, 'action_items', 'title');
  syncMeetingOptions(meetings);

  const openActions = actions.filter((a) => a.data.status !== '已完成');
  const waitingActions = actions.filter((a) => a.data.status === '等对方回复');
  const overdueActions = openActions.filter((a) => followDate(a.data) && followDate(a.data) < today);
  document.getElementById('summary').textContent =
    meetings.length + ' 场会议 · ' + openActions.length + ' 项待跟进（含 ' + waitingActions.length + ' 项等对方）';
  const badge = document.getElementById('overdue-badge');
  badge.textContent = overdueActions.length ? overdueActions.length + ' 项已逾期' : '进度正常';
  badge.className = 'badge' + (overdueActions.length ? ' danger' : ' success');

  clearMeetingFilterBtn.hidden = !selectedMeetingId;

  const visibleActions = actions
    .filter((a) => {
      if (selectedMeetingId && a.data.meetingId !== selectedMeetingId) return false;
      if (filter === 'open' && a.data.status === '已完成') return false;
      if (filter === 'waiting' && a.data.status !== '等对方回复') return false;
      if (filter === 'done' && a.data.status !== '已完成') return false;
      if (query) {
        const hay = [a.data.title, a.data.owner, a.data.meetingTitle, a.data.note].join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const doneDiff = Number(a.data.status === '已完成') - Number(b.data.status === '已完成');
      if (doneDiff) return doneDiff;
      return (followDate(a.data) || '9999').localeCompare(followDate(b.data) || '9999');
    });

  actionList.replaceChildren();
  if (!visibleActions.length) {
    showEmpty(actionList, selectedMeetingId ? '该会议下暂无符合筛选的行动项。' : '记录一场会议或直接添加一条承诺行动。');
  }
  for (const record of visibleActions) {
    const d = record.data;
    const isDone = d.status === '已完成';
    const due = followDate(d);
    const isOverdue = !isDone && due && due < today;
    const isSoon = !isDone && due && due >= today && due <= soonDate;
    const card = document.createElement('article');
    card.className = 'item item-col' + (isDone ? ' completed' : '');

    const top = document.createElement('div');
    top.className = 'row';
    const title = document.createElement('h3');
    title.className = 'title';
    title.textContent = d.title;
    const ctrls = document.createElement('div');
    ctrls.className = 'seg';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'seg-btn';
    editBtn.dataset.write = '';
    editBtn.textContent = '编辑';
    editBtn.addEventListener('click', () => {
      switchMode('action');
      editingAction = record;
      actionTitle.value = d.title || '';
      actionMeeting.value = d.meetingId || '';
      actionOwner.value = d.owner || '';
      nextCheck.value = d.nextCheckDate || '';
      actionDue.value = d.dueDate || '';
      actionStatus.disabled = actionDue.disabled = d.taskKind === 'own';
      nextCheck.disabled = d.taskKind === 'check';
      actionStatus.value = d.status || '待跟进';
      cancelActionEdit.hidden = false;
      saveActionBtn.textContent = '保存修改';
      actionTitle.focus();
    });
    ctrls.append(editBtn, removeButton('del-action-' + record.recordId, '删除 ' + d.title,
      () => app.run(() => app.remove('action_items', record))));
    top.append(title, ctrls);

    const meta = document.createElement('p');
    meta.className = 'caption';
    meta.textContent = [
      d.nextCheckDate ? '回访：' + d.nextCheckDate : null,
      d.meetingTitle ? '会议：' + d.meetingTitle : null,
      d.owner ? '负责人：' + d.owner : null,
      d.dueDate ? '截止：' + d.dueDate : null,
    ].filter(Boolean).join(' · ') || '未指定负责人或截止日';

    const footer = document.createElement('div');
    footer.className = 'row record-footer';
    const stBadge = document.createElement('span');
    stBadge.className = 'badge' + (isDone ? ' success' : isOverdue ? ' danger' : isSoon ? ' warning' : '');
    stBadge.textContent = (d.status || '待跟进') + (isOverdue ? ' · 已逾期' : isSoon ? ' · 临近' : '');

    const stateActions = document.createElement('div');
    stateActions.className = 'seg';
    const targets = d.taskKind === 'own' ? [] : isDone
      ? [['待跟进', '重新打开', '']]
      : d.status === '等对方回复'
        ? [['待跟进', '转回自己', ''], ['已完成', '确认完成', 'success']]
        : [['等对方回复', '等对方', ''], ['已完成', '完成', 'success']];
    for (const [nextState, label, cls] of targets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn' + (cls ? ' ' + cls : '');
      btn.dataset.write = '';
      btn.textContent = label;
      btn.addEventListener('click', () => app.run(() => app.upsert('action_items', {
        recordId: record.recordId,
        expectedVersion: record.version,
        data: { ...d, status: nextState },
      })));
      stateActions.append(btn);
    }
    footer.append(stBadge, stateActions);
    card.append(top, meta, footer);
    if (app.bridge.hosted) addTaskControls(card, record);
    actionList.append(card);
  }

  meetingList.replaceChildren();
  const visibleMeetings = meetings.filter((m) => {
    if (!query) return true;
    return [m.data.title, m.data.decisions, m.data.participants].join(' ').toLowerCase().includes(query);
  });
  if (!visibleMeetings.length) {
    showEmpty(meetingList, '还没有会议记录。');
  }
  for (const m of visibleMeetings) {
    const related = actions.filter((a) => a.data.meetingId === m.recordId);
    const doneCount = related.filter((a) => a.data.status === '已完成').length;
    const card = document.createElement('article');
    card.className = 'item item-col';
    const top = document.createElement('div');
    top.className = 'row';
    const name = document.createElement('h3');
    name.textContent = m.data.title;
    const ctrls = document.createElement('div');
    ctrls.className = 'seg';
    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'seg-btn';
    focusBtn.setAttribute('aria-pressed', String(selectedMeetingId === m.recordId));
    focusBtn.textContent = '行动 (' + doneCount + '/' + related.length + ')';
    focusBtn.addEventListener('click', () => {
      selectedMeetingId = selectedMeetingId === m.recordId ? null : m.recordId;
      app.redraw();
    });
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'seg-btn';
    editBtn.dataset.write = '';
    editBtn.textContent = '编辑';
    editBtn.addEventListener('click', () => {
      switchMode('meeting');
      editingMeeting = m;
      meetingTitle.value = m.data.title || '';
      meetingDate.value = m.data.date || localDate();
      meetingParticipants.value = m.data.participants || '';
      meetingDecisions.value = m.data.decisions || '';
      meetingActionsBulk.value = '';
      previewActions();
      meetingFormHeading.textContent = '编辑会议记录';
      saveMeetingBtn.textContent = '保存修改';
      cancelMeetingEdit.hidden = false;
      meetingTitle.focus();
    });
    ctrls.append(focusBtn, editBtn, removeButton('del-meeting-' + m.recordId, '删除 ' + m.data.title,
      () => app.run(async () => {
        await app.remove('meetings', m);
        if (selectedMeetingId === m.recordId) selectedMeetingId = null;
      })));
    top.append(name, ctrls);
    const meta = document.createElement('p');
    meta.className = 'caption';
    meta.textContent = [m.data.date, m.data.participants].filter(Boolean).join(' · ');
    const decisions = document.createElement('p');
    decisions.className = 'muted note';
    decisions.textContent = m.data.decisions || '';
    card.append(top, meta, decisions);
    meetingList.append(card);
  }
}

function switchMode(nextMode) {
  mode = nextMode;
  meetingForm.hidden = mode !== 'meeting';
  actionForm.hidden = mode !== 'action';
  for (const btn of document.querySelectorAll('[data-mode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
  }
}

function resetMeetingForm() {
  editingMeeting = null;
  meetingTitle.value = '';
  meetingDate.value = localDate();
  meetingParticipants.value = '';
  meetingDecisions.value = '';
  meetingActionsBulk.value = '';
  previewActions();
  meetingFormHeading.textContent = '记录会议并拆解行动';
  saveMeetingBtn.textContent = '保存会议与行动项';
  cancelMeetingEdit.hidden = true;
}

function resetActionForm() {
  editingAction = null;
  actionTitle.value = '';
  actionOwner.value = '';
  actionStatus.disabled = actionDue.disabled = nextCheck.disabled = false;
  actionDue.value = nextCheck.value = '';
  actionStatus.value = '待跟进';
  saveActionBtn.textContent = '保存行动项';
  cancelActionEdit.hidden = true;
}

bindFields(saveMeetingBtn, [meetingTitle, meetingDate, meetingDecisions], () => app.run(async () => {
  const payload = {
    title: meetingTitle.value.trim(),
    date: meetingDate.value || localDate(),
    participants: meetingParticipants.value.trim() || undefined,
    decisions: meetingDecisions.value.trim(),
  };
  const raw = meetingActionsBulk.value;
  const lines = raw.split('\n').map(parseActionLine).filter(Boolean);
  if (lines.length !== raw.split('\n').filter(line => line.trim()).length) throw Error('请检查缺少内容的行动项');
  for (const item of lines) {
    if (item.dueDate && localDate(0, new Date(item.dueDate + 'T12:00:00')) !== item.dueDate) throw Error('日期无效：' + item.dueDate);
  }
  const signature = JSON.stringify([payload, raw, editingMeeting?.recordId]);
  if (!batch && app.bridge.hosted) await recoverBatch();
  if (batch && batch.signature !== signature) throw Error('请先继续未完成的保存，或放弃剩余行动项');
  batch ??= { signature, payload, raw, meetingId: editingMeeting?.recordId || newClientId(),
    version: editingMeeting?.version, mutation: newClientId('mut'), ids: lines.map(() => newClientId()) };
  try {
    await persistBatch();
    await finishBatch();
  } catch (error) {
    await recoverBatch();
    throw error;
  }
  resetMeetingForm();
}));

bindFields(saveActionBtn, [actionTitle], () => app.run(async () => {
  const mId = actionMeeting.value || undefined;
  const matched = mId ? app.records('meetings').find((m) => m.recordId === mId) : undefined;
  const payload = {
    ...(editingAction?.data || {}),
    meetingId: undefined, meetingTitle: undefined, owner: undefined, dueDate: undefined,
    nextCheckDate: nextCheck.value || undefined,
    title: actionTitle.value.trim(),
    ...(mId ? { meetingId: mId, meetingTitle: matched?.data.title } : {}),
    ...(actionOwner.value.trim() ? { owner: actionOwner.value.trim() } : {}),
    ...(actionDue.value ? { dueDate: actionDue.value } : {}),
    status: actionStatus.value || '待跟进',
  };
  await app.upsert('action_items', editingAction
    ? { recordId: editingAction.recordId, expectedVersion: editingAction.version, data: payload }
    : { data: payload });
  resetActionForm();
}));

cancelMeetingEdit.addEventListener('click', resetMeetingForm);
cancelActionEdit.addEventListener('click', resetActionForm);
clearMeetingFilterBtn.addEventListener('click', () => { selectedMeetingId = null; app.redraw(); });
bindSegments('[data-mode]', (btn) => switchMode(btn.dataset.mode));
bindSegments('[data-filter]', (btn) => { filter = btn.dataset.filter; app.redraw(); });
searchInput.addEventListener('input', app.redraw);

const nextCheck = document.getElementById('next-check');
let batch;
let taskState = new Map();
let taskRefresh = 0;
let taskDraft = null;
app.bridge.onRefresh = refreshTasks;
resetMeetingForm();
resetActionForm();
watchLocalDay(() => app.refresh());
app.start();

function persistBatch() {
  return workflowValue('meetingBatch', batch || false);
}

async function finishBatch() {
  const { meetingId, payload, raw, version, mutation, ids } = batch;
  const existing = app.records('meetings').find(r => r.recordId === meetingId);
  if (!existing || version !== undefined) {
    await app.upsert('meetings', { recordId: meetingId, expectedVersion: version,
      clientMutationId: mutation, data: payload });
  }
  const lines = raw.split('\n').map(parseActionLine).filter(Boolean);
  const saved = new Set(app.records('action_items').map(r => r.recordId));
  for (const [index, item] of lines.entries()) {
    const recordId = ids[index];
    if (saved.has(recordId)) continue;
    await app.upsert('action_items', { recordId, clientMutationId: recordId,
      data: { meetingId, meetingTitle: payload.title, ...item } });
  }
  await workflowValue('meetingBatch', false);
  batch = null;
  document.getElementById('batch-recovery')?.remove();
}

async function recoverBatch() {
  if (!batch) {
    const pending = await workflowValue('meetingBatch');
    batch ??= pending || null;
  }
  if (!batch || document.getElementById('batch-recovery')) return;
  const panel = document.createElement('section');
  panel.id = 'batch-recovery';
  panel.className = 'card form-stack';
  panel.append('上次保存中断 · ' + batch.payload.title,
    taskButton('继续保存缺失项', async () => { await finishBatch(); resetMeetingForm(); }),
    taskButton('放弃未保存部分', async () => {
      await workflowValue('meetingBatch', false);
      batch = null;
      panel.remove();
    }));
  document.getElementById('task-panel').before(panel);
}

async function refreshTasks() {
  const seq = ++taskRefresh;
  const panel = taskToolbar('会议任务', refreshTasks);
  const linked = app.records('action_items').filter(r => r.data.taskId);
  const next = new Map();
  try {
    await recoverBatch();
    for (const { data } of linked) {
      if (seq !== taskRefresh) return;
      try {
        const result = await capability('xopc.tasks.get', { id: data.taskId });
        next.set(data.taskId, { status: result.task.status, dueAt: result.task.dueAt });
      } catch { next.set(data.taskId, { status: 'unavailable' }); }
    }
    if (seq !== taskRefresh) return;
    panel.append(linked.length ? '已关联 ' + linked.length + ' 项 · 仅同步授权范围内的进度' : '在行动项下选择项目并确认建任务。');
  } catch { panel.append('读取上次保存进度失败，请刷新后再提交。'); }
  if (seq === taskRefresh) { taskState = next; app.redraw(); }
}

function addTaskControls(card, record) {
  const d = record.data;
  if (d.taskId) {
    const state = taskState.get(d.taskId)?.status;
    const label = { completed: '已完成', queued: '待处理', running: '进行中', waiting_user: '待确认',
      failed: '失败', cancelled: '已取消', unavailable: '无法读取，请检查权限' }[state] || '待同步';
    card.append(taskButton((d.taskKind === 'check' ? '回访任务 · ' : '任务 · ') + label, () => openTask(d.taskId)));
    card.append('在原任务中调整日期，返回后刷新任务。');
    if (d.taskKind === 'check' && state === 'completed' && d.status !== '已完成') {
      card.append('回访已完成，请核实对方是否已交付。');
    }
    return;
  }
  if (d.status === '已完成') return;
  // A host records.delta echo can redraw the card between choosing a project and confirming.
  if (taskDraft?.recordId === record.recordId) {
    if (taskDraft.version === record.version) {
      card.append(taskDraft.controls);
      return;
    }
    taskDraft = null;
  }
  const waiting = d.status === '等对方回复';
  const date = waiting ? d.nextCheckDate : d.dueDate;
  const title = (waiting ? '回访：' : '') + d.title;
  const start = taskButton(waiting ? '安排回访任务' : '转为我的任务', async () => {
    if (waiting && !date) throw Error('请先编辑行动项，设置下次回访日');
    const controls = document.createElement('div');
    controls.className = 'form-stack';
    taskDraft = { recordId: record.recordId, version: record.version, controls };
    start.replaceWith(controls);
    const project = document.createElement('select');
    project.setAttribute('aria-label', '任务项目');
    project.append(new Option('不指定项目', ''));
    try {
      const projects = await listAuthorized('xopc.projects.list');
      for (const item of projects) project.append(new Option(item.name, item.id));
    } catch { controls.append('无法读取项目，请检查项目权限。'); }
    if (project.options.length === 2) project.selectedIndex = 1;
    const preview = document.createElement('p');
    preview.className = 'caption';
    preview.textContent = [title, date ? date + ' 18:00（本地时间）' : '未定日期', d.meetingTitle].filter(Boolean).join(' · ');
    const confirm = taskButton('确认创建任务', async () => {
      if (date && !Number.isFinite(new Date(date + 'T18:00:00').getTime())) throw Error('请先修正行动项日期');
      const input = { title, activation: { mode: 'capture' },
        contract: { objective: title, expectedOutputs: [], constraints: [], outputDestinations: [] },
        ...(d.meetingTitle ? { body: '来源会议：' + d.meetingTitle } : {}),
        ...(date ? { dueAt: new Date(date + 'T18:00:00').getTime() } : {}),
        ...(project.value ? { projectId: project.value } : {}) };
      const result = await capability('xopc.tasks.create', input, 'meeting-' + record.recordId);
      const task = result.model.task;
      taskState.set(task.id, { status: task.status, dueAt: task.dueAt });
      await app.upsert('action_items', { recordId: record.recordId, expectedVersion: record.version,
        data: { ...d, taskId: task.id, taskKind: waiting ? 'check' : 'own' } });
      taskDraft = null;
    });
    controls.append(preview, project, confirm, taskButton('取消', () => { taskDraft = null; app.redraw(); }));
  });
  card.append(start);
}
