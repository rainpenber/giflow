import type { PreviewResult } from "./preview";
import { revokePreview } from "./preview";
import {
  QN_OPTIONS,
  loadSettings,
  parseQnChoice,
  saveSettings,
  type QnChoice,
} from "./settings";
import { applyThemeTo } from "./ui";

export interface ConfirmPayload {
  bvid: string;
  page: number;
  title: string;
  inPointSeconds: number;
  outPointSeconds: number;
  defaultQn: QnChoice;
  preview: PreviewResult;
}

export function openConfirmModal(
  payload: ConfirmPayload,
  onSend: (qn: QnChoice) => void,
): void {
  closeConfirmModal();
  const settings = loadSettings();
  const mask = document.createElement("div");
  mask.className = "giflow-modal-mask";
  mask.id = "giflow-confirm-modal";

  const previewHtml =
    payload.preview.kind === "none"
      ? `<p class="desc">无预览（仍可发送，请核对时间）</p>`
      : `<img src="${payload.preview.url}" alt="preview" />`;

  mask.innerHTML = `
    <div class="giflow-modal" role="dialog">
      <h3>发送到 Giflow</h3>
      <p class="desc">${escapeHtml(payload.title)} · ${payload.bvid} · P${payload.page}</p>
      ${previewHtml}
      <p class="desc">入点 ${payload.inPointSeconds.toFixed(2)}s → 出点 ${payload.outPointSeconds.toFixed(2)}s</p>
      <label>画质</label>
      <select id="giflow-qn"></select>
      <div class="actions">
        <button type="button" data-act="cancel">取消</button>
        <button type="button" class="primary" data-act="send">发送任务</button>
      </div>
    </div>
  `;

  const modal = mask.querySelector<HTMLElement>(".giflow-modal")!;
  applyThemeTo(modal, settings.theme);

  const select = mask.querySelector<HTMLSelectElement>("#giflow-qn")!;
  for (const opt of QN_OPTIONS) {
    const o = document.createElement("option");
    o.value = opt.value === "auto" ? "auto" : String(opt.value);
    o.textContent = opt.label;
    if (opt.value === payload.defaultQn) o.selected = true;
    select.appendChild(o);
  }

  const cleanup = () => {
    revokePreview(payload.preview);
    mask.remove();
  };

  mask.addEventListener("click", (e) => {
    if (e.target === mask) cleanup();
  });
  mask.querySelector('[data-act="cancel"]')!.addEventListener("click", cleanup);
  mask.querySelector('[data-act="send"]')!.addEventListener("click", () => {
    const qn = parseQnChoice(select.value);
    void saveSettings({ defaultQn: qn });
    cleanup();
    onSend(qn);
  });

  document.documentElement.appendChild(mask);
}

export function closeConfirmModal(): void {
  document.getElementById("giflow-confirm-modal")?.remove();
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
