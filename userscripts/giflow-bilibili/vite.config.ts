import { defineConfig } from "vite";
import monkey from "vite-plugin-monkey";

export default defineConfig({
  plugins: [
    monkey({
      entry: "src/index.ts",
      userscript: {
        name: "Giflow Bilibili 导入",
        namespace: "https://github.com/rainpenber/giflow",
        version: "0.1.0",
        description:
          "按住 G 标定出入点，确认后通过 giflow:// 唤起桌面端下载与转换",
        author: "rainpenber",
        homepage: "https://github.com/rainpenber/giflow",
        homepageURL: "https://github.com/rainpenber/giflow",
        supportURL: "https://github.com/rainpenber/giflow/issues",
        // dist 被 gitignore，勿指向 GitHub raw；上架 GreasyFork 后由平台提供 @downloadURL / @updateURL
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
