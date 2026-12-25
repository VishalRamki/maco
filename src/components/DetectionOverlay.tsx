/**
 * @file DetectionOverlay.tsx
 * @description Draws boxes around the objects the server detected in a live stream.
 */

import { useEffect, useState } from "react";
import { fetchDetections, type DetectedObject } from "@/lib/api";
import { useModeStore } from "@/store/useModeStore";

const POLL_MS = 2000;
/** Boxes older than this no longer match the picture and are hidden. */
const MAX_AGE_MS = 15000;

const COLORS: Record<DetectedObject["category"], string> = {
  person: "#22c55e",
  vehicle: "#38bdf8",
  other: "#a1a1aa",
};

export interface DetectionOverlayProps {
  /** System ID of the tile. */
  systemId: string;
  /** Pixel size of the playing video, used to line up with its letterboxing. */
  width: number;
  height: number;
}

/**
 * Overlay that covers an `object-contain` video. The server only analyzes a
 * stream while it is polled, so nothing is requested in hidden windows.
 */
export function DetectionOverlay({
  systemId,
  width,
  height,
}: DetectionOverlayProps) {
  const showAll = useModeStore((s) => s.showAllObjects);
  const [objects, setObjects] = useState<DetectedObject[]>([]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      if (!document.hidden) {
        const result = await fetchDetections(systemId, showAll);
        if (cancelled) return;
        if (result === "unsupported") {
          setObjects([]);
          return;
        }
        setObjects(result && result.ageMs < MAX_AGE_MS ? result.objects : []);
      }
      timer = setTimeout(poll, POLL_MS);
    };
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [systemId, showAll]);

  const fontSize = height / 24;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      className="absolute inset-0 h-full w-full pointer-events-none"
      aria-label="Detected objects"
    >
      {objects.map(({ name, score, category, box: [x1, y1, x2, y2] }, index) => {
        const x = (x1 / 1000) * width;
        const y = (y1 / 1000) * height;
        return (
          <g key={index}>
            <rect
              x={x}
              y={y}
              width={((x2 - x1) / 1000) * width}
              height={((y2 - y1) / 1000) * height}
              fill="none"
              stroke={COLORS[category]}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={x + fontSize * 0.2}
              // Keep the label inside the picture for boxes at the top edge.
              y={Math.max(y - fontSize * 0.3, fontSize)}
              fontSize={fontSize}
              fill="#fff"
              stroke="#000"
              strokeWidth={fontSize / 6}
              paintOrder="stroke"
            >
              {name} {Math.round(score * 100)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}
