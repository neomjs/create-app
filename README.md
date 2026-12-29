<p align="center">
  <a href="https://npmcharts.com/compare/neo-app?minimal=true"><img src="https://img.shields.io/npm/dm/neo-app.svg" alt="Downloads"></a>
  <a href="https://www.npmjs.com/package/neo-app"><img src="https://img.shields.io/npm/v/neo-app.svg" alt="Version"></a>
  <a href="https://www.npmjs.com/package/neo-app"><img src="https://img.shields.io/npm/l/neo-app.svg" alt="License"></a>
  <a href="https://join.slack.com/t/neomjs/shared_invite/zt-6c50ueeu-3E1~M4T9xkNnb~M_prEEOA"><img src="https://img.shields.io/badge/Slack-Neo.mjs-brightgreen.svg?logo=slack" alt="Join the Slack channel"></a>
  <a href="https://discord.gg/6p8paPq"><img src="https://img.shields.io/discord/656620537514164249?label=Discord&logo=discord&logoColor=white" alt="Discord Chat"></a>
  <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-green.svg" alt="PRs Welcome"></a>
</p>

# neo.mjs create-app
Create a new <a href="https://github.com/neomjs/neo">neo.mjs</a> app (workspace) using the 1-liner:
> npx neo-app

`npm create neo-app` runs the same generator.<br>
npx neo-app works on macOS, Linux and Windows 10+.<br>
If errors occur for your local environment, please <a href="https://github.com/neomjs/create-app/issues/new">file an issue</a>.<br>

Please ensure you have node & npm installed.

You ***do not*** need to clone this repository or globally install the neo-app npm package.

Please take a couple of minutes to read this <a href="https://github.com/neomjs/create-app/blob/master/README.md">README.md</a> file first.

## Content
1.  <a href="#quick-overview">Quick Overview</a>
2.  <a href="#script-options">Script Options</a>
3.  <a href="#starting-a-local-web-server">Starting a local web-server</a>
4.  <a href="#viewing-your-app-in-development-mode">Viewing your app in development mode</a>
5.  <a href="#viewing-your-app-in-dist-modes">Viewing your app in dist modes</a>
6.  <a href="#workspace-content">Workspace Content</a>
7.  <a href="#packagejson-scripts">package.json Scripts</a>
8.  <a href="#working-on-your-new-neomjs-app">Working on your new neo.mjs App</a>
9.  <a href="#learning-neomjs">Learning neo.mjs</a>
10. <a href="#feedback-and-questions">Feedback and Questions</a>
11. <a href="#alternative-options-to-create-an-app">Alternative options to create an App</a>
12. <a href="#kudos">Kudos</a>

## Quick Overview
### Start a portfolio

Run `npx neo-app@latest --template portfolio` in the parent directory where you want your new `portfolio/` workspace.
The starter opens a local preview and gives you an editable profile, a project list, and a type specimen to remix.
Its README walks you through publishing the site from your own public repository with GitHub Pages.
Use `-w <folder>` and `-n <AppName>` to choose another folder or app name, or `-s false` to skip starting the server.

![The generated portfolio with an editable introduction, type specimen and room for selected work](docs/portfolio-preview.jpg)

### Start a multi-window SharedWorker workspace

Run `npx neo-app@latest --template multi-window` in the parent directory where you want your new `multi-window/` workspace.
The starter defaults `useSharedWorkers: true` and `themes: neo-theme-neo-light,neo-theme-neo-dark`, wiring a single live `Neo.data.Store` and `Neo.state.Provider` in the App SharedWorker across a main workspace window and a detachable inspector panel powered by `Neo.plugin.Popout` and `childapps/detail/`.
Editing an item in either window updates both windows immediately with zero `BroadcastChannel` or `localStorage` glue, closing the secondary window restores the panel back into the primary window without state loss, and popup-blocked browsers stay usable with an inline notice.
Use `-w <folder>` and `-n <AppName>` to choose another folder or app name, or `-s false` to skip starting the server.

### Start a 50,000-row Turbo Grid Workbench

Run `npx neo-app@latest --template grid-workbench` in the parent directory where you want your new `grid-workbench/` workspace.
The starter defaults `themes: neo-theme-neo-light,neo-theme-neo-dark` (following your desktop light/dark theme) and `useSharedWorkers: no`, generating a buffered 50,000-row `Neo.grid.Container` backed by a Turbo-mode `Neo.data.Store` (`autoInitRecords: false`), live search and category/status filters (`reapplyOnRecordChange: true`), inline text and numeric cell editing (`Neo.grid.plugin.CellEditing`), non-hydrating summary totals, `Neo.data.StoreHistory` Undo/Redo controls, and a light/dark theme switcher.
Use `-w <folder>` and `-n <AppName>` to choose another folder or app name, or `-s false` to skip starting the server.

