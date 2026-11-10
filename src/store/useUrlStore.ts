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

export type { UrlItem, WorkspaceItem, Workspace };

/**
 * Sync current store state to the server if in server mode.
 * Runs asynchronously without blocking the UI.
 */
let syncQueue: Promise<void> = Promise.resolve();

async function syncToServerIfEnabled() {
  syncQueue = syncQueue
    .then(async () => {
      const mode = useModeStore.getState().mode;

      if (mode !== "server") return;

      const state = useUrlStore.getState();

      const success = await syncData({
        tiles: state.tiles,
        workspaces: state.workspaces,
        activeWorkspaceId: state.activeWorkspaceId,
      });

      if (!success) {
        console.error("[SYNC] Server synchronization failed");
      }
    })
    .catch((error) => {
      console.error("[SYNC] Synchronization error:", error);
    });

  return syncQueue;
}

/**
 * Load data from the server if in server mode.
 * Returns a promise that resolves when data is loaded.
 */
export async function loadFromServerIfEnabled(): Promise<void> {
  const mode = useModeStore.getState().mode;
  if (mode !== "server") return;

  const data = await fetchAllData();
  if (data) {
    useUrlStore.setState({
      tiles: data.tiles,
      workspaces:
        data.workspaces.length > 0
          ? data.workspaces
          : [{ id: "default", name: "Default Workspace", items: [] }],
      activeWorkspaceId: data.activeWorkspaceId,
    });
  }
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
                y: Infinity,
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
                y: Infinity,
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
                y: ws.items.length === 0 ? 0 : Infinity,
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
                y: Infinity,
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
                y: item.y ?? Infinity,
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
