export const CONTRACT_VERSION = '1.0.0';

export const STATUS_VALUES = Object.freeze({
  evidenceStatus: Object.freeze(['unchecked', 'sufficient', 'insufficient', 'conflicting', 'notApplicable']),
  businessStatus: Object.freeze(['pending', 'waiting', 'inProgress', 'confirmed', 'awaitingExecution', 'applied', 'completed', 'notApplicable']),
  reviewStatus: Object.freeze(['unchecked', 'pendingEvidence', 'pendingCollaboration', 'needsReview', 'reviewed', 'notApplicable']),
});

export const INITIAL_STATUS = Object.freeze({ evidenceStatus: 'unchecked', businessStatus: 'pending', reviewStatus: 'unchecked' });
const ACTIONS = ['navigate', 'requestEvidence', 'handoff', 'stageSummary'];

export function requireData(condition, message) {
  if (!condition) throw new Error(message);
}

export function indexBy(rows, field, name) {
  requireData(Array.isArray(rows), `${name} 必须为数组。`);
  const result = new Map();
  for (const row of rows) {
    const id = row?.[field];
    requireData(typeof id === 'string' && id.trim(), `${name} 缺少 ${field}。`);
    requireData(!result.has(id), `${name} 的编号重复：${id}。`);
    result.set(id, row);
  }
  return result;
}

export function validateStatus(values, location) {
  requireData(values && typeof values === 'object' && !Array.isArray(values), `${location} 的状态必须为对象。`);
  for (const [name, value] of Object.entries(values)) {
    requireData(Object.hasOwn(STATUS_VALUES, name) && STATUS_VALUES[name].includes(value), `${location} 的状态无效：${name}=${value}。`);
  }
}

function validateRefs(refs, index, location) {
  requireData(Array.isArray(refs), `${location} 必须为数组。`);
  for (const id of refs) requireData(index.has(id), `${location} 引用了不存在的编号：${id}。`);
}

export function validateBundle(bundle) {
  requireData(bundle?.contractVersion === CONTRACT_VERSION, '数据接口版本不兼容。');
  requireData(typeof bundle.rulesVersion === 'string' && bundle.rulesVersion.trim(), '缺少规则版本。');
  const nodes = indexBy(bundle.nodes, 'id', '节点');
  const cases = indexBy(bundle.cases, 'caseId', '模拟工单');
  const sources = indexBy(bundle.sources, 'id', '规则来源');
  const rules = indexBy(bundle.rules, 'id', '规则');
  requireData(nodes.size && cases.size && sources.size && rules.size, '模拟数据缺少节点、工单、规则或来源。');
  for (const rule of rules.values()) validateRefs(rule.sourceRefs, sources, `规则 ${rule.id} 的来源`);
  for (const node of nodes.values()) {
    requireData(/^G0[1-8]$/.test(node.stageId), `节点 ${node.id} 缺少有效的 G01–G08 分类。`);
    requireData(node.title?.trim() && node.question?.trim(), `节点 ${node.id} 缺少标题或问题。`);
    requireData(Array.isArray(node.materials), `节点 ${node.id} 的材料要求必须为数组。`);
    for (const material of node.materials) {
      requireData(material.name && material.purpose && material.ifMissing, `节点 ${node.id} 的材料要求需包含名称、证明目标和缺失处理。`);
    }
    for (const option of indexBy(node.options, 'id', `节点 ${node.id} 的选项`).values()) {
      const where = `${node.id}/${option.id}`;
      requireData(ACTIONS.includes(option.kind), `${where} 的动作无效。`);
      requireData(option.label && option.actionText && option.recordText && rules.has(option.ruleId), `${where} 缺少规则、动作或记录。`);
      validateStatus(option.statusPatch ?? {}, where);
      validateStatus(option.requiresStatuses ?? {}, where);
      for (const field of ['requiresMaterials', 'invalidateItemIds']) {
        const values = option[field] ?? [];
        requireData(Array.isArray(values) && values.every((id) => typeof id === 'string' && id.trim()), `${where} 的 ${field} 必须为编号数组。`);
      }
      if (option.kind === 'navigate' || option.nextNodeId != null) {
        requireData(nodes.has(option.nextNodeId), `${where} 的下一节点不存在。`);
      }
      if (option.kind === 'requestEvidence' || option.kind === 'handoff') {
        requireData(option.task?.key && option.task.ownerRole, `${where} 缺少任务标识或承接角色。`);
        requireData(!option.task.returnNodeId || nodes.has(option.task.returnNodeId), `${where} 的回点不存在。`);
        requireData(Array.isArray(option.task.affectedItemIds ?? []), `${where} 的受影响事项必须为编号数组。`);
      } else {
        requireData(!option.task, `${where} 的操作不能创建待办。`);
      }
      if (option.kind === 'requestEvidence') {
        requireData(Array.isArray(option.task.missingMaterials) && option.task.missingMaterials.length, `${where} 未指定需要补查的材料。`);
      }
      if (option.kind === 'handoff') requireData(option.task.targetItemId, `${where} 未指定协办事项。`);
      if (option.kind === 'stageSummary') {
        requireData(option.nextNodeId == null && !Object.keys(option.statusPatch ?? {}).length
          && !option.invalidateItemIds?.length, `${where} 的阶段小结不能移动事项或改变状态。`);
      }
    }
  }
  for (const scenario of cases.values()) {
    requireData(scenario.simulated === true && scenario.scenarioVersion && scenario.title, `工单 ${scenario.caseId} 需标注模拟、情景版本和标题。`);
    const materials = indexBy(scenario.materials, 'id', `工单 ${scenario.caseId} 的材料`);
    for (const material of materials.values()) {
      requireData(material.simulated === true && material.name && material.summary && material.eventAt
        && material.proves && material.limits, `材料 ${material.id} 缺少模拟标识或证明范围。`);
    }
    const items = indexBy(scenario.items, 'itemId', `工单 ${scenario.caseId} 的事项`);
    requireData(items.size, `工单 ${scenario.caseId} 没有事项。`);
    for (const item of items.values()) {
      requireData(item.title && item.ownerRole && nodes.has(item.startNodeId), `事项 ${item.itemId} 缺少标题、承接角色或有效起点。`);
      validateStatus(item.status ?? {}, item.itemId);
      validateRefs(item.materialRefs ?? [], materials, `事项 ${item.itemId} 的初始材料`);
      validateRefs(item.dependencies ?? [], materials, `事项 ${item.itemId} 的依赖材料`);
    }
  }
  return { nodes, cases, rules, sources };
}
