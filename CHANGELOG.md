# -

## Added

- Added proper Server support
- Added ability to add API keys for server
- [Server] Added a new endpoint for saving urls to prevent crashing
- [Server] Added a low-bandwidth live stream option for mobile networks (Settings > General)
- [Server] Added object detection boxes for people and vehicles on live streams, with an option to show all objects (Settings > General)
- [Server] Added notifications and tile highlights when a person, vehicle or hazard is detected on any camera
- Added an optional name when adding a URL, and an edit button on tiles to change the name and URL
- [Server] Changes to tiles and workspaces now appear live on all connected clients and no longer overwrite each other
- [Server] Live streams now reconnect automatically after a network drop

## Changed

- Fixed notifications never being shown
- Changed `<iframe>` server embed to be a direct mp4 link.
- [Server] Changed layout change save sequence due to server constantly readding the url for streaming when updating positions and sizes causing the client app the trigger a crash and reload.
- Changed Layout change save sequence to use a queue to prevent it from overwhelming the save store (client or server)
- [Tauri] Changed sidecar implementation to gracefully crash and prevent the app from going down with it if it encounters any errors.

## Regression

- Can no longer add Description, Category, Label/Tags, when adding a url in Server mode.

# v1.2.0

## Added

- Added support for adding categories and tags when saving new URLs.
- Added a dedicated settings dialog popup for upcoming configuration options.
- Added a factory reset option to clear all local data and start fresh.
- Added initial support for client/server connection selection.

## Fixed / Changed

- Fixed an issue where dashboard tiles could no longer be resized.
- Fixed a UI layout bug on the tile deletion control.
- Updated the window design by replacing the native window title bar with an integrated in-app toolbar, consolidated into the app icon.
- Refactored core codebase and added inline documentation to improve server integration support.

## Not Fixed / In Progress

- Category and tag management still has minor edge-case issues under active development.
- Server API integration remains in flux while server-side endpoints are being developed.

# v1.1.0

## Added

- Added support for RTSP Streams
- Added `go2rtc` backing for RTSP streams
- Added ability to delete either from the workspace or from the entire app.

## Fixed / Changed

- Updated Twitch
- Updated the Icons and brand image to better extend the icon for easier readability.

## Not Fixed

- Twitch Integration may require much deeper integrations
