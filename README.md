# 投诉办理复核交互手册

微众 FDE 课程研究原型。员工按事项对照预设的办理记录，查看检查要求和证据，确认复核结果并跟进未完成任务。业务口径以 COMMON-v0.1 共同办理框架为准，规则编号与统一规则表对照。

## v2 界面小样

- 首页的「对照办理记录进行复核」和「使用模拟案例学习」都可选择 D 模拟记录包并进入共用工作台。A、B、C 在案例学习页待接入。
- D 片段可核查历史授权，预览缺证或范围不匹配分支，确认后记录，补证回原检查点，最后阅读办理复核小结。当前权限和退款作为同一工单里的独立事项。
- 共用接口候选版 `1.0.0` 与两节点技术示例见 [数据接口](docs/data-contract.md)和[技术示例预期](docs/examples/expected-record.md)。D/C 签收和回传有独立程序验证，页面走查待相应模块接入。
- 产品口径、视觉和测试分别见 [PRD](docs/prd.md)、[Design](docs/design.md)和 [Checklist](docs/checklist.md)。

## 运行与验收

在仓库根目录启动 HTTP 服务，再打开 `http://localhost:8000/`。技术示例另有 `docs/examples/preview.html` 页面。

```powershell
python -m http.server 8000
```

自动验证使用 Node.js 22，无需安装项目依赖。

```powershell
node --test docs/examples/verify-core.mjs docs/examples/verify-review-v2.mjs
```

## 首版分工

| 组员 | 文件和走查 |
| --- | --- |
| 1 号 | `src/core/`、`src/main.js`、`docs/data-contract.md`、`docs/examples/` 和 README，负责共用程序、接口、合并发布及配合 V06、V07。 |
| 2 号 | `index.html`、`styles.css`、`src/ui/`、`data/common.json`、`data/scenarios/a.json`、`docs/walkthrough.md`，负责页面、A 和 V01。 |
| 3 号 | `data/modules/b.json`、`data/scenarios/b.json`，负责 B、V02，并配合 V03。 |
| 4 号 | `data/modules/c.json`、`data/scenarios/c.json`，负责 C、V03，并配合 V06。 |
| 5 号 | `data/modules/d.json`、`data/scenarios/d.json`、`docs/demo-runbook.md`，负责 D、V04、V06 和现场演示。 |

首版范围为 V01–V04、V06 和 V07 的暂存恢复、平台结束但实际有待办。当前仓库采用 HTML、CSS、原生 JavaScript 和 JSON。提交仓库的业务材料使用可公开的规则摘要和模拟数据。
