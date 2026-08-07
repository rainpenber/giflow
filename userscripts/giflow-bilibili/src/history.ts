import { storageGet, storageSet } from "./storage";
import type { QnChoice } from "./settings";

export interface HistoryItem {
  id: string;
  bvid: string;
  page: number;
  inPointSeconds: number;
  outPointSeconds: number;
  qn: QnChoice;
  createdAt: number;
  title?: string;
}

function historyKey(bvid: string, page: number): string {
  return `history:${bvid}:${page}`;
}

export function loadHistory(bvid: string, page: number): HistoryItem[] {
  return storageGet<HistoryItem[]>(historyKey(bvid, page), []);
}

export async function pushHistory(item: Omit<HistoryItem, "id" | "createdAt">): Promise<void> {
  const list = loadHistory(item.bvid, item.page);
  const entry: HistoryItem = {
    ...item,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };
  const next = [entry, ...list].slice(0, 50);
  await storageSet(historyKey(item.bvid, item.page), next);
}
