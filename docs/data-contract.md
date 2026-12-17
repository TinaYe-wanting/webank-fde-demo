# 共用数据接口

接口版本 `1.0.0`，待组内确认。业务规则版本 `COMMON-v0.1`。存档结构版本 `1`。共同办理框架定义业务判断，统一规则表提供规则编号和走查映射。本文件定义数据和程序怎么配合。

## 数据包

`loadWorkbench(bundleUrl)` 接收一个完整 JSON 数据包的 URL。也可以由页面按团队约定加载共同节点、各业务模块和模拟工单后组装相同结构，再调用 `createWorkbench(bundle)`。模块可分文件维护。全站节点 ID、规则 ID、来源 ID 和工单 ID 分别唯一。事项和材料 ID 在各工单内唯一。引用使用已有编号。

| 结构 | 必填字段与类型 | 其他字段及含义 |
| --- | --- | --- |
| 数据包 | `contractVersion`、`rulesVersion` 为字符串。`nodes`、`cases`、`rules`、`sources` 为数组。 | `contractVersion` 对应技术接口，`rulesVersion` 对应业务口径。 |
| 节点 | `id`、`stageId`、`title`、`question` 为字符串。`materials`、`options` 为数组。 | `stageId` 使用 G01–G08。材料要求包含 `name`、`purpose`、`ifMissing`，分别展示名称、证明目标、缺件处理。 |
| 选项 | `id`、`kind`、`label`、`ruleId`、`actionText`、`recordText` 为字符串。 | `nextNodeId` 为目标 ID。`requiresMaterials` 为必须已归入事项的材料 ID 列表。`requiresStatuses` 和 `statusPatch` 是下表三种状态的局部对象。`invalidateItemIds` 为确认改变上游判断后明确需复核的事项编号。 |
| 模拟工单 | `caseId`、`title`、`scenarioVersion` 为字符串，`simulated` 必须为 `true`。`items`、`materials` 为数组。 | `platformStatus` 是单独的平台显示文字，默认「未提供」。首个事项默认选中。 |
| 事项 | `itemId`、`title`、`ownerRole`、`startNodeId` 为字符串。 | `materialRefs` 为当前可用材料。`dependencies` 为需在相关材料更新时重评的材料引用，可引用尚待补查的材料。`status` 填已知的初始状态，其他字段沿用默认值。 |
| 模拟材料 | `id`、`name`、`summary`、`eventAt`、`proves`、`limits` 为字符串，`simulated` 必须为 `true`。 | `eventAt` 是模拟事件时间，建议使用带时区的 ISO 8601 字符串。工单预设材料可全部登记，其中只引用已经交给当前事项的部分。 |
| 规则与来源 | 规则包含 `id`、`sourceRefs`。来源包含 `id`、`title`、`locator`。 | 来源用章节或段落定位业务依据。核查所用的实际材料 ID 另存于操作记录。 |
| 任务配置 | `task.key`、`task.ownerRole` 为字符串。 | `missingMaterials` 为补查材料 ID。协办必填 `targetItemId`。可填 `returnNodeId`，默认提交本选项前的节点。`affectedItemIds` 限定受影响事项，默认原事项。程序生成 `taskId`，同时保存原 `caseId`、`itemId`、`ruleId`。 |
| 操作记录 | 程序生成 `recordId`、`caseId`、`itemId`、`nodeId`、`optionId`、`ruleId`、`materialRefs`、`recordText`、`nextNodeId`、`nextAction`、`ownerRole`、`changedAt`、`statusAfter`、`kind`，任务相关记录带 `taskId`。 | `changedAt` 是网页操作时间。系统产生的补查回点、签收、回传记录中 `optionId` 为空。已有记录按顺序保留。 |

### 状态允许值

| 字段 | 允许值 | 默认值 |
| --- | --- | --- |
| `evidenceStatus` | `unchecked` 未检查，`sufficient` 充分，`insufficient` 不足，`conflicting` 冲突，`notApplicable` 不适用 | `unchecked` |
| `businessStatus` | `pending` 待处理，`waiting` 等待，`inProgress` 办理中，`confirmed` 已形成意见，`awaitingExecution` 待执行，`applied` 已生效，`completed` 已完成，`notApplicable` 不适用 | `pending` |
| `reviewStatus` | `unchecked` 未检查，`pendingEvidence` 待补查，`pendingCollaboration` 待回传，`needsReview` 需重评，`reviewed` 已查，`notApplicable` 不适用 | `unchecked` |
| `task.status` | 补查为 `pending`、`completed`。协办为 `sent`、`accepted`、`completed`。 | 创建时补查 `pending`、协办 `sent` |

