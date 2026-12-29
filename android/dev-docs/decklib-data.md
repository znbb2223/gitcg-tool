> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `docs/DATA.zh.md` 自动生成，请改源文档。
> 校验：`python3 scripts/sync-dev-docs.py --check`

# 183 的牌组、分享码和战绩

规则与内置构筑版本均为 7.3.0。构筑不是对局；不把 180 的历史样本、旧经验或个人回放计入预置胜率。

## 分享码与身份

`packages/assets-manager/src/sharing.ts` 使用 3 个角色和 30 张行动牌的 shareId，每槽 12 bit。有效载荷 396 bit，补位得到 50 字节，前后两半交错并加偏移，末尾附偏移字节，51 字节编码成 68 个 Base64 字符。偏移不是校验和。能解码不代表构筑合法。

`packages/ai/src/deck-identity.ts` 用定义 ID 计算指纹。默认保留角色站位，行动牌按数值排序并保留重复次数；仅 `composition` 忽略角色站位，`strict` 连行动牌顺序也保留。缺槽不应合并。分享码字符串不是通用身份键。

## 牌库

`assets/web/data/` 中 `deck-library.json` 的 `version` 为 `7.3.0`，`totalGames` 为 0，`decks` 为 4,912 条，含 id、code、chars、cards、source 等。`deck-index.json` 以分享码索引 id、t、c、k；`random-decks.json` 保存 c、k。角色和行动牌字典分别有 149、493 个键。

## 逐局账本

`match-ledger.ts` 将 ID、版本、模式、时间、种子、先手、双方构筑与胜方写入 `gi-tcg-ai-matches-v2`。`winner` 为 0、1 或 null。按规则和模式派生统计，默认不计明牌模式；一局对应两次出场。携带某卡不表示打出过这张卡。按 ID 去重，同 ID 内容冲突拒绝导入。

首页导出的 `gi-tcg-ai-experience-bundle` 版本 3 含 matches、duelSettings 与旧版兼容字段。旧统计不直接相加到新账本。已有旧经验且版本不同时会取消整包导入。`gi-tcg-ai2-v1:sim`、`:lab`、`:train` 分别保存三处设置。逐帧回放需要单独导出，缓存文件名不是回放内容。

见[设置](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/SETTINGS.zh.md)、[资产](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/ASSETS.zh.md)、[数据保护](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/SECURITY.md)。
