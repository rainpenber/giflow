import { defineConfig } from "vite";
import monkey from "vite-plugin-monkey";

export default defineConfig({
  plugins: [
    monkey({
      entry: "src/index.ts",
      userscript: {
        name: "Giflow Bilibili 导入",
        namespace: "https://github.com/giflow",
        version: "0.1.0",
        description:
          "按住 G 标定出入点，确认后通过 giflow:// 唤起桌面端下载与转换",
        author: "giflow",
        match: [
          "*://*.bilibili.com/video/*",
          "*://*.bilibili.com/list/*",
          "*://*.bilibili.com/medialist/*",
          "*://*.bilibili.com/festival/*",
          "*://www.bilibili.com/bangumi/play/*",
          "*://www.bilibili.com/cheese/*",
        ],
        grant: [
          "GM_getValue",
          "GM_setValue",
          "GM_registerMenuCommand",
          "GM.getValue",
          "GM.setValue",
          "GM.info",
        ],
        "run-at": "document-idle",
      },
    }),
  ],
});
