# webank-fde-demo

微众 FDE 投诉办理工作手册课程原型。使用模拟工单演练如何逐项看材料、记录核查、补查返回、跨模块协作和查看阶段小结。业务口径以 COMMON-v0.1 共同办理框架为准，规则编号与统一规则表对照。

## 当前可用内容

- 公共数据接口 `1.0.0` 候选版，等待组内确认后冻结。[数据接口与组员接入说明](docs/data-contract.md)
- 共用程序和两节点接口演练。示例验证核查、补查、返回、暂存和阶段小结，自动测试另验证协作任务去重、回传及依赖重评。[示例预期](docs/examples/expected-record.md)
- ABCD 集成页面由各模块合并后统一验收。本分支的预览地址是两节点技术小样。正式网站地址在整站发布后登记。

## 运行与验收

在仓库根目录启动 HTTP 服务，再打开 `http://localhost:8000/docs/examples/preview.html`。本地端口可按实际情况调整。

```powershell
python -m http.server 8000
```

自动验证使用 Node.js 22，无需安装项目依赖。

```powershell
node --test docs/examples/verify-core.mjs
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
