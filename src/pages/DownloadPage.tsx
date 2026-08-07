/** B 站下载页 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { useDownloadTasksStore } from "../stores/downloadTasksStore";
import { useCurrentPageStore } from "../stores";
import type { CacheDeletePreview, DownloadTask, VideoQuality } from "../types/bili";
import { pickDefaultQn, qualityLabelFromQn } from "../types/bili";
import DownloadTaskCard from "../components/DownloadTaskCard";
import CacheDeleteConfirmModal from "../components/CacheDeleteConfirmModal";
import UnloggedDownloadModal from "../components/UnloggedDownloadModal";
import { addPendingFromLocalVideo } from "../lib/addPendingFromLocalVideo";

interface ResolvePage {
  page: number;
  cid: string;
  part: string;
}

interface ResolveResult {
  bvid: string;
  title: string;
  pages: ResolvePage[];
  suggestedPage?: number | null;
}

export default function DownloadPage() {
  const { t } = useTranslation();
  const tasks = useDownloadTasksStore((s) => s.tasks);
  const load = useDownloadTasksStore((s) => s.loadFromBackend);
  const setPage = useCurrentPageStore((s) => s.setPage);

  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<ResolveResult | null>(null);
  const [selectedPage, setSelectedPage] = useState(1);
  const [qualities, setQualities] = useState<VideoQuality[]>([]);
  const [qn, setQn] = useState(80);
  const [busy, setBusy] = useState(false);

  const [deletePreview, setDeletePreview] = useState<CacheDeletePreview | null>(null);
  const [deleteTask, setDeleteTask] = useState<DownloadTask | null>(null);
  const [suspendedTaskId, setSuspendedTaskId] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const needPagePicker = useMemo(() => {
    if (!resolved) return false;
    if (resolved.suggestedPage) return false;
    return (resolved.pages?.length ?? 0) > 1;
  }, [resolved]);

  const currentCid = useMemo(() => {
    if (!resolved) return "";
    const p =
      resolved.pages.find((x) => x.page === selectedPage) ?? resolved.pages[0];
    return p?.cid ?? "";
  }, [resolved, selectedPage]);

  const doResolve = async () => {
    setError(null);
    setBusy(true);
    setResolved(null);
    setQualities([]);
    try {
      const r = await invoke<ResolveResult>("bili_resolve", { payload: { input } });
      setResolved(r);
      const page = r.suggestedPage && r.suggestedPage >= 1 ? r.suggestedPage : 1;
      setSelectedPage(page);
      const pageObj = r.pages.find((x) => x.page === page) ?? r.pages[0];
      if (!pageObj) throw new Error(t("download.unsupportedUrl"));
      const q = await invoke<{ qualities: VideoQuality[] }>("bili_list_qualities", {
        payload: { bvid: r.bvid, cid: pageObj.cid },
      });
      const list = q.qualities ?? [];
      setQualities(list);
      setQn(pickDefaultQn(list) ?? 80);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!resolved || !currentCid) return;
    let cancelled = false;
    (async () => {
      try {
        const q = await invoke<{ qualities: VideoQuality[] }>("bili_list_qualities", {
          payload: { bvid: resolved.bvid, cid: currentCid },
        });
        if (cancelled) return;
        const list = q.qualities ?? [];
        setQualities(list);
        setQn(pickDefaultQn(list) ?? 80);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolved, currentCid]);

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await invoke<{ taskId: string }>("bili_download_submit", {
        payload: {
          input,
          page: selectedPage,
          qn,
          source: "manual",
        },
      });
      await load();
      const task = useDownloadTasksStore.getState().tasks.find((x) => x.id === r.taskId);
      if (task?.status === "suspended") {
        setSuspendedTaskId(r.taskId);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const openConvert = async (task: DownloadTask) => {
    try {
      const r = await invoke<{
        ok: boolean;
        sourcePath: string;
        inPointSeconds: number;
        outPointSeconds: number;
        displayName?: string;
      }>("bili_download_open_convert", { payload: { taskId: task.id } });
      await addPendingFromLocalVideo({
        sourcePath: r.sourcePath,
        displayName: r.displayName ?? task.title,
        inPointSeconds: r.inPointSeconds ?? 0,
        outPointSeconds:
          r.outPointSeconds && r.outPointSeconds > 0 ? r.outPointSeconds : null,
        fromNetwork: true,
        sourceQn: task.effectiveQn ?? task.targetQn,
      });
      setPage("convert");
    } catch (e) {
      setError(String(e));
    }
  };

  const removeTask = async (task: DownloadTask) => {
    try {
      await invoke("bili_download_remove", { payload: { taskId: task.id } });
      await load();
    } catch (e) {
      setError(String(e));
    }
  };

  const askDelete = async (task: DownloadTask) => {
    try {
      const preview = await invoke<CacheDeletePreview>("bili_cache_preview_delete", {
        payload: { scope: "one", taskId: task.id },
      });
      setDeleteTask(task);
      setDeletePreview(preview);
    } catch (e) {
      setError(String(e));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTask) return;
    try {
      await invoke("bili_cache_confirm_delete", {
        payload: {
          scope: "one",
          taskId: deleteTask.id,
          expectedTotalCount: deletePreview?.totalCount,
        },
      });
      setDeletePreview(null);
      setDeleteTask(null);
      await load();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
      <h1 className="text-xl font-semibold" style={{ color: "var(--content-color)" }}>
        {t("nav.download")}
      </h1>

      <section
        className="flex flex-col gap-3 rounded-xl border p-4"
        style={{ borderColor: "var(--split-color)" }}
      >
        <label className="text-sm desc">{t("download.inputLabel")}</label>
        <div className="flex flex-wrap gap-2">
          <input
            className="min-w-[16rem] flex-1 rounded-lg border px-3 py-2 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="BV… / https://www.bilibili.com/video/…"
          />
          <button
            type="button"
            disabled={busy || !input.trim()}
            className="rounded-lg border px-4 py-2 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => void doResolve()}
          >
            {t("download.resolve")}
          </button>
        </div>

        {resolved ? (
          <div className="flex flex-col gap-2 text-sm" style={{ color: "var(--content-color)" }}>
            <div>{resolved.title}</div>
            {needPagePicker ? (
              <select
                className="max-w-md rounded border px-2 py-1"
                value={selectedPage}
                onChange={(e) => setSelectedPage(Number(e.target.value))}
              >
                {resolved.pages.map((p) => (
                  <option key={p.page} value={p.page}>
                    P{p.page} {p.part}
                  </option>
                ))}
              </select>
            ) : (
              <div className="desc">
                P{selectedPage}{" "}
                {resolved.pages.find((p) => p.page === selectedPage)?.part ?? ""}
              </div>
            )}
            {qualities.length > 0 ? (
              <select
                className="max-w-md rounded border px-2 py-1"
                value={qn}
                onChange={(e) => setQn(Number(e.target.value))}
              >
                {qualities.map((q) => (
                  <option key={q.qn} value={q.qn}>
                    {q.label || qualityLabelFromQn(q.qn)}
                  </option>
                ))}
              </select>
            ) : null}
            <button
              type="button"
              disabled={busy}
              className="self-start rounded-lg border px-4 py-2 text-sm font-medium"
              style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
              onClick={() => void submit()}
            >
              {t("download.submit")}
            </button>
          </div>
        ) : null}

        {error ? (
          <p className="text-sm" style={{ color: "var(--danger-color, #c44)" }}>
            {error.includes("not implemented") || error.includes("不支持")
              ? t("download.unsupportedUrl")
              : error}
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium" style={{ color: "var(--content-color)" }}>
          {t("download.queue")}
        </h2>
        {tasks.length === 0 ? (
          <p className="text-sm desc">{t("download.queueEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {tasks.map((task) => (
              <DownloadTaskCard
                key={task.id}
                task={task}
                onOpenConvert={(tk) => void openConvert(tk)}
                onDeleteCache={(tk) => void askDelete(tk)}
                onRemove={(tk) => void removeTask(tk)}
                onContinueSuspended={(tk) => setSuspendedTaskId(tk.id)}
              />
            ))}
          </ul>
        )}
      </section>

      <CacheDeleteConfirmModal
        open={Boolean(deletePreview)}
        preview={deletePreview}
        onCancel={() => {
          setDeletePreview(null);
          setDeleteTask(null);
        }}
        onConfirm={() => void confirmDelete()}
      />

      <UnloggedDownloadModal
        open={Boolean(suspendedTaskId)}
        taskId={suspendedTaskId}
        onClose={() => setSuspendedTaskId(null)}
        onGoLogin={() => {
          if (suspendedTaskId) {
            sessionStorage.setItem("biliResumeTaskId", suspendedTaskId);
          }
          setSuspendedTaskId(null);
          setPage("settings");
        }}
        onContinueGuest={(id) => {
          void invoke("bili_download_continue_guest", { payload: { taskId: id } }).then(() => {
            setSuspendedTaskId(null);
            void load();
          });
        }}
      />
    </div>
  );
}
