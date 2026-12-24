import { stages, cases, sources, references, optionAnnotations } from './guide-data.mjs';
import { nodeById, routeFrom, currentChoice, optionsFor, guideHref, chooseBranch, followBranch, goBack } from './guide-state.mjs';
import { renderFlowMap } from './flow-map.mjs';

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

function detailSection(title, content) {
  const section = el('section', '', 'detail-section');
  section.append(el('h3', title), content);
  return section;
}

function renderDetails(node, path, choice) {
  byId('detail-title').textContent = node.title;
  const showRuleBesideOption = node.id === 'G01' || node.id === 'G02';
  const checks = el('ul');
  for (const check of node.checks) checks.append(el('li', check));
  const body = [detailSection('本步要做什么', el('p', node.task)), detailSection('对照检查什么', checks)];
  const options = optionsFor(path);
  if (options.length) {
    const controls = el('div', '', 'choice-list');
    for (const option of options) {
      const control = link('', guideHref(chooseBranch(path, option.id)), 'diagram-node choice-card');
      const nextTitle = showRuleBesideOption && option.next === node.id ? '补齐信息后回本步' : nodeById.get(option.next).title;
      const annotation = optionAnnotations[option.rule];
      control.append(el('strong', option.label));
      if (annotation) control.append(el('small', annotation.note));
      control.append(el('small', '下一步 · ' + nextTitle + (showRuleBesideOption ? '｜规则 ' + option.rule : '')));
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
  if (choice && showRuleBesideOption) {
    reference.append(el('p', '《整合手册Demo统一规则表》 · ' + choice.rule, 'muted'));
  }
  for (const [[title, , url], section] of references(node, choice)) {
    const citation = el('p');
    citation.append(link(title, url, 'text-back'), el('span', ' · ' + section));
    reference.append(citation);
  }
  body.push(reference);
  byId('detail-body').replaceChildren(...body);
}

const guideViews = {
  start: ['你想从哪里开始检查？', '先选一种检查方式。'],
  questions: ['你想核对哪个问题？', '选最接近的一项，直接查看该检查点。'],
  overview: ['完整办理流程', '点击图上的节点，查看对应的检查要点。'],
};

function renderGuide(path, view = 'start') {
  const current = path.at(-1);
  const node = current && nodeById.get(current.id);
  const choice = currentChoice(path);
  const [title, intro] = guideViews[view];
  byId('guide-title').textContent = node?.title ?? title;
  byId('guide-intro').textContent = node?.task ?? intro;
  const crumb = byId('guide-crumb');
  crumb.replaceChildren(link('首页', '#home'), el('span', ' / '),
    view === 'start' && !node ? el('span', '流程手册') : link('流程手册', '#guide'));
  if (node) crumb.append(el('span', ' / ' + stageNames.get(node.stage) + (node.id.startsWith('D') ? ' / 扣款及授权争议' : '')));
  const overview = byId('overview');
  byId('guide-entry').hidden = Boolean(node) || view !== 'start';
  byId('guide-questions').hidden = view !== 'questions';
  overview.hidden = view !== 'overview';
  byId('active-guide').hidden = !node;
  if (view === 'overview') renderFlowMap(overview, []);
  if (!node) return;
  renderTrail(path);
  renderFlowMap(byId('branch-map'), path);
  renderDetails(node, path, choice);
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
  if (next.page === 'guide') renderGuide(next.path, next.view);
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

renderCases();
renderSources();
window.addEventListener('hashchange', () => render(true));
render();
