import { nodes } from './guide-data.mjs';

export const nodeById = new Map(nodes.map(node => [node.id, node]));

export function optionsFor(path) {
  const step = path.at(-1);
  const options = nodeById.get(step?.id)?.branches ?? [];
  const origin = path.at(-2)?.id;
  if (step?.id === 'G04' && nodeById.get(origin)?.stage === 'G03' && origin !== 'G03') {
    const target = origin === 'D03-review' ? 'D03' : origin;
    return options.map(option => option.id === 'facts' ? { ...option, next: target } : option);
  }
  if (step?.id === 'D04' && origin === 'D02') {
    return options.filter(option => option.id !== 'history-found');
  }
  if (step?.id === 'D04' && (origin === 'D03' || origin === 'D03-review')) {
    return options.filter(option => option.id !== 'transaction-found');
  }
  if (step?.id === 'G08' && origin) {
    const prior = path.at(-2);
    const source = nodeById.get(origin).branches.find(option => option.id === prior.choice);
    const target = source?.returnTo ?? (origin === 'D04' && source?.id === 'pending'
      ? { D02:'D02', D03:'D03', 'D03-review':'D03' }[path.at(-3)?.id]
      : undefined);
    if (target) {
      return [...options, {
        id:'resume', label:'已到原待办跟进或重开时点',
        action:'带上新取得的材料或进展记录，返回原待办对应节点复核。',
        next:target, rule:'G08-01 / ' + source.rule,
      }];
    }
  }
  return options;
}

export function currentChoice(path) {
  const step = path.at(-1);
  return optionsFor(path).find(branch => branch.id === step?.choice);
}

export function routeFrom(hash) {
  const [name, ...segments] = hash.replace(/^#/, '').split('/');
  if (name !== 'guide') {
    return { page: ['home', 'cases', 'sources'].includes(name) ? name : 'home', path: [] };
  }
  if (segments.length === 1 && (segments[0] === 'questions' || segments[0] === 'overview')) {
    return { page: 'guide', path: [], view: segments[0] };
  }
  const path = [];
  for (const segment of segments) {
    const [id, choice] = segment.split('~');
    const node = nodeById.get(id);
    if (!node || (path.length && currentChoice(path)?.next !== id)) break;
    path.push({ id, choice: undefined });
    if (optionsFor(path).some(branch => branch.id === choice)) path.at(-1).choice = choice;
  }
  return { page: 'guide', path };
}

export function guideHref(path = []) {
  return '#guide' + path.map(({ id, choice }) => '/' + id + (choice ? '~' + choice : '')).join('');
}

export function chooseBranch(path, choice) {
  const step = path.at(-1);
  if (!step || !optionsFor(path).some(branch => branch.id === choice)) return path;
  return [...path.slice(0, -1), { id: step.id, choice }];
}

export function followBranch(path) {
  const target = currentChoice(path)?.next;
  return target ? goTo(path, target) : path;
}

export function goTo(path, target) {
  if (!nodeById.has(target)) return path;
  const found = path.findIndex(step => step.id === target);
  if (found >= 0) return [...path.slice(0, found), { id: target }];
  return currentChoice(path)?.next === target ? [...path, { id: target }] : [{ id: target }];
}

export function goBack(path) {
  return path.at(-1)?.choice ? [...path.slice(0, -1), { id: path.at(-1).id }] : path.slice(0, -1);
}
