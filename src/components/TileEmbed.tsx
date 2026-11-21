/**
 * @file TileEmbed.tsx
 * @description Dynamic tile player dispatcher rendering platform-specific embed components based on platform key.
 */

import { useEffect, useRef } from "react";
import Hls from "hls.js";
import { platforms } from "@/platforms";
import { useModeStore } from "@/store/useModeStore";
import { getLiveHlsUrl, getApiKey } from "@/lib/api";
import { HlsPlayback } from "@/components/HlsPlayback";

/**
 * Prop interface for `TileEmbed`.
 */
export interface TileEmbedProps {
  /** Full video or stream URL to embed. */
  url: string;
  /** Platform identifier key registered in the platform registry (e.g. 'youtube', 'twitch'). */
  platform: string;
  /** Optional title for accessibility and iframe labels. */
  title?: string;
  /** System ID for RTSP recordings (server mode only). */
  systemId?: string;
  /** Whether to show the HLS playback view instead of live (server mode only). */
  playbackMode?: boolean;
}

/**
 * Component that looks up the registered platform embedder and renders the appropriate player iframe.
 * In server mode, all tiles route through the local go2rtc WebRTC gateway instead of platform embeds.
 * RTSP tiles in server mode can toggle to playback mode for recorded HLS content.
 */
export function TileEmbed({
  url,
  platform,
  title,
  systemId,
  playbackMode = false,
}: TileEmbedProps) {
  const mode = useModeStore((s) => s.mode);

  // In server mode playback, show HLS playback component for RTSP tiles
  if (
    mode === "server" &&
    playbackMode &&
    platform === "rtsp" &&
    systemId
  ) {
    return <HlsPlayback systemId={systemId} />;
  }

  // In server mode, route all tiles through the local go2rtc HLS stream
  if (mode === "server") {
    return (
      <ServerModeLiveVideo systemId={systemId} url={url} title={title} />
    );
  }

  const platformDef = platforms[platform];

  if (!platformDef || !platformDef.EmbedComponent) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground p-4">
        Unsupported platform: {platform}
      </div>
    );
  }

  const { EmbedComponent } = platformDef;
  return <EmbedComponent url={url} title={title} />;
}

/**
 * Live HLS video player for server mode.
 * Uses HLS.js to play the live stream from `/stream/hls/tile-{systemId}/index.m3u8`.
 */
function ServerModeLiveVideo({
  systemId,
  url,
  title,
}: {
  systemId?: string;
  url: string;
  title?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Clean up any existing HLS instance
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    // Build the HLS URL using systemId if available, otherwise fall back to url
    const streamId = systemId || url;
    const playlistUrl = getLiveHlsUrl(streamId);

    if (Hls.isSupported()) {
      const token = getApiKey();

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        xhrSetup: (xhr) => {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        },
      });

      hlsRef.current = hls;
      hls.loadSource(playlistUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {
          // Auto-play may be blocked
        });
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (
            data.type === Hls.ErrorTypes.NETWORK_ERROR ||
            data.type === Hls.ErrorTypes.MEDIA_ERROR
          ) {
            hls.recoverMediaError();
          } else {
            hls.destroy();
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Native HLS support (Safari)
      video.src = playlistUrl;
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.src = "";
      video.load();
    };
  }, [systemId, url]);

  return (
    <div className="flex flex-col h-full w-full bg-black relative overflow-hidden">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        controls={false}
        className="h-full w-full object-contain"
      />
      <div className="absolute bottom-2 left-2 bg-background/85 backdrop-blur-md px-2 py-1 rounded text-[10px] text-foreground font-mono truncate max-w-[80%] pointer-events-none shadow-sm">
        {title || url}
      </div>
    </div>
  );
}
