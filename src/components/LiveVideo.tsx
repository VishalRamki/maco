/**
 * @file LiveVideo.tsx
 * @description Live HLS player for server mode that reconnects after network drops.
 */

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { useModeStore } from "@/store/useModeStore";
import { getLiveHlsUrl } from "@/lib/api";
import { DetectionOverlay } from "@/components/DetectionOverlay";

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 15000;
/** Reload when playback has not advanced for this long. */
const STALL_MS = 20000;

/** Exponential backoff delay for the given zero-based attempt. */
function getRetryDelay(attempt: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS);
}

export interface LiveVideoProps {
  /** System ID of the tile, used to build the stream name. */
  systemId: string;
  /** Source URL; a change means the server now streams something else. */
  url: string;
  /** Label shown over the video. */
  label: string;
}

/**
 * Plays a tile's live stream, using the low-bandwidth variant when enabled.
 */
export function LiveVideo({ systemId, url, label }: LiveVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lowBandwidth = useModeStore((s) => s.lowBandwidth);
  const endpointUrl = useModeStore((s) => s.endpointUrl);
  const apiKey = useModeStore((s) => s.apiKey);
  const objectDetection = useModeStore((s) => s.objectDetection);
  const [status, setStatus] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const playlistUrl = getLiveHlsUrl(systemId, lowBandwidth);
    setStatus(null);

    if (!Hls.isSupported()) {
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Native HLS support (Safari)
        video.src = playlistUrl;
      }
      return () => {
        video.src = "";
        video.load();
      };
    }

    let hls: Hls | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let mediaRecoveryTried = false;
    let stopped = false;
    let lastTime = 0;
    let lastProgressAt = Date.now();

    // The server drops an idle HLS session within seconds, so its playlist
    // cannot be resumed after an outage. Reconnecting always starts a new one.
    const connect = () => {
      clearTimeout(retryTimer);
      retryTimer = undefined;
      hls?.destroy();
      mediaRecoveryTried = false;
      lastProgressAt = Date.now();

      const instance = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        xhrSetup: (xhr) => {
          xhr.setRequestHeader("Authorization", `Bearer ${apiKey}`);
        },
      });
      hls = instance;

      instance.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {
          // Auto-play may be blocked
        });
      });

      instance.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || instance !== hls) return;

        const code = data.response?.code;
        if (code === 401 || code === 403) {
          stopped = true;
          instance.destroy();
          setStatus("Not authorized: check the server API key");
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecoveryTried) {
          mediaRecoveryTried = true;
          instance.recoverMediaError();
          return;
        }

        scheduleReconnect(
          lowBandwidth &&
            code === 404 &&
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR
            ? "Low-bandwidth stream unavailable, retrying…"
            : "Reconnecting…",
        );
      });

      instance.loadSource(playlistUrl);
      instance.attachMedia(video);
    };

    const scheduleReconnect = (message: string) => {
      if (stopped || retryTimer !== undefined) return;
      hls?.destroy();
      setStatus(message);
      retryTimer = setTimeout(connect, getRetryDelay(attempt));
      attempt += 1;
    };

    const onTimeUpdate = () => {
      if (video.currentTime === lastTime) return;
      const advanced = video.currentTime > lastTime;
      lastTime = video.currentTime;
      // A reload resets the clock to zero, which is not progress.
      if (!advanced) return;
      lastProgressAt = Date.now();
      attempt = 0;
      setStatus(null);
    };

    // Skip the remaining backoff as soon as the network is back.
    const onOnline = () => {
      if (stopped || retryTimer === undefined) return;
      attempt = 0;
      connect();
    };

    const watchdog = setInterval(() => {
      // Browsers may pause muted video in hidden tabs; that is not a stall.
      if (document.hidden) {
        lastProgressAt = Date.now();
        return;
      }
      if (Date.now() - lastProgressAt > STALL_MS) {
        scheduleReconnect("Reconnecting…");
      }
    }, 2000);

    video.addEventListener("timeupdate", onTimeUpdate);
    window.addEventListener("online", onOnline);
    connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      video.removeEventListener("timeupdate", onTimeUpdate);
      window.removeEventListener("online", onOnline);
      hls?.destroy();
      video.src = "";
      video.load();
    };
  }, [systemId, url, lowBandwidth, endpointUrl, apiKey]);

  return (
    <div className="flex flex-col h-full w-full bg-black relative overflow-hidden">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        controls={false}
        className="h-full w-full object-contain"
        onResize={(e) =>
          setSize({
            width: e.currentTarget.videoWidth,
            height: e.currentTarget.videoHeight,
          })
        }
      />
      {objectDetection && !status && size.width > 0 && (
        <DetectionOverlay systemId={systemId} {...size} />
      )}
      {status && (
        <div
          role="status"
          className="absolute top-2 left-2 bg-background/85 backdrop-blur-md px-2 py-1 rounded text-xs text-foreground pointer-events-none shadow-sm"
        >
          {status}
        </div>
      )}
      <div className="absolute bottom-2 left-2 bg-background/85 backdrop-blur-md px-2 py-1 rounded text-[10px] text-foreground font-mono truncate max-w-[80%] pointer-events-none shadow-sm">
        {label}
      </div>
    </div>
  );
}
