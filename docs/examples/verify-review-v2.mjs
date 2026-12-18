import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { reviewChecks } from '../../src/ui/review-summary.mjs';

const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
const fixture = JSON.parse(await readFile(new URL('../../data/scenarios/d-preview.json', import.meta.url), 'utf8'));
const scriptUrl = new URL('../../src/ui/workbench.js', import.meta.url).href;

class TestElement {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.events = {};
    this.attrs = {};
    this.dataset = {};
    this.hidden = false;
    this.disabled = false;
    this.text = '';
  }

  set textContent(value) { this.text = String(value); this.children = []; }
  get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attrs[name] = value; }
  addEventListener(name, handler) { this.events[name] = handler; }
  fire(name) { if (!this.disabled) this.events[name]?.(); }
  focus() { this.focused = true; }
  scrollIntoView() { this.scrolled = true; }
  showModal() { this.open = true; }
}

function descendants(node) {
  return [node, ...node.children.flatMap(descendants)];
}

function mount(hash = '') {
  const elements = new Map(Array.from(html.matchAll(/\sid="([^"]+)"/g), ([, id]) => [id, new TestElement()]));
  const pages = new Map(Array.from(html.matchAll(/data-page="([^"]+)"/g), ([, page]) => {
    const section = new TestElement('section');
    section.dataset.page = page;
    return [page, section];
  }));
  const get = id => {
    assert.ok(elements.has(id), 'Unknown element ' + id);
    return elements.get(id);
  };
  globalThis.document = {
    createElement: tag => new TestElement(tag), getElementById: get,
    querySelectorAll(selector) {
      if (selector === '[data-page]') return [...pages.values()];
      assert.equal(selector, '[data-choice]');
      return [...elements.values()].flatMap(descendants).filter(node => node.dataset.choice);
    },
  };
  globalThis.window = new TestElement();
  window.location = { hash };
  window.scrollTo = () => {};
  window.confirm = () => true;
  window.matchMedia = () => ({ matches: true });
  return { get, pages, visit: next => { window.location.hash = '#' + next; window.fire('hashchange'); } };
}

const tick = () => new Promise(resolve => setImmediate(resolve));
function branch(page, id) {
  const choice = page.get('flow-branches').children.map(lane => lane.children[0])
    .find(control => control.dataset.choice === id || control.dataset.kind === id);
  assert.ok(choice, 'Missing branch ' + id);
  choice.fire('click');
  return choice;
}

