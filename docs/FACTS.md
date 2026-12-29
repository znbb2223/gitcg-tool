# 发布事实与核查方法

## 183 正式版 · 0.11.183-7.3.0 / 304

包名 `com.dsh.gitcg.lab`，minSdk 29、targetSdk 34，无权限声明。三档对应 WebView <105、105–119、≥120。7.3.0 内置 4,912 套，`totalGames=0`，初始经验为零。九份内置资料由标签源文档生成。正式包摘要以 [183 Release](https://github.com/znbb2223/gitcg-tool/releases/tag/v0.11.183) 的 SHA256SUMS.txt 为准。

|项目|183 签名实物|
|---|---|
|APK|142,061,530 字节，约 142.06 MB|
|SHA-256|`9195146dae47a3571a6d5b6d33b5fb7834d8cd3fced328058a57fcd98ca06a64`|
|签名|APK v3 验签通过，证书 SHA-256 与下表 180 相同|
|非签名条目|9,304，含 9 份 `assets/dev-docs` 资料|
|WebP|4,267 个实体 + 7,195 条别名 = 11,462 条逻辑路径|

## 180 历史原料（非当前安装包）

|项目|180 正式版|
|---|---|
|版本|0.11.180-7.3.0 / versionCode 301|
|包名|`com.dsh.gitcg.lab`，minSdk 29，targetSdk 34，无 uses-permission|
|APK|145,174,064 字节，十进制 145.17 MB|
|APK SHA-256|`652d41ccbd62b52ecb8f50bb2171f190e205a1518411781905d1cc0417d86a32`|
|v3 证书 SHA-256|`63db7b0c8ac023993bde44d8058de19631a008f687920409ef9c5325dc9a9083`|
|非签名条目|9,254；另 3 个 META-INF 条目|
|WebP|4,266 个实体 + 7,145 条别名 = 11,411 条逻辑路径|
|数据|CHS/EN 各 2,365 份独立详情；642 个有分享编号的定义|
|内置牌库|4,557 套，34,800 局样本，来源版本仍为 7.2.0；不等于 AI 经验种子或用户战绩|
|旧 GitHub 发布|158：156,340,261 字节，SHA-256 `8c1adcbcfbff94f88ef6dc8ba4a7d7a14969a7ac426d72a8b22ecfaed8b5d160`|

```sh
python3 -B release180/compare.py /path/158.apk /path/180.apk out/diff
python3 - /path/183.apk <<'PYTHON'
import json,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); d=json.loads(z.read('assets/web/data/deck-library.json'))
print(d['version'],len(d['decks']),d['totalGames'])
print(len([k for k in z.namelist() if k.endswith('.webp')]))
PYTHON
```

[构建口径](BUILD.zh.md) · [逐项对照](CHANGES-158-180.zh.md)。体积以字节计，不能用 du 或预估代替。文档更新时间不更改已发布 APK 内的历史说明。
