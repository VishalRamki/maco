/**
 * @file usePlaybackStore.ts
 * @description Stores which tiles are in playback mode (server mode only).
 * Maps tile IDs to a boolean indicating playback vs live view.
 */

import { create } from "zustand";

/**
 * Playback state per tile. Only tiles with a truthy entry are in playback mode.
 */
interface PlaybackState {
  /** Map of tile ID to playback mode flag */
  playbackTiles: Record<number, boolean>;
  /** Set a tile to playback or live mode */
  setTilePlayback: (tileId: number, playback: boolean) => void;
  /** Check if a tile is in playback mode */
  isPlayback: (tileId: number) => boolean;
}

export const usePlaybackStore = create<PlaybackState>()((set, get) => ({
  playbackTiles: {},
  setTilePlayback: (tileId, playback) =>
    set((state) => ({
      playbackTiles: {
        ...state.playbackTiles,
        [tileId]: playback,
      },
    })),
  isPlayback: (tileId) => !!get().playbackTiles[tileId],
}));
