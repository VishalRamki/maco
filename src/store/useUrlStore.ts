import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  UrlItem,
  WorkspaceItem,
  Workspace,
  GridLayoutItem,
} from "@/types";
import { useModeStore } from "./useModeStore";
import { syncData, fetchAllData, registerStream } from "@/lib/api";
import { isSameData, mergeData, type SharedData } from "@/lib/mergeData";

export type { UrlItem, WorkspaceItem, Workspace };

/** Changes whenever this client turns to a different server. */
let connection = 0;

/** The server's data as this client last saw it; null before the first load. */
let base: (SharedData & { revision: number }) | null = null;

// Data of one server must never be compared with that of another, or with a
// store that was reset: missing tiles would look like deletions.
useModeStore.subscribe((state, previous) => {
  if (
    state.mode !== previous.mode ||
    state.endpointUrl !== previous.endpointUrl
  ) {
    base = null;
    connection += 1;
  }
});

const MAX_CONFLICTS = 5;
const SAVE_RETRY_MS = 5000;

let saveRetry: ReturnType<typeof setTimeout> | undefined;

/** Runs one sync operation at a time, in order. */
let syncQueue: Promise<void> = Promise.resolve();

function enqueue(operation: () => Promise<void>): Promise<void> {
  syncQueue = syncQueue
    .then(async () => {
      if (useModeStore.getState().mode === "server") await operation();
    })
    .catch((error) => {
      console.error("[SYNC] Synchronization error:", error);
    });
  return syncQueue;
}

/** Load the server's data and apply it, keeping changes not saved yet. */
async function pull(): Promise<boolean> {
  const startedOn = connection;
  const data = await fetchAllData();
  if (!data || startedOn !== connection) return false;

  const remote = {
    revision: data.revision,
    tiles: data.tiles,
    workspaces:
      data.workspaces.length > 0
        ? data.workspaces
        : [{ id: "default", name: "Default Workspace", items: [] }],
  };
  const local = useUrlStore.getState();

  let next: SharedData = remote;
  let activeWorkspaceId = data.activeWorkspaceId;
  if (base) {
    next = mergeData(base, local, remote);
    // Which workspace is open is this client's own choice.
    activeWorkspaceId = local.activeWorkspaceId;
  } else if (
    remote.revision === 0 &&
    Object.keys(remote.tiles).length === 0 &&
    Object.keys(local.tiles).length > 0
  ) {
    // A server that was never used takes over this client's tiles.
    next = { tiles: local.tiles, workspaces: local.workspaces };
    activeWorkspaceId = local.activeWorkspaceId;
  }
  base = remote;

  if (!next.workspaces.some((ws) => ws.id === activeWorkspaceId)) {
    activeWorkspaceId = next.workspaces[0].id;
  }
  useUrlStore.setState({
    tiles: next.tiles,
    workspaces: next.workspaces,
    activeWorkspaceId,
  });
  return true;
}

/** Try again later; the unsaved changes still differ from `base`. */
function retrySave() {
  clearTimeout(saveRetry);
  saveRetry = setTimeout(syncToServerIfEnabled, SAVE_RETRY_MS);
}

/** Save the store on the server, merging in changes of other clients. */
async function push(): Promise<void> {
  clearTimeout(saveRetry);

  // Without a base, saving could overwrite data this client has never seen.
  if (!base && !(await pull())) {
    console.error("[SYNC] Not saved: the server data could not be loaded");
    return;
  }

  for (let attempt = 0; attempt < MAX_CONFLICTS; attempt++) {
    if (!base) return;
    const startedOn = connection;
    const { tiles, workspaces, activeWorkspaceId } = useUrlStore.getState();
    const result = await syncData({
      baseRevision: base.revision,
      tiles,
      workspaces,
      activeWorkspaceId,
    });
    if (startedOn !== connection) return;

    if (result === "failed") {
      console.error("[SYNC] Server synchronization failed");
      retrySave();
      return;
    }
    if (result !== "conflict") {
      base = { revision: result.revision, tiles, workspaces };
      return;
    }
    if (!(await pull())) {
      retrySave();
      return;
    }
  }
  console.error("[SYNC] Gave up after repeated conflicts");
}

