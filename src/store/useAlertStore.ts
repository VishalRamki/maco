/**
 * @file useAlertStore.ts
 * @description Tracks which streams have a detection alert the user has not
 * looked at yet.
 */

import { create } from "zustand";

interface AlertState {
  /** System IDs of streams with an unseen alert. */
  alerted: Record<string, true>;
  markAlerted: (systemId: string) => void;
  /** Mark a stream's alert as seen. */
  dismiss: (systemId: string) => void;
  clear: () => void;
}

export const useAlertStore = create<AlertState>()((set) => ({
  alerted: {},
  markAlerted: (systemId) =>
    set((state) => ({ alerted: { ...state.alerted, [systemId]: true } })),
  dismiss: (systemId) =>
    set((state) => {
      const { [systemId]: _, ...alerted } = state.alerted;
      return { alerted };
    }),
  clear: () => set({ alerted: {} }),
}));
