# __APP_NAME__ — SharedWorker Multi-Window Workspace

This workspace demonstrates Neo.mjs's multi-window SharedWorker architecture: two browser windows connected to a single App SharedWorker, observing one live `Neo.data.Store` instance with zero `BroadcastChannel` or `localStorage` glue.

## Try it now

1. Start the local server (if it is not already running):
   ```sh
   npm run server-start
   ```
   The browser opens `http://localhost:8080/apps/__APP_PATH__/`.
2. Click **Open in New Window** in the header.
   - `Neo.plugin.Popout` opens `apps/__APP_PATH__/childapps/detail/index.html`.
   - When the child window connects to the App SharedWorker, the exact live `DetachablePanel` instance moves into the secondary window and the primary window updates its status banner and button label to **Re-attach**.
   - If the browser blocks popups, an inline notice explains the fallback and the inspector stays docked and editable in the primary window.
3. Edit any item in **either** window:
   - Change the title, status, priority, owner, or notes in the detached window and watch the primary window's list, quick-title field, and active counts update immediately.
   - Edit the quick-title field, click **Cycle Status**, or click **Add Item** in the primary window and watch the detached inspector reflect the change immediately.
4. Close the secondary window (or click **Re-attach** in either window).
   - `Neo.plugin.Popout` moves the exact same inspector instance back into the primary window before the child window tears down, preserving all state without reloading.

## Architecture overview

- [`apps/__APP_PATH__/neo-config.json`](apps/__APP_PATH__/neo-config.json) enables `useSharedWorkers: true`.
- [`apps/__APP_PATH__/store/SharedStore.mjs`](apps/__APP_PATH__/store/SharedStore.mjs) defines the single `Neo.data.Store` instance living in the App SharedWorker.
- [`apps/__APP_PATH__/view/Viewport.mjs`](apps/__APP_PATH__/view/Viewport.mjs) hosts the master list (`ItemList`), primary quick-edit bar, and a `popout-host` container configured with `Neo.plugin.Popout`.
- [`apps/__APP_PATH__/view/ViewportController.mjs`](apps/__APP_PATH__/view/ViewportController.mjs) listens for the `popout` and `popin` transfer events (not just `open()` / `close()` Promises) so status and controls stay truthful if a popup is blocked or closes before connecting.
- [`apps/__APP_PATH__/view/DetachablePanel.mjs`](apps/__APP_PATH__/view/DetachablePanel.mjs) holds a direct reference to the shared store instance so it stays live in whichever browser window hosts it.
- [`apps/__APP_PATH__/childapps/detail/`](apps/__APP_PATH__/childapps/detail/) is the minimal SharedWorker child app (`index.html`, `neo-config.json`, `app.mjs`, `view/Viewport.mjs`) that receives the detached panel.
- [`resources/css/src/apps/__APP_PATH__/Viewport.css`](resources/css/src/apps/__APP_PATH__/Viewport.css) and [`resources/css/src/apps/__APP_PATH__/DetachablePanel.css`](resources/css/src/apps/__APP_PATH__/DetachablePanel.css) style both windows using Neo theme tokens. After editing CSS, run `npm run build-themes -- -n -e dev` and refresh.

## Build for production

```sh
npm run build-all
```

This builds `dist/development`, `dist/production`, and `dist/esm` for both the primary app and its `childapps/detail` entry.