### Start the standard app

> npx neo-app

Running the script will prompt 4 questions:
1. Choose a workspace folder name. This folder will get created inside the terminal / CMD folder you are in.<br>
    You can rename it later on if needed.<br>
    <img width="500px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/workspace.png">
2. Choose an app name (Pascal Case)<br>
    <img width="500px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/appname.png">
3. Choose whether to use SharedWorkers. Only pick yes for apps with several browser windows (multiple main threads).
4. Choose the themes you want to use (asked after the install completes; you can change this later on inside the neo-config.json)<br>
    <img width="500px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/themes.png">

## Script Options
You can pass additional params to the script:<br>
<img src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/scriptOptions.png">

Choose a workspace folder name:
> npx neo-app -w workspace

Choose an app name:
> npx neo-app -n MyApp

Choose the themes:
> npx neo-app -t all

Add the API docs of the engine and your own classes (their data comes from `npm run generate-docs-json`):
> npx neo-app --docs

Write the workspace files without running `npm install`, generating `AGENTS.md` or building the themes (for offline,
air-gapped or CI smoke runs). The generator prints the follow-up commands to finish the setup yourself:
> npx neo-app --skip-install

Print how long each phase (`scaffold`, `npm install`, `agent layer`, `theme build`) and the whole run took:
> npx neo-app --timing

`--verbose` prints the same per-phase timings.

Add a Playwright smoke test scaffold (`playwright.config.mjs`, `test/playwright/smoke.spec.mjs` and an `npm test` script):
> npx neo-app --with-tests

The generated config starts the workspace's own server (`node ./buildScripts/server.mjs --no-open --port <port>`) and
waits on `http://127.0.0.1:<port>/apps/<app>/`. The smoke spec checks that the app renders its root Neo viewport with
zero uncaught `pageerror` or `console.error` events. `npm test` installs the build tools (`@playwright/test` waits in
`neo.buildTools`) on its first run. Install Chromium once before the first run:
> npx playwright install chromium

Scaffold production deployment files for a workspace (`dist/production` is the publish root for every target):
> npx neo-app --deploy github-pages
>
> npx neo-app --deploy cloudflare-pages
>
> npx neo-app --deploy docker-nginx

- `github-pages` writes `.github/workflows/deploy-pages.yml`: installs locked deps, runs `npm run build-all`, uploads `dist/production` and deploys with `actions/deploy-pages`.
- `cloudflare-pages` writes `wrangler.jsonc` (with `assets.directory` at `./dist/production`) and `_headers` serving `.mjs` as `application/javascript` with caching rules for hashed chunks.
- `docker-nginx` writes a multi-stage `Dockerfile` (Node build stage running `npm ci && npm run build-all`, then `nginx:alpine` serving `dist/production`) and `nginx.conf` with gzip, `.mjs` MIME mapping and SPA fallback.

Pass `-w <dir>` to add deploy files to an existing workspace (the generator writes only the missing deploy files and exits). Existing deploy files are kept, never overwritten.

For a script or coding agent without an interactive terminal, supply all four answers.
Use `-s false` to skip starting the server after the build.

```sh
npx neo-app -w workspace -n MyApp -t all -u no -s false
```

If an answer is missing, the generator lists the required options before creating the workspace.
Registered starter templates (`--template portfolio`, `--template multi-window`, `--template grid-workbench`) supply their own defaults.

List the registered starter templates and their default flags:
> npx neo-app --list-templates

Add `--json` for machine-readable output.

### Upgrading an existing workspace
Upgrade an existing Neo.mjs workspace (`-w <dir>`, defaults to `.`) to the current `neo.mjs` release, managed `devDependencies`, `neo.buildTools`, npm `overrides`, known generated npm scripts, companion `buildScripts/` helpers (`server.mjs`, `addBuildTools.mjs`), and `src/MicroLoader.mjs` while keeping all custom scripts, dependencies, overrides, `apps/**`, and opt-out coding-agent settings intact:
> npx neo-app --upgrade -w workspace

Preview the exact `before → after` plan without modifying any files or running `npm install`:
> npx neo-app --upgrade --dry-run -w workspace

