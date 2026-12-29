# 183 运行结构

首页 `hub.html` → 工具页或 `/app.html`（拦截映射 `index.html`）→ `App.tsx` 校验配置 → `StandaloneParent.tsx` 控制对局、AI Worker 与回放 → `web-ui-core` 展示；`packages/core` 执行规则，`packages/data` 给出卡牌，`assets-manager` 处理资源和分享码。UI 只消费可见状态，不能让动画改动规则时机。

## 安卓入口分档

`MainActivity` 保持本地 origin、无网络权限、Cache-Control: no-store、启动时清 Web 缓存。183 使用 tier83/tier105/web 三档，Worker 与主包同档：

|请求|选择顺序|
|---|---|
|HTML、CSS、JS、MJS 及 Worker|低于 105 走 `tier83`，105–119 走 `tier105`，120 起走 `web`|
|JSON、PNG、SVG|共用 `web`|
|WebP|web 路径经 ImageIndex 精确匹配，别名直接指向实体|

识别失败按 83 处理。请求路径与物理路径不同；正常的 HTTP 200 也可能是异常兜底 HTML，验收要比内容和解码。`localStorage`、`sessionStorage`、Android 偏好、导出目录不是一种存储，见 [安全与数据](../SECURITY.md)。

## 生产差异

仅 Vite 构建不包含全部棋盘样式、样式分档及离线映射。 [完整构建](BUILD.zh.md) 描述装配；[接手指南](HANDOFF-183.zh.md) 标明每层改动位置；[UI](UI.zh.md) 说明三模式。
