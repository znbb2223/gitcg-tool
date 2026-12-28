<div align="center">

# 七圣召唤工具（离线版）

**对局模拟器 · 牌组库 · 卡组实验室 · 组牌器 · 摆盘器 · AI 训练器**

全部离线运行 · 零权限 · 不联网 · 安卓 10+

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](./LICENSE)
![platform](https://img.shields.io/badge/platform-Android%2010%2B%20%7C%20Web-green)
![no network](https://img.shields.io/badge/network-none-important)

**快速导航**：
[用户指南](./docs/USER-GUIDE.zh.md) ·
[文档索引](./docs/README.md) ·
[AI 实现详解](./docs/AI-实现详解.zh.md) ·
[架构](./docs/ARCHITECTURE.zh.md) ·
[构建](./docs/BUILD.zh.md) ·
[维护与数据更新](./docs/MAINTENANCE.zh.md) ·
[已知问题](./docs/KNOWN-ISSUES.zh.md) ·
[牌组码工具](./tools/deckcode/README.md) ·
[安卓壳](./android/README.md)

</div>

> 基于开源项目 [piovium/genius-invokation](https://github.com/piovium/genius-invokation) 二次开发，
> 遵循 **AGPL-3.0**，来源与美术版权声明见 [NOTICE.md](./NOTICE.md)。

**0.11.180（301）· 数据 7.3.0 · 2026-12-28**　模拟器界面阶段收官。AI 研究归档保留，工具仍使用本地搜索。

[158 → 180 完整对照](docs/CHANGES-158-180.zh.md) · [人类 / AI 接手](docs/HANDOFF-180.zh.md) · [已知统计问题](docs/KNOWN-ISSUES.zh.md)

## 下载

> ## ⚠️ 版权与免责声明（下载前请读）
>
> **本项目是非官方、非商业的同人工具，与米哈游 / 原神官方没有任何关系。**
>
> - APK 内含的卡图、角色立绘、UI 素材以及「原神 / 七圣召唤」相关商标，**版权归米哈游所有**；
> - 本项目**不销售、不接广告、不提供付费服务**，仅供学习交流与个人离线使用；
> - **请勿二次分发、转售或用于商业用途**；引用请保留来源与本声明；
> - 如版权方认为内容不妥，请联系删除，我们会**立即下架 APK 与相关素材**；
> - 代码部分按 **AGPL-3.0** 开源，源码与构建方法见本仓库。
>
> 下载或使用即表示你理解并接受以上声明。

**Android 10+ · 正式 APK · 145.17 MB · 无网络权限**

- [下载 gitcg-tool-0.11.180-7.3.0.apk](https://github.com/znbb2223/gitcg-tool/releases/download/v0.11.180/gitcg-tool-0.11.180-7.3.0.apk) · [发布页与校验值](https://github.com/znbb2223/gitcg-tool/releases/tag/v0.11.180)
- SHA-256：`652d41ccbd62b52ecb8f50bb2171f190e205a1518411781905d1cc0417d86a32`
- 与 158 同包名、同证书，版本码递增；建议先分别导出牌组与 AI 数据，再覆盖安装，不要先卸载。

> 非官方作品，与米哈游 / 原神官方无关，仅供学习交流，禁止商用。
> 游戏内卡图、立绘、UI 与商标版权归米哈游所有；请勿二次分发或售卖。

规则与卡池已整合 7.3.0，新增莉奈娅、大师级的冒险者、伊比尼伯龙之眼、元素幻变：冻结祝佑、奔月。内置 4,557 套牌组和 34,800 局统计仍是 7.2.0 样本。旧规则模式继续使用本版图片和说明。

模拟器以 20:9 为基准，调整换牌、选角、重投、战报与回放。图片按内容去重，11,411 条 WebP 路径对应 4,266 份实体。相对 GitHub 158 正式包减少约 7.14%，**不是**中间版本之间的 52%。

> **🧩 非常规牌组码**：首页那张“3 个相同角色 + 30 张相同卡”的牌组图，是用
> **[牌组码工具](./tools/deckcode/README.md)** 生成的**非常手段**牌组，不是正常可对战牌组；
> 想自己生成/解码，见工具目录里的 4 个版本（sh / cmd / Windows / HTML）；
> 牌组图本身的规格与生成方式见 **[DECK-IMAGE.zh.md](./docs/DECK-IMAGE.zh.md)**。

---

## 一、这是什么

把七圣召唤（Genshin TCG）的**离线打牌环境**做成一个能装进口袋的小工具：
想练牌随时开一局，想研究环境有 AI 帮你跑克制推演，想分享牌组一键出图。

和原版网页工具的区别：

| | 原版 gi-tcg | 本项目 |
|---|---|---|
| 运行方式 | 需要联网加载资源 | 资源全部内置，飞行模式可用 |
| 应用形态 | 浏览器网页 | 安卓 APK（WebView 壳，可离线装） |
| 权限 | — | **零权限**（连 INTERNET 都没有） |
| 界面 | 桌面网页布局 | 按手机 20:9 重做的手游布局 + 原神风皮肤 |
| AI | 网页端对弈 | 本地多线程搜索 + 可自我迭代的训练器 |

## 二、功能

### 1. 对局模拟器
- 完整规则引擎：事件、技能、元素反应、召唤物、状态、骰子，全部按规则结算；
- **人机对战**（和内置 AI 打）/ **机机观战**（AI 自对弈，适合看套路）；
- 对局日志逐帧回放，可导出复盘；
- 对局可选 20:9 等比、拉伸填充、自适应；20:9 下三者统一，其他比例下按偏好调整。

### 2. 牌组库
- 社区牌组 4,557 套，带**胜率、对局数、同风格对比、五段打法说明**；
- 按流派、元素、来源、作者、卡牌筛选；
- 支持本地训练；注意[对手平局记录偏差](docs/KNOWN-ISSUES.zh.md)。

### 3. 卡组实验室
- 输入对手牌组码，用本地 AI 搜索候选构筑并比较样本结果；并非穷举或必胜保证。
- 每副候选的对局数可调（2/4/6/10/20/30，默认 6），线程数可调；
- 实验室候选与内置牌库记录分开，可查看临时牌组、生成牌组图。

### 4. 组牌器
- 三个角色 + 30 张行动牌的正规组牌流程；
- 按费用、元素、卡牌类型筛选，实时合法性检查并写清不合规原因；
- 一键生成牌组码、牌组图，直接分享（规格与改法见 [docs/DECK-IMAGE.zh.md](./docs/DECK-IMAGE.zh.md)）；
- 支持「合法性检查」开关（练手时可以关掉规则限制）。

### 5. 摆盘器
- 自由编辑局面：手牌、牌库、骰子、角色位置、召唤物状态；
- 摆好一键开局，或导出局面快照；
- 打完回到编辑器继续改，不用从头摆。

### 6. AI 训练器（电脑端）
- Node 写的多线程自我对弈训练器，和手机端同一套 AI；
- 训练经验与牌库的历史统计不是同一组数据；不保证更多训练必然提高胜率。
- 导出的 `gitcg-trained-ai-*.json` 可在工具里「设置 → 导入 AI 数据」回灌手机；
- 详见 [docs/TRAINER.zh.md](./docs/TRAINER.zh.md)。

## 三、界面预览

> 以下为历史界面示意，非 180 逐像素截图。新版行为和测量范围见 [UI](docs/UI.zh.md) 与 [验收](docs/TESTING.zh.md)。

<table>
<tr>
<td align="center" width="33%"><img src="./docs/screenshots/01-hub.png" width="210"><br/><sub>工具首页</sub></td>
<td align="center" width="33%"><img src="./docs/screenshots/04-deck-builder.png" width="210"><br/><sub>组牌器</sub></td>
<td align="center" width="33%"><img src="./docs/screenshots/05-state-editor.png" width="210"><br/><sub>摆盘器</sub></td>
</tr>
<tr>
<td align="center"><img src="./docs/screenshots/06-lab.png" width="210"><br/><sub>卡组实验室</sub></td>
<td align="center"><img src="./docs/screenshots/07-lab-deck-image.png" width="210"><br/><sub>实验室 · 生成牌组图</sub></td>
<td align="center"><img src="./docs/screenshots/08-deck-library.png" width="210"><br/><sub>牌组库</sub></td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src="./docs/screenshots/02-sim-config.png"><br/><sub>模拟器 · 对局配置（横屏）</sub></td>
<td width="50%"><img src="./docs/screenshots/03-sim-game.png"><br/><sub>模拟器 · 对局界面（横屏）</sub></td>
</tr>
</table>

<p align="center"><img src="./docs/screenshots/09-deck-image.png" width="280"><br/><sub>牌组图（由牌组码工具生成的非常规整活牌组）· <a href="./docs/DECK-IMAGE.zh.md">怎么生成 / 规格与改法</a></sub></p>

## 四、整体结构

- 手机端 APK：`WebView` → `hub 首页` → 模拟器 / 牌组库 / 组牌器 / 摆盘器 / 关于；
- 模拟器依赖 `core 引擎` 与 `ai 搜索`；牌组库依赖 `deck-library.json`；
- AI 搜索读取 `经验库`；摆盘器复用 `core` 引擎；
- 电脑训练器通过「导入经验包」把结果写回 `经验库`。


## 五、目录结构

**仓库根目录**

| 目录 | 作用 |
|---|---|
| `packages/` | pnpm monorepo（下面单独列） |
| `android/` | 安卓 WebView 壳（MainActivity、资源拦截、设置页、`build.sh`） |
| `trainer/` | 电脑端 AI 训练器（Node 多线程自对弈 + 经验导出） |
| `tools/deckcode/` | 牌组码工具（sh / bat / Windows / HTML 四版） |
| `promo/` | 宣传片工程（Motion Canvas） |
| `docs/` | 文档中心，入口是 [docs/README.md](./docs/README.md) |
| `artifacts/` | AI 实验归档、总总结、数据快照 |
| `deploy/` | 部署脚本（服务器侧，非手机运行必需） |
| `patches/` `/proto/` `/scripts/` | 补丁、protobuf 定义、辅助脚本 |

**`packages/` 下**

| 包 | 作用 |
|---|---|
| `core/` | 对局引擎（规则、状态机、reducer） |
| `ai/` | AI：搜索、经验库、牌组池 |
| `data/` | 卡牌与角色数据 |
| `web-ui-core/` | 对局界面组件（棋盘、手牌、骰子、技能面板） |
| `deck-builder/` | 组牌器组件 |
| `state-editor/` | 摆盘器组件 |
| `standalone/` | 独立 Web 应用入口（hub / 模拟器 / 实验室 / 牌组库） |
| `assets-manager/` | 素材路径与清单 |
| `card-data-viewer/`、`detail-log-viewer/` | 卡牌/日志查看器（开发辅助） |
| `server/`、`web-client/`、`web-ui/` | 上游对战平台相关 |
| `typings/`、`utils/`、`config/`、`test/` | 类型、工具、配置、测试 |

## 六、快速开始

手机使用见 [安装](docs/INSTALL.zh.md) 和 [使用指南](docs/USER-GUIDE.zh.md)。源码复现要求合法持有同版发布资源，**不是裸 dist 打包**。在干净的 v0.11.180 检出中执行：

```sh
sh build-oneclick.sh --check
sh build-oneclick.sh --from-apk /path/to/gitcg-tool-0.11.180-7.3.0.apk
```

输出未签名 `out/repro180/aligned.apk`，不创建证书。详见 [完整流程](docs/BUILD.zh.md) 和 [下一版改造注意事项](docs/HANDOFF-180.zh.md)。

## 七、文档

| 文档 | 内容 |
|---|---|
| [docs/ARCHITECTURE.zh.md](./docs/ARCHITECTURE.zh.md) | 各包职责、运行时数据流、安卓壳实现、AI 结构 |
| [docs/BUILD.zh.md](./docs/BUILD.zh.md) | **正式版复现**：环境、授权素材、构建顺序、APK、常见失败 |
| [android/README.md](./android/README.md) | 安卓壳：入口、资源路由、签名与校验 |
| [docs/DEVLOG.zh.md](./docs/DEVLOG.zh.md) | 迭代记录：每个版本改了什么、问题根因 |
| [docs/PITFALLS.zh.md](./docs/PITFALLS.zh.md) | 踩坑清单：现象 / 根因 / 解法 |
| [docs/TRAINER.zh.md](./docs/TRAINER.zh.md) | 训练器设计、参数、经验导出与回灌 |
| [docs/ASSETS.zh.md](./docs/ASSETS.zh.md) | 卡面 / 数据 / 牌组库抓取说明 |
| [docs/DOC-STANDARD.md](./docs/DOC-STANDARD.md) | **文档规范**：必备结构、事实核对、自检脚本 |
| [docs/FACTS.md](docs/FACTS.md) | 发布摘要、样本版本、逻辑资源与物理条目 |
| [docs/SETTINGS.zh.md](./docs/SETTINGS.zh.md) | **设置面板**：5 个设置项、默认值、存储键、与生图/布局/备份的关系 |
| [docs/DECK-IMAGE.zh.md](./docs/DECK-IMAGE.zh.md) | **牌组图**：入口、输出规格（尺寸/体积）、实现位置与改法 |
| [docs/DATA.zh.md](./docs/DATA.zh.md) | 牌组码编码、牌组库条目、AI 经验包、缓存键 |
| [docs/UI.zh.md](./docs/UI.zh.md) | **界面规范**：三种布局、分档、按钮与验收 |
| [docs/TESTING.zh.md](./docs/TESTING.zh.md) | 单测、离线导入、训练统计、14 内核确认按钮验收 |
| [docs/ROADMAP.zh.md](./docs/ROADMAP.zh.md) | 路线图 |
| [docs/USER-GUIDE.zh.md](./docs/USER-GUIDE.zh.md) | 带图新手指南：从首页到打一局 |
| [docs/INSTALL.zh.md](./docs/INSTALL.zh.md) | 安装、系统要求、卸载与重置 |
| [docs/GLOSSARY.zh.md](./docs/GLOSSARY.zh.md) | 术语表（对局 / 工具 / AI） |
| [docs/AI.zh.md](./docs/AI.zh.md) | **AI 原理、强度定位、强度旋钮、局限** |
| [docs/AI-实现详解.zh.md](./docs/AI-实现详解.zh.md) | **AI 全景实现详解**：代码走读、搜索/价值/策略/DMC、术语表、44 维特征 |
| [docs/AI-ROADMAP.zh.md](./docs/AI-ROADMAP.zh.md) | **14 个 AI 组件路线图、阶段门槛、成本** |
| [docs/KNOWN-ISSUES.zh.md](./docs/KNOWN-ISSUES.zh.md) | **已知问题与限制、规避方式** |
| [CHANGELOG.md](./CHANGELOG.md) | 版本更新日志 |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | 贡献指南 |
| [SECURITY.md](./SECURITY.md) | 隐私与权限声明 |

> 180 包内开发资料是历史快照，接手以本标签文档和可重跑验证为准。

## 八、FAQ

### Q：这个工具还会更新吗？后续版本怎么办？
**A：** 本版界面阶段收官，不等于承诺停更或跟进每一轮官方内容。下一版见 [维护](docs/MAINTENANCE.zh.md)。

### Q：为什么不直接发完整源码包（含素材）？
**A：** 素材版权归米哈游，Git 不附完整游戏美术；复现依赖有权使用的同版正式 APK，详见构建说明。

### Q：为什么 APK 连 INTERNET 权限都没有？
**A：** 安卓壳用 `WebViewClient.shouldInterceptRequest` 从 `assets/` 直接出内容，
不需要网络栈；origin 固定 `http://127.0.0.1:8765` 以便 localStorage 有稳定域。

### Q：AI 有多强？
**A：** 诚实定位：不比熟练玩家强，靠搜索预算和经验库堆出来的稳定度；
胜率数据来自自我对弈，不含人类对局。**AI 研究线已于 2026-11-28 封存**，
最终结论见 [AI 终结报告](./artifacts/ai/AI-终结报告-2026-11-28.md)。
搜索版对启发式约 60%，DMC 尝试（0.1ms/手）只到 150ms 搜索水平，未达上线门槛。

### Q：能在电脑上用吗？
**A：** 可在浏览器调试；开发服务器不等同完整安卓包，离线图片需先展开别名。

## 九、致谢

- **主要编程与代码工作：DSH（DeepSeek Harness）**——开发、实验编排、训练、文档与工具链均由 DSH 完成，特此致谢；
- 规则引擎与卡牌数据：[piovium/genius-invokation](https://github.com/piovium/genius-invokation) 及其贡献者；
- 卡牌美术、图标、界面素材：miHoYo / HoYoverse；
- 社区牌组：牌组广场与米游社的各位作者。

## 十、许可与免责声明

代码以 **AGPL-3.0** 分发，见 [LICENSE](./LICENSE)。
修改后再分发（包括以服务形式提供）时，请保留同样许可并公开源码。

### 免责声明

- 本工具是**非官方**的玩家作品，与 **miHoYo / HoYoverse**、**雨酱牌作者**均无隶属、合作或授权关系；
- 游戏卡面、角色立绘、元素图标、界面底图与 BGM 版权归 **miHoYo / HoYoverse** 所有；
- 本项目仅用于**个人学习、研究与交流**，不得用于商业售卖、付费服务或冒充官方；
- 仓库不包含受版权保护的美术资源与牌组库数据，需自行按脚本获取或使用合法持有的资源；
- 若权利人认为内容侵权，请联系删除，会立即处理。

### 特别感谢

- **piovium/genius-invokation** 及贡献者：提供引擎、卡牌数据与规则；
- **DSH（DeepSeek Harness）**：主要开发、实验编排、训练、文档与工具链；
- 牌组广场与米游社的牌组作者，以及所有提 Issue / 反馈的玩家。


---

## 相关文档

- [AI-EXPERIMENTS.zh.md](docs/AI-EXPERIMENTS.zh.md) · [AI-ROADMAP.zh.md](docs/AI-ROADMAP.zh.md) · [AI-实现详解.zh.md](docs/AI-实现详解.zh.md) · [AI.zh.md](docs/AI.zh.md)
- [AI实验交接-2026-11-27.md](docs/AI实验交接-2026-11-27.md) · [ARCHITECTURE.zh.md](docs/ARCHITECTURE.zh.md) · [ASSETS.zh.md](docs/ASSETS.zh.md) · [BUILD.zh.md](docs/BUILD.zh.md)
- [DATA.zh.md](docs/DATA.zh.md) · [DEVLOG.zh.md](docs/DEVLOG.zh.md) · [GLOSSARY.zh.md](docs/GLOSSARY.zh.md) · [INSTALL.zh.md](docs/INSTALL.zh.md)
- [KNOWN-ISSUES.zh.md](docs/KNOWN-ISSUES.zh.md) · [PITFALLS.zh.md](docs/PITFALLS.zh.md) · [README.md](docs/README.md) · [ROADMAP.zh.md](docs/ROADMAP.zh.md)
- [TESTING.zh.md](docs/TESTING.zh.md) · [TRAINER.zh.md](docs/TRAINER.zh.md) · [UI.zh.md](docs/UI.zh.md) · [USER-GUIDE.zh.md](docs/USER-GUIDE.zh.md)
