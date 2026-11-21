/**
 * @file HlsPlayback.tsx
 * @description HLS.js-based playback component with date picker and seek bar for recorded RTSP content.
 * Only used in server mode for RTSP tiles with a valid systemId.
 */

import { useEffect, useRef, useState, useCallback } from "react";
import Hls from "hls.js";
import { Calendar, Play, Pause, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fetchRecordingDates, getPlaybackUrl, getApiKey } from "@/lib/api";

/**
 * Props for the HLS playback component.
 */
export interface HlsPlaybackProps {
  /** Unique system identifier for the recording source. */
  systemId: string;
}

/**
 * Renders a playback UI with date selection, HLS video player, and timeline seek bar.
 * Fetches available recording dates, loads the selected recording via HLS.js,
 * and provides playback controls with seeking support.
 */
export function HlsPlayback({ systemId }: HlsPlaybackProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [dates, setDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffered, setBuffered] = useState<{ start: number; end: number }[]>(
    [],
  );

  // Fetch available recording dates when systemId changes
  const loadDates = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchRecordingDates(systemId);
    if (result) {
      // Sort dates descending so the most recent is first
      const sorted = [...result].sort().reverse();
      setDates(sorted);
      if (sorted.length > 0 && !selectedDate) {
        setSelectedDate(sorted[0]);
      }
    } else {
      setDates([]);
      setError("Failed to load recording dates");
    }
    setLoading(false);
  }, [systemId, selectedDate]);

  useEffect(() => {
    loadDates();
  }, [loadDates]);

  // Clean up HLS instance on unmount or systemId change
  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.src = "";
      video.load();
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffered([]);
  }, []);

  // Load HLS stream when selectedDate changes
  useEffect(() => {
    cleanupHls();
    setError(null);

    if (!selectedDate) return;

    const video = videoRef.current;
    if (!video) return;

    const playlistUrl = getPlaybackUrl(systemId, selectedDate);

    // Check if HLS.js is supported
    if (Hls.isSupported()) {
      const token = getApiKey();

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,

        xhrSetup: (xhr, url) => {
          console.log("HLS XHR request:", url);

          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        },
      });

      hlsRef.current = hls;

      hls.loadSource(playlistUrl);
      hls.attachMedia(video);
      hlsRef.current = hls;

      hls.loadSource(playlistUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {
          // Auto-play may be blocked; user can press play manually
        });
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              setError("Network error: failed to load recording");
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              setError("Media error: corrupted or unsupported recording");
              break;
            default:
              setError("Fatal HLS error, cannot play recording");
              hls.destroy();
              break;
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Native HLS support (Safari)
      video.src = playlistUrl;
    } else {
      setError("HLS is not supported in this browser");
      return;
    }
  }, [selectedDate, systemId, cleanupHls]);

  // Video event listeners for seek bar and playback state
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime);
      // Update buffered ranges
      const ranges: { start: number; end: number }[] = [];
      for (let i = 0; i < video.buffered.length; i++) {
        ranges.push({
          start: video.buffered.start(i),
          end: video.buffered.end(i),
        });
      }
      setBuffered(ranges);
    };

    const onLoadedMetadata = () => {
      setDuration(video.duration);
    };

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => setIsPlaying(false);
    const onCanPlay = () => setIsPlaying(video.paused ? false : true);

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("canplay", onCanPlay);

    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("canplay", onCanPlay);
    };
  }, [selectedDate]);

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = (e.clientX - rect.left) / rect.width;
    const clampedPos = Math.max(0, Math.min(1, pos));
    video.currentTime = clampedPos * duration;
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const skip = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(
      0,
      Math.min(duration, video.currentTime + seconds),
    );
  };

  const formatTime = (time: number): string => {
    const hours = Math.floor(time / 3600);
    const minutes = Math.floor((time % 3600) / 60);
    const seconds = Math.floor(time % 60);
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  // Calculate seek bar progress percentage
  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

  // Build buffered range styles for the seek bar
  const bufferedStyles = buffered
    .map((range) => {
      const left = duration > 0 ? (range.start / duration) * 100 : 0;
      const right = duration > 0 ? (range.end / duration) * 100 : 0;
      return `${left}% ${right}%`;
    })
    .join(", ");

  return (
    <div className="flex flex-col h-full w-full bg-black relative overflow-hidden">
      {/* Hidden video element for HLS.js */}
      <video
        ref={videoRef}
        playsInline
        className="h-full w-full object-contain"
      />

      {/* Error overlay */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-10">
          <p className="text-sm text-red-400 px-4 text-center">{error}</p>
        </div>
      )}

      {/* Loading overlay */}
      {loading && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-10">
          <p className="text-sm text-muted-foreground">Loading recordings...</p>
        </div>
      )}

      {/* No recordings message */}
      {!loading && !error && dates.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-10">
          <p className="text-sm text-muted-foreground">
            No recordings available
          </p>
        </div>
      )}

      {/* Controls overlay */}
      {!error && dates.length > 0 && (
        <div className="absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent pt-12 pb-3 px-3">
          {/* Date picker */}
          <div className="flex items-center gap-2 mb-2">
            <Calendar className="size-3.5 text-muted-foreground shrink-0" />
            <Select
              value={selectedDate}
              onValueChange={(value) => {
                if (value) {
                  setSelectedDate(value);
                  setError(null);
                }
              }}
            >
              <SelectTrigger className="h-6 text-xs w-36 shrink-0 bg-black/50 border-white/20 text-white hover:bg-black/70">
                <SelectValue placeholder="Select date" />
              </SelectTrigger>
              <SelectContent>
                {dates.map((date) => (
                  <SelectItem key={date} value={date} className="text-xs">
                    {date}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Seek bar */}
          <div
            className="relative w-full h-1.5 bg-white/20 rounded-full cursor-pointer group/seek mb-2"
            onClick={handleSeek}
          >
            {/* Buffered indicator */}
            {buffered.length > 0 && (
              <div
                className="absolute top-0 left-0 h-full rounded-full bg-white/30"
                style={{
                  background: `linear-gradient(to right, white 0%, white ${bufferedStyles})`,
                }}
              />
            )}
            {/* Progress indicator */}
            <div
              className="absolute top-0 left-0 h-full rounded-full bg-red-500 transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
            {/* Hover thumb */}
            <div
              className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white opacity-0 group-hover/seek:opacity-100 transition-opacity shadow"
              style={{ left: `calc(${progressPct}% - 6px)` }}
            />
          </div>

          {/* Playback controls */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-6 text-white hover:bg-white/20 hover:text-white"
                onClick={togglePlay}
              >
                {isPlaying ? (
                  <Pause className="size-3" />
                ) : (
                  <Play className="size-3" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-6 text-white hover:bg-white/20 hover:text-white"
                onClick={() => skip(-10)}
              >
                <SkipBack className="size-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-6 text-white hover:bg-white/20 hover:text-white"
                onClick={() => skip(10)}
              >
                <SkipForward className="size-3" />
              </Button>
              <span className="text-[10px] text-white/80 ml-1 font-mono shrink-0">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
