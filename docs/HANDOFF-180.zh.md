> 仅适用于 v0.11.180 标签。当前版本请读[183 接手说明](HANDOFF-183.zh.md)。

# 从 180 接手：给维护者与 AI

先辨认问题属于哪一层。**只改 `packages/standalone` 再打 `dist` 会丢掉 180 的后期修改。** 这是复现时实际踩到的问题，不是推荐的长期架构。下一轮从独立工作区开始，不要在用户装有正式存档的设备上做回归。

1. 取 `v0.11.180` 标签和该 Release 的正式 APK，按 [核对表](FACTS.md) 验证，不把本地同名文件视为证据。158 有同大小但内容不同的副本。
2. 先在全新检出中跑 [构建](BUILD.zh.md)，得到逐条通过校验的基线。核对 `release180/payload.json`。旧 `dist`、旧哈希文件名或仅仅「能打开首页」均不能证明正确。
3. 把问题写成「版本、内核、尺寸、布局、操作、预期、实际」。先复现再改单层。浏览器临时上下文与用户存档隔离。不要借机改引擎、AI 或牌库。
4. 读 [158→180 对照](CHANGES-158-180.zh.md) 和 [已知问题](KNOWN-ISSUES.zh.md)。旧交接、源码注释、关于页历史文案和 180 包内说明有滞后；以运行中选到的资源、测试和有摘要的输入为准。

## 改哪里、怎样证明没改错

|问题|第一现场|验证|
|---|---|---|
|进入工具首页、方向、文件导出|`android/src/java/com/dsh/gitcg/MainActivity.java`，`packages/standalone/hub.html`|新启动、返回、横竖屏；不要调换 hub 和 index|
|卡牌是否合法、结算顺序|`packages/core/src/game`、`engine`、`runtime`，`packages/data/src`|在 `packages/test/__tests__` 写可观察的血量、费用、事件断言|
|手牌、牌堆、角色、历史、骰子|`packages/web-ui-core/src/layout.ts`、`components/`、`client.tsx` 和 `action.ts`|不要只看源码；还要定位下文的 43 段生产补丁|
|用户版布局选择与回放|`packages/standalone/src/App.tsx`、`StandaloneParent.tsx`、`release180/app-edits.json`|先手/后手、回放拖动、视角与历史时间一致|
|确认按钮|`release180/confirm45.css`、素材 `web/confirm45.webp`|标题不移位、换牌和重投按钮同尺寸，左中右可点|
|旧内核白屏或错位|`release180/build.cjs`、`compat.js`、`legacy42.css`、`home.css`，壳的 `localAsset`|先判 HTML、CSS、主 JS、Worker 各自走哪档，再实测|
|图片丢失|`ImageIndex.java` 与 `release180/rebuild.py`|按逻辑路径验返回字节，不靠目录计数|
|分享码与构筑身份|`packages/assets-manager/src/sharing.ts`、`packages/ai/src/deck-identity.ts`、`packages/standalone/src/deck-identity.ts`|含偏移量、位置、顺序、空槽、错配的正反样本|
|经验导入与统计|`hub.html`、`learning-storage.ts`、`deck-library.ts`、`deck-train.worker.ts`|在内存浏览器使用人工数据，核对胜负平守恒|

## 生产链为什么分两段

早期独立构建从 7.3 工作区接入布局与 11 个组件/模块替代件；这里已经放回源码树。AI 构筑指纹曾在工作区二次抽象，正式包实际使用较早的 AI 分包。对照构建源映射后，恢复了生产编译所用版本；页面仍直接使用新的 `deck-identity` 工具。没有把未发布的代码冒充已上线行为。

后期改动发生在编译输出上。`app-edits.json` 收录从 Vite 基线到最终 App 的 **43 个差异区段**（不是 43 个独立功能）。包括历史卡面、伤害/治疗、回放快照、选择项、交换动画、锚点布局和窗口留边。`offset` 是 Python 字符索引，不是 UTF-8 字节；从后向前应用，先验完整分包哈希和 `before`。`left/right` 只辅助人工定位。

`board/` 中的 17 份样式按编号加载，编号断档不是丢文件。`motion18.css` 由 Vite 注入；首页样式在兼容构建阶段处理；按钮在三档 CSS 生成后追加。`web.mjs` 处理独立查看器的重复规则；兼容 Worker 的 esbuild 要独立于上层 tsconfig，否则会多出 13 字节的严格模式前缀。Vite 会给字节相同的图随机选一个来源名，先还原标签再校验摘要，不对未知内容强行改名。

## 如何做下一版（第 46 轮起）

- **小改 CSS**：保留 `v0.11.180` 检出作只读基线；在新分支把需要修改的档位和目标规则列成允许差异。先生成完全相同的 180，再在独立输出目录施加变更。不要让下一版伪装成通过 180 的哈希门禁。
- **改 TSX/引擎**：从 `app-edits.json` 逐段把相关意图迁回源组件，为已迁部分建立场景断言。输出哈希和文件名改变后，应重新审查入口、懒加载、Worker、`localAsset` 的 switch 和兼容脚本中的硬编码锚点；不能对新包盲用旧 offset。每次只迁一个子系统。
- **改素材**：先展开完整逻辑路径，再替换内容、重新去重。绝不可直接覆盖一张被几百个路径共享的实体，除非所有别名都应改变。索引内容必须和 Java 客户端共测。
- **换版发包**：Manifest 名称和 versionCode、首页与关于页（含旧档）保持一致，版本码大于 301；更新内置资料后再签。保留旧证书、包名与存储 origin。密钥不在公开仓；无权签名只交付未签名构建，不自动生成替代密钥。按 [测试清单](TESTING.zh.md) 验收，提交时只暂存明确路径。

## 不要越过的边界

模拟器界面阶段收官不表示所有功能无缺陷。新任务优先复现训练统计问题；本次不改既有 180 的行为。原始素材、包含身份的参考截图、账号存档、签名资料、缓存日志与私人设备路径不进 Git。清理前保留至少一套可恢复输入和实测证据；仅删可验证副本。
