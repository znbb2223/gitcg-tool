> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `docs/MAINTENANCE.zh.md` 自动生成，请改源文档。
> 校验：`python3 scripts/sync-dev-docs.py --check`

# 后续维护：不要再从 7.2 起步

180 已完成 7.3.0 合并。下一次升级先确定目标版本、上游基点和可用素材；一次只改规则、界面、打包中的一个层面。先读 [开发接手](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/HANDOFF-183.zh.md)。

1. 在隔离分支做三方差异。对照上游 `piovium/genius-invokation`，本次合并线索为 `05be17eefc78bee659ed01447326dbb5b861263f`；不要拿上游整目录覆盖本地。保留本地 AI、离线入口、手牌预览、分享码与布局。检查核心版本表、数据包版本、历史规则、协议和自定义数据加载器。
2. 新卡及旧卡调整分别列出。增加定义、派生状态、召唤物、技能、目标与费用；更新静态数据、牌组码 shareId 和四个工具。不要仅改版本号或只下载新增 ID；旧卡也可能改文本和图。检查 CHS、EN、关键词与所有尺寸，保留来源和内容摘要。
3. 分开管理当前规则、AI 经验、内置样本。旧桶保持原来版本，未知来源不冒充当期。更新筛选、牌名、费用、索引；若没有重新采集对局，不改历史胜率和样本标签。
4. 构建和回归见 [BUILD](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/BUILD.zh.md)、[TESTING](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TESTING.zh.md)。以 183 为基线核对三档入口、Worker、棋盘样式和兼容路由。图片去重改用完整逻辑树，不以 APK 实体数充当丢失检查。对齐后签名，再逐文件对照。证书和包名必须保持；存档 origin 固定。
5. 更新 README、CHANGELOG、FACTS、已知问题、使用说明和交接。运行 `python3 scripts/sync-dev-docs.py`、`python3 scripts/sync-dev-docs.py --check` 和 `python3 scripts/check-docs.py`。九份内置资料必须全部通过字节比对；版本更新时同步脚本里的标签也要改。新内置文档进入下一次构建，不回写已签名基线。
6. 新 Release 使用唯一版本和提交、ASCII 资产名、SHA256SUMS；先草稿再核对、发布。只上传授权分发的成品，不提交密钥、备份、用户日志、参考视频或验证码。不要强推或删旧标签。
