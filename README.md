<div align="center">

# Giflow

[简体中文](./README.md) | [English](./README_EN.md)

Windows 桌面端视频转 GIF 工具
本地视频转换GIF/WebP工具。
快速截取 B 站视频并一键导出GIF片段。
<img width="852" height="479" alt="export-1786116195355" src="https://github.com/user-attachments/assets/eaedc1e2-e0ad-45be-9b80-3cc5ac4858bc" />

灵感来自 macOS 上的 [Gifski](https://github.com/sindresorhus/Gifski)
 
</div>

---

## 主要功能

- **本地转换**：选择或拖拽导入视频，基于 ffmpeg 与 gifski 转为 GIF / WebP
- **精确裁切**：统一设置起止时间与输出尺寸，转换前显示时长与体积预估
- **批量处理**：多文件共用同一套时间与尺寸设置
- **B 站视频转换**：可以快速下载b站视频并转换为GIF
- **油猴联动**：在 B 站播放页按住 **G** 标定出入点，通过 `giflow://` 深链发送到桌面端

## 截图

<img width="1599" height="1110" alt="主界面" src="https://github.com/user-attachments/assets/10ffe8d1-f9ef-45b1-bc11-fe9a6a930dfc" />
<img width="1599" height="1110" alt="转换设置" src="https://github.com/user-attachments/assets/9a843ccc-ac60-402a-a1ec-d3ba828a9cf9" />
<img width="1599" height="1110" alt="完成页" src="https://github.com/user-attachments/assets/2093a523-4cba-4545-adfc-062477cfc2d7" />

## 安装

### 系统要求

- Windows 10 / 11
- 系统已安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)（多数系统已内置）

### 下载桌面端

1. 打开 [Releases](https://github.com/rainpenber/giflow/releases/) 下载最新压缩包
2. 解压后运行 `giflow.exe`


遇到问题可运行压缩包内的调试脚本（如 `以调试模式运行.bat` / `giflow-debug.bat`），复现问题后将 `log` 目录中的日志附到 [Issue](https://github.com/rainpenber/giflow/issues)。

### 油猴脚本实现B站视频快速截取为GIF

1. 需浏览器安装 [Tampermonkey](https://tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。

2. 下载安装脚本
| Greasyfork | GithubReleases |
| --- | --- |
| [在线安装（推荐）](https://greasyfork.org/zh-CN/scripts/590323-giflow-bilibili-%E5%AF%BC%E5%85%A5)| [手动安装](https://github.com/rainpenber/giflow/releases/) |

3. 在脚本管理器中导入 / 安装该文件
4. 至少打开过一次 Giflow，确保深链可用

## 使用

### 本地视频转 GIF

1. 启动 Giflow，通过文件选择或拖拽导入视频
2. 设置起止时间与输出尺寸，查看预估信息
3. 开始转换，完成后在结果页查看或保存

### B 站视频转 GIF（推荐流程）

**演示**


<img width="852" height="479" alt="export-1786116195355" src="https://github.com/user-attachments/assets/eaedc1e2-e0ad-45be-9b80-3cc5ac4858bc" />


1. **安装并启动 Giflow**  
   解压 Release，运行 `giflow.exe`，并至少完整启动一次。

2. **（推荐）扫码登录 B 站**  
   打开 Giflow **设置**，扫码登录。未登录时下载画质最高约 480P。

3. **安装用户脚本**  
   用 Tampermonkey 等导入 `giflow-bilibili.user.js`（见上方「安装」）。

4. **在 B 站标定片段**  
   打开支持的投稿播放页，**按住 G** 标定入点（播放器会出现边框提示），**松开 G** 标定出点。  
   出点须大于入点，否则只会提示，不会弹出确认框。

5. **发送任务到 Giflow**  
   松开后弹出对话框，确认起止时间与画质，点击发送。浏览器会通过 `giflow://` 唤起桌面端。

6. **下载并转换**  
   Giflow 下载视频完成后，会自动进入转换页；按需调整后导出 GIF。

7. **重复导出**  
   已下载视频默认保留约 3 天，可在此期间多次导出不同片段，无需重新下载。

### 仅在应用内下载 B 站视频

1. 打开 **下载** 页
2. 粘贴 BV 号或 `bilibili.com/video` 链接
3. 选择画质后开始下载（支持暂停 / 继续 / 取消）
4. 下载完成后可进入转换流程

缓存默认位于应用数据目录下的 `bili-cache`，可在设置中更改位置并选择迁移 / 保留 / 放弃。

### 托盘与开机自启

- 关闭窗口时可选择最小化到托盘（隐藏窗口，WebView 保持加载，再次打开更快）
- 设置中可开启「开机自启动」，开机后以托盘形式后台运行
- 可选毛玻璃效果（Mica / 亚克力），重启后生效

## 从源码开发

### 环境准备

- [Node.js](https://nodejs.org/)（建议 LTS）
- [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/) 工具链
- Tauri CLI（通过项目依赖 `@tauri-apps/cli` 使用即可）

### 克隆与安装

```bash
git clone https://github.com/rainpenber/giflow.git
cd giflow
pnpm install
```

### 开发运行

```bash
# 启动桌面端开发窗口（Vite + Tauri）
pnpm run dev

# 仅前端（浏览器预览，无原生能力）
pnpm run dev:web
```

### 构建

```bash
# 前端构建
pnpm build

# Tauri 正式打包
pnpm build:tauri

# 绿色免安装版（不生成安装器，产物在 dist-green/）
pnpm build:green
```

绿色版典型内容：

```
giflow.exe
lib/ffmpeg.exe, ffprobe.exe, gifski.exe
giflow-debug.bat
```

### 用户脚本开发

```bash
cd userscripts/giflow-bilibili
pnpm install
pnpm build    # 产物：dist/giflow-bilibili.user.js
pnpm test
pnpm dev      # 开发模式
```

## 贡献翻译

以 `src/i18n/en.json` 为模板新增语言文件（例如 `src/i18n/jp.json`），再提交 Pull Request。

## 反馈

项目处于 Alpha 测试阶段。有想法或 Bug，请到 [Issues](https://github.com/rainpenber/giflow/issues) 反馈。

## 许可证与致谢

本项目在人工设计、监督与调试下，使用 AI 辅助编程完成。作者是 Tauri 初学者，参考学习了多个优秀项目，在此致谢：

- [vid2gif-ffmpeg-gifski](https://github.com/qwe321qwe321qwe321/vid2gif-ffmpeg-gifski)
- [Gifski](https://github.com/sindresorhus/Gifski)
- [BiliTools](https://github.com/btjawa/BiliTools)
- [ScreenToGif](https://github.com/NickeManarin/ScreenToGif)
- [Handy](https://github.com/cjpais/Handy)

界面风格参考了 BiliTools，因此本项目采用 [GPLv3](./LICENSE) 开源。

gifski 与 ffmpeg 以符合协议的方式打包（ffmpeg 使用 LGPL 构建）。

## 开发计划

- [ ] 为 Windows 11 以下系统打包内置 WebView 版本
- [ ] 设计 Logo 与整体配色
- [ ] 画面裁切功能
