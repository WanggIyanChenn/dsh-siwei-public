# dsh-siwei（思维工艺 / Ars Cogitandi）

思维工艺每日 DEMO 生产线的看板：把选题目录的阶段状态、中间件与成品收进 DSH 侧栏的一页，点一下就能开一条新生产线。

## 范围硬约束

**公开版只实现「公共写作 / 思维工艺每日 DEMO」生产线及其看板能力。** 看板能力（侧栏入口、`siwei_status`、`/api/overview`、手动状态）必须保留；本仓库只包含这条生产线所需的模块、入口与技能。

该约束由 `scripts/check-scope.mjs` 与 `.github/workflows/scope.yml` 检查；后续公开更新必须保持上述范围。


## 它做什么

- 侧栏「思维工艺」入口，主区域是一页看板
- 一张线卡：目录在不在、最近一条跑到哪、A–E 五个阶段点亮了几格
- 选题目录按日期倒序列出：`人工选题/` 与 `自动选题/` 下的目录，标出中止的记录与已有产物
- 成品出口 `Demo/`、`交付版/` 里的文件也列出来，算同一批记录
- 点「跑今天的生产线」：把 `/siwei-pipeline 跑今天的生产线` 填进新对话的输入框，**不自动发送**
- 每条记录带状态标记：进行中 / 已完成 / 已中止 / 已终结；支持按状态筛选与手动改状态
- 给模型一个 `siwei_status` 工具，返回同样的状态文本

## 数据从哪里来

```
<workspace>/思维工艺/
├─ 人工选题/<日期>_<选题>/pipeline_state.json
├─ 自动选题/<日期>_<选题>/pipeline_state.json
├─ Demo/        毛坯成品
└─ 交付版/       发布件
```

- 两种日期写法都认：`2026-11-15-选题` 与 `选题_20261115`。
- `pipeline_state.json` 缺失的选题目录照样列出来，标成没有台账，不会凭空消失。
- 阶段口径固定为 A 扫描、B 选题、C 核证、D 论证、E 成稿。

## 范围

本插件只处理思维工艺每日 DEMO 生产线的阶段看板与状态。

## 安装

1. 把本目录放进 profile 的依赖里（`npm install github:WanggIyanChenn/dsh-siwei-public`，或 `link:` 指向本目录）。
2. 在 `~/.dsh/profiles/web/package.json` 的 `dsh.profile.bundles` 里加入 `dsh-siwei`。
3. 重启 DSH。

仓库根的 `cordis.patch.yml` 是**随包发布**的 patch 声明，不要从仓库删掉、不要放进 `.gitignore`：`package.json` 的 `dsh.bundle.patch` 指向它，DSH 找不到就会跳过整个组合包（面板与工具都不出现）。它不带本机路径。

要指定别的工作区根，**不要改仓库里那份**，在自己的 profile 层按 id 覆盖：

```yaml
- id: dsh-siwei
  name: dsh-siwei
  config:
    workspace: "/path/to/your/workspace"
```

## 配置

| 键 | 默认 | 含义 |
|---|---|---|
| `workspace` | 进程 cwd | 工作区根目录；`思维工艺/` 相对它找 |

## 工具

| 工具 | 参数 | 返回 |
|---|---|---|
| `siwei_status` | 无 | 思维工艺的条目数、未完成数、最近一条停在哪，以及最近几条记录 |

## 接口

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/dsh-siwei/api/overview` | 面板数据（含每条记录状态） |
| POST | `/dsh-siwei/api/status` | 手动改一条记录的状态，写 `pipeline_state.json` |

## 它不做什么

- 不推进流水线：阶段推进、中间件写盘、检查点判断都由 `siwei-pipeline` 技能负责。
- 不写阶段完成：面板只写 `pipeline_state.json` 的 `state` 状态字段，不改 A–E 阶段产物；阶段推进仍由技能判断。
- 不打包技能：技能从使用者本地的技能目录加载。
- 不联网。

## 文件结构

```
dsh-siwei/
├── lib/
│   ├── index.js     插件入口：overview 数据与 siwei_status 工具
│   ├── siwei.js     思维工艺线定义、选题目录扫描与日期解析
│   └── client.js    侧栏入口与 iframe
├── gallery/         看板页面（原生 HTML/CSS/JS）
├── locale/          中英文案
├── docs/DETAIL.md   目录约定与边界
├── cordis.patch.yml 随包 patch 声明
└── package.json
```

## 状态

- `active` 进行中、`completed` 已完成、`suspended` 已中止、`terminated` 已终结。
- 状态默认从 `pipeline_state.json` 的 `state` 读；旧字段 `halted` 算中止，E 成稿算已完成。
- 手动状态只写 `pipeline_state.json` 的 `state` 与原因字段；不改阶段产物。
- 状态筛选在「最近的每日 DEMO」标题右侧；每条记录右侧可手动改状态。

## 版本

0.1.3 · 2026-12 · 作者 Hsu_Huanyi · MITNC-1.0（MIT + NO CLAUDE License）

英文显示名：Ars Cogitandi（拉丁文，意为“思考的艺术”）。

## 许可

**MIT + NO CLAUDE License（MITNC-1.0）**，SPDX：`LicenseRef-MITNC-1.0`，全文见 [LICENSE](LICENSE)。版权署名：`Hsu_Huanyi`。
