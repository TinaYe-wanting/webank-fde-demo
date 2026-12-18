import { createWorkbench } from '../main.js';
import { outcomes, reviewChecks, ruleFinding } from './review-summary.mjs';

const byId = (id) => document.getElementById(id);
const sampleUrl = new URL('../../data/scenarios/d-preview.json', import.meta.url);
const stages = [
  ['G01', '接收与登记', '关联原工单，分开登记各项争议和请求。'],
  ['G02', '承接与协同', '明确承接角色、协作对象及回复安排。'],
  ['G03', '事实与业务核查', '对照材料核查事实。缺证后返回对应检查点。'],
  ['G04', '处理意见', '按核查结果形成分项处理意见。'],
  ['G05', '告知', '核对答复内容、覆盖事项及实际告知。'],
  ['G06', '执行', '逐项核验措施的执行和生效记录。'],
  ['G07', '异议处理', '根据异议性质回到相关核查、告知或执行节点。'],
  ['G08', '汇总', '记录复核结果、遗留待办、承接角色及回点。'],
];
const stageNames = new Map(stages);
const statuses = {
  unchecked: '未检查', sufficient: '材料充分', insufficient: '材料不足', conflicting: '材料冲突',
  notApplicable: '不适用', pending: '待处理', waiting: '等待处理', inProgress: '办理中',
  confirmed: '已形成意见', awaitingExecution: '待执行', applied: '已生效', completed: '已完成',
  pendingEvidence: '待补查', pendingCollaboration: '待回传', needsReview: '待重新复核', reviewed: '已核查',
};
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
const routes = new Map([
  ['home', 'home'], ['review', 'review'], ['cases', 'cases'], ['framework', 'framework'],
  ['review-d', 'package'], ['case-d', 'package'],
  ['run-review', 'workbench'], ['run-case', 'workbench'], ['workbench', 'workbench'],
]);
let bundleRequest;
let app;
let scenario;
let nodeById;
let materialById;
let presetById;
let sessionReady = false;
let sessionPromise;
let routeId = 'home';
let selection = null;

function el(tag, text = '', className = '') {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function chip(text, tone = 'neutral') {
  return el('span', text, 'chip tone-' + tone);
}

function button(text, className, action) {
  const result = el('button', text, className);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function notice(text, error = false) {
  const target = byId('notice');
  target.textContent = text;
  target.dataset.error = String(error);
}

function displayTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value ?? '') : dateFormat.format(date);
}

function materialNames(ids) {
  return ids.map(id => materialById.get(id)?.name ?? id).join('、');
}

function conditionText(reason) {
  if (!reason) return '';
  for (const [id, material] of materialById) reason = reason.replaceAll(id, material.name);
  return reason;
}

function block(title, ...content) {
  const section = el('section', '', 'detail-block');
  section.append(el('h3', title), ...content);
  return section;
}

function presetText(item) {
  if (item.completedLabel) return item.completedLabel;
  if (item.status?.businessStatus === 'awaitingExecution') return '退款已安排，执行待跟进';
  return '历史授权记录尚缺';
}

function businessLabel(item) {
  return (item.status.businessStatus === 'completed' && presetById.get(item.itemId)?.completedLabel)
    || statuses[item.status.businessStatus] || '未提供记录';
}

function loadModel() {
  bundleRequest ??= fetch(sampleUrl).then(async response => {
    if (!response.ok) throw new Error('模拟记录暂时无法读取，请刷新页面重试。');
    const bundle = await response.json();
    app = createWorkbench(bundle);
    scenario = bundle.cases[0];
    nodeById = new Map(bundle.nodes.map(node => [node.id, node]));
    materialById = new Map(scenario.materials.map(material => [material.id, material]));
    presetById = new Map(scenario.items.map(item => [item.itemId, item]));
  }).catch(error => {
    bundleRequest = undefined;
    throw error;
  });
  return bundleRequest;
}

