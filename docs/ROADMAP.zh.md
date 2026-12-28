> 180 已发布范围见 [实际变更](CHANGES-158-180.zh.md)。本页为候选需求，非承诺；优先复核 [训练统计](KNOWN-ISSUES.zh.md) 和逐步迁移编译后补丁。

# 路线图

按优先级排列，欢迎提 Issue 讨论。

## 近期

- [ ] **牌组库增量同步**：只抓新增牌组，避免全量重抓
- [ ] **实验室结果对比**：一次跑多套候选，表格对比克制率
- [ ] **对局复盘导出**：日志导出为可分享的文本/图片
- [ ] **训练器进度可视化**：训练曲线（每批胜率变化）

## 中期

- [ ] **随机牌组支持双色共鸣与手动指定秘传**：现在随机组牌不考虑元素共鸣，
  双色卡组常被塞进幻变牌。希望提供「双色共鸣」开关，并允许手动选定秘传牌。
  （来源：B 站评论反馈 2026-12-08）
- [ ] **AI 风格档案**：激进/稳健/控场三种出牌风格可选
- [ ] **牌组图模板**：多种分享图样式
- [ ] **多语言**：英文界面
- [ ] **平板布局**：大屏双栏（牌组库 + 对局预览）

## 远期

- [ ] **本地对局回放社区**：导出/导入 `.gitcg-replay` 文件
- [ ] **AI 对战 AI 的联赛模式**：跑循环赛出排行榜
- [ ] **Web 版 PWA**：浏览器可安装、离线可用

## 不做

- 不联网、不采集数据（这是产品底线）
- 不做自动化打真游戏（只做本地模拟）
- 不内置付费/广告


---

## 相关文档

- [AI-EXPERIMENTS.zh.md](AI-EXPERIMENTS.zh.md) · [AI-ROADMAP.zh.md](AI-ROADMAP.zh.md) · [AI-实现详解.zh.md](AI-实现详解.zh.md) · [AI.zh.md](AI.zh.md)
- [AI实验交接-2026-11-27.md](AI实验交接-2026-11-27.md) · [ARCHITECTURE.zh.md](ARCHITECTURE.zh.md) · [ASSETS.zh.md](ASSETS.zh.md) · [BUILD.zh.md](BUILD.zh.md)
- [DATA.zh.md](DATA.zh.md) · [DEVLOG.zh.md](DEVLOG.zh.md) · [GLOSSARY.zh.md](GLOSSARY.zh.md) · [INSTALL.zh.md](INSTALL.zh.md)
- [KNOWN-ISSUES.zh.md](KNOWN-ISSUES.zh.md) · [PITFALLS.zh.md](PITFALLS.zh.md) · [README.md](README.md) · [TESTING.zh.md](TESTING.zh.md)
- [TRAINER.zh.md](TRAINER.zh.md) · [UI.zh.md](UI.zh.md) · [USER-GUIDE.zh.md](USER-GUIDE.zh.md) · [README.md](../README.md)
- [MAINTENANCE.zh.md](../docs/MAINTENANCE.zh.md) · [牌组码工具](../tools/deckcode/README.md) · [文档中心](../docs/README.md)
