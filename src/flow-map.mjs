import { stages, optionAnnotations } from './guide-data.mjs';
import { nodeById, optionsFor, currentChoice, chooseBranch, followBranch, guideHref } from './guide-state.mjs';

const width = 760;
const stageNames = new Map(stages);
const icons = {
  walked: '已走路线',
  current: '当前节点',
  upcoming: '所选下一步',
  return: '其他去向或回查',
};
const moduleNames = { B: '催收及债务联系争议', C: '还款协商与困难支持', D: '扣款及授权争议' };
const debitTitles = {
  D02: '定位争议扣款交易',
  D03: '核对扣款当天的授权',
  'D03-review': '对照历史授权记录',
  D04: '补查交易或授权材料',
  D05: '退款执行',
  D06: '当前代扣权限',
  D07: '协商与减免衔接',
};
const debitResults = {
  covered: '材料支持覆盖本笔交易',
  mismatch: '材料明确显示不匹配',
  conflict: '材料不足或冲突，暂无法判断',
};

function create(tag, label, className) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  if (className) element.className = className;
  return element;
}

function svg(tag, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

export function renderFlowMap(container, path) {
  const current = path.at(-1)?.id;
  const choice = currentChoice(path);
  const activeModule = path.slice().reverse().find(step => /^[BCD]/.test(step.id))?.id[0];
  const chart = create('div', '', 'flow-chart');
  const viewport = create('div', '', 'flow-viewport');
  const wires = svg('svg', { 'aria-hidden': 'true', class: 'flow-wires' });
  const ink = svg('g');
  const defs = svg('defs');
  for (const [key, color] of [['default', '#7f99a9'], ['active', '#0a6a87']]) {
    const marker = svg('marker', { id: 'flow-arrow-' + key, viewBox: '0 0 8 8', markerWidth: 7, markerHeight: 7, refX: 7, refY: 4, orient: 'auto' });
    marker.append(svg('path', { d: 'M 1 1 L 7 4 L 1 7', fill: 'none', stroke: color, 'stroke-width': 1.35 }));
    defs.append(marker);
  }
  wires.append(defs, ink);
  chart.append(wires);
  viewport.append(chart);
  const positions = new Map();
  const boxes = [];
  const emphasis = [];
  const currentOptions = optionsFor(path);

  function put(element, x, y, w, h) {
    boxes.push({ element, x, y, w, h });
    chart.append(element);
  }

  function wire(points, tone = 'other') {
    const active = tone === 'walked' || tone === 'upcoming';
    const shape = svg('polyline', {
      points: points.map(point => point.join(',')).join(' '),
      class: 'flow-wire ' + tone,
      'marker-end': 'url(#flow-arrow-' + (active ? 'active' : 'default') + ')',
    });
    if (active) emphasis.push(shape);
    else ink.append(shape);
  }

  function choicePath(id, branchId) {
    const stepIndex = path.findIndex(step => step.id === id);
    return chooseBranch(stepIndex < 0 ? [{ id }] : path.slice(0, stepIndex + 1), branchId);
  }

  function transition(from, branchId, points, settings = {}) {
    const active = from === current;
    const stepIndex = path.findIndex(step => step.id === from);
    const branches = stepIndex < 0 ? nodeById.get(from).branches : optionsFor(path.slice(0, stepIndex + 1));
    const option = branches.find(item => item.id === branchId);
    if (!option) return;
    const visited = path.some((step, i) => i < path.length - 1 && step.id === from && step.choice === branchId);
    const selected = active && choice?.id === branchId;
    const tone = visited ? 'walked' : selected ? settings.selectedTone ?? 'upcoming' : settings.return ? 'return' : 'other';
    wire(points, tone);
    if (settings.label) {
      const [text, x, y, w] = settings.label;
      const label = create(active ? 'a' : 'span', text, 'flow-wire-label' + (selected || visited ? ' active' : ''));
      if (active) {
        label.href = guideHref(choicePath(from, branchId));
        label.setAttribute('aria-label', option.label);
      }
      put(label, x, y, w, 18);
    }
  }

  function split(points, tone = 'other') {
    wire(points, tone);
  }

  function node(id, x, y, w, h, settings = {}) {
    const index = path.findIndex(step => step.id === id);
    const isCurrent = current === id;
    const isNext = choice?.next === id && !isCurrent;
    const status = isCurrent ? 'current' : isNext ? 'upcoming' : index >= 0 ? 'walked' : settings.tone ?? 'other';
    const href = settings.href ?? (isNext ? guideHref(followBranch(path)) : guideHref(index < 0 ? [{ id }] : path.slice(0, index + 1)));
    const card = create(isCurrent ? 'div' : 'a', '', 'flow-card ' + status);
    if (isCurrent) card.setAttribute('aria-current', 'step');
    else card.href = href;
    const code = settings.caption ?? id.split('-')[0];
    const meta = isCurrent ? code + ' · 当前节点' : isNext ? code + ' · 所选下一步' : code;
    card.append(create('small', meta), create('strong', settings.text ?? nodeById.get(id).title));
    put(card, x, y, w, h);
    positions.set(id, { x, y, w, h });
    return card;
  }

  function branchCard(from, option, x, y, w, h, settings = {}) {
    const visited = path.some((step, i) => i < path.length - 1 && step.id === from && step.choice === option.id);
    const selected = from === current && choice?.id === option.id;
    const card = create('a', '', 'flow-card flow-condition' + (selected || visited ? ' picked' : ''));
    const optionPath = choicePath(from, option.id);
    card.href = guideHref(optionPath);
    card.setAttribute('aria-label', option.label);
    if (selected) card.setAttribute('aria-current', 'true');
    if (selected || visited) card.append(create('small', selected ? '已选' : '已走路线'));
    card.append(create('strong', settings.text ?? optionAnnotations[option.rule]?.mapLabel ?? option.label));
    if (settings.showTarget) {
      const target = nodeById.get(option.next);
      card.append(create('small', (option.next === from || positions.has(option.next) ? '→ ' : '下一步 · ') +
        target.id.split('-')[0] + ' ' + (stageNames.get(target.id) ?? target.title)));
    }
    if (option.returnTo && settings.showTarget) card.append(create('small', '取得材料或进展后回 ' + option.returnTo));
    put(card, x, y, w, h);
  }

  function top() {
    const intake = ['G01', 'G02', 'G03'];
    intake.forEach((id, index) => node(id, 8 + index * 253, 8, 234, 48, { text: stageNames.get(id) }));
    const intakeChoice = path.find(step => step.id === 'G01')?.choice;
    transition('G01', intakeChoice === 'new' ? 'new' : 'linked', [[242,32],[261,32]]);
    transition('G02', 'assigned', [[495,32],[514,32]]);
    const items = nodeById.get('G03').branches;
    items.forEach((option, index) => {
      const module = option.next[0];
      const x = 8 + index * 253;
      const mid = x + 117;
      const chosen = current === 'G03' && choice?.id === option.id;
      const scope = { id: 'G03', choice: option.id };
      const heading = create('a', '', 'flow-card module' + (activeModule === module || chosen ? ' open' : ''));
      heading.append(create('small', activeModule === module ? '已展开的业务分支' : chosen ? '所选下一步' : '业务分支'), create('strong', option.label));
      heading.href = current === 'G03' ? guideHref(followBranch(chooseBranch(path, option.id))) : guideHref([scope, { id: option.next }]);
      if (chosen) heading.setAttribute('aria-current', 'true');
      put(heading, x, 82, 234, 45);
      transition('G03', option.id, index === 2
        ? [[631,56],[631,82]]
        : [[631,56],[631,68],[mid,68],[mid,82]]);
    });
  }

  function debit() {
    const parallel = create('div', '', 'flow-card flow-parallel');
    parallel.append(create('strong', '可按事项并行推进'));
    for (const id of ['D05', 'D06', 'D07']) {
      const accessory = create('a', id + ' ' + debitTitles[id], id === current ? 'here' : '');
      accessory.href = guideHref([{ id }]);
      if (current === id) accessory.setAttribute('aria-current', 'step');
      parallel.append(accessory);
    }
    put(parallel, 8, 174, 171, 133);
    node('D02', 200, 150, 249, 45, { text: debitTitles.D02 });
    node('D03', 200, 220, 249, 45, { text: debitTitles.D03 });
    node('D04', 514, 221, 222, 61, { text: debitTitles.D04 });
    node('D03-review', 200, 292, 249, 48, { text: debitTitles['D03-review'] });
    const moduleTone = path.some(step => step.id === 'D02') ? 'walked' : 'other';
    split([[631,127],[631,137],[325,137],[325,150]], moduleTone);
    transition('D02', 'located', [[325,195],[325,220]]);
    transition('D02', 'unlocated', [[449,160],[579,160],[579,221]], { label: ['交易材料待补',455,143,116] });
    transition('D03', 'missing', [[449,234],[514,234]], { label: ['缺授权',452,216,59] });
    transition('D03', 'available', [[325,265],[325,292]], { label: ['已有历史记录',333,268,114] });
    transition('D04', 'transaction-found', [[663,221],[663,187],[449,187]], { return: true, label: ['补交易回 D02',465,188,109] });
    transition('D04', 'history-found', [[514,255],[449,255]], { return: true, label: ['回 D03',452,259,58] });

    for (const [index, option] of nodeById.get('D03-review').branches.entries()) {
      const x = 8 + index * 251;
      const mid = x + 116;
      transition('D03-review', option.id, [[325,340],[325,360],[mid,360],[mid,383]], { selectedTone:'walked' });
      branchCard('D03-review', option, x, 383, 232, 48, { text: debitResults[option.id] });
      const branchIsSelected = current === 'D03-review' && choice?.id === option.id;
      const tone = branchIsSelected ? 'upcoming' : option.next === 'D04' ? 'return' : 'other';
      if (option.next === 'D04') wire([[742,408],[751,408],[751,270],[736,270]], tone);
      else wire([[mid,431],[mid,449 + index * 9],[86 + index * 24,449 + index * 9],[86 + index * 24,480]], tone);
    }
    const paused = path.some((step, index) => step.id === 'D04' && step.choice === 'pending' && index < path.length - 1);
    if (current === 'D04' || paused) {
      const pending = nodeById.get('D04').branches.find(option => option.id === 'pending');
      transition('D04', pending.id, [[695,282],[695,302],[665,302],[665,316]], { selectedTone:'walked' });
      branchCard('D04', pending, 532, 316, 201, 51);
      wire([[733,342],[756,342],[756,468],[658,468],[658,480]], paused ? 'walked' : choice?.id === 'pending' ? 'upcoming' : 'other');
    }
  }

  function moduleNodes() {
    if (activeModule !== 'B' && activeModule !== 'C') return;
    const ids = activeModule === 'B' ? ['B01', 'B04'] : ['C01', 'C02', 'C05'];
    const compact = { B01:'核查主体与行为', C01:'识别咨询或申请', C02:'核对政策与材料' };
    ids.forEach((id, index) => node(id, 8 + index * 253, 163, 234, 51, { text: compact[id] }));
    const [entry, next] = ids;
    const x = activeModule === 'B' ? 125 : 378;
    wire([[x,127],[x,144],[125,144],[125,163]], path.some(step => step.id === entry) ? 'walked' : 'other');
    const routeIds = nodeById.get(entry).branches.filter(option => option.next === next);
    const displayed = routeIds.find(option => (entry === current && option.id === choice?.id) ||
      path.some(step => step.id === entry && step.choice === option.id)) ?? routeIds[0];
    transition(entry, displayed.id, [[242,187],[261,187]]);
  }

  function common(y) {
    const names = { G04:'处理意见', G05:'逐项告知', G06:'核验执行', G07:'异议处理与回查', G08:'阶段小结与汇总' };
    const end = ['G04', 'G05', 'G06', 'G08'];
    end.forEach((id, index) => node(id, 8 + index * 190, y, 170, 49, { text:names[id] }));
    node('G07', 198, y + 104, 284, 50, { text:names.G07 });
    transition('G04', 'no-action', [[178,y+24],[198,y+24]]);
    transition('G04', 'established', [[92,y+49],[92,y+67],[469,y+67],[469,y+49]]);
    transition('G06', 'done', [[558,y+24],[578,y+24]]);
    transition('G05', 'answered', [[345,y],[345,y-9],[690,y-9],[690,y]]);
    transition('G05', 'questions', [[275,y+49],[275,y+104]], { label: ['收到异议时进入',285,y+77,140] });
  }

  function optionFan(y) {
    if (!current) return y;
    if (['G03','D02','D03','D03-review','D04'].includes(current)) return y;
    if (!positions.has(current)) node(current, 245, y, 270, 48);
    if (!currentOptions.length) return Math.max(y, positions.get(current).y + positions.get(current).h + 7);
    const origin = positions.get(current);
    const base = Math.max(y, origin.y + origin.h + 16);
    const columns = Math.min(3, currentOptions.length);
    const size = Math.floor((744 - (columns - 1) * 14) / columns);
    const rowHeight = 102;
    const totalRows = Math.ceil(currentOptions.length / columns);
    const xStart = origin.x + origin.w / 2;
    const yStart = origin.y + origin.h;
    const rail = origin.x > 500 ? 755 : 2;
    const needsRail = base - yStart > 44;
    for (const [index, option] of currentOptions.entries()) {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const x = 8 + col * (size + 14);
      const cardY = base + 26 + row * rowHeight;
      const mid = x + size / 2;
      const points = row === 0
        ? needsRail ? [[xStart,yStart],[xStart,yStart+7],[rail,yStart+7],[rail,cardY-11],[mid,cardY-11],[mid,cardY]]
          : [[xStart,yStart],[xStart,cardY-11],[mid,cardY-11],[mid,cardY]]
        : [[xStart,yStart],[xStart,yStart+7],[rail,yStart+7],[rail,cardY-11],[mid,cardY-11],[mid,cardY]];
      transition(current, option.id, points, { selectedTone:'upcoming', return: option.next === current || Boolean(option.returnTo) });
      branchCard(current, option, x, cardY, size, 78, { showTarget:true });
    }
    return base + 26 + totalRows * rowHeight - 17;
  }

  top();
  if (activeModule === 'D') debit();
  else moduleNodes();

  const commonY = activeModule === 'D' ? 480 : activeModule ? 252 : 174;
  common(commonY);
  const bottom = commonY + 154;
  const height = Math.max(bottom + 12, optionFan(bottom + 12) + 9);
  ink.append(...emphasis);
  chart.style.aspectRatio = width + ' / ' + height;
  wires.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  for (const { element, x, y, w, h } of boxes) {
    element.style.left = x / width * 100 + '%';
    element.style.top = y / height * 100 + '%';
    element.style.width = w / width * 100 + '%';
    element.style.height = h / height * 100 + '%';
  }

  const caption = create('p', activeModule
    ? 'G01–G08 共同流程，当前展开' + moduleNames[activeModule] + '。'
    : '按事项进入业务核查，收到异议后可回查相关环节。', 'flow-caption');
  const legend = create('ul', '', 'flow-legend');
  for (const [key, text] of Object.entries(icons)) {
    const item = create('li', text);
    item.prepend(create('span', '', key));
    legend.append(item);
  }
  container.replaceChildren(caption, legend, viewport);
}
