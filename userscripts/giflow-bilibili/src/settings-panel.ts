import { loadHistory } from "./history";
import { parseBvid, parsePage } from "./meta";
import {
  formatHotkey,
  loadSettings,
  saveSettings,
  QN_OPTIONS,
  parseQnChoice,
  qnChoiceLabel,
  type HotkeyBinding,
  type ThemeMode,
} from "./settings";
import { buildImportScheme, openScheme } from "./scheme";
import { applyThemeTo, showToast } from "./ui";

let panelEl: HTMLElement | null = null;

export function openSettingsPanel(): void {
  closeSettingsPanel();
  const settings = loadSettings();
  const bvid = parseBvid();
  const page = parsePage();

  const mask = document.createElement("div");
  mask.className = "giflow-modal-mask";
  mask.id = "giflow-settings-panel";
  mask.innerHTML = `
    <div class="giflow-modal" role="dialog">
      <h3>Giflow 设置</h3>
      <div class="giflow-tabs">
        <button type="button" class="active" data-tab="settings">设置</button>
        <button type="button" data-tab="history">历史任务</button>
      </div>
      <div data-pane="settings">
        <label>快捷键（点击后按下新组合）</label>
        <input id="giflow-hotkey" readonly value="${formatHotkey(settings.hotkey)}" />
        <label>默认画质</label>
        <select id="giflow-default-qn"></select>
        <label>界面主题</label>
        <select id="giflow-theme">
          <option value="system">跟随系统</option>
          <option value="light">亮色</option>
          <option value="dark">暗色</option>
        </select>
        <label><input id="giflow-show-gear" type="checkbox" ${settings.showGear ? "checked" : ""}/> 显示页面齿轮</label>
        <div class="actions">
          <button type="button" data-act="close">关闭</button>
          <button type="button" class="primary" data-act="save">保存</button>
        </div>
      </div>
      <div data-pane="history" hidden>
        <p class="desc">${bvid ? `${bvid} · P${page}` : "当前页无法识别 BV"}</p>
        <div id="giflow-history-list"></div>
        <div class="actions"><button type="button" data-act="close">关闭</button></div>
      </div>
    </div>
  `;

  const modal = mask.querySelector<HTMLElement>(".giflow-modal")!;
  applyThemeTo(modal, settings.theme);

  const qnSelect = mask.querySelector<HTMLSelectElement>("#giflow-default-qn")!;
  for (const opt of QN_OPTIONS) {
    const o = document.createElement("option");
    o.value = opt.value === "auto" ? "auto" : String(opt.value);
    o.textContent = opt.label;
    if (opt.value === settings.defaultQn) o.selected = true;
    qnSelect.appendChild(o);
  }
  const themeSelect = mask.querySelector<HTMLSelectElement>("#giflow-theme")!;
  themeSelect.value = settings.theme;
  themeSelect.addEventListener("change", () => {
    applyThemeTo(modal, themeSelect.value as ThemeMode);
  });

  const settingsPane = mask.querySelector<HTMLElement>('[data-pane="settings"]')!;
  const historyPane = mask.querySelector<HTMLElement>('[data-pane="history"]')!;
  mask.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = (btn as HTMLElement).dataset.tab;
      mask.querySelectorAll("[data-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      settingsPane.hidden = tab !== "settings";
      historyPane.hidden = tab !== "history";
      if (tab === "history") renderHistory(mask, bvid, page);
    });
  });

  let capturing = false;
  let pendingHotkey: HotkeyBinding = settings.hotkey;
  const hotkeyInput = mask.querySelector<HTMLInputElement>("#giflow-hotkey")!;
  hotkeyInput.addEventListener("click", () => {
    capturing = true;
    hotkeyInput.value = "按下快捷键…";
  });
  const onKey = (e: KeyboardEvent) => {
    if (!capturing) return;
    if (
      [
        "ControlLeft",
        "ControlRight",
        "ShiftLeft",
        "ShiftRight",
        "AltLeft",
        "AltRight",
        "MetaLeft",
        "MetaRight",
      ].includes(e.code)
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    pendingHotkey = {
      code: e.code,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
    };
    hotkeyInput.value = formatHotkey(pendingHotkey);
    capturing = false;
  };
  window.addEventListener("keydown", onKey, true);

  const close = () => {
    window.removeEventListener("keydown", onKey, true);
    mask.remove();
    panelEl = null;
  };

  mask.addEventListener("click", (e) => {
    if (e.target === mask) close();
  });
  mask.querySelectorAll('[data-act="close"]').forEach((b) => b.addEventListener("click", close));
  mask.querySelector('[data-act="save"]')!.addEventListener("click", () => {
    const qn = parseQnChoice(qnSelect.value);
    const showGear = mask.querySelector<HTMLInputElement>("#giflow-show-gear")!.checked;
    const theme = themeSelect.value as ThemeMode;
    void saveSettings({
      hotkey: pendingHotkey,
      defaultQn: qn,
      showGear,
      theme,
    }).then(() => {
      showToast("设置已保存");
      window.dispatchEvent(new CustomEvent("giflow-settings-changed"));
      close();
    });
  });

  document.documentElement.appendChild(mask);
  panelEl = mask;
}

