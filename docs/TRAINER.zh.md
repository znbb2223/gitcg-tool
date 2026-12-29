> 2026-11 历史记录；不代表 183 的运行参数、训练状态或性能。[当前五阶段进度](HANDOFF-183.zh.md)。当前版本见 [发布事实](FACTS.md) 与 [限制](KNOWN-ISSUES.zh.md)。

# AI 训练器

电脑端（Node 20+）多线程自我对弈，跑出来的经验可以导回手机。

## 1. 为什么单独做

手机上的 AI 受 CPU 与散热限制，搜索预算和进化轮数都小。训练器把同样一套
AI 放到电脑上跑几千局，再把「经验」这个轻量结果带回手机。

## 2. 设计

| 文件 / 函数 | 作用 |
|---|---|
| `trainer.mjs` | 交互式主程序（菜单 1-9） |
| `loadLearning()` | 把经验种子合并进 `learning.json` |
| `runBatch()` | 用 `worker_threads` 并行跑 N 局 |
| `saveLearning()` | 原子写盘 + 校验 |
| `exportBundle()` | 导出手机可导入的 JSON |
| `worker.mjs` | 单个 worker：跑局、回报进度、算增量 |
| `playAi()` | AI 自对弈（学习模式） |
| `playLibrary()` | 打牌组库里的真实牌组（随机对手） |
| `deltaOf()` | 每局统计角色/卡牌/牌组胜率增量 |

关键点：

- **worker_threads 而不是 spawn**：早期用子进程，Windows 下退出事件不触发，
  日志停在第一批；线程版能可靠上报进度。
- **增量而不是重算**：worker 只回传本批的 delta，主进程合并进总经验；
  避免每批重算全量。
- **原子落盘**：写 `learning.json.tmp` → rename → 读回校验，程序崩了也不会写坏。
- **模式**（`mode`）：`both` / `learned` / `random`；`both` 时按 `half` 分配
  AI 对局与牌库对局。

## 3. 使用

```bash
# 进入训练器目录
cd trainer
# 启动交互式训练器（按菜单操作）
node trainer.mjs
```

菜单（输入数字）：

| 序号 | 功能 |
|---|---|
| 1 | 开始训练（按当前配置跑） |
| 2 | 设置每批局数 |
| 3 | 设置总批数（0 = 无限） |
| 4 | 切换模式（both / learned / random） |
| 5 | 设置线程数 |
| 6 | 设置搜索预算（ms） |
| 7 | 导出经验包（`gitcg-trained-ai-*.json`） |
| 8 | 查看当前经验统计 |
| 9 | 退出 |

训练中按 **S** 软停止（跑完当前批再停）。

配置文件 `config.json`：

```jsonc
{
  "batch": 100,          // 每批对局数
  "total": 0,            // 已完成对局数
  "mode": "both",        // 训练模式：both / ai / library
  "information": "fair", // 信息模式：fair 公平 / perfect 明牌
  "useSearch": true,     // 跑局时是否用搜索 AI
  "searchBudgetMs": 300, // 搜索预算（毫秒）
  "seed": 20260101,      // 随机种子
  "seedFile": "",        // 经验种子文件路径
  "deckPool": "both",    // 牌组池：both / library / seed
  "workers": 12          // 并行 worker 数
}
```

## 4. 经验包与回灌

导出的结构（手机端「设置 → 导入 AI 数据」可识别）：

```jsonc
{
  "format": "gi-tcg-ai-experience-bundle", // 固定格式标识
  "version": 1,                              // 版本号
  "games": 12345,                            // 总对局数
  "decks": { "<deckcode>": { "games": 30, "wins": 18, "characters": [...], "cards": [...] } }, // 牌组战绩
  "characters": { "<id>": { "games": 120, "wins": 70 } }, // 角色战绩
  "cards": { "<id>": { "games": 200, "wins": 110 } }      // 单卡战绩
}
```

导入时**按对局数合并**（`games` 相加、胜场相加），不会覆盖手机已有经验。

## 5. 数据规模参考

- 牌组池：4,557 套（`app/data/deck-library.json`，需自行生成）；
- 初始种子：70,102 局（与手机同源）；
- 12 线程 / 300ms 搜索：约 100 局/批，几分钟一批（视机器而定）。


---

## 相关文档

- [AI-EXPERIMENTS.zh.md](AI-EXPERIMENTS.zh.md) · [AI-ROADMAP.zh.md](AI-ROADMAP.zh.md) · [AI-实现详解.zh.md](AI-实现详解.zh.md) · [AI.zh.md](AI.zh.md)
- [AI实验交接-2026-11-27.md](AI实验交接-2026-11-27.md) · [ARCHITECTURE.zh.md](ARCHITECTURE.zh.md) · [ASSETS.zh.md](ASSETS.zh.md) · [BUILD.zh.md](BUILD.zh.md)
- [DATA.zh.md](DATA.zh.md) · [DEVLOG.zh.md](DEVLOG.zh.md) · [GLOSSARY.zh.md](GLOSSARY.zh.md) · [INSTALL.zh.md](INSTALL.zh.md)
- [KNOWN-ISSUES.zh.md](KNOWN-ISSUES.zh.md) · [PITFALLS.zh.md](PITFALLS.zh.md) · [README.md](README.md) · [ROADMAP.zh.md](ROADMAP.zh.md)
- [TESTING.zh.md](TESTING.zh.md) · [UI.zh.md](UI.zh.md) · [USER-GUIDE.zh.md](USER-GUIDE.zh.md) · [README.md](../README.md)
- [MAINTENANCE.zh.md](../docs/MAINTENANCE.zh.md) · [牌组码工具](../tools/deckcode/README.md) · [文档中心](../docs/README.md)