test('v2 dual entry, previews, evidence return, mixed conclusions and shared saved session', async () => {
  assert.match(html, /href="#review"/);
  assert.match(html, /href="#cases"/);
  assert.match(html, /href="#framework"/);
  assert.match(html, /A · 跨渠道承接与答复遗漏[\s\S]+?待接入/);
  assert.match(html, /B · 催收联系核查[\s\S]+?待接入/);
  assert.match(html, /C · 协商进度与困难支持[\s\S]+?待接入/);
  const slots = new Map();
  globalThis.localStorage = {getItem: key => slots.get(key) ?? null, setItem: (key, value) => slots.set(key, value), removeItem: key => slots.delete(key)};
  let fetches = 0;
  globalThis.fetch = async url => {
    assert.ok(url.pathname.endsWith('/data/scenarios/d-preview.json'));
    fetches += 1;
    return { ok: true, json: async () => structuredClone(fixture) };
  };

  let page = mount();
  await import(scriptUrl + '?test=v2-review');
  assert.equal(page.pages.get('home').hidden, false);
  assert.equal(fetches, 0);
  page.visit('review');
  assert.equal(page.pages.get('review').hidden, false);
  page.visit('review-d');
  await tick();
  assert.match(page.get('package-facts').textContent, /退款已安排/);
  assert.match(page.get('package-note').textContent, /预设办理状态/);
  assert.equal(page.get('start-workbench').href, '#run-review');
  assert.equal(slots.size, 0);
  page.visit('run-review');
  await tick();
  assert.equal(page.pages.get('workbench').hidden, false);
  assert.match(page.get('items').textContent, /未检查/);
  assert.match(page.get('current-node').textContent, /扣款当天的授权/);
  assert.match(page.get('details').textContent, /证明|可证明/);
  assert.equal(page.get('record-count').textContent, '0');
  page.get('show-summary').fire('click');
  assert.match(page.get('summary-body').textContent, /本轮尚未对照材料确认/);

  const blocked = branch(page, 'mismatch');
  assert.equal(blocked.dataset.availability, 'blocked');
  assert.match(page.get('details').textContent, /模拟历史签约记录/);
  assert.equal(page.get('confirm-action').disabled, true);
  branch(page, 'missing');
  assert.match(page.get('details').textContent, /现有材料暂不能判断/);
  assert.equal(page.get('record-count').textContent, '0');
  assert.equal(page.get('task-count').textContent, '1');
  assert.equal(page.get('detail-panel').scrolled, true);
  page.get('confirm-action').fire('click');
  assert.match(page.get('current-node').textContent, /补查历史授权/);
  assert.equal(page.get('task-count').textContent, '2');
  assert.match(page.get('tasks').textContent, /回点 · 核对扣款当天的授权/);
  assert.equal(page.get('record-count').textContent, '1');
  branch(page, 'evidence');
  assert.equal(page.get('record-count').textContent, '1');
  page.get('save-progress').fire('click');

  page = mount('#case-d');
  await import(scriptUrl + '?test=v2-reload');
  await tick();
  assert.equal(page.get('start-workbench').href, '#run-case');
  page.visit('run-case');
  await tick();
  assert.match(page.get('notice').textContent, /已恢复/);
  assert.equal(page.get('task-count').textContent, '2');
  assert.match(page.get('confirmed-path').textContent, /暂不能判断/);
  branch(page, 'evidence');
  page.get('confirm-action').fire('click');
  assert.match(page.get('current-node').textContent, /扣款当天的授权/);
  assert.match(page.get('confirmed-path').textContent, /已补证返回/);
  assert.equal(page.get('record-count').textContent, '2');
  page.get('show-summary').fire('click');
  assert.match(page.get('summary-body').textContent, /待重新复核/);
  branch(page, 'mismatch');
  page.get('confirm-action').fire('click');
  assert.equal(page.get('task-count').textContent, '1');
  assert.equal(page.get('record-count').textContent, '3');
  assert.match(page.get('items').textContent, /原有记录 · 调整已生效/);
  assert.match(page.get('items').textContent, /原有记录 · 退款已安排/);
  page.get('show-summary').fire('click');
  assert.match(page.get('summary-body').textContent, /材料支持存在具体不足/);
  assert.match(page.get('summary-body').textContent, /本轮引用 · 模拟历史签约记录、模拟交易流水/);
  assert.match(page.get('summary-body').textContent, /未检查/);
  assert.match(page.get('summary-body').textContent, /退款执行 · 待执行/);
  assert.match(page.get('summary-platform').textContent, /阶段小结/);
});

test('review mapping retains separate checkpoints and a recorded applicability reason', () => {
  const item = { itemId:'i1', nodeId:'other', status:{ reviewStatus:'reviewed' } };
  const scenario = { items:[{ itemId:'i1', startNodeId:'first' }] };
  const nodeById = new Map([['first', { id:'first' }], ['other', { id:'other' }]]);
  const records = [
    { itemId:'i1', nodeId:'first', optionId:'a', ruleId:'D02-1', statusAfter:{ reviewStatus:'reviewed' } },
    { itemId:'i1', nodeId:'other', optionId:'b', statusAfter:{ reviewStatus:'notApplicable' }, recordText:'该检查要求在模拟情景中没有相应事项。' },
  ];
  const checks = reviewChecks({ items:[item], records }, scenario, nodeById);
  assert.deepEqual(checks.map(check => check.outcome), ['satisfied','notApplicable']);
  assert.match(checks[1].text, /没有相应事项/);
  assert.equal(reviewChecks({ items:[item], records:[{ ...records[0], optionId:null }] }, scenario, nodeById)[0].outcome, 'unchecked');
});