export function closeSettingsPanel(): void {
  panelEl?.remove();
  panelEl = null;
  document.getElementById("giflow-settings-panel")?.remove();
}

function renderHistory(mask: HTMLElement, bvid: string, page: number): void {
  const box = mask.querySelector("#giflow-history-list")!;
  if (!bvid) {
    box.innerHTML = `<p class="desc">无历史</p>`;
    return;
  }
  const items = loadHistory(bvid, page);
  if (!items.length) {
    box.innerHTML = `<p class="desc">暂无历史任务</p>`;
    return;
  }
  const qnOptionsHtml = QN_OPTIONS.map(
    (o) =>
      `<option value="${o.value === "auto" ? "auto" : o.value}">${o.label}</option>`,
  ).join("");
  box.innerHTML = items
    .map((it) => {
      const qn = parseQnChoice(it.qn);
      const qnVal = qn === "auto" ? "auto" : String(qn);
      return `
      <div class="giflow-history-item" data-id="${it.id}">
        <div>${it.inPointSeconds.toFixed(2)}s → ${it.outPointSeconds.toFixed(2)}s · ${qnChoiceLabel(it.qn)}</div>
        <div class="giflow-history-resend">
          <select data-qn-for="${it.id}" aria-label="画质">${qnOptionsHtml}</select>
          <button type="button" data-resend="${it.id}">再次发送</button>
        </div>
      </div>`;
    })
    .join("");
  for (const it of items) {
    const sel = box.querySelector<HTMLSelectElement>(`[data-qn-for="${it.id}"]`);
    if (sel) {
      const qn = parseQnChoice(it.qn);
      sel.value = qn === "auto" ? "auto" : String(qn);
    }
  }
  box.querySelectorAll("[data-resend]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = (btn as HTMLElement).dataset.resend;
      const it = items.find((x) => x.id === id);
      if (!it) return;
      const sel = box.querySelector<HTMLSelectElement>(`[data-qn-for="${it.id}"]`);
      const qn = parseQnChoice(sel?.value ?? it.qn);
      const url = buildImportScheme({
        bvid: it.bvid,
        page: it.page,
        inPointSeconds: it.inPointSeconds,
        outPointSeconds: it.outPointSeconds,
        qn,
      });
      void saveSettings({ defaultQn: qn });
      openScheme(url);
      showToast("已唤起 Giflow");
    });
  });
}

export function ensureGearButton(): void {
  const settings = loadSettings();
  const existing = document.getElementById("giflow-gear-btn");
  if (!settings.showGear) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const btn = document.createElement("button");
  btn.id = "giflow-gear-btn";
  btn.className = "giflow-gear";
  btn.type = "button";
  btn.title = "Giflow 设置";
  btn.textContent = "⚙";
  btn.addEventListener("click", () => openSettingsPanel());
  document.documentElement.appendChild(btn);
}
