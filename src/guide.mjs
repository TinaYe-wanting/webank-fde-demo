import { stages, cases, sources, references } from './guide-data.mjs';
import { nodeById, routeFrom, currentChoice, optionsFor, guideHref, chooseBranch, followBranch, goBack } from './guide-state.mjs';

const byId = id => document.getElementById(id);
const stageNames = new Map(stages);
let shown;

function el(tag, text, name) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (name) result.className = name;
  return result;
}

function link(text, href, name) {
  const result = el('a', text, name);
  result.href = href;
  return result;
}

function guideLink(text, id, name) {
  return link(text, guideHref([{ id }]), name);
}

function tile(id, active) {
  const result = guideLink('', id, 'stage-tile');
  result.append(el('strong', id), el('span', stageNames.get(id)));
  if (id === active) result.setAttribute('aria-current', 'step');
  return result;
}

function nodeCard(id, description, href = guideHref([{ id }]), extraClass = '') {
  const target = nodeById.get(id);
  const result = href ? link('', href, 'diagram-node ' + extraClass) : el('div', '', 'diagram-node ' + extraClass);
  result.append(el('span', id.split('-')[0], 'node-code'), el('strong', target.title));
  if (description) result.append(el('small', description));
  return result;
}

function overviewModules() {
  const modules = el('div', '', 'overview-lane');
  for (const option of nodeById.get('G03').branches) {
    modules.append(nodeCard(option.next, option.label, guideHref([{ id:'G03', choice:option.id }, { id:option.next }])));
  }
  return modules;
}

function overviewLater() {
  const later = el('div', '', 'overview-end');
  later.append(nodeCard('G04', '按核查结果形成分项意见'), nodeCard('G05', '部分结果可先反馈'),
    nodeCard('G06', '有适用措施时核验执行'), nodeCard('G08', '有待办时亦可作阶段小结'));
  const objection = el('div', '', 'overview-group');
  objection.append(nodeCard('G07', '收到异议时进入，返回受影响的登记、核查、告知或执行节点'));
  return [later, objection];
}

function renderOverview() {
  const intake = el('div', '', 'overview-lane connected');
  intake.append(nodeCard('G01', '定位原工单，逐项登记'), nodeCard('G02', '确认负责人和协作关系'), nodeCard('G03', '按事项核对关键证据'));
  const business = el('section', '', 'overview-group');
  business.append(el('h3', '从 G03 展开相关业务核查'), overviewModules());
  byId('overview').replaceChildren(el('h2', '办理过程一览'), intake, business,
    el('h3', '按事项衔接共同任务'), ...overviewLater());
}

function renderCases() {
  byId('case-list').replaceChildren(...cases.map(entry => {
    const card = el('article', '', 'case-card');
    card.append(el('small', entry.label, 'eyebrow'), el('h2', entry.title), el('p', entry.text),
      link('查看对应办理路径', entry.href));
    return card;
  }));
}

function renderSources() {
  byId('source-list').replaceChildren(...sources.map(([title, description, url]) => {
    const item = el('article', '', 'case-card');
    item.append(el('h2', title), el('p', description), link('查看原文', url));
    return item;
  }));
}

function renderTrail(path) {
  const parts = path.slice(0, -1).flatMap(({ id }, index) => {
    const shorter = [...path.slice(0, index), { id }];
    return [link(id.split('-')[0] + ' ' + nodeById.get(id).title, guideHref(shorter), 'trail-link'),
      el('span', '→', 'connector-label')];
  });
  byId('trail').replaceChildren(...parts);
  byId('trail').hidden = !parts.length;
}

function renderBranches(node, path, choice) {
  const map = byId('branch-map');
  const intake = el('div', '', 'overview-lane');
  for (const id of ['G01', 'G02', 'G03']) intake.append(tile(id, node.stage));
  const local = el('section', '', 'map-local');
  local.append(el('h3', '当前位置与分支'), nodeCard(node.id, '当前节点', null, 'current'));
  for (const option of optionsFor(path)) {
    const selected = option.id === choice?.id;
    const row = el('div', '', 'map-branch' + (selected ? ' chosen' : ''));
    const control = link(option.label, guideHref(chooseBranch(path, option.id)), 'map-condition');
    if (selected) control.setAttribute('aria-current', 'true');
    const actionPath = followBranch(chooseBranch(path, option.id));
    const target = nodeById.get(option.next);
    row.append(control, el('span', '→', 'map-arrow'),
      link(target.id.split('-')[0] + ' ' + target.title, guideHref(actionPath), 'map-target'));
    if (option.returnTo) {
      row.append(el('small', '材料或进展更新后回 ' + option.returnTo, 'map-return'));
    }
    local.append(row);
  }
  const other = el('section', '', 'overview-group');
  other.append(el('h3', '业务核查入口'), overviewModules());
  map.replaceChildren(intake, local, other, el('h3', '按事项衔接共同任务'), ...overviewLater());
}

