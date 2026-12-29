> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `docs/USER-GUIDE.zh.md` 自动生成，请改源文档。
> 校验：`python3 scripts/sync-dev-docs.py --check`

# 新手使用指南

适用于 0.11.183。插图是旧版本使用示意；以当前按钮文字为准。

---

## 1. 首页

![首页](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/screenshots/01-hub.png)

六个入口，一屏点完。顶部是版本号，右上角齿轮进设置。

- **设置**：5 项——AI 数据备份、牌组库备份、对局界面布局、主体方向、牌组图高画质，逐项见第 9 节或 [SETTINGS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/SETTINGS.zh.md)；
- 工具页可以竖屏看，进对局会自动转横屏。

## 2. 打一局

1. 首页点「七圣召唤模拟器」；
2. 顶部选对局模式：
   - **人机对战**：你和 AI 打；
   - **观战**：两个 AI 打，适合看套路；
3. 人机模式按「AI 牌组」「我的牌组」填写。甲方可选指定牌组码、本地牌组库、我的牌组或现场自组。行动权单独设置。直接贴码同样会检查天赋与队伍等构筑限制；
4. 默认「认真」，可改「标准」或「休闲」。点「开始对局」或「开始观战」。观战可暂停、单步、切换 1/2/4 倍速、查看双方手牌；结算可同局重来或交换先手。

![对局界面](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/screenshots/03-sim-game.png)

- 选择换掉的牌后点「确定」，选择出战角色，再点选要重投的骰子并确认。两处按钮使用同一尺寸。
- 手牌在底部，我方骰子在右侧；点右上控件查看牌局记录或设置。
- 进入回放可以暂停、拖动进度、查看对应时点的历史。旧日志缺少帧数据时不能保证完整还原。

## 3. 牌组库

![牌组库](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/screenshots/08-deck-library.png)

- 内置 7.3.0 构筑 4,912 套，按角色、卡牌和来源筛选。详情中可复制牌组码、生成牌组图。
- 内置战绩为零。“训练这套牌”是主动运行本地对局测试，不会更新模型。旧记录限制见[已知问题](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/KNOWN-ISSUES.zh.md)。

## 4. 组牌器

![组牌器](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/screenshots/04-deck-builder.png)

1. 先选 3 个角色（不能重复）；
2. 再挑 30 张行动牌（可按费用/元素/类型筛选）；
3. 右上角有合法性检查：不合规会写清原因；
4. 合规后可「生成牌组码」「导出牌组图」「加入牌组库」。

### 构筑规则（不合规时对照）

| 规则 | 说明 |
|---|---|
| 3 个角色 | 不能重复；先定角色再挑牌 |
| 30 张行动牌 | 少一张、多一张都不合规 |
| 行动牌 | 通常同名最多两张；不要将对局中的秘传使用次数解读为整副只能带一张秘传或祝佑。以构筑检查与具体牌面为准。 |
| 天赋牌 | 要求队伍里有对应角色（`relatedCharacterId`） |
| 元素共鸣 | 要求队里至少有 2 个该标签角色（`relatedCharacterTag`） |
| 版本环境 | 卡牌数据会随版本更新；用新版本打开旧牌组码，可能出现"卡不存在 / 费用变化"，属版本差异 |

**拿到别人的牌组时**：牌组库搜索 → 详情 → 复制牌组码 → 组牌器导入 → 合法性检查；
有不理解的地方看提示里的具体条目，而不是笼统的"不合规"。

更完整的构建/打包/环境说明见 [BUILD.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BUILD.zh.md)。

## 5. 卡组实验室

![实验室](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/screenshots/06-lab.png)

1. 粘贴对手的牌组码（或从牌组库选一套）；
2. 设置「每副候选对局数」（2~30，默认 6）；
3. 点「查找候选牌组」，按设置的时间限制等待或手动停止；
4. 结果只代表样本表现。可查看详情、生成牌组图；临时候选不等于入库记录。

