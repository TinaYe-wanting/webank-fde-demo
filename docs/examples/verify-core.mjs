import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkbench } from '../../src/core/workbench.mjs';
import { storageKey } from '../../src/core/storage.mjs';

const fixture = JSON.parse(await readFile(new URL('./rule-example.json', import.meta.url), 'utf8'));
const caseId = fixture.cases[0].caseId;
const itemId = 'history';
const nodeId = 'DEMO-CHECK';

function memoryStorage() {
  const items = new Map();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key) };
}

test('two-node example: blocked option, missing evidence, return to source, and linked record', () => {
  const app = createWorkbench(fixture, { storage: memoryStorage() });
  assert.equal(app.openCase(caseId).status, 'started');
  assert.ok(app.getView().options[0].unavailableReason);
  assert.throws(() => app.submit({ itemId, nodeId, optionId: 'supported' }), /缺少材料/);
  assert.equal(app.getState().records.length, 0);
  const independent = app.getView('independent').item;
  const missing = app.submit({ itemId, nodeId, optionId: 'missing' });
  assert.equal(missing.entry.ruleId, 'G03-02');
  assert.equal(missing.entry.nodeId, nodeId);
  assert.equal(missing.entry.nextNodeId, 'DEMO-SUMMARY');
  assert.equal(app.getView().item.status.reviewStatus, 'pendingEvidence');
  assert.throws(() => app.resolveEvidence({ taskId: missing.task.taskId, materialRefs: ['WRONG'] }), /模拟补证材料/);
  assert.equal(app.getSummary().tasks.length, 1);
  app.resolveEvidence({ taskId: missing.task.taskId, materialRefs: ['SIM-HISTORY'] });
  assert.equal(app.getView().node.id, nodeId);
  assert.equal(app.getView().item.status.reviewStatus, 'needsReview');
  assert.deepEqual(app.getView('independent').item, independent);
  assert.equal(app.resolveEvidence({ taskId: missing.task.taskId, materialRefs: ['SIM-HISTORY'] }).status, 'reused');
  const supported = app.submit({ itemId, nodeId, optionId: 'supported' });
  assert.deepEqual(supported.entry.materialRefs, ['SIM-HISTORY']);
  assert.equal(supported.entry.ruleId, 'G03-01');
  assert.equal(app.getState().records.length, 3);
});

test('V07 core: restore the same progress; platform completion still yields a stage summary', () => {
  const storage = memoryStorage();
  const first = createWorkbench(fixture, { storage });
  first.openCase(caseId);
  first.submit({ itemId, nodeId, optionId: 'missing' });
  assert.equal(first.save().status, 'saved');
  const reloaded = createWorkbench(fixture, { storage });
  assert.equal(reloaded.openCase(caseId).status, 'restored');
  assert.deepEqual(reloaded.getState(), first.getState());
  assert.equal(reloaded.getSummary().kind, 'stageSummary');
  assert.equal(reloaded.getSummary().platformStatus, '平台显示结束');
  assert.deepEqual(reloaded.getSummary().unresolvedItemIds, [itemId]);
  assert.equal(reloaded.getSummary().tasks.length, 1);
  reloaded.submit({ itemId, nodeId: 'DEMO-SUMMARY', optionId: 'summarize' });
  assert.deepEqual(reloaded.getSummary().unresolvedItemIds, [itemId]);
});

test('cases remain isolated; bad snapshots and failed writes are surfaced', () => {
  const bundle = structuredClone(fixture);
  bundle.cases.push({ ...bundle.cases[0], caseId: 'SIM-OTHER' });
  const storage = memoryStorage();
  const app = createWorkbench(bundle, { storage });
  app.openCase(caseId);
  app.submit({ itemId, nodeId, optionId: 'missing' });
  app.save();
  app.openCase('SIM-OTHER');
  app.save();
  assert.throws(() => app.resetCase(caseId), /需要先确认/);
  assert.equal(app.resetCase(caseId, { confirmed: true }).status, 'started');
  assert.notEqual(storage.getItem(storageKey('SIM-OTHER')), null);
  storage.setItem(storageKey(caseId), JSON.stringify({ contractVersion: '0' }));
  assert.equal(app.openCase(caseId).status, 'incompatible');
  storage.setItem(storageKey(caseId), 'bad JSON');
  assert.equal(app.openCase(caseId).status, 'error');
  storage.setItem = () => { throw new Error('storage blocked'); };
  assert.equal(app.save().status, 'error');
});

test('V06 core: deduplication, separate acceptance and return, only linked conclusions reopen', () => {
  const bundle = structuredClone(fixture);
  const scenario = bundle.cases[0];
  scenario.items.push({ itemId: 'cooperation', title: '模拟协办', ownerRole: '模拟协办人', startNodeId: 'DEMO-SUMMARY', materialRefs: ['SIM-HISTORY'] });
  bundle.rules.push({ id: 'X03', sourceRefs: ['COMMON-G03'] });
  bundle.nodes[0].options.push({ id: 'send', kind: 'handoff', label: '请求协办', ruleId: 'X03',
    actionText: '登记发出并等候接收', recordText: '已转交协办事项。',
    task: { key: 'd-c-demo', ownerRole: '模拟协办人', targetItemId: 'cooperation', returnNodeId: nodeId, affectedItemIds: [itemId] } });
  const app = createWorkbench(bundle, { storage: memoryStorage() });
  app.openCase(caseId);
  const independent = app.getView('independent').item;
  const inputs = { itemId, nodeId, optionId: 'send' };
  const { task } = app.submit(inputs);
  assert.equal(task.status, 'sent');
  assert.equal(app.submit(inputs).task.taskId, task.taskId);
  assert.equal(app.getState().tasks.length, 1);
  assert.equal(app.getState().records.length, 1);
  const payload = { taskId: task.taskId, result: { summary: '模拟协办回传', stage: '已确认', clause: '演练条款',
    effectiveAt: '2026-12-01', ownerRole: '模拟协办人', pendingActions: [], materialRefs: ['SIM-HISTORY'] }, affectedItemIds: [itemId] };
  assert.throws(() => app.returnCollaboration(payload), /签收/);
  assert.equal(app.acceptCollaboration(task.taskId).task.status, 'accepted');
  assert.throws(() => app.returnCollaboration({ ...payload, affectedItemIds: ['independent'] }), /超出/);
  const returned = app.returnCollaboration(payload);
  assert.equal(returned.task.caseId, caseId);
  assert.equal(returned.task.itemId, itemId);
  assert.equal(returned.entry.taskId, task.taskId);
  assert.equal(app.returnCollaboration(payload).status, 'reused');
  assert.equal(app.getView(itemId).item.status.reviewStatus, 'needsReview');
  assert.deepEqual(app.getView('independent').item, independent);
  assert.equal(app.getSummary().tasks.length, 0);
});

test('bundle rejects a duplicate node, unknown destination or rule, and unmarked simulation', () => {
  for (const [corrupt, pattern] of [
    [(bundle) => bundle.nodes.push(bundle.nodes[0]), /编号重复/],
    [(bundle) => { bundle.nodes[0].options[0].nextNodeId = 'NOWHERE'; }, /下一节点不存在/],
    [(bundle) => { bundle.nodes[0].options[0].ruleId = 'UNKNOWN'; }, /缺少规则/],
    [(bundle) => { bundle.cases[0].simulated = false; }, /标注模拟/],
  ]) {
    const bundle = structuredClone(fixture);
    corrupt(bundle);
    assert.throws(() => createWorkbench(bundle), pattern);
  }
});
