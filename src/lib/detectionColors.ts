import type { DetectedObject } from "@/lib/api";

/** Box and highlight color per object category. */
export const DETECTION_COLORS: Record<DetectedObject["category"], string> = {
  person: "#22c55e",
  vehicle: "#38bdf8",
  hazard: "#ef4444",
  other: "#a1a1aa",
};
