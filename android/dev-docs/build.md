> 0.11.183 · 本文件由 `scripts/sync-dev-docs.py` 从 `docs/BUILD.zh.md` 自动生成，请改源文档。
> 校验：`python3 scripts/sync-dev-docs.py --check`

# 构建 0.11.183-7.3.0（304）

使用干净的 `v0.11.183` 检出和合法持有的 [180](https://github.com/znbb2223/gitcg-tool/releases/tag/v0.11.180)、[183](https://github.com/znbb2223/gitcg-tool/releases/tag/v0.11.183) 两份正式 APK，分别对照各自的 SHA256SUMS。Git 不包含完整美术或生成牌库。旧版单输入流程只能在 `v0.11.180` 标签运行。

## 环境和入口

Linux、Python ≥3.11、Node 与 pnpm（按根 package.json 和锁文件）、JDK 21、Android 23 平台 jar、Build Tools 的 d8、可在本机运行的 aapt 和 zipalign，验签另需 apksigner。安装依赖可能需要联网。不要在已有本地修改或共享依赖目录的工作树运行安装。

```sh
export ANDROID_SDK=/usr/lib/android-sdk ANDROID_PLATFORM=23
export BUILD_TOOLS=/opt/android/bt/android-14
sh build-oneclick.sh --check
sh build-oneclick.sh --from-apk /path/to/180.apk /path/to/183.apk
zipalign -c 4 out/repro183/aligned.apk
```

输出为未签名 APK，不生成密钥。拒绝覆盖已有输出。仅 `--check` 不代表已完成构建。

1. `scripts/release183.py restore` 验证 180 整包，恢复棋盘素材和 matched 图。183 只提供三个牌库 JSON 和状态省略号图标，逐项校验 SHA-256。从 JSON 展开 `packages/ai/src/data/deck-library.ts` 的空表并验摘要；此为本地生成结果，勿提交。
2. 构建 standalone 依赖，再按 83、105、120 分别编译，105 与 120 共用现代脚本目标。`board-layers.cjs` 处理样式、旧版关键帧和 Worker 语法。不套用 180 的 App 偏移补丁。
3. `assemble` 从本版清单与 Java 编译壳，验证 180 载荷，复用其静态离线资源，重建 WebP 别名。首页来自分档输出，关于来自本版 public 静态源，九份内置资料来自 `android/dev-docs`。不从发布包复制可执行脚本或 DEX。
4. 核对对齐包内各条目与装配输入、壳与文档和正式版的差异。该流程不承诺不同工具链生成相同 Vite 文件名、ZIP 字节或签名；第 66 轮使用已构建的三档目录装配，未另做干净检出端到端复测。

## 验收和签名

先看[测试清单](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/TESTING.zh.md)。正式签名仅由授权维护者在仓库外完成。运行 `apksigner verify --verbose --print-certs`、`aapt dump badging`、`zipalign -c 4` 与 `sha256sum` 核对版本、同证书、无权限和摘要。任何改动都必须重新签名并验证，勿覆盖历史标签。见[发布事实](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/FACTS.md)、[接手说明](https://github.com/znbb2223/gitcg-tool/blob/v0.11.183/docs/HANDOFF-183.zh.md)。