/**
 * Save the current store state if in server mode.
 * Runs asynchronously without blocking the UI.
 */
function syncToServerIfEnabled(): Promise<void> {
  return enqueue(push);
}

/**
 * Load data from the server if in server mode.
 * Returns a promise that resolves when data is loaded.
 */
export function loadFromServerIfEnabled(): Promise<void> {
  return enqueue(async () => {
    await pull();
  });
}

/**
 * React to the server announcing its current revision, which happens on every
 * change and reconnect. Also saves changes that failed to save earlier.
 */
export function handleServerRevision(revision: number): Promise<void> {
  return enqueue(async () => {
    if (base?.revision !== revision && !(await pull())) return;
    if (base && !isSameData(base, useUrlStore.getState())) await push();
  });
}

/** The first free row below all tiles. */
function nextRow(items: WorkspaceItem[]): number {
  return items.reduce(
    (row, item) => Math.max(row, (Number.isFinite(item.y) ? item.y : 0) + item.h),
    0,
  );
}

interface UrlStore {
  // Global deduplicated tile library and workspaces
  tiles: Record<number, UrlItem>;
  workspaces: Workspace[];
  activeWorkspaceId: string;

  // Filters
  searchQuery: string;
  selectedCategories: string[];
  selectedPlatforms: string[];
  selectedTags: string[];

  // Filter actions
  setSearchQuery: (query: string) => void;
  setSelectedCategories: (categories: string[]) => void;
  setSelectedPlatforms: (platforms: string[]) => void;
  setSelectedTags: (tags: string[]) => void;
  resetFilters: () => void;

  // Workspace actions
  setActiveWorkspace: (id: string) => void;
  createWorkspace: (name: string) => void;
  renameWorkspace: (id: string, name: string) => void;
  deleteWorkspace: (id: string) => void;
  copyTileToWorkspace: (tileId: number, targetWorkspaceId: string) => void;
  moveTileToWorkspace: (tileId: number, targetWorkspaceId: string) => void;

  // Tile & Layout actions
  addUrl: (item: Omit<UrlItem, "id">, targetWorkspaceId?: string) => void;
  /**
   * Change a tile's name, URL or metadata. In server mode a new URL is applied
   * to the running stream first; returns false, unchanged, if that fails.
   */
  updateTile: (
    id: number,
    changes: Partial<Omit<UrlItem, "id" | "systemId">>,
  ) => Promise<boolean>;
  removeUrl: (id: number) => void;
  removeTileFromWorkspace: (tileId: number, workspaceId: string) => void;
  updateLayouts: (layout: readonly GridLayoutItem[] | GridLayoutItem[]) => void;
  resetLayout: () => void;

  // Import / Export
  exportToJson: () => string;
  importFromJson: (jsonData: string) => boolean;
}

