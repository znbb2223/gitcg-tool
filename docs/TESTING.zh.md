# 183 验收与持续回归

先准备[构建输入](BUILD.zh.md)及依赖。用临时浏览器上下文和合成数据，不接触用户存档。固定专项不需要训练。

```sh
python3 -B scripts/check-docs.py
python3 -B scripts/sync-dev-docs.py --check
bash arena/run.sh identity
bash arena/run.sh tempo
```

- 第 66 轮裁判固定验收 33 项，另有 30 组 × 两座位 × 两种隐藏扰动。网页 Worker 对照 196 次动作与支付，均不作为胜率样本。180 对照仅两组，不能判断棋力差异。
- 完整 `bash arena/run.sh accept` 还需 Python Playwright、Chromium、`AI_APK_180`（180 APK）、`AI_BASE_180`（180 源码及已构建的 assets-manager）、`AI_FIXTURES`（历史 r55、r56 报告目录，不随仓分发）。`AI_DEPS` 可指定已安装依赖的工作区。缺少输入不能把跳过写成通过。
- 验包时核对清单、v3 证书、对齐、全部内置资料、每个逻辑图和三档入口。依次点首页 → 关于 → 返回首页，检查构建号、牌组数、源码链接，进入对局准备并检查观战和终局。旧版 14 内核矩阵不计作 183 签名包的真机测试。
- 开发环境另构建 custom-data-loader 后运行 `pnpm -r check` 和 `pnpm test`。以下仅记录 180 的历史流程，含训练的命令不属于 183 发布检查。

## 180 历史验收（在旧标签运行）

先按 [构建说明](BUILD.zh.md) 准备环境。所有测试用隔离页面、临时存储和本地资源，不连在用的 WebView。

```sh
pnpm --filter '@gi-tcg/custom-data-loader' build
pnpm -r check
pnpm test
python3 scripts/check-docs.py
python3 scripts/sync-dev-docs.py --check
# Python 需要 Playwright；非默认 Chrome 时设置 CHROMIUM 为可执行文件
python3 -B scripts/check-offline-regressions.py /path/180.apk --imports-only
# 下项含训练统计，180 有已知失败，不作全绿声明
python3 -B scripts/check-offline-regressions.py /path/180.apk
```

收官副本：五组 Vitest，109 个测试文件、382 个测试通过（39+13+32+12+286）。相关 TSX 的 ESLint 0 错误、34 条警告，无 reactivity 警告。测试耗时随硬件变化；检查通过不代表全部业务无误。[训练已知问题](KNOWN-ISSUES.zh.md) 位于浏览器集成路径，不在上述单测内。

## 指定的 180 界面回归

横屏 2560×1152，选择自适应后按设计回到 20:9 基准。换牌详情测量不截图，重投等待 idle 后测量并只截一张，核对两处确认按钮左中右命中，确认进入行动阶段。14 个 Chromium 主版本：83、85、87、89、93、94、96、102、104、106、108、124、134、159。共 14 张，不是 14 台手机。宽高差 0、位置最大差约 0.052 CSS px、112 个骰子中心命中。此轮没有重跑 178 的 4,004 组和 96 组，亦没有重跑 179 的双比例性能矩阵。

复用脚本：普通非 root Linux，安装 Xvfb、对应 Electron、Node Playwright 和 Chromium。为旧内核分别设 `ELECTRON_83` 等绝对路径；159 使用 `CHROMIUM` 和 `PLAYWRIGHT_MODULE`（可解析的 Playwright 包名或绝对路径）。使用新 RUN 目录，不覆盖旧截图。检查 `result.json`、日志和图像本身。

```sh
APK=/path/180.apk RUN=out/buttons python3 -B release180/button.py 83 85 87 89 93 94 96 102 104 106 108 124 134 159
```

## 修改后的增量计划

仅换按钮，维持一内核一图；改舞台/路由再加 19.5:9、16:9、4:3、方屏、超宽、窄竖屏，三模式分别查开局、选角、骰子、行动、战报、设置。稳定帧和首帧分别计数。性能用同设备、相同种子、交替与反向顺序做重复测量；DOM 强制布局、整库读取、真实帧率分别报告。实际安装更新须另外授权，先备份两类数据。
