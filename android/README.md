# Android · 183

入口为 `src/java/com/dsh/gitcg/MainActivity.java` 和 `ImageIndex.java`。包名、origin、签名与版本码共同决定更新及存档连续性。无 INTERNET 权限，不启动 HTTP 服务。首页是 hub，模拟器请求 app.html 映射为 index.html，**不要互换文件名**。

在仓库根运行 `sh android/build.sh /path/to/180.apk /path/to/183.apk`，完整说明见 [构建](../docs/BUILD.zh.md)。不会创建密钥或自动发布。原始 `dist` 不含分档、索引及完整素材，不能单独喂给壳。`dev-docs/` 九份文件全部从标签文档同步；打包时不复用 180 的旧说明。
