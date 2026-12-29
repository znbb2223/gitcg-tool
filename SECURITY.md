# 隐私与安全

## 一句话

**不联网、不采集、不上传。** APK 里连 `INTERNET` 权限都没有。

## 权限

`AndroidManifest.xml` 中没有任何 `<uses-permission>`。
未声明 INTERNET。壳仅接管指定本地 host；外部地址返回 null 并非主动拦截一切。不要给未来构建随意增加联网权限。

## 数据存在哪

主要用户数据位于本机 WebView localStorage（origin 固定 `http://127.0.0.1:8765`）。另有 sessionStorage、宿主方向偏好、缓存日志与用户导出的文件：

| key | 内容 |
|---|---|
| `gitcg.mainOrientation` | 主体横竖屏（`portrait` / `landscape`） |
| `gitcg.gameLayout` | 对局界面布局（`classic` / `stretch` / `anchor`） |
| `gitcg.shareQuality` | 牌组图画质（`compact` / `lossless`） |
| `gi-tcg-user-decks-v1` | 组牌器 / 实验室自建牌组 |
| `gi-tcg-deckbuilder-legal-check-v1` | 组牌器合法性检查开关 |
| `gi-tcg-ai-matches-v2` | 逐局结果、双方构筑、种子与版本（不是逐帧回放） |
| `gi-tcg-ai-learning-v1` | 旧版经验，单独兼容 |
| `gi-tcg-ai-game-log-v2` | 兼容记录，不代替缓存回放 |
| `gi-tcg-ai2-v1:sim/lab/train` | 三处 AI 设置 |
| `gi-tcg-lab-state-v1` | 实验室参数与结果 |
| `gitcg.ai.flags.v2` | 旧开关备份，不控制正式对战策略 |

其他键名与逐项说明见 [docs/SETTINGS.zh.md](docs/SETTINGS.zh.md) 与 [docs/DATA.zh.md](docs/DATA.zh.md)。

清除应用数据或卸载前分别导出两类备份，重要回放另行导出；不要公开私人日志。应用内清理日志只针对缓存目录；下载目录中的导出物仍需自行管理。

## 资源加载

安卓壳用 `WebViewClient.shouldInterceptRequest` 把
`http://127.0.0.1:8765/*` 映射到 APK 内 `assets/*`，
**不开本地服务器、不占用端口、不监听 socket**。

## 报告安全问题

发现越权、数据外泄、注入等问题，请在 GitHub Issue 里**只描述现象**，
不要公开利用细节；维护者会私信你跟进。
