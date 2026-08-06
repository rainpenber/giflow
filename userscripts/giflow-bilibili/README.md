# Giflow × Bilibili 用户脚本

配套桌面端 `giflow://import` 深链导入（产品说明见 [`doc/tampermonkeyscripts.md`](../../doc/tampermonkeyscripts.md)）。

## 安装

```bash
cd userscripts/giflow-bilibili
pnpm install
pnpm build
```

产物：`dist/giflow-bilibili.user.js`（文件名以构建输出为准）。在 Tampermonkey / Violentmonkey / Safari Userscripts 中新建脚本并粘贴，或直接安装该文件。

## 使用

1. 打开支持的投稿页（`/video/`、festival、list/medialist 等；**不含** bangumi / cheese）。
2. 按住默认快捷键 **G**（可在设置中改）：入点 + 播放器边框；松开为出点。
3. `out ≤ in` 时仅提示，不打开确认框。
4. 合法则确认 modal 选画质 →「发送任务」唤起 Giflow（**不传 Cookie**）。
5. Tampermonkey：菜单「Giflow 设置」；Userscripts：页面右下角齿轮。

## 支持页判定

对齐 Bilibili-Evolved `videoUrls`（去掉 query 后匹配），并要求能读取 `video.currentTime`。`@match` 略宽，运行时以 `isSupportedPage()` 为准。

## 开发

```bash
pnpm test    # page-match 等单测
pnpm dev     # vite-plugin-monkey 开发
```