「无需新增措施」应作为有依据的选项，保留理由、适用材料、下一步告知和实际告知记录。`notApplicable` 用于不适用且有明确理由的判断。实际告知、执行和效果分别用对应节点和带证据的操作记录表示。阶段告知后继续原事项可由模块选项的目标节点明确指定。保存结果和协办阶段用各自返回状态表示。

### 选项动作

| `kind` | 作用 |
| --- | --- |
| `navigate` | 提交后更新指定状态，移动到必须存在的 `nextNodeId` 并记一条记录。浏览节点或切换事项时只读取。 |
| `requestEvidence` | 建立或复用补查任务，可设置下一节点。只有完成对应材料的补入才自动返回任务所记的节点，相关复核改为需重评。已有结论留在历史记录。 |
| `handoff` | 创建或复用原工单内的协办任务。目标事项在模拟工单中预先定义，由界面切换到该事项。签收和回传分别调用公共程序接口。 |
| `stageSummary` | 记录查询阶段小结的动作，保持事项当前位置和状态。全案小结单列平台状态，并保留真实业务未决项。首版小结是过程记录。 |

## 页面调用

```js
import { loadWorkbench } from './src/main.js';

const app = await loadWorkbench(new URL('./data/demo-bundle.json', document.baseURI));
const opened = app.openCase(caseId);
if (opened.status === 'started' || opened.status === 'restored') {
  const { node, item, options } = app.getView();
  // 用 options 中的 label、actionText、unavailableReason 和 sources 渲染按钮。
  // 传入点击时的 node.id 和 item.itemId，进程拒绝已过期的节点操作。
}
```

- `listCases()` 返回选择页的工单编号、标题、情景版本。`openCase(caseId)` 返回 `started`、`restored`、`incompatible` 或 `error`。
- `getState()` 返回整个当前工单的快照。`getView(itemId?)` 返回事项、节点、当前可用材料及每个选项的阻止原因和来源。`selectItem(itemId)` 切换当前事项。
- `submit({ itemId, nodeId, optionId })` 提交所选动作。返回 `applied`，附操作记录和已创建任务，或返回 `reused` 和已有任务。
- `resolveEvidence({ taskId, materialRefs })` 只接收本任务列出的预设模拟补证。全补齐返回 `applied`，部分补齐返回 `partial`，重复请求返回 `reused`。只有与补入材料有关的已有依赖以及任务明确关联的事项会重新检查。
- `acceptCollaboration(taskId)` 登记签收。`returnCollaboration({ taskId, result, affectedItemIds })` 以原任务编号回传。`result` 包含 `summary`、`stage`、`effectiveAt`、`clause`、`ownerRole`、`materialRefs`、`pendingActions`。业务交互按时点和条款确认是否影响原判断后填写 `affectedItemIds`。空数组表示仅留痕，非空数组必须落在原任务可影响范围内。
- `getSummary()` 返回阶段小结、分项状态、仍开放的任务、未决事项和历史记录。`save()` 显式暂存当前工单，返回 `saved` 或 `error`。各工单独立保存，刷新后按情景、规则、存档和接口版本检查后恢复。`resetCase(caseId, { confirmed: true })` 清除所选工单的本地存档。
- 加载失败、无效节点、失效选项和无效回传会给出具体错误。页面应展示错误信息并保留当前可用状态。存储错误通过返回值报告。

## 两节点示例与业务对照

| 正式规则 ID | 技术小样选项 |
| --- | --- |
| `G03-01` | 当前材料支持核查，记证据后进入阶段小结。 |
| `G03-02` | 历史记录缺件，建立待办，补齐回原核查。 |
| `G08-01` | 记录阶段小结，留待办和各事项状态。 |

[两节点 JSON](examples/rule-example.json) · [实际操作和预期记录](examples/expected-record.md) · [浏览器演练](examples/preview.html)
