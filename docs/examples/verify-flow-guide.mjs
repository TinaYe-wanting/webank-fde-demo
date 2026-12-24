import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { stages, nodes, references } from '../../src/guide-data.mjs';
import { nodeById, routeFrom, guideHref, chooseBranch, followBranch, goTo, goBack, currentChoice, optionsFor } from '../../src/guide-state.mjs';

test('every published guide choice has a supported destination and a visible action', () => {
  assert.equal(nodeById.size, nodes.length);
  assert.equal(stages.length, 8);
  for (const node of nodes) {
    assert.ok(node.task && node.checks.length && node.materials.length);
    assert.equal(new Set(node.branches.map(branch => branch.id)).size, node.branches.length);
    for (const branch of node.branches) {
      assert.ok(branch.label && branch.action && branch.rule);
      assert.ok(nodeById.has(branch.next), branch.next);
      if (branch.returnTo) assert.ok(nodeById.has(branch.returnTo), branch.returnTo);
      assert.ok(references(node, branch).every(([[, , url], location]) => new URL(url).hostname === 'chatgpt.com' && location));
    }
  }
  assert.deepEqual(routeFrom('#guide/G03~collection/D02').path, [{ id:'G03', choice:'collection' }]);
  assert.equal(followBranch(routeFrom('#guide/G03~collection').path).at(-1).id, 'B01');
  assert.equal(followBranch(routeFrom('#guide/G03~hardship').path).at(-1).id, 'C01');
});

test('D flows from the common map through missing evidence, back to D03 and on to shared tasks', () => {
  let path = routeFrom('#guide/G03').path;
  path = followBranch(chooseBranch(path, 'debit'));
  assert.equal(path.at(-1).id, 'D02');
  path = followBranch(chooseBranch(path, 'located'));
  assert.equal(path.at(-1).id, 'D03');
  path = chooseBranch(path, 'missing');
  assert.equal(currentChoice(path).returnTo, 'D03');
  assert.equal(guideHref(routeFrom(guideHref(path)).path), guideHref(path));
  assert.equal(currentChoice(goBack(path)), undefined);
  assert.equal(currentChoice(chooseBranch(path, 'available')).id, 'available');
  path = followBranch(path);
  assert.equal(path.at(-1).id, 'D04');
  path = followBranch(chooseBranch(path, 'history-found'));
  assert.deepEqual(path.map(step => step.id), ['G03', 'D02', 'D03']);
  assert.equal(currentChoice(path), undefined);
  path = followBranch(chooseBranch(path, 'available'));
  path = followBranch(chooseBranch(path, 'mismatch'));
  assert.equal(path.at(-1).id, 'G04');
  assert.equal(followBranch(chooseBranch(path, 'established')).at(-1).id, 'G06');
  assert.equal(followBranch(chooseBranch(path, 'no-action')).at(-1).id, 'G05');
  assert.equal(followBranch(chooseBranch(path, 'facts')).at(-1).id, 'D03');
  assert.deepEqual(goTo(path, 'D05'), [{ id:'D05' }]);
  assert.deepEqual(goTo(path, 'D06'), [{ id:'D06' }]);
});

test('D04 restricts follow-up to the outstanding prerequisite and keeps the stage summary return point', () => {
  const missingTransaction = routeFrom('#guide/D02~unlocated/D04').path;
  assert.deepEqual(optionsFor(missingTransaction).map(option => option.id), ['transaction-found', 'pending']);
  assert.deepEqual(routeFrom('#guide/D02~unlocated/D04~history-found/D03').path, missingTransaction);
  assert.equal(followBranch(chooseBranch(missingTransaction, 'transaction-found')).at(-1).id, 'D02');
  const paused = followBranch(chooseBranch(missingTransaction, 'pending'));
  assert.equal(paused.at(-1).id, 'G08');
  assert.equal(followBranch(chooseBranch(paused, 'resume')).at(-1).id, 'D02');
  const missingHistory = routeFrom('#guide/D02~located/D03~missing/D04').path;
  assert.deepEqual(optionsFor(missingHistory).map(option => option.id), ['history-found', 'pending']);
  assert.equal(followBranch(chooseBranch(missingHistory, 'history-found')).at(-1).id, 'D03');
});

test('page activates guide controls and switches a branch without persisting a work record', async () => {
  class Element {
    constructor() { this.children=[]; this.dataset={}; this.events={}; this.attrs={}; this.text=''; }
    set textContent(value) { this.text=value; this.children=[]; }
    get textContent() { return this.text+this.children.map(node => node.textContent).join(''); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children=children; }
    setAttribute(name,value) { this.attrs[name]=value; }
    getAttribute(name) { return this.attrs[name]; }
    removeAttribute(name) { delete this.attrs[name]; }
    addEventListener(name,callback) { this.events[name]=callback; }
    focus() {}
    scrollIntoView() {}
  }
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
  const ids = new Map(Array.from(html.matchAll(/\sid="([^"]+)"/g), ([, id]) => [id,new Element()]));
  const pages = new Map(Array.from(html.matchAll(/data-page="([^"]+)"/g), ([, page]) => {
    const section=new Element();
    section.dataset.page=page;
    return [page,section];
  }));
  globalThis.document = {
    createElement: () => new Element(),
    getElementById(id) { const target=ids.get(id); assert.ok(target,id); return target; },
    querySelectorAll(selector) { return selector==='[data-page]' ? [...pages.values()] : []; },
  };
  globalThis.window = new Element();
  window.location={hash:''};
  window.scrollTo=()=>{};
  window.matchMedia=()=>({matches:true});
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, get(){ throw new Error('The reading guide must not access storage'); } });
  const visit = hash => { window.location.hash=hash; window.events.hashchange(); };
  await import('../../src/guide.mjs');
  assert.equal(pages.get('home').hidden, false);
  assert.match(html, /href="#guide"[^>]*>进入流程手册/);
  assert.equal(ids.get('home-stage-list').children.length, 8);
  visit('#guide');
  assert.equal(ids.get('overview').hidden,false);
  assert.match(ids.get('overview').textContent,/扣款及授权争议/);
  visit('#guide/G03~debit/D02~located/D03~missing');
  assert.equal(ids.get('overview').hidden,true);
  assert.match(ids.get('branch-map').textContent,/材料或进展更新后回 D03/);
  assert.match(ids.get('detail-body').textContent,/历史协议版本、签约及变更记录/);
  assert.match(ids.get('detail-body').textContent,/D03-3 \/ D04-2/);
  assert.match(ids.get('related').textContent,/退款执行/);
  visit('#guide/G03~debit/D02~located/D03~available');
  assert.doesNotMatch(ids.get('detail-body').textContent,/证据暂缺/);
  assert.match(ids.get('detail-body').textContent,/对照历史授权记录/);
  visit('#guide/G05~omission');
  assert.match(ids.get('detail-body').textContent,/定位漏答项/);
  assert.match(ids.get('branch-map').textContent,/收到异议时进入/);
  visit('#cases');
  assert.match(ids.get('case-list').textContent,/案例 D/);
  visit('#sources');
  assert.match(ids.get('source-list').textContent,/共同办理框架/);
});
