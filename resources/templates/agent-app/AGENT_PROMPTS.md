# Agent prompts for `__APP_NAME__`

This workspace is ready for a coding agent. The app sets `useAiClient: "development"` in its
`neo-config.json`, and the project MCP configs (`.mcp.json`, `.codex/config.toml`,
`.vscode/mcp.json`, `.cursor/mcp.json`) start the Neural Link from npm (`npx -y neo-neural-link`).

Start the app and open it in a browser (`npm run server-start`), connect your agent to the Neural
Link MCP server, then copy any prompt below. Each one names a real class, component `reference` or
state key of this workspace, so it works on the running app immediately.

## 1. Inspect the component tree

```
Use the Neural Link to call get_component_tree with depth 2 and lean true. Then write down the
two views (dashboard-view and items-view) and the items-list reference you found, with the
component ids.
```

The workspace is one `Neo.container.Viewport` with a state provider, a controller and a
`Neo.data.Store` bound to `stores.items`.

## 2. Mutate the state provider live

```
Use find_instances with selector {className: '__APP_NAME__.view.ViewportStateProvider'} to get the provider id, then
call inspect_state_provider on it. Call modify_state_provider with data {filterStatus: 'open',
statusMessage: 'Mutated live via Neural Link'} and report the visibleCount before and after.
```

`filterStatus` and `query` re-apply the store filters; `visibleCount`, `totalCount`, `openCount`
and `doneCount` are populated by the provider's metrics refresh.

## 3. Filter the store and verify the VDOM

```
Use list_stores or find_instances with selector {className: '__APP_NAME__.store.ItemsStore'} to
get the items store id, call inspect_store on it, then use set_instance_properties on that store
with {filters: [{operator: '===', property: 'status', value: 'done'}]} and verify the rendered list
with query_vdom.
```

The list binds to `stores.items`; the state provider's `visibleCount` follows the filtered count.

## 4. Hot-patch a controller method

```
Fetch the live method source with get_method_source for className
'__APP_NAME__.view.ViewportController' and methodName 'onToggleStatusClick'. Enable hot patching
through manage_neo_config ({enableHotPatching: true}), patch the method with patch_code so the
status message reads 'patched live', then call it through call_method.
```

Every handler in `ViewportController` is a named method (`onSearchChange`, `onFilterOpenClick`,
`onAddItemClick`, `onToggleStatusClick`, `onRefreshMetricsClick`, ...) with no inline closures.

## 5. Add a new view

```
Find the views container by reference with query_component ({reference: 'views-container'}), then
use create_component to add a label with ntype 'label' and text 'Added live by the agent'. Switch to
the dashboard with modify_state_provider ({activeView: 'dashboard'}) to confirm it stays outside
the active view.
```

If you need a new component class rather than a live instance, add it under `view/`, import it in
`Viewport.mjs`, and reference it from the `views-container` items.

## Useful references in this workspace

| Reference | What it shows |
| --- | --- |
| `app-brand` | Application title |
| `search-field` | Search input; `change` calls `onSearchChange` |
| `filter-all` / `filter-open` / `filter-done` | Status buttons bound to `filterStatus` |
| `metric-visible` / `metric-total` / `metric-open` / `metric-done` | Live dashboard metrics |
| `items-list` | `Neo.list.Base` bound to `stores.items` |
| `selected-title` / `selected-meta` / `selected-summary` | Live fields of the selected record |
| `status-message` | `statusMessage` from the state provider |
| `theme-switcher` | Theme control of the viewport |
