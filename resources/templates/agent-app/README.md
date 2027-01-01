# __APP_NAME__

A Neural-Link-ready Neo.mjs workspace: a multi-view app (dashboard of live metrics and a
filterable items view) that a coding agent can inspect and mutate while it runs.

## Run it

1. `npm install` (already done when the generator started the server)
2. `npm run server-start` opens the app at `http://127.0.0.1:8080/apps/__APP_PATH__/`
3. Open `AGENT_PROMPTS.md` for five copy-pasteable prompts that drive this app through the Neural
   Link MCP server.

## What is inside

- `apps/__APP_PATH__/view/Viewport.mjs` — the layout: sidebar, toolbar, dashboard and items view.
- `apps/__APP_PATH__/view/ViewportController.mjs` — every interactive handler as a named method.
- `apps/__APP_PATH__/view/ViewportStateProvider.mjs` — `Neo.state.Provider` with reactive metrics,
  selection and filter state.
- `apps/__APP_PATH__/store/ItemsStore.mjs` — `Neo.data.Store` with a `SearchFilter` slot.
- `resources/css/src/apps/__APP_PATH__/Viewport.css` — external stylesheet; run
  `npm run build-themes -- -n -e dev` after editing it.
- `AGENT_PROMPTS.md` — the prompt cookbook for `get_component_tree`, `inspect_state_provider`,
  `modify_state_provider`, `inspect_store`, `get_method_source`, `patch_code`, `call_method` and
  `create_component`.

## Coding-agent layer

The workspace carries `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and project MCP configs that start the
Neural Link from npm. `neo-config.json` sets `useAiClient: "development"`, so the app connects to
the Neural Link in dev only. Add `--memory` to a future `--agent-only --sync` run to also configure
`neo-memory-core`.