byId('framework-list').replaceChildren(...stages.map(([id, title, description]) => {
  const item = el('li');
  item.append(chip(id, 'active'), el('strong', title), el('p', description, 'muted'));
  return item;
}));

async function openPackage(fromCases) {
  const back = byId('package-back');
  back.href = fromCases ? '#cases' : '#review';
  back.textContent = fromCases ? '← 返回案例选择' : '← 返回事项选择';
  const start = byId('start-workbench');
  start.href = fromCases ? '#run-case' : '#run-review';
  start.hidden = true;
  byId('package-note').textContent = '正在读取预设记录…';
  try {
    await loadModel();
    byId('package-title').textContent = scenario.title;
    byId('package-facts').replaceChildren(...scenario.items.map(item => {
      const card = el('div', '', 'item-card');
      card.append(el('strong', item.title), el('p', presetText(item), 'muted'));
      return card;
    }));
    byId('package-note').textContent = '以上是预设办理状态。本轮复核从你确认检查结果开始记录。';
    start.hidden = false;
  } catch (error) {
    byId('package-note').textContent = error.message;
  }
}

function openWorkbench(fromCases) {
  const back = byId('workbench-back');
  back.href = fromCases ? '#case-d' : '#review-d';
  byId('entry-mode').textContent = fromCases ? '模拟案例学习 · D 记录包' : '对照办理记录 · D 模拟记录包';
  if (sessionReady || sessionPromise) return;
  sessionPromise = loadModel().then(() => {
    const result = app.openCase(scenario.caseId);
    byId('reset-case').disabled = false;
    if (result.status === 'error' || result.status === 'incompatible') {
      notice(result.message, true);
      return;
    }
    render();
    notice(result.status === 'restored' ? '已恢复上次保存的复核进度。' : '请选择本轮要复核的事项，在图上查看可选分支。');
  }).catch(error => notice(error.message, true)).finally(() => { sessionPromise = undefined; });
}

