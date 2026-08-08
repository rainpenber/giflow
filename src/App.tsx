import { lazy, Suspense, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useCurrentPageStore, useAppSettingsStore, useTasksStore, resolveLanguage } from "./stores";
import type { ConversionTask } from "./stores";
import TitleBar from "./components/TitleBar";
import Sidebar from "./components/Sidebar";
import DeepLinkBridge from "./components/DeepLinkBridge";
import CloseConfirmModal from "./components/CloseConfirmModal";
import CompletionModal from "./components/CompletionModal";
import { useCloseFlow } from "./hooks/useCloseFlow";
import { useTaskEvents } from "./hooks/useTaskEvents";
import "./App.css";

// 首屏只需当前 page 对应的一个页面组件，懒加载可减少冷启动时的 JS 解析/执行时间
const ConvertPage = lazy(() => import("./pages/ConvertPage"));
const DownloadPage = lazy(() => import("./pages/DownloadPage"));
const QueuePage = lazy(() => import("./pages/QueuePage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

/** 借鉴自 BiliTools：主页面切换动画（slide 上滑 + 淡入，out-in） */
const pageTransition = {
  initial: { opacity: 0, y: 32 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -16 },
  transition: { duration: 0.5, ease: [0, 1, 0.6, 1] as const },
};

function applyTheme(theme: "light" | "dark" | "system") {
  const root = document.documentElement;
  const isDark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", isDark);
  root.classList.toggle("light", !isDark);
}

function App() {
  const { page, setPage } = useCurrentPageStore();
  const { settings, loaded, loadSettings } = useAppSettingsStore();
  const loadTasks = useTasksStore((s) => s.loadTasks);
  const completionModal = useTasksStore((s) => s.completionModal);
  const closeCompletionModal = useTasksStore((s) => s.closeCompletionModal);
  const { i18n } = useTranslation();
  const { askOpen, onConfirm, onCancelAsk } = useCloseFlow();
  // 全局监听转换进度/完成，避免仅在队列页挂载时才订阅而丢短任务事件
  useTaskEvents();

  /** React 挂载完成后移除 index.html 里的静态占位层（见 index.html #app-splash 注释） */
  useEffect(() => {
    document.getElementById("app-splash")?.remove();
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (!loaded) return;
    invoke<string>("get_persisted_tasks")
      .then((json) => {
        let tasks: ConversionTask[];
        try {
          tasks = JSON.parse(json ?? "[]");
        } catch {
          tasks = [];
        }
        const normalized = tasks.map((t) => {
          if (t.status === "running" || t.status === "paused") {
            return {
              ...t,
              status: "cancelled" as const,
              progressMessage: t.progressMessage || "应用重启，任务已取消",
            };
          }
          return t;
        });
        loadTasks(normalized);
      })
      .catch(() => {});
  }, [loaded, loadTasks]);

  /** 设置加载后同步语言，使侧栏等使用 t() 的组件立即显示正确语言 */
  useEffect(() => {
    if (loaded) i18n.changeLanguage(resolveLanguage(settings.language));
  }, [loaded, settings.language, i18n]);

  useEffect(() => {
    if (loaded) applyTheme(settings.theme);
  }, [loaded, settings.theme]);

  /** 借鉴自 BiliTools：Windows 11 Mica / Windows 10 Acrylic 毛玻璃 — 后端返回 transparent，前端设 html 背景为 transparent 或纯色，根布局不铺不透明层 */
  useEffect(() => {
    if (!loaded) return;
    invoke<{ transparent?: boolean }>("apply_window_effect")
      .then((r) => {
        const transparent = r?.transparent ?? false;
        const isDark =
          settings.theme === "dark" ||
          (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.style.backgroundColor = transparent
          ? "transparent"
          : isDark
            ? "#202020"
            : "#f9f9f9";
        document.documentElement.classList.toggle("window-effect", transparent);
      })
      .catch(() => {});
  }, [loaded, settings.theme]);

  useEffect(() => {
    if (settings.theme !== "system") return;
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyTheme("system");
    m.addEventListener("change", handler);
    return () => m.removeEventListener("change", handler);
  }, [settings.theme]);

  return (
    <div className="app-layout flex h-screen w-screen flex-col overflow-hidden rounded-2xl">
      <DeepLinkBridge />
      <CloseConfirmModal open={askOpen} onConfirm={onConfirm} onCancel={onCancelAsk} />
      <CompletionModal
        open={completionModal.open}
        firstResultPath={completionModal.firstResultPath}
        batchSize={completionModal.batchSize}
        onClose={closeCompletionModal}
        onShowInQueue={() => {
          closeCompletionModal();
          setPage("queue");
        }}
      />
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="app-main">
          <Suspense fallback={null}>
            <AnimatePresence mode="wait">
              {page === "convert" && (
                <motion.div
                  key="convert"
                  className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
                  {...pageTransition}
                >
                  <ConvertPage />
                </motion.div>
              )}
              {page === "download" && (
                <motion.div
                  key="download"
                  className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
                  {...pageTransition}
                >
                  <DownloadPage />
                </motion.div>
              )}
              {page === "queue" && (
                <motion.div
                  key="queue"
                  className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
                  {...pageTransition}
                >
                  <QueuePage />
                </motion.div>
              )}
              {page === "settings" && (
                <motion.div
                  key="settings"
                  className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
                  {...pageTransition}
                >
                  <SettingsPage />
                </motion.div>
              )}
            </AnimatePresence>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default App;
