/** 复制结果：优先图片，失败则回退路径文本（WebP 等） */
import { invoke } from "@tauri-apps/api/core";
import { logger } from "./logger";

export async function copyResultToClipboard(path: string): Promise<void> {
  try {
    await invoke("copy_image_to_clipboard", { path });
  } catch (e) {
    logger.warn("copy_image_to_clipboard failed, fallback to path", e);
    try {
      await invoke("copy_to_clipboard", { text: path });
    } catch (e2) {
      logger.error("copy_to_clipboard failed", e2);
    }
  }
}
