# __APP_NAME__ — 50,000-Row Turbo Grid Workbench

A Neo.mjs data-grid starter running 50,000 deterministic rows in Turbo Mode (`autoInitRecords: false`) inside the App
Worker with live search and category/status filtering, inline cell editing, reactive summary totals, `Neo.data.StoreHistory`
Undo/Redo, and automatic light/dark theme support.

## Run locally

```sh
cd __WORKSPACE__
npm run server-start
```

Open the printed address (typically `http://localhost:8080/apps/__APP_PATH__/`).

To build and verify `dist/development`, `dist/production`, and `dist/esm`:

```sh
cd __WORKSPACE__
npm run build-all
```

## What to try first

1. **Scroll 50,000 rows**: Scroll rapidly from row 1 to row 50,000 — only the visible row pool renders in the DOM while
   untouched rows stay as lightweight plain objects (`autoInitRecords: false`).
2. **Filter & search live**: Type in the search box (matches `Order ID`, `Account`, `Item`, `Category`, and `Status`),
   narrow by **Category**, or pick **Review** under **Status** to isolate rows exceeding 50 units. When no rows match,
   an empty-state message offers a quick **Clear filters** reset.
3. **Edit inline while filtered**: Double-click a **Quantity**, **Unit Price**, **Account**, or **Item** cell to edit
   in place, then press `Enter` (or click another cell) to save or `Escape` to cancel. Reducing a `Review` row's
   quantity to `1–50` recalculates `Line Total`, flips `Status` to `Approved`, updates the summary cards, and removes
   the row from the `Review` queue automatically (`reapplyOnRecordChange: true`).
4. **Undo & Redo**: Click **Undo** to revert the edit, restore the row back into the filtered queue, and revert the
   summary totals — then click **Redo** to reapply.
5. **Switch themes**: The workbench follows your desktop light/dark theme (`neo-theme-neo-light` / `neo-theme-neo-dark`)
   at startup, and you can switch anytime with **Dark theme** / **Light theme** in the header bar.

## Key files

- `apps/__APP_PATH__/model/MainModel.mjs` — Record schema with pure calculated `lineTotal` and `status` fields.
- `apps/__APP_PATH__/store/MainStore.mjs` — 50,000-row Turbo-mode `Neo.data.Store` with `Neo.data.StoreHistory`, live
  `reapplyOnRecordChange` filters, and non-hydrating `getSummary()`.
- `apps/__APP_PATH__/view/GridContainer.mjs` — Buffered `Neo.grid.Container` wired with `Neo.grid.plugin.CellEditing`
  and `NumberField` / `TextField` editors (`stepSize: 0.01` for unit prices, unbounded quantities).
- `apps/__APP_PATH__/view/Viewport.mjs` — Header, KPI summary cards, filter/history toolbar, empty-filter state, and
  Grid layout bound via `Neo.state.Provider`.
- `apps/__APP_PATH__/view/ViewportController.mjs` — Unified `onFilterChange` filter handler, Undo/Redo wiring, history
  flag observers, and theme toggle logic.
- `resources/css/src/apps/__APP_PATH__/Viewport.css` — Light/dark theme tokens and layout styling.
