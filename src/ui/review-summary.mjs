export const outcomes = {
  satisfied: ['材料支持要求已满足', 'ready'],
  shortfall: ['材料支持存在具体不足', 'review-gap'],
  indeterminate: ['现有材料暂不能判断', 'wait'],
  unchecked: ['未检查', 'neutral'],
  notApplicable: ['不适用', 'neutral'],
  recheck: ['待重新复核', 'active'],
};

const findings = {
  'D02-1': { outcome: 'satisfied', text: '模拟流水支持定位这笔争议交易。' },
  'D03-2': { outcome: 'shortfall', text: '已取得的模拟协议只覆盖账户 A，本笔扣款涉及账户 B。结果限于所核协议的覆盖范围。' },
  'D03-3': { outcome: 'indeterminate', text: '当前缺少扣款时的授权记录，现有材料暂不能判断本笔扣款是否在授权范围内。' },
  'D05-2': { outcome: 'satisfied', text: '材料支持确认退款目前待执行。当前检查范围是进度，仍需跟进实际到账。' },
  'D06-2': { outcome: 'satisfied', text: '模拟回执支持当前权限调整已生效，适用范围是本次权限调整。' },
};

export function ruleFinding(ruleId) {
  return findings[ruleId];
}

function confirmedFinding(record) {
  if (!record.optionId) return null;
  if (record.statusAfter?.reviewStatus === 'notApplicable' && record.recordText?.trim()) {
    return { outcome: 'notApplicable', text: '适用性理由 · ' + record.recordText };
  }
  return ruleFinding(record.ruleId);
}

export function reviewChecks(summary, scenario, nodeById) {
  const recordsByItem = new Map();
  for (const record of summary.records) {
    const result = confirmedFinding(record);
    if (!result) continue;
    if (!recordsByItem.has(record.itemId)) recordsByItem.set(record.itemId, new Map());
    recordsByItem.get(record.itemId).set(record.nodeId, { result, record });
  }
  const items = new Map(summary.items.map(item => [item.itemId, item]));
  return scenario.items.flatMap(preset => {
    const item = items.get(preset.itemId);
    const checked = recordsByItem.get(item.itemId) ?? new Map();
    const checkIds = new Set([preset.startNodeId, ...checked.keys()]);
    return Array.from(checkIds, id => {
      const previous = checked.get(id);
      if (item.status.reviewStatus === 'needsReview' && item.nodeId === id) {
        return { node: nodeById.get(id), item, record: previous?.record,
          outcome: 'recheck', text: '已补入模拟材料，本轮结论待重新确认。此前判断保留在历史记录。' };
      }
      if (previous) return { node: nodeById.get(id), item, record: previous.record, ...previous.result };
      return { node: nodeById.get(id), item, outcome: 'unchecked',
        text: '当前进展来自预设记录，本轮尚未对照材料确认。' };
    });
  });
}
