> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `docs/README.md` 自动生成，请改源文档。
> 校验：`python3 scripts/sync-dev-docs.py --check`

<div align="center">

# 文档中心

**使用 · 开发 · AI · 数据 · 上游资料**

[首页](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/README.md) · [用户指南](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/USER-GUIDE.zh.md) · [安装](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/INSTALL.zh.md) · [术语表](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/GLOSSARY.zh.md) · [本版 AI](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI.zh.md) · [项目总总结](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/artifacts/项目总总结-2026-11-28.md)

</div>

**当前：0.11.183（304）/ 7.3.0**。先读 [158→180 历史变化](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/CHANGES-158-180.zh.md)、[开发接手](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/HANDOFF-183.zh.md)、[当前限制](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/KNOWN-ISSUES.zh.md)。180 文档仅作基线历史。

> **致谢**：规则引擎与卡牌数据来自
> [piovium/genius-invokation](https://github.com/piovium/genius-invokation)（AGPL-3.0，即「雨酱牌」）；
> 主要开发、实验编排、训练、文档与工具链由 **DSH（DeepSeek Harness）** 完成。

## 一、给使用者

| 文档 | 内容 |
|---|---|
| [../README.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/README.md) | 项目介绍、功能、快速开始、FAQ |
| [../CHANGELOG.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/CHANGELOG.md) | 版本更新日志 |
| [../SECURITY.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/SECURITY.md) | 零权限 / 不联网 / 数据存哪 |
| [USER-GUIDE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/USER-GUIDE.zh.md) | 带图新手指南 |
| [INSTALL.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/INSTALL.zh.md) | 安装与系统要求 |
| [GLOSSARY.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/GLOSSARY.zh.md) | 术语表 |
| [SETTINGS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/SETTINGS.zh.md) | **设置面板**：5 个设置项的选项、默认值、存储键与生效时机 |
| [DECK-IMAGE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DECK-IMAGE.zh.md) | **牌组图**：从哪生成、输出规格、实现位置、怎么改 |

## 二、给开发者

| 文档 | 内容 |
|---|---|
| [DOC-STANDARD.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DOC-STANDARD.md) | **文档规范与自检**：必备结构、事实核对、`scripts/check-docs.py` |
| [FACTS.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/FACTS.md) | **关键数字核对表**：版本、证书、体积、战绩与逻辑资源 + 校验命令 |
| [ARCHITECTURE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ARCHITECTURE.zh.md) | 包结构、对局数据流、布局三态、安卓壳、AI 结构 |
| [BUILD.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BUILD.zh.md) | 构建顺序、产物整理、APK 打包、版本号、失败对照 |
| [MAINTENANCE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/MAINTENANCE.zh.md) | 后续卡池更新、数据与发包核对 |
| [BACKUP-SERVER-2026-11.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BACKUP-SERVER-2026-11.md) | 云服务器释放前的完整 DMC 样本与实验日志备份 |
| [DEVLOG.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DEVLOG.zh.md) | 逐版本迭代记录（现象 → 根因 → 修法） |
| [PITFALLS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/PITFALLS.zh.md) | 历史踩坑清单 |
| [TESTING.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TESTING.zh.md) | 183 固定验收与 180 历史界面回归 |
| [DATA.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DATA.zh.md) | 牌组码编码、牌组库条目、经验包、缓存键 |
| [UI.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/UI.zh.md) | **界面规范**：对局三态布局、兼容分档与验收 |
| [TRAINER.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TRAINER.zh.md) | 历史训练器归档，不是 183 对战入口 |
| [ASSETS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ASSETS.zh.md) | 授权素材恢复与牌组库维护 |
| [AI.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI.zh.md) | AI 2.0 战术、难度和边界 |
| [AI-ROADMAP.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-ROADMAP.zh.md) | 旧版 14 个组件路线图，非当前五阶段计划 |
| [AI-EXPERIMENTS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-EXPERIMENTS.zh.md) | A/B 实验记录、统计门槛、v3 数据格式 |
| [KNOWN-ISSUES.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/KNOWN-ISSUES.zh.md) | 已知问题与限制 |
| [ROADMAP.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ROADMAP.zh.md) | 路线图 |
| [development/](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/development/README.md) | 上游维护者的数据与查询引擎文档 |

## 三、上游文档

`docs/development/` 下是 gi-tcg 上游的引擎开发文档（数据生成、Event/Query API、
状态机设计等），改动引擎层前建议先读。


---

## 相关文档

- [DOC-STANDARD.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DOC-STANDARD.md) · [SETTINGS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/SETTINGS.zh.md) · [DECK-IMAGE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DECK-IMAGE.zh.md) · [AI-EXPERIMENTS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-EXPERIMENTS.zh.md) · [AI-ROADMAP.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-ROADMAP.zh.md) · [AI-实现详解.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-实现详解.zh.md) · [AI.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI.zh.md)
- [AI实验交接-2026-11-27.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI实验交接-2026-11-27.md) · [ARCHITECTURE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ARCHITECTURE.zh.md) · [ASSETS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ASSETS.zh.md) · [BUILD.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BUILD.zh.md)
- [DATA.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DATA.zh.md) · [DEVLOG.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DEVLOG.zh.md) · [GLOSSARY.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/GLOSSARY.zh.md) · [INSTALL.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/INSTALL.zh.md)
- [KNOWN-ISSUES.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/KNOWN-ISSUES.zh.md) · [PITFALLS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/PITFALLS.zh.md) · [ROADMAP.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ROADMAP.zh.md) · [TESTING.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TESTING.zh.md)
- [TRAINER.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TRAINER.zh.md) · [UI.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/UI.zh.md) · [USER-GUIDE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/USER-GUIDE.zh.md) · [README.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/README.md)
