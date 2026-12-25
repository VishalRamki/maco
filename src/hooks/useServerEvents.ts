/**
 * @file useServerEvents.ts
 * @description Applies changes made on other clients, and shows a notification
 * and highlights the tile when the server detects a person, vehicle or hazard.
 */

import { useEffect } from "react";
import { toast } from "sonner";
import { subscribeToServerEvents, type DetectionAlert } from "@/lib/serverEvents";
import { useAlertStore } from "@/store/useAlertStore";
import { useModeStore } from "@/store/useModeStore";
import { handleServerRevision, useUrlStore } from "@/store/useUrlStore";

function showAlert(alert: DetectionAlert) {
  const { tiles, workspaces, activeWorkspaceId, setActiveWorkspace } =
    useUrlStore.getState();
  const tile = Object.values(tiles).find((t) => t.systemId === alert.systemId);
  // The tile may have been deleted on this client.
  if (!tile || alert.objects.length === 0) return;

  const hazard = alert.objects.find((o) => o.category === "hazard");
  useAlertStore.getState().markAlerted(alert.systemId);

  const names = alert.objects.map((o) => o.name).join(", ");
  const time = new Date(alert.detectedAt).toLocaleTimeString();
  const homes = workspaces.filter((w) => w.items.some((i) => i.id === tile.id));
  const elsewhere =
    homes.length > 0 && !homes.some((w) => w.id === activeWorkspaceId)
      ? homes[0]
      : undefined;

  (hazard ? toast.error : toast.warning)(
    `Detected: ${names}`,
    {
      // One notification per stream; a newer alert replaces the older one.
      id: `detection-${alert.systemId}`,
      description: `${tile.title || tile.url} · ${time}`,
      duration: 10_000,
      action: elsewhere && {
        label: `Open ${elsewhere.name}`,
        onClick: () => setActiveWorkspace(elsewhere.id),
      },
    },
  );
}

/** Stays connected to the server while in server mode. */
export function useServerEvents() {
  const isServerMode = useModeStore((s) => s.mode === "server");
  const alerts = useModeStore((s) => s.objectDetection && s.detectionAlerts);
  const endpointUrl = useModeStore((s) => s.endpointUrl);
  const apiKey = useModeStore((s) => s.apiKey);

  useEffect(() => {
    if (!isServerMode || !endpointUrl) return;
    const unsubscribe = subscribeToServerEvents({
      onRevision: handleServerRevision,
      onAlert: alerts ? showAlert : undefined,
    });
    return () => {
      unsubscribe();
      useAlertStore.getState().clear();
    };
  }, [isServerMode, alerts, endpointUrl, apiKey]);
}
