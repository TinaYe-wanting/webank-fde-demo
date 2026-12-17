import { INITIAL_STATUS, requireData, validateBundle, validateStatus } from './data.mjs';
import { browserStorage, readSavedCase, STORAGE_VERSION, storageKey, writeSavedCase } from './storage.mjs';

const copy = structuredClone;
const distinct = (values) => [...new Set(values)];
const activeTask = (task) => ['pending', 'sent', 'accepted'].includes(task.status);

function initialState(scenario) {
  return {
    caseId: scenario.caseId,
    activeItemId: scenario.items[0].itemId,
    items: scenario.items.map((item) => ({
      itemId: item.itemId, title: item.title, ownerRole: item.ownerRole, nodeId: item.startNodeId,
      materialRefs: distinct(item.materialRefs ?? []), dependencies: distinct(item.dependencies ?? []),
      status: { ...INITIAL_STATUS, ...item.status },
    })),
    tasks: [], records: [],
  };
}

function getItem(state, itemId) {
  const item = state.items.find((candidate) => candidate.itemId === itemId);
  requireData(item, `事项不存在：${itemId}。`);
  return item;
}

function getTask(state, taskId, kind) {
  const task = state.tasks.find((candidate) => candidate.taskId === taskId);
  requireData(task?.kind === kind, `找不到对应任务：${taskId}。`);
  return task;
}

function record(state, item, clock, fields) {
  const entry = {
    recordId: `${state.caseId}:record:${state.records.length + 1}`,
    caseId: state.caseId, itemId: item.itemId, nodeId: item.nodeId, optionId: null,
    ruleId: null, materialRefs: [], ownerRole: item.ownerRole, changedAt: clock(),
    nextNodeId: item.nodeId, statusAfter: copy(item.status), ...fields,
  };
  state.records.push(entry);
  return copy(entry);
}

function markForReview(state, itemIds) {
  for (const id of distinct(itemIds)) getItem(state, id).status.reviewStatus = 'needsReview';
}

function restoredStateIsValid(saved, scenario, nodes) {
  if (!saved || saved.caseId !== scenario.caseId || ![saved.items, saved.tasks, saved.records].every(Array.isArray)) return false;
  const itemIds = new Set(scenario.items.map(({ itemId }) => itemId));
  const materialIds = new Set(scenario.materials.map(({ id }) => id));
  const allKnown = (values, known) => Array.isArray(values) && values.every((id) => known.has(id));
  if (saved.items.length !== itemIds.size || !itemIds.has(saved.activeItemId)
    || new Set(saved.items.map((item) => item?.itemId)).size !== itemIds.size) return false;
  return saved.items.every((item) => {
    if (!item || !itemIds.has(item.itemId) || !nodes.has(item.nodeId)
      || !allKnown(item.materialRefs, materialIds) || !allKnown(item.dependencies, materialIds)) return false;
    try { validateStatus(item.status, item.itemId); } catch { return false; }
    return Object.keys(INITIAL_STATUS).every((name) => Object.hasOwn(item.status, name));
  }) && saved.tasks.every((task) => task && task.caseId === scenario.caseId && itemIds.has(task.itemId)
    && nodes.has(task.returnNodeId) && typeof task.taskId === 'string'
    && allKnown(task.affectedItemIds, itemIds) && allKnown(task.missingMaterials, materialIds)
    && (task.kind === 'evidence' || (task.kind === 'collaboration' && itemIds.has(task.targetItemId))))
    && saved.records.every((entry) => entry && entry.caseId === scenario.caseId && itemIds.has(entry.itemId)
      && nodes.has(entry.nodeId) && nodes.has(entry.nextNodeId));
}