export const useUrlStore = create<UrlStore>()(
  persist(
    (set, get) => ({
      tiles: {},
      workspaces: [
        {
          id: "default",
          name: "Default Workspace",
          items: [],
        },
      ],
      activeWorkspaceId: "default",

      searchQuery: "",
      selectedCategories: [],
      selectedPlatforms: [],
      selectedTags: [],

      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSelectedCategories: (selectedCategories) =>
        set({ selectedCategories }),
      setSelectedPlatforms: (selectedPlatforms) => set({ selectedPlatforms }),
      setSelectedTags: (selectedTags) => set({ selectedTags }),

      resetFilters: () =>
        set({
          searchQuery: "",
          selectedCategories: [],
          selectedPlatforms: [],
          selectedTags: [],
        }),

      setActiveWorkspace: (activeWorkspaceId) => {
        set({ activeWorkspaceId });
        syncToServerIfEnabled();
      },

      createWorkspace: (name) => {
        const newId = `ws-${Date.now()}`;
        set((state) => ({
          workspaces: [...state.workspaces, { id: newId, name, items: [] }],
          activeWorkspaceId: newId,
        }));
        syncToServerIfEnabled();
      },

      renameWorkspace: (id, name) => {
        set((state) => ({
          workspaces: state.workspaces.map((ws) =>
            ws.id === id ? { ...ws, name } : ws,
          ),
        }));
        syncToServerIfEnabled();
      },

      deleteWorkspace: (id) => {
        set((state) => {
          if (state.workspaces.length <= 1) return state; // Keep at least one workspace
          const remaining = state.workspaces.filter((ws) => ws.id !== id);
          const newActiveId =
            state.activeWorkspaceId === id
              ? remaining[0].id
              : state.activeWorkspaceId;
          return {
            workspaces: remaining,
            activeWorkspaceId: newActiveId,
          };
        });
        syncToServerIfEnabled();
      },

      copyTileToWorkspace: (tileId, targetWorkspaceId) => {
        set((state) => {
          const updatedWorkspaces = state.workspaces.map((ws) => {
            if (ws.id === targetWorkspaceId) {
              // Prevent duplicate tile references inside the same target workspace
              if (ws.items.some((item) => item.id === tileId)) return ws;

              const newItemPosition: WorkspaceItem = {
                id: tileId,
                x: (ws.items.length * 4) % 12,
                y: nextRow(ws.items),
                w: 4,
                h: 6,
              };
              return { ...ws, items: [...ws.items, newItemPosition] };
            }
            return ws;
          });

          return { workspaces: updatedWorkspaces };
        });
        syncToServerIfEnabled();
      },

      moveTileToWorkspace: (tileId, targetWorkspaceId) => {
        set((state) => {
          const currentWsId = state.activeWorkspaceId;
          if (currentWsId === targetWorkspaceId) return state;

          const updatedWorkspaces = state.workspaces.map((ws) => {
            // Remove tile from source workspace
            if (ws.id === currentWsId) {
              return {
                ...ws,
                items: ws.items.filter((item) => item.id !== tileId),
              };
            }
            // Add tile to target workspace (if not already present)
            if (ws.id === targetWorkspaceId) {
              if (ws.items.some((item) => item.id === tileId)) return ws;

              const newItemPosition: WorkspaceItem = {
                id: tileId,
                x: (ws.items.length * 4) % 12,
                y: nextRow(ws.items),
                w: 4,
                h: 6,
              };
              return { ...ws, items: [...ws.items, newItemPosition] };
            }
            return ws;
          });

          return { workspaces: updatedWorkspaces };
        });
        syncToServerIfEnabled();
      },

      addUrl: (item, targetWorkspaceId) => {
        let newItem: UrlItem | undefined;

        set((state) => {
          const newId = Date.now();

          newItem = {
            ...item,
            id: newId,
            tags: item.tags || [],
          };

          const wsId = targetWorkspaceId || state.activeWorkspaceId;

          const updatedWorkspaces = state.workspaces.map((ws) => {
            if (ws.id === wsId) {
              const newItemPosition: WorkspaceItem = {
                id: newId,
                x: (ws.items.length * 4) % 12,
                y: nextRow(ws.items),
                w: 4,
                h: 6,
              };

              return {
                ...ws,
                items: [...ws.items, newItemPosition],
              };
            }

            return ws;
          });

          return {
            tiles: { ...state.tiles, [newId]: newItem! },
            workspaces: updatedWorkspaces,
          };
        });

        // Save the updated tile/workspace data.
        syncToServerIfEnabled();

        // Register the stream separately.
        const mode = useModeStore.getState().mode;

        if (mode === "server" && newItem?.systemId && newItem?.url) {
          registerStream(newItem.systemId, newItem.url);
        }
      },

      updateTile: async (id, changes) => {
        const tile = get().tiles[id];
        if (!tile) return false;

        const urlChanged =
          changes.url !== undefined && changes.url !== tile.url;
        if (
          urlChanged &&
          tile.systemId &&
          useModeStore.getState().mode === "server" &&
          !(await registerStream(tile.systemId, changes.url!))
        ) {
          return false;
        }

        // The tile may have changed or been deleted in the meantime.
        if (!get().tiles[id]) return false;
        set((state) => ({
          tiles: { ...state.tiles, [id]: { ...state.tiles[id], ...changes } },
        }));
        syncToServerIfEnabled();
        return true;
      },

      removeTileFromWorkspace: (tileId, workspaceId) => {
        set((state) => {
          const updatedWorkspaces = state.workspaces.map((ws) => {
            if (ws.id === workspaceId) {
              return {
                ...ws,
                items: ws.items.filter((item) => item.id !== tileId),
              };
            }
            return ws;
          });

          return {
            workspaces: updatedWorkspaces,
          };
        });
        syncToServerIfEnabled();
      },

      // Completely deletes the tile from global tiles and ALL workspaces
      removeUrl: (id) => {
        set((state) => {
          const updatedWorkspaces = state.workspaces.map((ws) => ({
            ...ws,
            items: ws.items.filter((item) => item.id !== id),
          }));

          const newTiles = { ...state.tiles };
          delete newTiles[id];

          return {
            tiles: newTiles,
            workspaces: updatedWorkspaces,
          };
        });
        syncToServerIfEnabled();
      },

      updateLayouts: (layout) => {
        const state = get();

        const workspace = state.workspaces.find(
          (w) => w.id === state.activeWorkspaceId,
        );

        if (!workspace) return;

        const hasChanges = workspace.items.some((item) => {
          const updated = layout.find((l) => l.i === item.id.toString());

          return (
            updated &&
            (item.x !== updated.x ||
              item.y !== updated.y ||
              item.w !== updated.w ||
              item.h !== updated.h)
          );
        });

        if (!hasChanges) return;

        set((state) => ({
          workspaces: state.workspaces.map((w) =>
            w.id !== state.activeWorkspaceId
              ? w
              : {
                  ...w,
                  items: w.items.map((item) => {
                    const updated = layout.find(
                      (l) => l.i === item.id.toString(),
                    );

                    return updated
                      ? {
                          ...item,
                          x: updated.x,
                          y: updated.y,
                          w: updated.w,
                          h: updated.h,
                        }
                      : item;
                  }),
                },
          ),
        }));

        syncToServerIfEnabled();
      },

      resetLayout: () => {
        set((state) => {
          const updatedWorkspaces = state.workspaces.map((ws) => {
            if (ws.id === state.activeWorkspaceId) {
              const resetItems = ws.items.map((item, index) => ({
                ...item,
                x: (index * 4) % 12,
                y: Math.floor(index / 3) * 6,
                w: 4,
                h: 6,
              }));
              return { ...ws, items: resetItems };
            }
            return ws;
          });
          return { workspaces: updatedWorkspaces };
        });
        syncToServerIfEnabled();
      },

      exportToJson: () =>
        JSON.stringify(
          {
            tiles: get().tiles,
            workspaces: get().workspaces,
          },
          null,
          2,
        ),

      importFromJson: (jsonData) => {
        try {
          const parsed = JSON.parse(jsonData);
          // Support both new structure and legacy array format
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            if (parsed.tiles && parsed.workspaces) {
              set({
                tiles: parsed.tiles,
                workspaces: parsed.workspaces,
                activeWorkspaceId: parsed.workspaces[0]?.id || "default",
              });
              syncToServerIfEnabled();
              return true;
            }
          }
          // Fallback legacy import format handling
          if (Array.isArray(parsed)) {
            const tiles: Record<number, UrlItem> = {};
            const items: WorkspaceItem[] = parsed.map((item, index) => {
              tiles[item.id] = item;
              return {
                id: item.id,
                x: item.x ?? (index * 4) % 12,
                y: item.y ?? Math.floor(index / 3) * 6,
                w: item.w ?? 4,
                h: item.h ?? 6,
              };
            });
            set({
              tiles,
              workspaces: [{ id: "default", name: "Default Workspace", items }],
              activeWorkspaceId: "default",
            });
            syncToServerIfEnabled();
            return true;
          }
          return false;
        } catch (e) {
          console.error("Invalid JSON format", e);
          return false;
        }
      },
    }),
    {
      name: "maco-url-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        tiles: state.tiles,
        workspaces: state.workspaces,
        activeWorkspaceId: state.activeWorkspaceId,
      }),
    },
  ),
);
