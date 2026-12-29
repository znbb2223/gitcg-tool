> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `docs/ASSETS.zh.md` 自动生成，请改源文档。
> 校验：`python3 scripts/sync-dev-docs.py --check`

# 离线素材与牌库维护 · 183

构建用有权使用的两版 APK，不运行旧下载、抓取、训练或生成经验脚本。按[构建](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BUILD.zh.md)恢复。游戏美术版权归原权利人，社区内容归原作者；不要把整库、下载物或用户对局提交到 Git。

## 图片和卡牌

1. 先核对 180 的整包摘要与 `release180/payload.json`，用 `assets/images44.idx` 展开物理图及逻辑别名。检查 CHS、EN、卡面各尺寸和界面图，勿用缩略图替代高清图。
2. 新版本牌池按[维护](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/MAINTENANCE.zh.md)核对角色、行动牌、状态、派生物、旧卡说明及分享编号。183 补入 `UI_Gcg_Buff_Common_More.webp`。修改前展开别名，修改后重新去重并逐路径比对，不要改动共享实体导致无关图片改变。
3. 逐档打开首页、关于、对局准备与棋盘，核对响应类型、图片解码和 Worker。HTTP 200 本身不证明路径正确。

## 构筑更新

- 183 的三份数据文件见[数据格式](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/DATA.zh.md)。更新时解码、校验合法性和站位，按指纹去重，保留来源及原发布时间。旧牌库的胜率、局数、推断风格不迁入本版。
- 按来源优先级、同级按发布时间从新到旧排序。相同构筑不能跨池。183 可运行 `bash arena/run.sh identity` 核对 4,912 个指纹、14,736 次编码变体及 3,947 / 464 / 501 的训练候选、开发评测、留出池。分池不是训练。
- 同步完整牌库、码索引、随机池和本地生成表，审核数据摘要与数量变化。不要在用户存档上试导入；牌组库备份不包含预置构筑。
