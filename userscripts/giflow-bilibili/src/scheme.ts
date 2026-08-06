import type { QnChoice } from "./settings";
import { qnChoiceToParam } from "./settings";

export function buildImportScheme(opts: {
  bvid: string;
  page: number;
  inPointSeconds: number;
  outPointSeconds: number;
  qn: QnChoice;
}): string {
  const q = new URLSearchParams({
    bvid: opts.bvid,
    p: String(opts.page),
    in: String(opts.inPointSeconds),
    out: String(opts.outPointSeconds),
    qn: qnChoiceToParam(opts.qn),
  });
  return `giflow://import?${q.toString()}`;
}

/** 唤起桌面端；不带 Cookie */
export function openScheme(url: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
