# Overview / 项目简介

Giflow is a windows desktop tool to convert videos into high-quality GIFs with precise trimming and preview.
Giflow 是一款Windows桌面端视频转 GIF 工具，支持精确截取与预览。

Inspired by Mac gif tool [gifski](https://github.com/sindresorhus/Gifski)
灵感来自MacOS上的GIF工具[gifski](https://github.com/sindresorhus/Gifski)


## Screenshots / 截图
<img width="1599" height="1110" alt="main page" src="https://github.com/user-attachments/assets/10ffe8d1-f9ef-45b1-bc11-fe9a6a930dfc" />
<img width="1599" height="1110" alt="covert settings" src="https://github.com/user-attachments/assets/9a843ccc-ac60-402a-a1ec-d3ba828a9cf9" />
<img width="1599" height="1110" alt="finishing page" src="https://github.com/user-attachments/assets/2093a523-4cba-4545-adfc-062477cfc2d7" />


# Features / 功能介绍

- File selection or Drag and drop import | 文件选择或者拖拽导入文件
- MP4 to GIF/Webp convert based on ffmpeg and gifski | MP4 转 GIF/Webp，基于ffmpeg和gifski
- Batch convert on unified time trim and size settings | 批量转换，统一时间裁切和尺寸设置
- Duration & size estimate before convert | 转换前显示最终时长与大小预估
- **Bilibili UGC download** (QR login, quality pick, pause/resume/cancel, local cache) | **B 站投稿下载**（扫码登录、选画质、暂停/继续/取消、本地缓存）
- Configurable cache root (AppData / beside exe `bilicache` / custom) + optional auto-cleanup | 可配置缓存目录与按天自动清理
- Deep link `giflow://import` + Tampermonkey userscript (hold **G**) | 深链导入 + 油猴按住 **G** 标定片段
- Resident tray (single process, WebView stays alive): protocol + autostart; close asks / minimize (hide to tray) / quit | **常驻托盘**（单进程，WebView 不销毁）：协议与开机自启；关窗可询问 / 最小化(隐藏到托盘) / 退出

# Usage / 使用

## Download & Use / 下载与使用
Download the [latest Release](https://github.com/rainpenber/giflow/releases/), unzip, and run the executable.
下载[最新发布](https://github.com/rainpenber/giflow/releases/)下的文件，解压后直接运行可执行文件即可。

WebView compatibility: Giflow uses the system WebView (WebView2 on Windows).
WebView 兼容性：Giflow 使用系统 WebView（Windows 上为 WebView2）。

Most Windows 10/11 systems already include WebView2; if not, install Microsoft Edge WebView2 Runtime (Evergreen).
多数 Windows 10/11 已内置 WebView2；如无，请安装 Microsoft Edge WebView2 Runtime（Evergreen）。

### Bilibili download & userscript / B 站下载与油猴

1. Open **Settings** → scan to log in (optional; guest max 480P).  
   打开**设置**扫码登录（可选；未登录最高 480P）。
2. Open **Download**, paste a BV / `bilibili.com/video` URL, pick quality, download.  
   打开**下载**页粘贴 BV 或投稿链接，选画质后下载。
3. Cache lives under the configured root (default AppData `bili-cache`). Change location in Settings with migrate/keep/abandon.  
   缓存落在所选根目录（默认应用数据下 `bili-cache`）；设置中可切换并选择迁移/保留/放弃指向。
4. Userscript: build `userscripts/giflow-bilibili` (`npm run build`) and install `dist/*.user.js`. Hold **G** on supported pages → confirm → `giflow://` opens Giflow.  
   油猴：在 `userscripts/giflow-bilibili` 执行 `npm run build`，安装产物；支持页按住 **G** 标定后唤起应用。

TODO:
 - [ ] Pack built-in webview for system below windows 11 | 为win11以下系统打包webview版本


## Build from Source / 下载与编译
Prerequisites: Node.js, pnpm, Rust toolchain, and Tauri CLI.
准备环境：Node.js、pnpm、Rust 工具链，以及 Tauri CLI。

Clone the repo, then install dependencies and build:
克隆仓库后，安装依赖并构建：

```bash
pnpm install
pnpm build
pnpm tauri build
```

开发调试桌面窗口请用：

```bash
pnpm run dev
# 等价于 pnpm tauri dev（会启动 Vite + 原生窗口）
# 仅前端：pnpm run dev:web
```

If you want a green build (no installer bundle):
如需绿色免安装版本（不打包安装器）：

```bash
pnpm build:green
```

Output is assembled into `dist-green/`:
产物在 `dist-green/`：

```
giflow.exe
lib/ffmpeg.exe, ffprobe.exe, gifski.exe
giflow-debug.bat
```

Giflow is a single resident process: it registers `giflow://` and shows a tray icon on first run. Closing the window (with "minimize to tray") just hides it — the WebView stays loaded, so reopening from the tray menu is near-instant. Enable "Launch at login" in Settings to start hidden in the tray on boot; the optional glass effect (Mica/Acrylic) toggle trades a bit of memory for a translucent look and takes effect after restart.
Giflow 是单一常驻进程：首次运行会注册 `giflow://` 并显示托盘图标。关闭窗口（"最小化到托盘"）只是隐藏，WebView 不会销毁，因此从托盘菜单再次打开几乎瞬时。设置中的「开机自启动」会在开机时以隐藏状态启动到托盘；可选的毛玻璃效果（Mica/亚克力）以内存换取半透明观感，重启后生效。


## License & Credits / 许可与致谢
This project is heavy AI coded under human supervising and debugging.
该项目在人工设计，监督和调试下，使用了AI辅助编程完成。

I am a beginner tauri developer and learned from many projects. Great shoutout to these wonderful projects.
作者是tauri初学者，参考学习了多个项目。在此深深致谢。
- [vid2gif-ffmpeg-gifski](https://github.com/qwe321qwe321qwe321/vid2gif-ffmpeg-gifski)
- [gifski](https://github.com/sindresorhus/Gifski)
- [Bilitools](https://github.com/btjawa/BiliTools)
- [Screen to gif](https://github.com/NickeManarin/ScreenToGif)

Because the UI style is inspired by BiliTools, the project is open-sourced under GPLv3.
由于使用了 BiliTools 的样式风格，本项目遵守Bilitools的协议，采用 GPLv3 开源。

gifski and ffmpeg are bundled in a license-compliant way (ffmpeg uses the LGPL build).
gifski 与 ffmpeg 以符合协议的方式打包（ffmpeg 使用 LGPL 版本）。

## Add translation / 贡献翻译
please create a new file based on

```txt
src\i18n\en.json
```
eg. src\i18n\jp.json

and start a new pull request. I will modify them into the project.

## Feedback / 反馈
This project is below alpha test, 
项目处在Alpha测试阶段，
If you have ideas or bugs, please open an Issue.
如果有意见或 bug 反馈，欢迎提 Issue。

## TODO / 开发计划
- [ ] Design a logo and brand design | 为项目设计一个LOGO和调整整体配色
- [ ] Crop feature | 画面裁切
