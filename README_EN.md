<div align="center">

# Giflow

[简体中文](./README.md) | [English](./README_EN.md)

Windows desktop tool for converting video to GIF  
Local video → GIF / WebP.  
Quickly clip Bilibili videos and export GIF segments in one go.
<img width="852" height="479" alt="export-1786116195355" src="https://github.com/user-attachments/assets/eaedc1e2-e0ad-45be-9b80-3cc5ac4858bc" />

Inspired by [Gifski](https://github.com/sindresorhus/Gifski) on macOS.

</div>

---

## Features

- **Local conversion**: Pick or drag-and-drop videos; convert to GIF / WebP via ffmpeg and gifski
- **Precise trim**: Shared in/out times and output size; duration and file-size estimates before convert
- **Batch processing**: Apply one trim/size preset to multiple files
- **Bilibili conversion**: Quickly download Bilibili videos and convert them to GIF
- **Userscript bridge**: Hold **G** on a Bilibili watch page to mark in/out points, then send to the desktop app via `giflow://`

## Screenshots

<img width="1599" height="1110" alt="main page" src="https://github.com/user-attachments/assets/10ffe8d1-f9ef-45b1-bc11-fe9a6a930dfc" />
<img width="1599" height="1110" alt="convert settings" src="https://github.com/user-attachments/assets/9a843ccc-ac60-402a-a1ec-d3ba828a9cf9" />
<img width="1599" height="1110" alt="finishing page" src="https://github.com/user-attachments/assets/2093a523-4cba-4545-adfc-062477cfc2d7" />

## Install

### Requirements

- Windows 10 / 11
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (usually preinstalled)

### Desktop app

1. Download the latest archive from [Releases](https://github.com/rainpenber/giflow/releases/)
2. Unzip and run `giflow.exe`

If something goes wrong, run the debug helper in the archive (e.g. `以调试模式运行.bat` / `giflow-debug.bat`), reproduce the issue, and attach logs from the `log` folder to a new [Issue](https://github.com/rainpenber/giflow/issues).

### Userscript: quick Bilibili clip → GIF

1. Install [Tampermonkey](https://tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/) in your browser.

2. Install the script

| GreasyFork | GitHub Releases |
| --- | --- |
| [Install online (recommended)](https://greasyfork.org/zh-CN/scripts/590323-giflow-bilibili-%E5%AF%BC%E5%85%A5) | [Manual install](https://github.com/rainpenber/giflow/releases/) |

3. Import / install the file in your userscript manager
4. Launch Giflow at least once so deep links work

## Usage

### Convert a local video

1. Open Giflow and import a video (file picker or drag-and-drop)
2. Set in/out times and output size; check the estimates
3. Convert and save from the result page

### Bilibili video → GIF (recommended flow)

**Demo**

<img width="852" height="479" alt="export-1786116195355" src="https://github.com/user-attachments/assets/eaedc1e2-e0ad-45be-9b80-3cc5ac4858bc" />

1. **Install and launch Giflow**  
   Unzip the Release, run `giflow.exe`, and complete at least one full launch.

2. **(Recommended) Sign in to Bilibili**  
   Open Giflow **Settings** and scan the QR code. Without login, download quality is capped around 480P.

3. **Install the userscript**  
   Import `giflow-bilibili.user.js` with Tampermonkey (see Install above).

4. **Mark a clip on bilibili.com**  
   On a supported watch page, **hold G** for the in-point (player border hint), **release G** for the out-point.  
   The out-point must be after the in-point; otherwise you only get a toast — no confirm dialog.

5. **Send the task to Giflow**  
   Confirm times and quality in the dialog, then send. The browser opens the desktop app via `giflow://`.

6. **Download and convert**  
   After download finishes, Giflow opens the conversion page; adjust as needed and export a GIF.

7. **Re-export**  
   Downloaded videos are kept about 3 days by default, so you can export other clips without re-downloading.

### Download only (in-app)

1. Open the **Download** page
2. Paste a BV id or `bilibili.com/video` URL
3. Pick quality and download (pause / resume / cancel supported)
4. Convert when ready

Cache defaults to `bili-cache` under the app data directory. You can change the root in Settings (migrate / keep / abandon).

### Tray and autostart

- Closing the window can minimize to tray (WebView stays loaded for fast reopen)
- Enable launch at login in Settings to start hidden in the tray
- Optional glass effect (Mica / Acrylic) applies after restart

## Develop from source

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS recommended)
- [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/) toolchain
- Tauri CLI (via `@tauri-apps/cli` in the project)

### Clone and install

```bash
git clone https://github.com/rainpenber/giflow.git
cd giflow
pnpm install
```

### Dev

```bash
# Desktop window (Vite + Tauri)
pnpm run dev

# Frontend only (no native APIs)
pnpm run dev:web
```

### Build

```bash
# Frontend
pnpm build

# Tauri package
pnpm build:tauri

# Portable / green build (no installer; output in dist-green/)
pnpm build:green
```

Typical green layout:

```
giflow.exe
lib/ffmpeg.exe, ffprobe.exe, gifski.exe
giflow-debug.bat
```

### Userscript

```bash
cd userscripts/giflow-bilibili
pnpm install
pnpm build    # → dist/giflow-bilibili.user.js
pnpm test
pnpm dev      # watch / dev mode
```

## Translations

Add a locale file based on `src/i18n/en.json` (e.g. `src/i18n/jp.json`) and open a Pull Request.

## Feedback

This project is in alpha. Please file ideas and bugs in [Issues](https://github.com/rainpenber/giflow/issues).

## License & credits

Built with human design, supervision, and debugging, plus AI-assisted coding. The author is new to Tauri and learned from several excellent projects — thanks to:

- [vid2gif-ffmpeg-gifski](https://github.com/qwe321qwe321qwe321/vid2gif-ffmpeg-gifski)
- [Gifski](https://github.com/sindresorhus/Gifski)
- [BiliTools](https://github.com/btjawa/BiliTools)
- [ScreenToGif](https://github.com/NickeManarin/ScreenToGif)
- [Handy](https://github.com/cjpais/Handy)

UI style is inspired by BiliTools, so this project is licensed under [GPLv3](./LICENSE).

gifski and ffmpeg are bundled in a license-compliant way (ffmpeg uses an LGPL build).

## Roadmap

- [ ] Bundle WebView for systems below Windows 11
- [ ] Logo and brand colors
- [ ] Crop / frame cutout
