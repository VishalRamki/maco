/**
 * @file TileEmbed.tsx
 * @description Dynamic tile player dispatcher rendering platform-specific embed components based on platform key.
 */

import { platforms } from "@/platforms";
import { useModeStore } from "@/store/useModeStore";
import { HlsPlayback } from "@/components/HlsPlayback";
import { LiveVideo } from "@/components/LiveVideo";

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
    return <LiveVideo systemId={systemId || url} url={url} label={title || url} />;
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
