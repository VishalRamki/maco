/**
 * @file alertStream.ts
 * @description Keeps a connection to the server's detection alerts open.
 * Uses fetch because EventSource cannot send the Authorization header.
 */

import { getApiKey, getBaseUrl, type DetectedObject } from "@/lib/api";

/** Important objects that newly appeared on a stream. */
export interface DetectionAlert {
  id: number;
  systemId: string;
  detectedAt: string;
  objects: DetectedObject[];
}

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 30000;
/** The server pings every 20 seconds; longer silence means a dead connection. */
const SILENCE_MS = 45000;

/**
 * Subscribe to alerts, reconnecting after network drops and resuming where the
 * connection broke off. Returns a function that ends the subscription.
 */
export function subscribeToAlerts(
  onAlert: (alert: DetectionAlert) => void,
): () => void {
  let since = 0;
  let attempt = 0;
  let stopped = false;
  let request: AbortController | undefined;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const handleEvent = (block: string) => {
    const event = /^event: (.*)$/m.exec(block)?.[1];
    const data = /^data: (.*)$/m.exec(block)?.[1];
    if (!event || !data) return;
    if (event === "ready") {
      since = JSON.parse(data).latest;
    } else if (event === "detection") {
      const alert: DetectionAlert = JSON.parse(data);
      since = alert.id;
      onAlert(alert);
    }
  };

  const connect = async () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
    const controller = new AbortController();
    request = controller;
    const expectData = () => {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => controller.abort(), SILENCE_MS);
    };

    try {
      expectData();
      const response = await fetch(`${getBaseUrl()}/api/events?since=${since}`, {
        headers: { Authorization: `Bearer ${getApiKey()}` },
        signal: controller.signal,
      });
      // No detection on this server, or a wrong key: retrying cannot help.
      if ([401, 403, 404, 503].includes(response.status)) {
        stopped = true;
        return;
      }
      if (!response.ok || !response.body) throw new Error(response.statusText);

      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done || stopped) break;
        attempt = 0;
        expectData();
        const blocks = (buffer + value).split("\n\n");
        buffer = blocks.pop() ?? "";
        blocks.forEach(handleEvent);
      }
    } catch {
      // Network drop or silence; reconnect below
    } finally {
      clearTimeout(silenceTimer);
      if (!stopped) {
        retryTimer = setTimeout(
          connect,
          Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS),
        );
        attempt += 1;
      }
    }
  };

  // Skip the remaining wait as soon as the network is back.
  const onOnline = () => {
    if (!stopped && retryTimer !== undefined) connect();
  };

  window.addEventListener("online", onOnline);
  connect();

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    clearTimeout(silenceTimer);
    window.removeEventListener("online", onOnline);
    request?.abort();
  };
}
