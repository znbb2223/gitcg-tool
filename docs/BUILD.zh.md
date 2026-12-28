# 构建 0.11.180（301）· 7.3.0

## 选择正确的入口

目标是**源码编译 + 使用已发布离线资源**得到与正式 APK 相同的非签名条目，不是重签或复制签名 APK。复现依赖已合法持有的 [180 原件](https://github.com/znbb2223/gitcg-tool/releases/tag/v0.11.180)，不是无素材的独立构建。Git 不含完整美术和社区牌组库。旧 `--skip-fetch`、自动抓取和自动生成签名不再适用于本版；旧工具可从历史提交查看。

实测 Linux ARM64、Python 3.12、Node 24.22.3、pnpm 12.13.0、OpenJDK 21、Android 23 平台 jar、D8（Build Tools 34 系列）、aapt、zipalign、apksigner。仓库 `engines.node` 声明 ^26.12.1；本次 Node 24 使用安装时的 engine-strict 例外，不代表其他组合已验证。需要 Python ≥3.11、标准 pnpm 虚拟存储布局和锁文件。工具安装由操作者负责；依赖未缓存时需要联网。

```sh
git clone --branch v0.11.180 https://github.com/znbb2223/gitcg-tool.git
cd gitcg-tool
# SDK 指向含 platforms/ 的根目录；BUILD_TOOLS 指向含 d8 的目录
export ANDROID_SDK=/usr/lib/android-sdk
export ANDROID_PLATFORM=23
export BUILD_TOOLS=/opt/android/bt/android-14
sh build-oneclick.sh --check
sh build-oneclick.sh --from-apk /path/to/gitcg-tool-0.11.180-7.3.0.apk
```

输出 `out/repro180/aligned.apk` 是**未签名包**。已有输出时脚本拒绝覆盖；另开干净检出，不要清空原工程。手工入口 `sh release180/reproduce.sh /path/to/180.apk` 等价。程序不需要签名材料。

## 各阶段和失败处理

1. `rebuild.py restore` 先验证完整 APK 摘要，再按 `board-art.json` 定位 947 项源图，包括内联图片。已有不同文件会停止，不覆盖。恢复操作不会向 Git 加入卡图。
2. 安装锁定依赖；`pnpm --filter '@gi-tcg/standalone...' build` 拓扑构建，不能少掉 typings。此处的 dist 是开发中间件，不是正式离线包。
3. `node release180/web.mjs` 重建独立样式和入口。`rebuild.py assemble` 校验 882 个 Vite 资产；按固定生产基线应用 App 区段，再运行 `build.cjs` 分档。缺少哈希入口时先确认 Node、锁文件、工具版本和输出是否干净。不要关掉校验。
4. 从 Java、Manifest 和资源重新运行 aapt/javac/D8，重建图片索引。合并原件中的游戏图片、离线 JSON 和历史内置资料，生成 ZIP 并对齐。**不从 APK 复制 JS、CSS、HTML、DEX 或图片索引作为最终结果**。比对所有 9,254 个解压条目的摘要；ZIP 时间戳、封装顺序和签名不在相等承诺中。
5. 类型检查还需 `pnpm --filter '@gi-tcg/custom-data-loader' build`；再运行 `pnpm -r check`、`pnpm test`。只构建 standalone 就跑全仓检查会出现 shining-soul-data 类型缺失。更多见 [验收](TESTING.zh.md)。

## 改版和签名

该入口是 **180 快照复现**，不是自动把任意新源码变成下一版的发布器。开发请先读 [接手说明](HANDOFF-180.zh.md)。发布前由有权限的维护者在仓库外操作，签名使用交互或受控环境，口令不进命令行和日志；不要用调试证书替换正式证书。

```sh
zipalign -c 4 out/repro180/aligned.apk
apksigner verify --verbose --print-certs /path/to/signed.apk
aapt dump badging /path/to/signed.apk
sha256sum /path/to/signed.apk
```

核对 [发布事实](FACTS.md)。校验通过不代表设备已安装。修改内置文档会改变成品摘要，必须以新版本交付，不能覆盖 180 原件。
