import { openConfirmModal } from "./confirm-modal";
import { pushHistory } from "./history";
import { getTitle, parseBvid, parsePage } from "./meta";
import { isSupportedPage } from "./page-match";
import { capturePreview } from "./preview";
import { buildImportScheme, openScheme } from "./scheme";
import { loadSettings, matchHotkey } from "./settings";
import { ensureGearButton, openSettingsPanel } from "./settings-panel";
import { registerMenu } from "./storage";
import {
  hideCaptureToast,
  injectStyles,
  setPlayerBorder,
  showCaptureToast,
  showToast,
} from "./ui";
import { getCurrentTime } from "./video";
import { hasGmMenu, isUserscripts } from "./platform";

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return el.isContentEditable || Boolean(el.closest("[contenteditable=true]"));
}

let marking = false;
let inPoint: number | null = null;
let modalOpen = false;

async function finishMark(outPoint: number): Promise<void> {
  if (inPoint == null) return;
  const inSec = inPoint;
  inPoint = null;
  setPlayerBorder(false);
  hideCaptureToast();
  marking = false;

  if (!(outPoint > inSec)) {
    showToast("出点须大于入点");
    return;
  }

  const bvid = parseBvid();
  if (!bvid) {
    showToast("无法识别 BV 号");
    return;
  }
  const page = parsePage();
  const settings = loadSettings();
  const preview = await capturePreview();
  modalOpen = true;
  openConfirmModal(
    {
      bvid,
      page,
      title: getTitle(),
      inPointSeconds: inSec,
      outPointSeconds: outPoint,
      defaultQn: settings.defaultQn,
      preview,
    },
    (qn) => {
      modalOpen = false;
      const url = buildImportScheme({
        bvid,
        page,
        inPointSeconds: inSec,
        outPointSeconds: outPoint,
        qn,
      });
      void pushHistory({
        bvid,
        page,
        inPointSeconds: inSec,
        outPointSeconds: outPoint,
        qn,
        title: getTitle(),
      });
      openScheme(url);
      showToast("已唤起 Giflow");
    },
  );
  const obs = new MutationObserver(() => {
    if (!document.getElementById("giflow-confirm-modal")) {
      modalOpen = false;
      obs.disconnect();
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.repeat || modalOpen || marking) return;
  if (isTypingTarget(e.target)) return;
  const settings = loadSettings();
  if (!matchHotkey(e, settings.hotkey)) return;
  e.preventDefault();
  e.stopPropagation();

  if (!isSupportedPage()) {
    showToast("当前页不支持");
    return;
  }

  const t = getCurrentTime();
  if (t == null) {
    showToast("当前页不支持");
    return;
  }

  marking = true;
  inPoint = t;
  setPlayerBorder(true);
  showCaptureToast(t);
}

function onKeyUp(e: KeyboardEvent): void {
  if (!marking) return;
  const settings = loadSettings();
  if (e.code !== settings.hotkey.code) return;
  e.preventDefault();
  e.stopPropagation();
  const t = getCurrentTime() ?? inPoint ?? 0;
  void finishMark(t);
}

function installHotkeys(): void {
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  // 失焦时结束标定，避免边框卡住
  window.addEventListener("blur", () => {
    if (!marking) return;
    setPlayerBorder(false);
    hideCaptureToast();
    marking = false;
    inPoint = null;
  });
}

function bootstrapUi(): void {
  injectStyles();
  ensureGearButton();
  if (hasGmMenu()) {
    registerMenu("Giflow 设置", () => openSettingsPanel());
    registerMenu("Giflow 历史任务", () => openSettingsPanel());
  } else if (isUserscripts()) {
    ensureGearButton();
  }
  window.addEventListener("giflow-settings-changed", () => ensureGearButton());
}

bootstrapUi();
installHotkeys();