## 6. 摆盘器

![摆盘器](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/screenshots/05-state-editor.png)

1. 拖拽摆放双方手牌、牌库、骰子、角色位置；
2. 摆好点「完成摆盘 → 开局」；
3. 打完回到摆盘器可以继续改；
4. 也可以导出局面快照分享给别人。

## 7. 恢复战绩与回放

1. 首页设置 → 导入 AI 数据，选择备份。重复局按编号合并，同编号内容冲突时拒绝。旧经验已有不同版本时整包取消。
2. 牌组库备份另行导入。AI 数据备份不是逐帧回放文件。
3. 实验室 → 对局日志，选择缓存记录播放或导出到下载。缓存可能被清理；已导出日志可在对局准备页点「导入日志」。

## 8. 关于页

> 关于页入口在工具首页第 6 项。

查看版本与声明。关于页里的历史记录不覆盖全部新功能，完整差异见 [本版对照](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/HANDOFF-183.zh.md)。

## 9. 设置与备份

首页右上角 **⚙** 打开，全部 5 项（详细说明与存储键见 [SETTINGS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/SETTINGS.zh.md)）：

| 设置项 | 什么时候用 |
|---|---|
| AI 数据备份 / 导入 | 换机、重装、清缓存前；导出逐局战绩、AI 设置及旧版兼容记录；缓存回放另存 |
| 牌组库备份 / 导入 | 备份组牌器/实验室攒下的自建牌组，按指纹合并不重复 |
| 对局界面布局 | 非 20:9 屏幕画面变形/被裁时切换；下一局生效 |
| 主体方向 | 工具页竖屏/横屏，选完即生效；对局永远横屏 |
| 牌组图高画质渲染 | 要放大看细节才开（PNG 约 10.5MB），日常发群保持关闭（JPG 约 0.85MB） |

**导出到哪**（安卓壳）：

- AI 数据：`下载/七圣召唤工具/AI数据备份/gitcg-ai-backup-<时间>.json`
- 牌组库：`下载/七圣召唤工具/牌组库备份/deck-library-<日期>.json`
- 牌组图：`下载/七圣召唤工具/牌组图/`

**注意**：清应用数据会连设置、战绩、自建牌组一起清掉，换机前先在设置里导出。
牌组图的尺寸/体积/改法见 [DECK-IMAGE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DECK-IMAGE.zh.md)。

---

## 遇到问题

- 先看 [KNOWN-ISSUES.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/KNOWN-ISSUES.zh.md)；
- 还不行就提 Issue（带版本号、屏幕比例、复现步骤）。


---

## 相关文档

- [AI-EXPERIMENTS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-EXPERIMENTS.zh.md) · [AI-ROADMAP.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-ROADMAP.zh.md) · [AI-实现详解.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI-实现详解.zh.md) · [AI.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI.zh.md)
- [AI实验交接-2026-11-27.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/AI实验交接-2026-11-27.md) · [ARCHITECTURE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ARCHITECTURE.zh.md) · [ASSETS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ASSETS.zh.md) · [BUILD.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BUILD.zh.md)
- [DATA.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DATA.zh.md) · [DEVLOG.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DEVLOG.zh.md) · [GLOSSARY.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/GLOSSARY.zh.md) · [INSTALL.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/INSTALL.zh.md)
- [KNOWN-ISSUES.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/KNOWN-ISSUES.zh.md) · [PITFALLS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/PITFALLS.zh.md) · [README.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/README.md) · [ROADMAP.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ROADMAP.zh.md)
- [TESTING.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TESTING.zh.md) · [TRAINER.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TRAINER.zh.md) · [UI.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/UI.zh.md) · [SETTINGS.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/SETTINGS.zh.md) · [DECK-IMAGE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DECK-IMAGE.zh.md)
- [MAINTENANCE.zh.md](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/MAINTENANCE.zh.md) · [牌组码工具](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/tools/deckcode/README.md) · [文档中心](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/README.md)
