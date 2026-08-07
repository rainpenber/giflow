# Giflow Bilibili 导入 — GreasyFork 介绍文案

> 发布到 [GreasyFork](https://greasyfork.org/) 时可直接复制下方「中文介绍」；英文介绍见文末。

---

## 中文介绍

> **English description below ↓** / **英文介绍见后 ↓**

### 简介

**Giflow Bilibili 导入** 是桌面应用 [Giflow](https://github.com/rainpenber/giflow) 的配套用户脚本。

在 B 站投稿播放页用快捷键标定片段起止时间，确认后通过 `giflow://` 深链唤起 Giflow，由桌面端完成下载与 GIF / WebP 转换。脚本本身不下载视频、不上传 Cookie。

### 功能

- 在支持的投稿页按住 **G**（可改）标定入点，松开标定出点
- 弹出确认框：起止时间、预览、画质选择
- 一键发送任务到本机 Giflow（`giflow://import`）
- 按稿件 BV + 分 P 保存历史任务，可再次发送
- 可以通过Tampermonkey 菜单「Giflow 设置」或者页面右下角齿轮图标打开设置。

### 安装与使用

1. 安装 [Tampermonkey](https://tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)
2. 安装本脚本
3. 安装并至少启动一次 [Giflow 桌面端](https://github.com/rainpenber/giflow/releases/)（用于注册深链）
4. （推荐）在 Giflow **设置**中扫码登录 B 站；未登录最高约 480P
5. 打开 B 站投稿播放页，**按住 G → 松开 G** 标定片段
6. 在对话框中确认画质并「发送任务」
7. 等待 Giflow 下载完成后，在转换页导出 GIF

### 注意事项

- **依赖桌面端**：仅安装脚本无法完成下载与转 GIF，请先安装 Giflow
- **支持页面**：以投稿 `/video/` 等为主；番剧 / 课程等页面可能提示「当前页不支持」
- **出点须大于入点**，否则不会弹出确认框
- **不传输 Cookie**；登录态仅用于桌面端本地下载
- 项目处于 Alpha，功能与快捷键可能调整

### 与主项目的关系

| 组件 | 职责 |
| --- | --- |
| 本脚本 | 页面标定、确认、唤起 `giflow://` |
| [Giflow](https://github.com/rainpenber/giflow) | 下载、缓存、转 GIF / WebP、托盘与设置 |

源码与构建说明：[userscripts/giflow-bilibili](https://github.com/rainpenber/giflow/tree/master/userscripts/giflow-bilibili)

问题反馈：[Issues](https://github.com/rainpenber/giflow/issues)

---

## English description

### Overview

**Giflow Bilibili Import** is the companion userscript for the desktop app [Giflow](https://github.com/rainpenber/giflow).

On a Bilibili video watch page, mark a clip’s in/out points with a hotkey, confirm, then open Giflow via the `giflow://` deep link so the desktop app can download and convert to GIF / WebP. The script itself does not download video or upload cookies.

### Features

- Hold **G** (customizable) on a supported watch page to mark the in point; release to mark the out point
- Confirmation dialog: start/end time, preview, and quality selection
- Send the job to local Giflow in one click (`giflow://import`)
- Save job history by BV + part (分 P); resend anytime
- Open settings from the Tampermonkey menu “Giflow Settings” or the gear icon at the bottom-right of the page

### Install & usage

1. Install [Tampermonkey](https://tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/)
2. Install this script
3. Install and launch [Giflow desktop](https://github.com/rainpenber/giflow/releases/) at least once (to register the deep link)
4. (Recommended) Sign in to Bilibili via QR code in Giflow **Settings**; without login, max quality is about 480P
5. Open a Bilibili video watch page, **hold G → release G** to mark the clip
6. Confirm quality in the dialog and “Send job”
7. After Giflow finishes downloading, export a GIF on the convert page

### Notes

- **Requires the desktop app**: the script alone cannot download or convert to GIF — install Giflow first
- **Supported pages**: mainly uploaded videos under `/video/`; bangumi / course pages may show “current page not supported”
- **Out point must be after in point**, or the confirmation dialog will not appear
- **No cookies are transmitted**; login is only used for local downloads in the desktop app
- The project is Alpha; features and hotkeys may change

### Relation to the main project

| Component | Role |
| --- | --- |
| This script | Mark clips on the page, confirm, open `giflow://` |
| [Giflow](https://github.com/rainpenber/giflow) | Download, cache, convert to GIF / WebP, tray & settings |

Source & build notes: [userscripts/giflow-bilibili](https://github.com/rainpenber/giflow/tree/master/userscripts/giflow-bilibili)

Feedback: [Issues](https://github.com/rainpenber/giflow/issues)
