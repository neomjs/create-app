# Your Neo.mjs task board

This is your workspace. Start the local preview, try the board, then make it yours.

## Try the board

1. If your local preview is closed, run `npm install` and `npm run server-start` from this folder. The server opens your app in the browser.
2. Add a card with the title field and **Add card** button above the board. Press `Enter` in the title field to add it too.
3. Drag a card into another column, or focus a card and press `Ctrl+Arrow` to move it across columns and up or down inside one.
4. Double-click a card title (or press `F2` on a focused card) to rename it in place. Press `Enter` on a focused card, or click `⋯`, to open the card editor for description, column, tags and progress.
5. Click a column filter pill in the toolbar to show only that column, and watch the counts on the pills follow your adds, edits and moves.

## How it is wired

- [Viewport.mjs](apps/__APP_PATH__/view/Viewport.mjs) lays out the toolbar, the add-card bar and the board. Its [controller](apps/__APP_PATH__/view/ViewportController.mjs) holds the add-card and filter handlers.
- [BoardContainer.mjs](apps/__APP_PATH__/view/BoardContainer.mjs) configures `Neo.board.Container` with the four columns (`Backlog`, `In Progress`, `Review`, `Done`).
- [TaskModel.mjs](apps/__APP_PATH__/model/TaskModel.mjs) declares the card fields and [TaskStore.mjs](apps/__APP_PATH__/store/TaskStore.mjs) is the seeded `Neo.data.Store` the board binds to.
- [ViewportStateProvider.mjs](apps/__APP_PATH__/view/ViewportStateProvider.mjs) holds the task store, the active column filter and the live per-column counts the filter pills bind to.
- [Viewport.css](resources/css/src/apps/__APP_PATH__/Viewport.css) styles everything. After changing CSS, run `npm run build-themes -- -n -e dev` and refresh.

## Make it yours

- Change the seed cards in [TaskStore.mjs](apps/__APP_PATH__/store/TaskStore.mjs), or add, rename and move cards live on the board.
- Rename the columns and their statuses together in [BoardContainer.mjs](apps/__APP_PATH__/view/BoardContainer.mjs) and [Viewport.mjs](apps/__APP_PATH__/view/Viewport.mjs) (the filter pill handlers in [ViewportController.mjs](apps/__APP_PATH__/view/ViewportController.mjs) follow).
- Add a field to [TaskModel.mjs](apps/__APP_PATH__/model/TaskModel.mjs); the card editor shows writable fields automatically. Show it on cards with another entry in `cardItems` in [BoardContainer.mjs](apps/__APP_PATH__/view/BoardContainer.mjs).

This starter keeps cards in memory in the workspace. Persisting them to a backend or sharing them across users is a next step of your own.
