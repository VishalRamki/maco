/**
 * @file EditTileDialog.tsx
 * @description Dialog for changing the name and URL of an existing tile.
 */

import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { detectPlatform, platforms } from "@/platforms";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useUrlStore } from "@/store/useUrlStore";
import type { PlatformMetadata, UrlItem } from "@/types";

export interface EditTileDialogProps {
  tile: UrlItem;
  onClose: () => void;
}

export function EditTileDialog({ tile, onClose }: EditTileDialogProps) {
  const [name, setName] = useState(tile.title ?? "");
  const [url, setUrl] = useState(tile.url);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const updateTile = useUrlStore((state) => state.updateTile);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newUrl = url.trim();
    const newName = name.trim();
    if (!newUrl) return;

    setIsSaving(true);
    setError(null);

    const urlChanged = newUrl !== tile.url;
    const detected = detectPlatform(newUrl);
    const platform = detected?.platformKey ?? "unknown";

    // Only a new URL or a cleared name needs the platform's own details.
    let metadata: PlatformMetadata = {};
    if ((urlChanged || !newName) && detected && platforms[platform]) {
      try {
        metadata = await platforms[platform].fetchMetadata(
          newUrl,
          detected.id,
          useSettingsStore.getState().settings.youtubeApiKey,
        );
      } catch (err) {
        console.error("Failed to fetch metadata:", err);
      }
    }

    const title = newName || metadata.title;
    const saved = await updateTile(
      tile.id,
      urlChanged
        ? {
            // Replace details of the old video, but keep the user's sorting.
            author: metadata.author,
            description: metadata.description,
            thumbnailUrl: metadata.thumbnailUrl,
            duration: metadata.duration,
            viewCount: metadata.viewCount,
            publishedAt: metadata.publishedAt,
            title,
            url: newUrl,
            platform,
          }
        : { title },
    );

    setIsSaving(false);
    if (!saved) {
      setError("The server could not switch to this URL. Nothing was changed.");
      return;
    }
    toast.success("Tile updated");
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit tile</DialogTitle>
          <DialogDescription>
            The change applies in every workspace that contains this tile.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="edit-name">Name</Label>
              <Input
                id="edit-name"
                placeholder="Leave empty for the default name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                disabled={isSaving}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-url">URL</Label>
              <Input
                id="edit-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={isSaving}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!url.trim() || isSaving}>
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
