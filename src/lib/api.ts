/**
 * @file api.ts
 * @description HTTP helper functions for server-mode data synchronization.
 */

import type { UrlItem, Workspace } from "@/types";
import { useModeStore } from "@/store/useModeStore";

/** Data payload synced to the server */
export interface SyncPayload {
  /** Server revision the data is based on. */
  baseRevision: number;
  tiles: Record<number, UrlItem>;
  workspaces: Workspace[];
  activeWorkspaceId: string;
}

/** Response from the server sync endpoint */
export interface SyncResponse {
  /** Grows with every change of tiles or workspaces. */
  revision: number;
  tiles: Record<number, UrlItem>;
  workspaces: Workspace[];
  activeWorkspaceId: string;
}

/**
 * Get the base URL for API calls, stripping trailing slashes.
 */
export function getBaseUrl(): string {
  const endpointUrl = useModeStore.getState().endpointUrl;
  return endpointUrl.replace(/\/+$/, "");
}

/**
 * Get the API key from the mode store.
 */
export function getApiKey(): string {
  return useModeStore.getState().apiKey;
}

/**
 * Get the authorization headers for API calls.
 */
function getAuthHeaders(): Record<string, string> {
  const apiKey = getApiKey();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}

/**
 * Test the server connection by hitting the health endpoint.
 * Returns false immediately if the endpoint URL is empty or invalid.
 */
export async function testConnection(): Promise<boolean> {
  const endpointUrl = useModeStore.getState().endpointUrl;
  if (!endpointUrl || !endpointUrl.trim()) {
    return false;
  }
  // Validate URL format
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpointUrl);
  } catch {
    return false;
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return false;
  }
  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(`${baseUrl}/api/health`, {
      method: "HEAD",
      headers: getAuthHeaders(),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Fetch all tiles from the server.
 */
export async function fetchTiles(): Promise<Record<number, UrlItem> | null> {
  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(`${baseUrl}/api/tiles`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.tiles ?? {};
  } catch {
    return null;
  }
}

/**
 * Fetch all workspaces from the server.
 */
export async function fetchWorkspaces(): Promise<Workspace[] | null> {
  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(`${baseUrl}/api/workspaces`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.workspaces ?? [];
  } catch {
    return null;
  }
}

/**
 * Fetch the active workspace ID from the server.
 */
export async function fetchActiveWorkspaceId(): Promise<string | null> {
  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(`${baseUrl}/api/active-workspace`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.activeWorkspaceId ?? "default";
  } catch {
    return null;
  }
}

/** The new revision, or why the data was not saved. */
export type SyncResult = { revision: number } | "conflict" | "failed";

/**
 * Save all data (tiles, workspaces, active workspace) on the server. Reports a
 * conflict when another client saved since `baseRevision`.
 */
export async function syncData(payload: SyncPayload): Promise<SyncResult> {
  try {
    const baseUrl = getBaseUrl();

    const response = await fetch(`${baseUrl}/api/sync`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (response.status === 409) return "conflict";
    if (!response.ok) {
      console.error(`[SYNC] HTTP ${response.status}: ${response.statusText}`);
      return "failed";
    }

    const data = await response.json();
    return { revision: data.revision ?? 0 };
  } catch (error) {
    console.error("[SYNC] Network error:", error);
    return "failed";
  }
}

export async function registerStream(
  systemId: string,
  url: string,
): Promise<boolean> {
  try {
    const baseUrl = getBaseUrl();

    const response = await fetch(`${baseUrl}/api/streams/register`, {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemId,
        url,
      }),
    });

    if (!response.ok) {
      console.error("Failed to register stream:", await response.text());
      return false;
    }

    return true;
  } catch (err) {
    console.error("Stream registration failed:", err);
    return false;
  }
}

/**
 * Fetch all data from the server in a single call.
 */
export async function fetchAllData(): Promise<SyncResponse | null> {
  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(`${baseUrl}/api/data`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return {
      revision: data.revision ?? 0,
      tiles: data.tiles ?? {},
      workspaces: data.workspaces ?? [],
      activeWorkspaceId: data.activeWorkspaceId ?? "default",
    };
  } catch {
    return null;
  }
}

/**
 * Fetch available recording dates for a given system ID.
 * Returns an array of date strings (YYYY-MM-DD) or null on error.
 */
export async function fetchRecordingDates(
  systemId: string,
): Promise<string[] | null> {
  try {
    const baseUrl = getBaseUrl();
    const response = await fetch(
      `${baseUrl}/api/recordings/${encodeURIComponent(systemId)}/dates`,
      { headers: getAuthHeaders() },
    );
    if (!response.ok) return null;
    const data = await response.json();
    return data.dates ?? [];
  } catch {
    return null;
  }
}

/**
 * Build the URL for an HLS playback manifest for a given system ID and date.
 */
export function getPlaybackUrl(
  systemId: string,
  date: string,
): string {
  const baseUrl = getBaseUrl();
  return `${baseUrl}/api/recordings/${encodeURIComponent(systemId)}/${encodeURIComponent(date)}/index.m3u8`;
}

/**
 * Build the URL for a live HLS stream for a given system ID.
 * The low-bandwidth variant is a smaller transcode meant for mobile networks.
 */
export function getLiveHlsUrl(systemId: string, lowBandwidth = false): string {
  const baseUrl = getBaseUrl();
  const suffix = lowBandwidth ? "-low" : "";
  return `${baseUrl}/stream/api/stream.m3u8?src=tile-${encodeURIComponent(systemId)}${suffix}&mp4=all`;
}

/** One object the server detected in a live stream. */
export interface DetectedObject {
  name: string;
  score: number;
  category: "person" | "vehicle" | "hazard" | "other";
  /** [x1, y1, x2, y2] on a 0-1000 scale relative to the picture. */
  box: [number, number, number, number];
}

export interface DetectionResult {
  status: "pending" | "ok" | "error";
  /** Milliseconds since the analyzed frame was captured. */
  ageMs: number;
  objects: DetectedObject[];
}

/**
 * Fetch the newest detected objects of a live stream: people, vehicles and hazards, or
 * every object when `showAll` is set. Returns "unsupported"
 * when the server has no object detection, and null on a temporary failure.
 */
export async function fetchDetections(
  systemId: string,
  showAll: boolean,
): Promise<DetectionResult | "unsupported" | null> {
  try {
    const response = await fetch(
      `${getBaseUrl()}/api/detections/${encodeURIComponent(systemId)}${showAll ? "?filter=all" : ""}`,
      { headers: getAuthHeaders() },
    );
    if (response.status === 404 || response.status === 503) return "unsupported";
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}