export function createWorkbench(input, {
  storage = browserStorage(), clock = () => new Date().toISOString(),
} = {}) {
  const bundle = copy(input);
  const { nodes, cases, rules, sources } = validateBundle(bundle);
  let scenario;
  let state;

  function current() {
    requireData(state, '请先选择一个模拟工单。');
    return state;
  }

  function versions(selected) {
    return { storageVersion: STORAGE_VERSION, contractVersion: bundle.contractVersion,
      rulesVersion: bundle.rulesVersion, scenarioVersion: selected.scenarioVersion };
  }

  function atomic(change) {
    const draft = copy(current());
    const result = change(draft);
    state = draft;
    return result;
  }

  function unavailable(option, item, draft) {
    const required = option.requiresMaterials ?? [];
    const missing = required.filter((id) => !item.materialRefs.includes(id));
    if (missing.length) return `缺少材料：${missing.join('、')}。`;
    if (Object.entries(option.requiresStatuses ?? {}).some(([key, value]) => item.status[key] !== value)) {
      return '当前事项状态不符合该选项的适用条件。';
    }
    if (option.kind === 'requestEvidence') {
      const ids = new Set(scenario.materials.map(({ id }) => id));
      if (option.task.missingMaterials.some((id) => !ids.has(id))) return '模拟工单缺少对应的补查材料定义。';
      if (option.task.missingMaterials.every((id) => item.materialRefs.includes(id))) return '所列材料已全部补齐。';
    }
    if (option.kind === 'handoff' && !draft.items.some((candidate) =>
      candidate.itemId === option.task.targetItemId && candidate.itemId !== item.itemId)) return '工单中暂无适用的协办事项。';
    const referencedItems = [...(option.task?.affectedItemIds ?? []), ...(option.invalidateItemIds ?? [])];
    if (referencedItems.some((id) => !draft.items.some((candidate) => candidate.itemId === id))) {
      return '任务配置包含不存在的受影响事项。';
    }
    return null;
  }

  function openCase(caseId) {
    const selected = cases.get(caseId);
    requireData(selected, `找不到模拟工单：${caseId}。`);
    const saved = readSavedCase(storage, storageKey(caseId), versions(selected));
    if (saved.status === 'incompatible' || saved.status === 'error') return saved;
    if (saved.status === 'restored' && !restoredStateIsValid(saved.state, selected, nodes)) {
      return { status: 'error', message: '存档内容不完整或引用已变更，请确认后重开此工单。' };
    }
    scenario = selected;
    state = saved.status === 'restored' ? saved.state : initialState(scenario);
    return { status: saved.status === 'restored' ? 'restored' : 'started', state: copy(state) };
  }

  function resetCase(caseId, { confirmed = false } = {}) {
    requireData(cases.has(caseId), `找不到模拟工单：${caseId}。`);
    requireData(confirmed === true, '重置需要先确认，重置范围仅为所选工单。');
    try { storage.removeItem(storageKey(caseId)); }
    catch { return { status: 'error', message: '无法清除该工单存档，请检查浏览器存储权限。' }; }
    return openCase(caseId);
  }

  function getView(itemId = current().activeItemId) {
    const draft = current();
    const item = getItem(draft, itemId);
    const node = nodes.get(item.nodeId);
    return copy({
      item, node, materials: scenario.materials.filter(({ id }) => item.materialRefs.includes(id)),
      options: node.options.map((option) => ({ ...option, unavailableReason: unavailable(option, item, draft),
        sources: rules.get(option.ruleId).sourceRefs.map((id) => sources.get(id)) })),
    });
  }

  function createTask(draft, item, option, fromNodeId) {
    const spec = option.task;
    const kind = option.kind === 'requestEvidence' ? 'evidence' : 'collaboration';
    const existing = draft.tasks.find((task) => task.kind === kind && task.itemId === item.itemId
      && task.key === spec.key && task.targetItemId === (spec.targetItemId ?? null) && activeTask(task));
    if (existing) return { task: existing, reused: true };
    const task = {
      taskId: `${draft.caseId}:task:${draft.tasks.length + 1}`, caseId: draft.caseId, itemId: item.itemId,
      returnNodeId: spec.returnNodeId ?? fromNodeId, key: spec.key, kind, ownerRole: spec.ownerRole,
      targetItemId: spec.targetItemId ?? null, status: kind === 'evidence' ? 'pending' : 'sent',
      missingMaterials: distinct((spec.missingMaterials ?? []).filter((id) => !item.materialRefs.includes(id))),
      affectedItemIds: distinct(spec.affectedItemIds ?? [item.itemId]), ruleId: option.ruleId,
    };
    draft.tasks.push(task);
    return { task, reused: false };
  }

  function submit({ itemId, nodeId, optionId }) {
    return atomic((draft) => {
      const item = getItem(draft, itemId);
      requireData(item.nodeId === nodeId, '此事项已切换到其他节点，请刷新当前操作界面。');
      const option = nodes.get(nodeId).options.find(({ id }) => id === optionId);
      requireData(option, `找不到选项：${optionId}。`);
      const reason = unavailable(option, item, draft);
      requireData(!reason, reason);
      const taskResult = option.task ? createTask(draft, item, option, nodeId) : null;
      if (taskResult?.reused) return { status: 'reused', task: copy(taskResult.task) };
      item.status = { ...item.status, ...option.statusPatch };
      markForReview(draft, option.invalidateItemIds ?? []);
      item.dependencies = distinct([...item.dependencies, ...(option.requiresMaterials ?? [])]);
      item.nodeId = option.nextNodeId ?? nodeId;
      draft.activeItemId = itemId;
      const entry = record(draft, item, clock, { nodeId, optionId, ruleId: option.ruleId,
        kind: option.kind, taskId: taskResult?.task.taskId ?? null, recordText: option.recordText,
        materialRefs: copy(option.requiresMaterials ?? []), nextAction: option.actionText });
      return { status: 'applied', entry, task: taskResult ? copy(taskResult.task) : null };
    });
  }

  function resolveEvidence({ taskId, materialRefs }) {
    return atomic((draft) => {
      const task = getTask(draft, taskId, 'evidence');
      if (!activeTask(task)) return { status: 'reused', task: copy(task) };
      requireData(Array.isArray(materialRefs) && materialRefs.length && materialRefs.every((id) => task.missingMaterials.includes(id)),
        '请选择此任务列出的模拟补证材料。');
      const item = getItem(draft, task.itemId);
      const added = distinct(materialRefs.filter((id) => !item.materialRefs.includes(id)));
      if (!added.length) return { status: 'reused', task: copy(task) };
      item.materialRefs = distinct([...item.materialRefs, ...added]);
      const finished = task.missingMaterials.every((id) => item.materialRefs.includes(id));
      const dependents = draft.items.filter((candidate) => candidate.dependencies.some((id) => added.includes(id)));
      for (const dependent of dependents) {
        dependent.materialRefs = distinct([...dependent.materialRefs, ...added.filter((id) => dependent.dependencies.includes(id))]);
      }
      markForReview(draft, dependents.filter((candidate) => candidate.itemId !== item.itemId).map(({ itemId }) => itemId));
      const fromNode = item.nodeId;
      if (finished) {
        task.status = 'completed';
        item.nodeId = task.returnNodeId;
        markForReview(draft, [item.itemId, ...task.affectedItemIds]);
        draft.activeItemId = item.itemId;
      }
      const entry = record(draft, item, clock, { nodeId: fromNode, ruleId: task.ruleId, kind: 'evidenceReturn', taskId,
        materialRefs: added, recordText: finished ? '补证齐备，已返回原核查节点。' : '已补部分材料，待补查任务继续保留。',
        nextAction: finished ? '按证据重新核查。' : '继续跟进剩余材料。' });
      return { status: finished ? 'applied' : 'partial', task: copy(task), entry };
    });
  }

  function acceptCollaboration(taskId) {
    return atomic((draft) => {
      const task = getTask(draft, taskId, 'collaboration');
      if (task.status !== 'sent') return { status: 'reused', task: copy(task) };
      task.status = 'accepted';
      const item = getItem(draft, task.targetItemId);
      const entry = record(draft, item, clock, { ruleId: task.ruleId, kind: 'collaborationAccept', taskId,
        recordText: '协办已签收。', nextAction: '核查协办事项，向原任务回传结果。' });
      return { status: 'applied', task: copy(task), entry };
    });
  }

  function returnCollaboration({ taskId, result, affectedItemIds = [] }) {
    return atomic((draft) => {
      const task = getTask(draft, taskId, 'collaboration');
      if (task.status === 'completed') return { status: 'reused', task: copy(task) };
      requireData(task.status === 'accepted', '请先登记协办签收。');
      requireData(result?.summary?.trim() && result.stage?.trim() && result.effectiveAt?.trim()
        && result.clause?.trim() && result.ownerRole?.trim() && Array.isArray(result.pendingActions), '请填写结果、阶段、时点、条款、承接角色和待办。');
      const supportingItem = getItem(draft, task.targetItemId);
      requireData(Array.isArray(result.materialRefs) && result.materialRefs.length && result.materialRefs.every((id) => supportingItem.materialRefs.includes(id)),
        '回传至少需要一条协办事项已有的模拟材料。');
      requireData(Array.isArray(affectedItemIds) && affectedItemIds.every((id) => task.affectedItemIds.includes(id)), '回传重评事项超出了原任务范围。');
      const origin = getItem(draft, task.itemId);
      const fromNode = origin.nodeId;
      const impacted = distinct(affectedItemIds);
      task.status = 'completed';
      task.result = copy({ ...result, affectedItemIds: impacted });
      for (const id of distinct([origin.itemId, ...impacted])) {
        const item = getItem(draft, id);
        item.materialRefs = distinct([...item.materialRefs, ...result.materialRefs]);
      }
      markForReview(draft, impacted);
      if (impacted.includes(origin.itemId)) origin.nodeId = task.returnNodeId;
      draft.activeItemId = origin.itemId;
      const entry = record(draft, origin, clock, { nodeId: fromNode, ruleId: task.ruleId, kind: 'collaborationReturn', taskId,
        materialRefs: copy(result.materialRefs), recordText: result.summary,
        nextAction: impacted.length ? '按回传条款及适用时点重评受影响事项。' : '保留回传留痕，按原流程继续。' });
      return { status: 'applied', task: copy(task), entry };
    });
  }

  function getSummary() {
    const draft = current();
    return copy({
      kind: 'stageSummary', caseId: scenario.caseId, title: scenario.title, rulesVersion: bundle.rulesVersion,
      scenarioVersion: scenario.scenarioVersion, platformStatus: scenario.platformStatus ?? '未提供',
      items: draft.items, tasks: draft.tasks.filter(activeTask), records: draft.records,
      unresolvedItemIds: draft.items.filter(({ status }) => !['completed', 'notApplicable'].includes(status.businessStatus)
        || !['reviewed', 'notApplicable'].includes(status.reviewStatus)).map(({ itemId }) => itemId),
    });
  }

  return Object.freeze({
    listCases: () => copy(Array.from(cases.values(), ({ caseId, title, scenarioVersion }) => ({ caseId, title, scenarioVersion }))),
    openCase, resetCase, getState: () => copy(current()), getView, getSummary,
    selectItem(itemId) { getItem(current(), itemId); state.activeItemId = itemId; return getView(itemId); },
    submit, resolveEvidence, acceptCollaboration, returnCollaboration,
    save: () => writeSavedCase(storage, storageKey(current().caseId), versions(scenario), current()),
  });
}
