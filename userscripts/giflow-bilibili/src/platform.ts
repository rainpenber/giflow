export function getScriptHandler(): string {
  try {
    if (typeof GM_info !== "undefined" && GM_info?.scriptHandler) {
      return GM_info.scriptHandler;
    }
    if (typeof GM !== "undefined" && GM?.info?.scriptHandler) {
      return GM.info.scriptHandler;
    }
  } catch {
    /* ignore */
  }
  return "";
}

export function isUserscripts(): boolean {
  return getScriptHandler() === "Userscripts";
}

export function hasGmMenu(): boolean {
  return typeof GM_registerMenuCommand === "function";
}

export function hasGmStorageSync(): boolean {
  return typeof GM_getValue === "function" && typeof GM_setValue === "function";
}

export function hasGmStorageAsync(): boolean {
  return typeof GM !== "undefined" && typeof GM.getValue === "function";
}
