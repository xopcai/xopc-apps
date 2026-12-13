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
const decisionsBox = document.getElementById('app-decisions');
const recipeBar = document.getElementById('recipe-bar');

let mode = 'meeting';
let filter = 'open';
let selectedMeetingId = null;
let editingMeeting = null;
let editingAction = null;

function parseActionLine(rawLine) {
  let text = rawLine.replace(/^[-*•\d.)\s]+/, '').trim();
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

function renderRecipes() {
  recipeBar.replaceChildren();
  recipeBar.hidden = !app.bridge.hosted;
  if (!app.bridge.hosted) return;
  for (const [id, label] of [
    ['extract_meeting_actions', '✦ AI 拆解遗漏行动'],
    ['draft_followup_pack', '✦ 生成建任务/催办提案'],
  ]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn';
    btn.dataset.write = '';
    btn.textContent = label;
    btn.addEventListener('click', () => app.run(async () => {
      await app.bridge.runRecipe(id, { selectedMeetingId });
      app.refresh();
    }, '执行 AI 动作失败'));
    recipeBar.append(btn);
  }
}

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

function render() {
  const today = localDate();
  const soonDate = localDate(3);
  const meetings = app.records('meetings').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const actions = app.records('action_items');
  const query = searchInput.value.trim().toLowerCase();

  renderInboxBanner(inboxBox, app, 'action_items', 'title');
  renderDecisionsBanner(decisionsBox, app);
  renderRecipes();
  syncMeetingOptions(meetings);

  const openActions = actions.filter((a) => a.data.status !== '已完成');
  const waitingActions = actions.filter((a) => a.data.status === '等对方回复');
  const overdueActions = openActions.filter((a) => a.data.dueDate && a.data.dueDate < today);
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
      return (a.data.dueDate || '9999').localeCompare(b.data.dueDate || '9999');
    });

  actionList.replaceChildren();
  if (!visibleActions.length) {
    showEmpty(actionList, selectedMeetingId ? '该会议下暂无符合筛选的行动项。' : '记录一场会议或直接添加一条承诺行动。');
  }
  for (const record of visibleActions) {
    const d = record.data;
    const isDone = d.status === '已完成';
    const isOverdue = !isDone && d.dueDate && d.dueDate < today;
    const isSoon = !isDone && d.dueDate && d.dueDate >= today && d.dueDate <= soonDate;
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
      actionDue.value = d.dueDate || '';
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
    const targets = isDone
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
  meetingFormHeading.textContent = '记录会议并拆解行动';
  saveMeetingBtn.textContent = '保存会议与行动项';
  cancelMeetingEdit.hidden = true;
}

function resetActionForm() {
  editingAction = null;
  actionTitle.value = '';
  actionOwner.value = '';
  actionDue.value = '';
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
  const savedMeeting = await app.upsert('meetings', editingMeeting
    ? { recordId: editingMeeting.recordId, expectedVersion: editingMeeting.version, data: payload }
    : { data: payload });

  const lines = meetingActionsBulk.value.split('\n').map(parseActionLine).filter(Boolean);
  for (const item of lines) {
    await app.upsert('action_items', {
      data: {
        meetingId: savedMeeting.recordId,
        meetingTitle: savedMeeting.data.title,
        title: item.title,
        ...(item.owner ? { owner: item.owner } : {}),
        ...(item.dueDate ? { dueDate: item.dueDate } : {}),
        status: item.status,
      },
    });
  }
  resetMeetingForm();
}));

bindFields(saveActionBtn, [actionTitle], () => app.run(async () => {
  const mId = actionMeeting.value || undefined;
  const matched = mId ? app.records('meetings').find((m) => m.recordId === mId) : undefined;
  const payload = {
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

resetMeetingForm();
resetActionForm();
watchLocalDay(app.redraw);
app.start();