Upgrades never move backwards or overwrite custom sources: ranges newer than this release stay with `kept, newer than ours`, and custom specifiers (`file:`, `github:`, `>=`, exact pins) stay with `kept, your own source`. Only npm scripts and `src/MicroLoader.mjs` copies that match a historical generated release letter-for-letter are updated; locally edited scripts and loaders are preserved untouched. Add `--skip-install` to apply file updates without running `npm install` or rebuilding dev themes.

### Coding agents
Every new workspace is ready for a coding agent:
- `AGENTS.md` explains how the engine works and where its source, guides and examples live in the workspace. `CLAUDE.md` and `GEMINI.md` import it for harnesses that read those file names.
- the `neo-app-authoring` and `neural-link` skills are linked into `.agents/skills/` and `.claude/skills/` by the workspace's own `npm install`;
- each app's `neo-config.json` sets `useAiClient: "development"`, so the app connects to the Neural Link while you build it;
- project MCP configs start the Neural Link MCP server from npm (`npx -y neo-neural-link`). Your client asks once before it trusts a project's servers.

Supported harness configs:
- Claude Code: `CLAUDE.md`, `.mcp.json`
- Codex: `.codex/config.toml`
- Gemini CLI / Antigravity: `GEMINI.md`
- VS Code Copilot: `.vscode/mcp.json`
- Cursor: `.cursor/mcp.json`

Leave all of that out:
> npx neo-app --no-agent

Add it to a workspace you already have (it changes nothing else, and keeps an existing `AGENTS.md`, `CLAUDE.md`, or `GEMINI.md`):
> npx neo-app --agent-only -w workspace

Refresh an existing workspace's coding-agent layer — upgrades a stale `neo-agent-skills` range (leaving newer, `>=`, or custom specifiers untouched), ensures `scripts.prepare` materializes the app skills, runs `npm install` to update skills and skill links, and adds missing MCP server entries while preserving custom servers and your edited `AGENTS.md` (unparseable configs such as JSON with comments are skipped with a warning):
> npx neo-app --agent-only --sync -w workspace

To also regenerate an existing `AGENTS.md` (prints a warning before overwriting):
> npx neo-app --agent-only --sync --force-agents-md -w workspace

Opt into standalone cross-harness persistent memory (`neo-memory-core`):
> npx neo-app --memory

## Starting a local web-server
By default, npx neo-app starts the engine's file server right after the build, and a new browser tab opens on your app.

In case you do not want to start the server automatically, you can use the -s option:
> npx neo-app -s false

You can use a different web-server of your choice (e.g. webstorm) or you can start the default one manually later:
> cd workspace
>
> npm run server-start

## Viewing your app in development mode
The dev mode works in all major browsers (Chromium, Firefox & Safari).

The tab the server opens shows your new app at:
> http://localhost:8080/apps/myapp/

The server takes the next free port when 8080 is in use; the terminal prints the address.

<img width="1100px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/serverMyApp.png">

The beauty inside this screen is:
1.  You can see 4 threads inside the bottom left edge of the console
2.  Your app as well as most parts of neo.mjs run within the App thread
3.  You get the real JS modules directly into your browser
    1.  No need to transpile JS code in this mode
    2.  No need for source-maps

## Viewing your app in dist modes
The first run installs and builds what dev mode needs: the engine, the icon font, a dozen packages and the development
themes. The dist modes exist after you build them. The first build adds the build tools (webpack, terser and the rest)
to your `package.json` and installs them:
```bash
npm run build-all
```

dist/development is using webpack based builds (source-maps, not minified)
> http://localhost:8080/dist/development/apps/myapp/

<img width="700px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/Safari.png">

dist/production is using webpack based builds (no source-maps, minified)
> http://localhost:8080/dist/production/apps/myapp/

<img width="700px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/Firefox.png">

## Workspace Content
Using the script will create the following content:<br>
<img width="800px" src="https://raw.githubusercontent.com/neomjs/pages/master/resources_pub/images/createApp/workspaceContent.png">

1.  .gitignore has a basic setup excluding IDE related files and the dist folder
2.  apps contains the source files of your new app. You can create multiple apps as needed.
3.  buildScripts contains meta-infos (in theory this could get stored inside the neo.mjs node_module, but then every
framework version update would require to re-create it)
4.  dist holds the development themes after the first run; `npm run build-all` adds the development, production and esm
builds of your app
5.  docs exists only with `--docs`: a page, a config and a two-line `app.mjs`, which opens the docs app of the installed
engine. An engine update brings new docs along. The app shows the engine's classes and yours once
`npm run generate-docs-json` has run
6.  node_modules => what dev mode and the file server need; the build tools arrive with your first build
7.  package.json => defines scripts and dependencies. `neo.buildTools` lists the build tools. Your first build installs
them and adds them to `devDependencies`; the list stays as the recipe, so a build that was interrupted finishes the
install the next time.

