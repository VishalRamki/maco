/**
 * @file TileCard.tsx
 * @description Grid item container component wrapping tile header controls and media embedding.
 */

import React from "react";
import { TileHeader } from "./TileHeader";
import { TileEmbed } from "@/components/TileEmbed";
import { cn } from "@/lib/utils";
import type { ActiveTileItem, Workspace } from "@/types";
import { useModeStore } from "@/store/useModeStore";
import { usePlaybackStore } from "@/store/usePlaybackStore";

/**
 * Prop interface for `TileCard`.
 */
export interface TileCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The tile data to render. */
  tile: ActiveTileItem;
  /** Available alternative workspaces for copy/move actions. */
  otherWorkspaces: Workspace[];
  /** Handler to maximize the tile. */
  onMaximize: (tileId: number) => void;
  /** Handler when clicking the delete button. */
  onDeleteClick: (tile: ActiveTileItem) => void;
  /** Handler to copy tile to a destination workspace. */
  onCopyTile: (tileId: number, targetWsId: string, wsName: string) => void;
  /** Handler to move tile to a destination workspace. */
  onMoveTile: (tileId: number, targetWsId: string, wsName: string) => void;
}

/**
 * Individual tile card rendered inside the ReactGridLayout container.
 */
export const TileCard = React.memo(
  React.forwardRef<HTMLDivElement, TileCardProps>(
    (
      {
        tile,
        otherWorkspaces,
        onMaximize,
        onDeleteClick,
        onCopyTile,
        onMoveTile,
        className,
        style,
        children,
        ...rest
      },
      ref,
    ) => {
      const mode = useModeStore((s) => s.mode);
      const { isPlayback, setTilePlayback } = usePlaybackStore();
      const playback = mode === "server" ? isPlayback(tile.id) : false;
      const isServerRtsp =
        mode === "server" && tile.platform === "rtsp" && tile.systemId;

      const handleTogglePlayback = (
        _tileId: number,
        playbackMode: boolean,
      ) => {
        setTilePlayback(tile.id, playbackMode);
      };

      return (
        <div
          ref={ref}
          style={style}
          className={cn(
            "group relative flex flex-col bg-card text-card-foreground rounded-xl border border-border overflow-hidden shadow-md",
            className,
          )}
          {...rest}
        >
          <TileHeader
            tile={tile}
            otherWorkspaces={otherWorkspaces}
            onMaximize={onMaximize}
            onDeleteClick={onDeleteClick}
            onCopyTile={onCopyTile}
            onMoveTile={onMoveTile}
            isPlayback={playback}
            onTogglePlayback={isServerRtsp ? handleTogglePlayback : undefined}
          />
          <div className="bg-background flex-1 overflow-hidden flex flex-col w-full h-full">
            <TileEmbed
              url={mode === "server" ? (tile.systemId ?? "") : tile.url}
              platform={tile.platform}
              title={tile.title}
              systemId={tile.systemId}
              playbackMode={playback}
            />
          </div>
          {children}
        </div>
      );
    },
  ),
);

TileCard.displayName = "TileCard";
