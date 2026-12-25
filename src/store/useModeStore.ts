import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppMode, ServerConnectionStatus } from "@/types";

export type { AppMode, ServerConnectionStatus };

interface ModeState {
  mode: AppMode | null;
  endpointUrl: string;
  apiKey: string;
  /** Use low-bandwidth live streams on this device (server mode only). */
  lowBandwidth: boolean;
  /** Show detected objects on live streams on this device (server mode only). */
  objectDetection: boolean;
  /** Show every detected object instead of only people and vehicles. */
  showAllObjects: boolean;
  connectionStatus: ServerConnectionStatus;
  hydrated: boolean;
  setMode: (mode: AppMode) => void;
  setEndpointUrl: (url: string) => void;
  setApiKey: (key: string) => void;
  setLowBandwidth: (enabled: boolean) => void;
  setObjectDetection: (enabled: boolean) => void;
  setShowAllObjects: (enabled: boolean) => void;
  setConnectionStatus: (status: ServerConnectionStatus) => void;
  isConfigured: () => boolean;
  reset: () => void;
}

export const useModeStore = create<ModeState>()(
  persist(
    (set, get) => ({
      mode: null,
      endpointUrl: "",
      apiKey: "",
      lowBandwidth: false,
      objectDetection: true,
      showAllObjects: false,
      connectionStatus: "disconnected",
      hydrated: false,
      setMode: (mode) => set({ mode }),
      setEndpointUrl: (url) => set({ endpointUrl: url }),
      setApiKey: (key) => set({ apiKey: key }),
      setLowBandwidth: (enabled) => set({ lowBandwidth: enabled }),
      setObjectDetection: (enabled) => set({ objectDetection: enabled }),
      setShowAllObjects: (enabled) => set({ showAllObjects: enabled }),
      setConnectionStatus: (status) => set({ connectionStatus: status }),
      isConfigured: () => get().mode !== null,
      reset: () => set({ mode: null, endpointUrl: "", apiKey: "", lowBandwidth: false, objectDetection: true, showAllObjects: false, connectionStatus: "disconnected" }),
    }),
    {
      name: "maco-mode-config",
      partialize: (state) => ({ mode: state.mode, endpointUrl: state.endpointUrl, apiKey: state.apiKey, lowBandwidth: state.lowBandwidth, objectDetection: state.objectDetection, showAllObjects: state.showAllObjects }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.hydrated = true;
        }
      },
    },
  ),
);