## package.json Scripts

You need to enter the workspace folder inside your terminal / CMD.
> cd workspace

You can run each script via
> npm run \<script-name\>

### Main Scripts
*   `server-start`: Starts the engine's file server and opens your app; `npm run server-start -- --no-open` starts it without a browser, and `-- --port <n>` or `PORT=<n>` picks the port
*   `test`: exists only with `--with-tests`: installs the build tools on its first run, then runs the Playwright smoke spec in Chromium against the workspace's own server
*   `build-all`: adds the build tools on its first run, then npm install & builds literally everything.
*   `add-build-tools`: installs the packages the build scripts import. Every script that needs one runs it first, so you rarely call it yourself.
*   `build-all-questions`: same as build all, but you can choose what to build using the inquirer interface.
*   `build-themes`: builds the themes for dev and / or prod and lets you choose if want to use CSS variables.
*   `build-threads`: builds main, data & vdom (or any combinations) for dev and / or prod.
*   `create-app`: add an additional app to your project. You can also run `npx neo-app` again in an existing workspace with a new app name — it adds the new app while keeping `package.json`, `buildScripts/server.mjs` (which continues opening the first app), and other existing workspace files intact, and refuses to overwrite an app that already has `neo-config.json`.
*   `create-theme` copies an existing theme into `resources/css` under a new name. Run `npm run create-theme -- -n theme-acme -b theme-neo --noquestions` to copy the paired Neo theme. Add `neo-theme-acme-light` and `neo-theme-acme-dark` to the app’s `neo-config.json` to use both schemes. The first run installs the build tools.
*   `generate-docs-json`: writes the data the docs app of a `--docs` workspace reads. Run it once before that app shows anything, and again after an engine update or when you change your app code (e.g. adding new files).
*   `bundle-browser-deps`: builds the browser bundles the engine loads from `node_modules/neo.mjs/dist/`. The npm package ships none of them. `npm install` builds the two the engine imports at startup (`parse5`, `marked`); run this script for the ones loaded on demand (Mermaid, Monaco, highlight.js).

### Copying the engine's examples
`npm run copy-examples` copies the installed engine's `examples/` into your workspace, together with the datasets and
images they read (`resources/examples/`). The file server serves each one, e.g.
`http://localhost:8080/examples/tableFiltering/`, and after `npm run build-all` also below `dist/development/` and
`dist/production/`.

The ESM build compiles only the folders your `package.json` declares. To build a copied example as ES modules, add its
folder and the shared resources to `neo.esmSourceRoots` (beside `neo.buildTools`), run `npm run build-dist-esm`, and
open `dist/esm/examples/tableFiltering/`:
```json
"neo": {
    "esmSourceRoots": ["examples/tableFiltering", "resources/examples"]
}
```

## Working on your new neo.mjs App
It is recommended to use the development mode (non dist version) for developing your App(s).
This way you can just reload the App page whenever you change the code base.
No need for source-maps and a very smooth debugging experience.

You ideally want to start with changing the `apps/<app>/view/Viewport.mjs` file.

Once you get to a point where you want to test your changes inside the dist versions, take a look at:
<a href="#packagejson-scripts">package.json Scripts</a>.

## Learning neo.mjs
Take a look into the new <a href="https://neomjs.com/learn">Learning Section</a>

## Feedback and Questions
Feel free to use one of these options (or both):<br>
<a href="https://join.slack.com/t/neomjs/shared_invite/zt-6c50ueeu-3E1~M4T9xkNnb~M_prEEOA">Slack Channel Invite Link</a><br>
<a href="https://discord.gg/6p8paPq">Discord Chat Invite Link</a>

## Alternative options to create an App
1. Use <a href="https://github.com/neomjs/create-app">npx neo-app</a> (if it fails, please open <a href="https://github.com/neomjs/create-app/issues/new">a new issue</a>)
2. In case you want to get the <a href="https://github.com/neomjs/neo">neomjs/neo</a> repository running locally, please take a look at
   the <a href="https://github.com/neomjs/neo/blob/dev/.github/GETTING_STARTED.md">neo.mjs Getting Started Guide</a>.

## Kudos
The npx neo-app script is deeply inspired by <a href="https://github.com/facebook/create-react-app">Create React App</a>.

<br><br>
Copyright (c) 2019 - today, Tobias Uhlig
