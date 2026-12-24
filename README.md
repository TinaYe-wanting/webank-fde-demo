# 投诉办理交互流程手册

微众 FDE 课程研究原型。办理人员沿共同流程找到当前环节，对照手头记录查看检查要点、可选情形、后续动作和回查位置。业务口径以共同办理框架和案例统一修订版为准。

## 交互流程手册

- 首页主入口为「进入流程手册」。打开后先看 G01–G08、事项分流及共同任务的衔接，再按需展开节点。案例与研究依据分别可查。
- 左侧选择实际情形，右侧对照共同框架、当前分支及去向。展开「查看材料、案例与依据」可以看到对应文件和规则编号。
- A 复用告知和异议回查，B 展示催收主体、行为及协查，C 展示协商咨询、申请及方案阶段，D 展示交易定位、历史授权补查、退款及代扣权限。案例路径覆盖本轮选入的核查规则。
- 分支选择仅切换指引。当前路径反映在网址中，可用「返回」或浏览器历史改选。
- [早期复核小样](docs/examples/review-v2.html)保留了案例 D 的模拟保存和补查操作，供单独验证共用程序。现有共用程序的相关说明见[数据接口](docs/data-contract.md)。
- 产品口径、布局变化和验收见 [PRD](docs/prd.md)、[Design](docs/design.md)和 [Checklist](docs/checklist.md)。

## 运行与验收

在仓库根目录启动 HTTP 服务，再打开 `http://localhost:8000/`。技术示例另有 `docs/examples/preview.html` 页面。

```powershell
python -m http.server 8000
```

自动验证使用 Node.js 22，无需安装项目依赖。

```powershell
node --test docs/examples/verify-core.mjs docs/examples/verify-review-v2.mjs docs/examples/verify-flow-guide.mjs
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