function route(focus = false) {
  const hash = window.location.hash.slice(1);
  if (hash === 'main') return;
  routeId = routes.has(hash) ? hash : 'home';
  const page = routes.get(routeId);
  for (const section of document.querySelectorAll('[data-page]')) section.hidden = section.dataset.page !== page;
  if (page === 'package') void openPackage(routeId === 'case-d');
  if (page === 'workbench') openWorkbench(routeId !== 'run-review');
  if (focus) {
    byId(page + '-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function materialList(materials) {
  const list = el('ul', '', 'materials');
  for (const material of materials) {
    const row = el('li');
    row.append(el('strong', material.name), el('p', '可证明 · ' + material.proves, 'muted'),
      el('p', '范围 · ' + material.limits, 'muted'), el('p', '记录时间 · ' + displayTime(material.eventAt), 'muted'));
    list.append(row);
  }
  return list;
}

function focusDetails() {
  byId('detail-title').focus({ preventScroll: true });
  if (window.matchMedia('(max-width: 700px)').matches) {
    byId('detail-panel').scrollIntoView({ block: 'start' });
  }
}

function renderSelection(view, choice) {
  selection = choice;
  byId('confirm-action').hidden = !choice || choice.type === 'history';
  byId('confirm-action').disabled = !choice || choice.type === 'history' || Boolean(choice.option?.unavailableReason);
  byId('confirm-action').textContent = choice?.type === 'evidence' ? '确认加入模拟补证并返回' : '确认本次操作';
  byId('current-node').setAttribute('aria-pressed', String(!choice));
  for (const control of document.querySelectorAll('[data-choice]')) {
    control.setAttribute('aria-pressed', String(control.dataset.choice === choice?.id));
  }
  const target = byId('details');
  if (choice?.type === 'history') {
    const { record } = choice;
    byId('detail-title').textContent = '已确认的操作';
    target.replaceChildren(block('当时的记录', el('p', record.recordText), el('p', displayTime(record.changedAt), 'muted')),
      block('当时引用的材料', el('p', materialNames(record.materialRefs) || '这项操作未记录材料引用。', 'muted')),
      block('记录的下一步', el('p', record.nextAction ?? '查看对应事项进展。', 'muted')));
    return;
  }
  byId('detail-title').textContent = choice ? '分支预览' : '当前节点详情';
  const details = [block('检查要求', el('p', view.node.question))];
  const availableNames = new Set(view.materials.map(material => material.name));
  if (view.node.materials.length) {
    const requirements = view.node.materials.map(material => el('p',
      material.name + ' · ' + material.purpose + (availableNames.has(material.name) ? '' : ' ' + material.ifMissing), 'muted'));
    details.push(block('应对照的材料', ...requirements));
  }
  details.push(block('当前已有材料', view.materials.length ? materialList(view.materials) : el('p', '当前节点未带入可供核对的材料。', 'muted')));
  if (choice?.type === 'option') {
    const option = choice.option;
    const finding = ruleFinding(option.ruleId);
    details.push(block('所选情形', el('p', option.label)));
    if (option.unavailableReason) {
      details.push(block('目前无法确认', el('p', conditionText(option.unavailableReason), 'muted')));
    } else if (finding) {
      details.push(block('本次复核结果预览', outcomeChip(finding.outcome), el('p', finding.text, 'muted')));
    }
    const sources = option.sources.map(source => source.title + ' · ' + source.locator).join('；');
    const next = option.task?.returnNodeId ? '补齐后回到「' + nodeById.get(option.task.returnNodeId).title + '」。' : '';
    details.push(block('确认后的动作', el('p', option.actionText, 'muted'),
      ...(option.task ? [el('p', '承接角色 · ' + option.task.ownerRole + '。' + next, 'muted')] : []),
      el('p', '依据 · ' + option.ruleId + ' ' + sources, 'muted')));
  } else if (choice?.type === 'evidence') {
    const added = choice.materialIds.map(id => materialById.get(id));
    details.push(block('本次拟加入的模拟补证', materialList(added)),
      block('确认后的动作', el('p', '仅补入当前任务的模拟记录，并回到「' + nodeById.get(choice.task.returnNodeId).title + '」重新复核。', 'muted'),
        el('p', '承接角色 · ' + choice.task.ownerRole, 'muted')));
  }
  target.replaceChildren(...details);
}

function outcomeChip(outcome) {
  const [label, tone] = outcomes[outcome];
  return chip(label, tone);
}

function activeEvidenceTasks(summary, item) {
  return summary.tasks.filter(task => task.kind === 'evidence' && task.itemId === item.itemId);
}

function followups(summary) {
  return summary.items.filter(item => item.status.businessStatus === 'awaitingExecution' && presetById.get(item.itemId)?.nextAction);
}

function renderItems(summary, activeId, checks) {
  byId('items').replaceChildren(...summary.items.map(item => {
    const control = button('', 'item-card', () => {
      app.selectItem(item.itemId);
      render();
      byId('current-node').focus();
    });
    control.setAttribute('aria-pressed', String(activeId === item.itemId));
    const itemChecks = checks.filter(check => check.item.itemId === item.itemId);
    const confirmed = itemChecks.filter(check => check.record).length;
    const firstCheck = itemChecks[0];
    const marker = confirmed && itemChecks.length > 1
      ? chip('已留痕 ' + confirmed + '/' + itemChecks.length + ' 个检查点', 'active')
      : outcomeChip(firstCheck?.outcome ?? 'unchecked');
    const prefix = confirmed ? '业务进展 · ' : '原有记录 · ';
    control.append(el('strong', item.title), marker, el('span', prefix + (confirmed ? businessLabel(item) : presetText(presetById.get(item.itemId))), 'muted'));
    return control;
  }));
}

function renderGraph(view, summary) {
  const nodeControl = byId('current-node');
  nodeControl.replaceChildren(chip('当前检查点', 'active'), el('strong', view.node.title));
  byId('stage-label').textContent = view.node.stageId + ' · ' + stageNames.get(view.node.stageId);

  const records = summary.records.filter(record => record.itemId === view.item.itemId);
  const transitions = new Map();
  for (const record of records) {
    const key = [record.nodeId, record.optionId ?? record.kind, record.nextNodeId].join('/');
    transitions.delete(key);
    transitions.set(key, record);
  }
  byId('confirmed-path').replaceChildren(...Array.from(transitions.values(), record => {
    const piece = el('span', '', 'path-piece');
    const node = nodeById.get(record.nodeId);
    const finding = ruleFinding(record.ruleId);
    const label = record.kind === 'evidenceReturn' ? '已补证返回' : finding ? outcomes[finding.outcome][0] : node.title;
    const history = button(label, 'history-node', () => {
      renderSelection(view, { type: 'history', id: record.recordId, record });
      focusDetails();
    });
    history.dataset.choice = record.recordId;
    history.setAttribute('aria-label', '查看已确认操作 · ' + record.recordText);
    piece.append(history, el('span', '→', 'path-arrow'));
    return piece;
  }));

  const choices = view.options.map(option => ({ type: 'option', id: option.id, option }));
  for (const task of activeEvidenceTasks(summary, view.item)) {
    const materialIds = task.missingMaterials.filter(id => !view.item.materialRefs.includes(id));
    if (materialIds.length) choices.push({ type: 'evidence', id: task.taskId, task, materialIds });
  }
  byId('flow-branches').replaceChildren(...choices.map(choice => {
    const lane = el('div', '', 'branch-lane');
    const control = button('', 'node-card branch-node', () => {
      renderSelection(view, choice);
      focusDetails();
    });
    control.dataset.choice = choice.id;
    control.dataset.kind = choice.type;
    if (choice.type === 'evidence') {
      control.append(chip('待补查', 'wait'), el('strong', '加入模拟材料'),
        el('span', '↶ 返回 ' + nodeById.get(choice.task.returnNodeId).title, 'muted'));
    } else {
      const { option } = choice;
      const alreadyChosen = records.some(record => record.nodeId === view.node.id && record.optionId === option.id);
      const blocked = Boolean(option.unavailableReason);
      control.dataset.availability = blocked ? 'blocked' : 'ready';
      control.dataset.confirmed = String(alreadyChosen);
      control.append(chip(blocked ? '可查看 · 暂不能确认' : alreadyChosen ? '曾确认' : '可选情形', blocked ? 'neutral' : alreadyChosen ? 'ready' : 'active'),
        el('strong', option.label),
        el('span', option.nextNodeId ? '→ ' + nodeById.get(option.nextNodeId).title : '留在当前检查点', 'muted'));
    }
    lane.append(control);
    return lane;
  }));
}

function recordList(summary) {
  return summary.records.length ? summary.records.map(record => {
    const row = el('li');
    row.append(el('strong', record.recordText),
      el('p', summary.items.find(item => item.itemId === record.itemId)?.title + ' · ' + displayTime(record.changedAt), 'muted'));
    return row;
  }) : [el('li', '尚未确认任何操作。', 'muted')];
}

function taskCards(summary) {
  const rows = summary.tasks.map(task => {
    const row = el('div', '', 'task');
    const item = summary.items.find(candidate => candidate.itemId === task.itemId);
    const outstanding = task.missingMaterials.filter(id => !item.materialRefs.includes(id));
    row.append(el('strong', item.title + ' · ' + (task.kind === 'evidence' ? '补查' : '协作')),
      el('p', task.kind === 'evidence' ? '缺少 · ' + materialNames(outstanding) : '等待协作结果', 'muted'),
      el('p', '承接 · ' + task.ownerRole + '　回点 · ' + nodeById.get(task.returnNodeId).title, 'muted'));
    return row;
  });
  for (const item of followups(summary)) {
    const row = el('div', '', 'task');
    row.append(el('strong', item.title + ' · 待执行'), el('p', presetById.get(item.itemId).nextAction, 'muted'),
      el('p', '承接 · ' + item.ownerRole + '　回点 · ' + nodeById.get(presetById.get(item.itemId).startNodeId).title, 'muted'));
    rows.push(row);
  }
  return rows.length ? rows : [el('p', '当前没有待办。', 'muted')];
}

function render() {
  const summary = app.getSummary();
  const view = app.getView();
  const checks = reviewChecks(summary, scenario, nodeById);
  byId('workbench-title').textContent = summary.title;
  renderItems(summary, view.item.itemId, checks);
  renderGraph(view, summary);
  renderSelection(view, null);
  byId('task-count').textContent = summary.tasks.length + followups(summary).length;
  byId('record-count').textContent = summary.records.length;
  byId('tasks').replaceChildren(...taskCards(summary));
  byId('records').replaceChildren(...recordList(summary));
  byId('workspace-content').hidden = false;
  byId('save-progress').disabled = false;
  byId('show-summary').disabled = false;
  sessionReady = true;
}

function showSummary() {
  const summary = app.getSummary();
  const checks = reviewChecks(summary, scenario, nodeById);
  byId('summary-platform').textContent = '平台状态 · ' + summary.platformStatus + '　｜　阶段小结';
  const entries = el('section');
  entries.append(el('h3', '本轮检查结果'));
  for (const result of checks) {
    const row = el('article', '', 'summary-entry');
    row.append(el('strong', result.node.title), outcomeChip(result.outcome), el('p', result.text, 'muted'));
    if (result.record && result.outcome !== 'recheck') {
      row.append(el('p', '本轮引用 · ' + (materialNames(result.record.materialRefs) || '当前未取得所需材料'), 'muted'),
        el('p', '复核记录 · ' + result.record.recordText, 'muted'));
    }
    row.append(el('p', '业务进展 · ' + businessLabel(result.item), 'muted'));
    entries.append(row);
  }
  const original = el('details');
  original.append(el('summary', '带入的原有记录'), ...scenario.items.map(item =>
    el('p', item.title + ' · ' + presetText(item), 'muted')));
  const list = el('ol', '', 'records');
  list.append(...recordList(summary));
  const history = el('details');
  history.append(el('summary', '历史复核记录'), list);
  byId('summary-body').replaceChildren(entries, block('待办与跟进', ...taskCards(summary)), original, history);
  byId('summary-dialog').showModal();
}

function applyAction(action, message) {
  try {
    const result = action();
    notice(result.message ?? result.entry?.recordText ?? message, result.status === 'error' || result.status === 'incompatible');
    if (result.status === 'error' || result.status === 'incompatible') return;
    render();
    byId('current-node').focus();
  } catch (error) {
    notice(error.message, true);
  }
}

byId('current-node').addEventListener('click', () => {
  renderSelection(app.getView(), null);
  focusDetails();
});
byId('confirm-action').addEventListener('click', () => {
  if (!selection) return;
  const view = app.getView();
  if (selection.type === 'evidence') {
    applyAction(() => app.resolveEvidence({ taskId: selection.task.taskId, materialRefs: selection.materialIds }), '已回到原检查点。');
  } else if (selection.type === 'option') {
    applyAction(() => app.submit({ itemId: view.item.itemId, nodeId: view.node.id, optionId: selection.option.id }), '已更新本轮复核记录。');
  }
});
byId('show-summary').addEventListener('click', showSummary);
byId('save-progress').addEventListener('click', () => {
  const result = app.save();
  notice(result.message ?? '已保存本轮复核的节点、路径、待办和记录。', result.status === 'error');
});
byId('reset-case').addEventListener('click', () => {
  if (window.confirm('清除这个模拟工单的暂存进度，恢复原有记录包？')) {
    applyAction(() => app.resetCase(scenario.caseId, { confirmed: true }), '已重新开始复核。');
  }
});
window.addEventListener('hashchange', () => route(true));
route();
