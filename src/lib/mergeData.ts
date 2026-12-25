/**
 * @file mergeData.ts
 * @description Combines this client's unsaved changes with newer server data.
 */

import type { UrlItem, Workspace, WorkspaceItem } from "@/types";

export interface SharedData {
  tiles: Record<number, UrlItem>;
  workspaces: Workspace[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whether both hold the same tiles and workspaces. */
export function isSameData(a: SharedData, b: SharedData): boolean {
  return same([a.tiles, a.workspaces], [b.tiles, b.workspaces]);
}

/**
 * Merge two versions of a keyed collection that both started from `base`.
 * Additions and deletions of either side are kept; a deletion wins over an
 * edit. Entries present on both sides are combined by `mergeEntry`.
 */
function mergeEntries<T>(
  base: Map<string, T>,
  local: Map<string, T>,
  remote: Map<string, T>,
  mergeEntry: (base: T | undefined, local: T, remote: T) => T,
): T[] {
  const merged: T[] = [];
  for (const [key, remoteEntry] of remote) {
    const localEntry = local.get(key);
    if (localEntry !== undefined) {
      merged.push(mergeEntry(base.get(key), localEntry, remoteEntry));
    } else if (!base.has(key)) {
      merged.push(remoteEntry); // added elsewhere
    }
  }
  for (const [key, localEntry] of local) {
    if (!remote.has(key) && !base.has(key)) merged.push(localEntry); // added here
  }
  return merged;
}

/** Take the fields changed here, and everything else from the server. */
function mergeTile(base: UrlItem | undefined, local: UrlItem, remote: UrlItem) {
  const merged: Record<string, unknown> = { ...remote };
  const before = (base ?? {}) as unknown as Record<string, unknown>;
  const now = local as unknown as Record<string, unknown>;
  for (const field of new Set([...Object.keys(before), ...Object.keys(now)])) {
    if (!same(before[field], now[field])) merged[field] = now[field];
  }
  return merged as unknown as UrlItem;
}

// Position and size belong together, so they are not mixed.
const mergePlacement = (
  base: WorkspaceItem | undefined,
  local: WorkspaceItem,
  remote: WorkspaceItem,
) => (same(base, local) ? remote : local);

const byId = <T extends { id: string | number }>(entries: T[] = []) =>
  new Map(entries.map((entry) => [String(entry.id), entry]));

/**
 * Apply the changes between `base` and `local` to `remote`. When both sides
 * changed the same value, the local change wins.
 */
export function mergeData(
  base: SharedData,
  local: SharedData,
  remote: SharedData,
): SharedData {
  const tiles = Object.fromEntries(
    mergeEntries(
      new Map(Object.entries(base.tiles)),
      new Map(Object.entries(local.tiles)),
      new Map(Object.entries(remote.tiles)),
      mergeTile,
    ).map((tile) => [tile.id, tile]),
  );

  const workspaces = mergeEntries(
    byId(base.workspaces),
    byId(local.workspaces),
    byId(remote.workspaces),
    (before, here, there) => ({
      id: there.id,
      name: before?.name === here.name ? there.name : here.name,
      items: mergeEntries(
        byId(before?.items),
        byId(here.items),
        byId(there.items),
        mergePlacement,
      ),
    }),
  ).map((workspace) => ({
    ...workspace,
    // The tile may have been deleted on the other side.
    items: (workspace.items ?? []).filter((item) => item.id in tiles),
  }));

  return {
    tiles,
    // Both sides may have deleted a different one; one must remain.
    workspaces: workspaces.length > 0 ? workspaces : remote.workspaces,
  };
}