function detailSection(title, content) {
  const section = el('section', '', 'detail-section');
  section.append(el('h3', title), content);
  return section;
}

function renderDetails(node, path, choice) {
  byId('detail-title').textContent = node.title;
  const checks = el('ul');
  for (const check of node.checks) checks.append(el('li', check));
  const body = [detailSection('本步要做什么', el('p', node.task)), detailSection('对照检查什么', checks)];
  const options = optionsFor(path);
  if (options.length) {
    const controls = el('div', '', 'choice-list');
    for (const option of options) {
      const control = link('', guideHref(chooseBranch(path, option.id)), 'diagram-node choice-card');
      control.append(el('strong', option.label), el('small', '下一步 · ' + nodeById.get(option.next).title));
      if (option.id === choice?.id) control.setAttribute('aria-current', 'true');
      controls.append(control);
    }
    body.push(detailSection('根据材料选择情况', controls));
  }
  if (choice) {
    const action = el('div', '', 'callout');
    const target = nodeById.get(choice.next);
    action.append(el('strong', target.id.split('-')[0] + ' ' + target.title), el('p', choice.action));
    body.push(detailSection('下一步如何处理', action));
    const buttons = el('div', '', 'detail-actions');
    buttons.append(link('查看下一步', guideHref(followBranch(path)), 'button secondary'),
      link('返回改选', guideHref(goBack(path)), 'button quiet'));
    body.push(buttons);
  } else if (path.length > 1) {
    body.push(link('返回上一步', guideHref(goBack(path)), 'button quiet'));
  }
  const reference = el('details');
  reference.append(el('summary', '查看材料、案例与依据'));
  for (const material of node.materials) reference.append(el('p', material, 'muted'));
  for (const [[title, , url], section] of references(node, choice)) {
    const citation = el('p');
    citation.append(link(title, url, 'text-back'), el('span', ' · ' + section));
    reference.append(citation);
  }
  body.push(reference);
  byId('detail-body').replaceChildren(...body);
}

function renderRelated(node) {
  const related = byId('related');
  related.hidden = !node?.id.startsWith('D') && !node?.id.startsWith('C');
  if (related.hidden) return;
  const controls = el('div', '', 'related-links');
  const entries = node.id.startsWith('D')
    ? [['D05', 'D05 退款执行'], ['D06', 'D06 当前代扣权限'], ['D07', 'D07 协商与减免衔接']]
    : [['C05', 'C05 协商方案阶段']];
  for (const [id, label] of entries) {
    if (node.id !== id) controls.append(guideLink(label, id, 'button secondary'));
  }
  related.replaceChildren(el('strong', '其他事项可按已有材料独立查看'), controls);
}

function renderGuide(path) {
  const current = path.at(-1);
  const node = current && nodeById.get(current.id);
  const choice = currentChoice(path);
  byId('guide-title').textContent = node?.title ?? '共同办理流程';
  byId('guide-intro').textContent = node?.task ?? '找到当前环节，展开检查要点与业务分支。';
  const crumb = byId('guide-crumb');
  crumb.replaceChildren(link('流程手册', '#guide'),
    el('span', node ? ' / ' + stageNames.get(node.stage) + (node.id.startsWith('D') ? ' / 扣款及授权争议' : '') : ' / 总览'));
  byId('guide-stage-list').replaceChildren(...stages.map(([id]) => tile(id, node?.stage)));
  byId('overview').hidden = Boolean(node);
  byId('active-guide').hidden = !node;
  if (!node) return;
  byId('map-title').textContent = '全流程分支总览';
  renderTrail(path);
  renderBranches(node, path, choice);
  renderDetails(node, path, choice);
  renderRelated(node);
}

function render(shouldFocus = false) {
  if (window.location.hash === '#main') return;
  const next = routeFrom(window.location.hash);
  const previousNode = shown?.path.at(-1);
  const nextNode = next.path.at(-1);
  for (const section of document.querySelectorAll('[data-page]')) {
    section.hidden = section.dataset.page !== next.page;
  }
  for (const action of document.querySelectorAll('.header-row nav a')) {
    if (action.getAttribute('href') === '#' + next.page) action.setAttribute('aria-current', 'page');
    else action.removeAttribute('aria-current');
  }
  if (next.page === 'guide') renderGuide(next.path);
  if (shouldFocus) {
    if (nextNode?.choice && nextNode.id === previousNode?.id && nextNode.choice !== previousNode.choice) {
      byId('detail-title').focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 730px)').matches) byId('detail-panel').scrollIntoView({ block:'start' });
    } else {
      byId(next.page + '-title').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }
  shown = next;
}

byId('home-stage-list').append(...stages.map(([id]) => tile(id)));
renderOverview();
renderCases();
renderSources();
window.addEventListener('hashchange', () => render(true));
render();
