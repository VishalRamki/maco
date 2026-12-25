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
import { useAlertStore } from "@/store/useAlertStore";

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
  /** Handler to edit the tile; editing is unavailable without it. */
  onEditClick?: (tile: ActiveTileItem) => void;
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
        onEditClick,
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
      const alerted = useAlertStore((s) =>
        tile.systemId ? s.alerted[tile.systemId] : undefined,
      );
      const dismissAlert = () => {
        if (alerted && tile.systemId) {
          useAlertStore.getState().dismiss(tile.systemId);
        }
      };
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
            alerted && "z-10 border-red-600 shadow-[0_0_32px_10px_rgba(255,0,0,0.85)]",
            className,
          )}
          {...rest}
          // Move also covers an alert arriving while the pointer rests here.
          onPointerEnter={dismissAlert}
          onPointerMove={dismissAlert}
        >
          <TileHeader
            tile={tile}
            otherWorkspaces={otherWorkspaces}
            onMaximize={onMaximize}
            onEditClick={onEditClick}
            onDeleteClick={onDeleteClick}
            onCopyTile={onCopyTile}
            onMoveTile={onMoveTile}
            isPlayback={playback}
            onTogglePlayback={isServerRtsp ? handleTogglePlayback : undefined}
          />
          <div className="bg-background flex-1 overflow-hidden flex flex-col w-full h-full">
            <TileEmbed
              url={tile.url}
              platform={tile.platform}
              title={tile.title}
              systemId={tile.systemId}
              playbackMode={playback}
            />
          </div>
          {alerted && (
            <div
              data-testid="detection-highlight"
              className="absolute inset-0 z-10 rounded-xl border-[6px] border-red-600 pointer-events-none"
            >
              {/* The border stays solid; only the glow over the video pulses. */}
              <div className="h-full w-full bg-red-600/25 shadow-[inset_0_0_70px_20px_rgba(255,0,0,0.85)] motion-safe:animate-pulse" />
            </div>
          )}
          {children}
        </div>
      );
    },
  ),
);

TileCard.displayName = "TileCard";
