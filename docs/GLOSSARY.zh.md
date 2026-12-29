# 术语表

## 对局

| 术语 | 含义 |
|---|---|
| 行动牌 | 手牌中的卡（事件牌、装备、支援等），一副 30 张 |
| 角色牌 | 出战角色，一副 3 个 |
| 元素骰 | 每回合的行动资源，8 个起，分元素色 |
| 元素调和 | 弃一张手牌，将一颗可调和的骰子变为出战角色的元素 |
| 元素反应 | 两种元素叠加触发的效果（蒸发、超载、冻结等） |
| 召唤物 / 支援 | 场上的持续效果单位 |
| 回合 | 双方各行动若干次为一轮，一轮结束后进入下一回合 |

## 工具里的名词

| 术语 | 含义 |
|---|---|
| 牌组码 / 分享码 | 官方的牌组分享字符串（51 字节 Base64） |
| 指纹 | 默认保留角色站位、只排序行动牌的定义 ID 组合，用来判断「是不是同一套牌」 |
| 摆盘器 | 自由编辑对局初始局面的工具（手牌、骰子、位置） |
| 摆盘完成页 | 摆盘器里摆好局面后进入对局前的确认页 |
| 克制推演 / 实验室 | 用 AI 跑候选牌组，比较对目标牌组的样本表现 |
| 胜率 | 指定来源和规则下的胜场占比，不代表总体棋力 |
| 逐局账本 | 一场记录一次，双方各计一次出场；与逐帧回放分开 |
| 对战难度 | 认真、标准、休闲，改变备选技能的选择倾向 |
| 出牌节奏 | 展示等待时间，不是搜索预算 |
| 自适应布局 | 内部值 anchor，非 20:9 时重新排布和调整间隔 |
| 20:9 基准 | 三个选项均回到统一经典布局 |

## AI 与数据

| 术语 | 含义 |
|---|---|
| 搜索式 AI（研究） | 按配置预算尝试后续动作，本地计算 |
| 价值网 | 给「局面」打分的小型网络，训练自对弈样本；仍属实验线 |
| 策略网 | 直接给「候选动作」排序的网络，与价值网配套 |
| DMC | Deep Monte Carlo：用网络给每个动作打「这局会赢吗」的分，不做搜索（已封存） |
| 镜像配对 | A/B 评测时让双方交换先后手各打一局，抵消先手优势 |
| 隐藏信息 / fair | 正式策略不读取对手暗牌；观战展示不改变信息边界 |
| 44 维特征（历史） | 搜索/评估用的局面特征向量，含元素、骰子、血量、牌数等 |
| 经验种子 | 183 的初始经验为零，旧统计另存 |
| 高画质牌组图 | 设置项：关=JPG 约 0.85MB，开=PNG 约 10.5MB（见 [DECK-IMAGE.zh.md](./DECK-IMAGE.zh.md)） |
| 33 槽 / shareId | 牌组码固定 3 角色 + 30 行动牌；每槽 12 bit 的 shareId，不是角色 id |
| 非常规牌组 | 重复角色/同名 30 张等，正规对局不允许，可用牌组码工具研究编码 |


---

## 相关文档

- [AI.zh.md](AI.zh.md) · [AI-实现详解.zh.md](AI-实现详解.zh.md) · [SETTINGS.zh.md](SETTINGS.zh.md) · [DECK-IMAGE.zh.md](DECK-IMAGE.zh.md)
- [AI实验交接-2026-11-27.md](AI实验交接-2026-11-27.md) · [ARCHITECTURE.zh.md](ARCHITECTURE.zh.md) · [ASSETS.zh.md](ASSETS.zh.md) · [BUILD.zh.md](BUILD.zh.md)
- [DATA.zh.md](DATA.zh.md) · [DEVLOG.zh.md](DEVLOG.zh.md) · [INSTALL.zh.md](INSTALL.zh.md) · [KNOWN-ISSUES.zh.md](KNOWN-ISSUES.zh.md)
- [PITFALLS.zh.md](PITFALLS.zh.md) · [README.md](README.md) · [ROADMAP.zh.md](ROADMAP.zh.md) · [TESTING.zh.md](TESTING.zh.md)
- [TRAINER.zh.md](TRAINER.zh.md) · [UI.zh.md](UI.zh.md) · [USER-GUIDE.zh.md](USER-GUIDE.zh.md) · [README.md](../README.md)
- [MAINTENANCE.zh.md](../docs/MAINTENANCE.zh.md) · [牌组码工具](../tools/deckcode/README.md) · [文档中心](../docs/README.md)
