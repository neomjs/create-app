# __APP_NAME__ — SharedWorker Multi-Window Workspace

This workspace demonstrates Neo.mjs's multi-window SharedWorker architecture: two browser windows connected to a single App SharedWorker, observing one live `Neo.data.Store` and `Neo.state.Provider` with zero `BroadcastChannel` or `localStorage` glue.

## Try it now

1. Enter the workspace and start the local server (if it is not already running):
   ```sh
   cd __WORKSPACE__
   npm run server-start
   ```
   The browser opens `http://localhost:8080/apps/__APP_PATH__/`.
2. Click **Open in New Window** in the header.
   - `Neo.plugin.Popout` opens `apps/__APP_PATH__/childapps/detail/index.html`.
   - When the second window connects to the App SharedWorker, the live `DetachablePanel` instance moves into that window with all `StateProvider` bindings intact, and the header button updates to **Re-attach**.
   - If the browser blocks popups, an inline notice explains the fallback and the inspector stays editable in the main window.
3. Edit any task in **either** window:
   - Change the title, status, priority, owner, or notes in the detached window and watch the main window's list and quick-title input update immediately.
   - Edit the quick-title field, click **Cycle Status**, or click **Add Task** in the main window and watch the detached inspector reflect the change immediately.
4. Close the secondary window (or click **Re-attach** in either window).
   - `Neo.plugin.Popout` returns the exact same inspector instance to the main window before the secondary window closes, preserving all state without reloading.

## Architecture overview

- [`apps/__APP_PATH__/neo-config.json`](apps/__APP_PATH__/neo-config.json) enables `useSharedWorkers: true` and uses the modern `neo-theme-neo-light` / `neo-theme-neo-dark` theme pair.
- [`apps/__APP_PATH__/store/SharedStore.mjs`](apps/__APP_PATH__/store/SharedStore.mjs) defines the single `Neo.data.Store` instance living in the App SharedWorker.
- [`apps/__APP_PATH__/view/Viewport.mjs`](apps/__APP_PATH__/view/Viewport.mjs) owns the shared `StateProvider` (`selected`, `isDetached`, `stores.workspaceItems`), master task list (`ItemList`), quick-edit input, and `popout-host` container configured with `Neo.plugin.Popout`.
- [`apps/__APP_PATH__/view/DetachablePanel.mjs`](apps/__APP_PATH__/view/DetachablePanel.mjs) binds its fields, mode badge, and **Re-attach** button directly to the shared `StateProvider` so moving the panel between windows needs zero manual syncing.
- [`apps/__APP_PATH__/view/ViewportController.mjs`](apps/__APP_PATH__/view/ViewportController.mjs) handles store mutations via one `onFieldChange` write-back handler and flips `isDetached` exclusively on `popout` and `popin`.
- [`apps/__APP_PATH__/childapps/detail/`](apps/__APP_PATH__/childapps/detail/) is the minimal SharedWorker child app (`index.html`, `neo-config.json`, `app.mjs`, `view/Viewport.mjs`) that receives the detached inspector.
- [`resources/css/src/apps/__APP_PATH__/Viewport.css`](resources/css/src/apps/__APP_PATH__/Viewport.css) and [`resources/css/src/apps/__APP_PATH__/DetachablePanel.css`](resources/css/src/apps/__APP_PATH__/DetachablePanel.css) style both windows with Neo theme tokens. After editing CSS, run `npm run build-themes -- -n -e dev` and refresh.

## Build for production

```sh
cd __WORKSPACE__
npm run build-all
```

This builds `dist/development`, `dist/production`, and `dist/esm` for both the main app and its `childapps/detail` entry.
