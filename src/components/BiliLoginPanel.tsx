/** B 站扫码登录面板 — US1 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { BiliAuthStatus } from "../types/bili";

type PollStatus = "pending" | "scanned" | "confirmed" | "expired";

export default function BiliLoginPanel() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<BiliAuthStatus | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrKey, setQrKey] = useState<string | null>(null);
  const [pollHint, setPollHint] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pollTimer = useRef<number | null>(null);

  const stopPoll = useCallback(() => {
    if (pollTimer.current != null) {
      window.clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async (force = true) => {
    try {
      const s = await invoke<BiliAuthStatus>("bili_auth_status", { refresh: force });
      setStatus(s);
      if (s.isLoggedIn) {
        stopPoll();
        setQrDataUrl(null);
        setQrKey(null);
        setPollHint("");
      }
      return s;
    } catch (e) {
      setError(String(e));
      return null;
    }
  }, [stopPoll]);

  useEffect(() => {
    void refreshStatus(true);
    let unlisten: (() => void) | undefined;
    listen<BiliAuthStatus>("bili-auth-changed", (ev) => {
      const p = ev.payload;
      setStatus({
        isLoggedIn: Boolean(p.isLoggedIn),
        uname: p.uname,
        vipStatus: p.vipStatus,
        valid: p.valid ?? Boolean(p.isLoggedIn),
      });
      if (p.isLoggedIn) {
        stopPoll();
        setQrDataUrl(null);
        setQrKey(null);
        setPollHint("");
        const pending = sessionStorage.getItem("biliResumeTaskId");
        if (pending) {
          sessionStorage.removeItem("biliResumeTaskId");
          void invoke("bili_download_resume_after_login", {
            payload: { taskId: pending },
          }).catch(() => {});
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      stopPoll();
      unlisten?.();
    };
  }, [refreshStatus, stopPoll]);

  const startQr = async () => {
    setError(null);
    setBusy(true);
    stopPoll();
    try {
      const r = await invoke<{ qrcodeKey: string; qrcodeDataUrl: string }>("bili_auth_start_qr");
      setQrKey(r.qrcodeKey);
      setQrDataUrl(r.qrcodeDataUrl);
      setPollHint(t("bili.qrPending"));
      pollTimer.current = window.setInterval(() => {
        void (async () => {
          try {
            const poll = await invoke<{ status: PollStatus }>("bili_auth_poll_qr", {
              payload: { qrcodeKey: r.qrcodeKey },
            });
            if (poll.status === "pending") setPollHint(t("bili.qrPending"));
            else if (poll.status === "scanned") setPollHint(t("bili.qrScanned"));
            else if (poll.status === "expired") {
              setPollHint(t("bili.qrExpired"));
              stopPoll();
            } else if (poll.status === "confirmed") {
              setPollHint(t("bili.qrConfirmed"));
              stopPoll();
              await refreshStatus(true);
            }
          } catch (e) {
            setError(String(e));
            stopPoll();
          }
        })();
      }, 1800);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setError(null);
    try {
      await invoke("bili_auth_logout");
      await refreshStatus(false);
    } catch (e) {
      setError(String(e));
    }
  };

  const loggedIn = Boolean(status?.isLoggedIn && status.valid);

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border p-4"
      style={{ borderColor: "var(--split-color)" }}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h3 className="text-sm font-medium" style={{ color: "var(--content-color)" }}>
          {t("bili.loginTitle")}
        </h3>
        <p className="text-sm desc">{t("bili.loginHint")}</p>
      </div>

      {loggedIn ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col gap-0.5">
            <span style={{ color: "var(--content-color)" }}>
              {status?.uname ?? t("bili.loggedIn")}
            </span>
            {status?.vipStatus ? (
              <span className="text-xs desc">{t("bili.vipBadge")}</span>
            ) : null}
          </div>
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => void logout()}
          >
            {t("bili.logout")}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border px-4 py-2 text-sm font-medium self-start"
            style={{
              borderColor: "var(--split-color)",
              color: "var(--content-color)",
              opacity: busy ? 0.6 : 1,
            }}
            onClick={() => void startQr()}
          >
            {qrDataUrl ? t("bili.refreshQr") : t("bili.startQr")}
          </button>
          {qrDataUrl ? (
            <div className="flex flex-col items-start gap-2">
              <img
                src={qrDataUrl}
                alt="Bilibili login QR"
                className="h-40 w-40 rounded-lg border bg-white p-1"
                style={{ borderColor: "var(--split-color)" }}
              />
              {pollHint ? <p className="text-sm desc">{pollHint}</p> : null}
              {qrKey ? (
                <p className="text-xs desc opacity-60">{t("bili.scanWithApp")}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {error ? (
        <p className="text-sm" style={{ color: "var(--danger-color, #c44)" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
