#!/usr/bin/env node
/**
 * @summary Contract checks for `--template multi-window`: registry defaults, CLI scaffolding with
 * `useSharedWorkers: true`, modern `neo-theme-neo-light` / `neo-theme-neo-dark` pairing across main & child apps,
 * `StateProvider`-driven reactivity (`DetachablePanel` + `ViewportController`), CSS scroll/textarea/selection
 * invariants, `-s false` next-step output, README `cd <workspace>`, custom app-name interpolation, and non-empty
 * workspace protection.
 */

import assert          from 'node:assert/strict';
import {spawnSync}     from 'node:child_process';
import fs              from 'node:fs';
import os              from 'node:os';
import path            from 'node:path';
import {fileURLToPath} from 'node:url';
import {applyTemplateDefaults,
        getTemplate,
        TEMPLATES}     from '../tasks/templates/registry.mjs';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-template-multi-window-')),
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    read      = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8'),
    readJson  = (...parts) => JSON.parse(read(...parts)),
    exists    = (...parts) => fs.existsSync(path.join(root, ...parts)),
    walkFiles = dir => {
        const out = [];

        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            if (entry.name === 'node_modules') {
                continue
            }

            const full = path.join(dir, entry.name);

            if (entry.isDirectory()) {
                out.push(...walkFiles(full))
            } else {
                out.push(full)
            }
        }

        return out
    },
    createNpmStubBin = name => {
        const dir = path.join(root, name);

        if (process.platform === 'win32') {
            write(path.join(dir, 'npm.cmd'), '@exit /b 0\r\n')
        } else {
            write(path.join(dir, 'npm'), '#!/bin/sh\nexit 0\n');
            fs.chmodSync(path.join(dir, 'npm'), 0o755)
        }

        return dir
    },
    stubEngine = workspace => {
        const engine = path.join(root, workspace, 'node_modules/neo.mjs');

        write(path.join(engine, 'buildScripts/build/themes.mjs'), [
            "import fs from 'node:fs';",
            "fs.mkdirSync('resources', {recursive: true});",
            "fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {",
            "    'neo-theme-dark'     : ['theme-classic'],",
            "    'neo-theme-light'    : ['theme-classic'],",
            "    'neo-theme-neo-dark' : ['theme-neo'],",
            "    'neo-theme-neo-light': ['theme-neo']",
            "}}));"
        ].join('\n'));
        write(path.join(engine, 'src/DefaultConfig.mjs'),
            "export default {themes: ['neo-theme-light', 'neo-theme-dark', 'neo-theme-neo-light', 'neo-theme-neo-dark']};\n");
        write(path.join(engine, 'buildScripts/util/fileServer.mjs'), 'export function run() {}\n')
    };

try {
    // ── Registry descriptor and default-flag merging ─────────────────────────────────────────────
    {
        assert.ok(Object.isFrozen(TEMPLATES['multi-window']), 'multi-window descriptor is frozen');
        assert.ok(Object.isFrozen(TEMPLATES['multi-window'].defaults), 'multi-window defaults are frozen');

        const template = getTemplate('multi-window');

        assert.equal(template.name, 'multi-window');
        assert.equal(typeof template.summary, 'string');
        assert.equal(typeof template.generate, 'function');
        assert.deepEqual(template.defaults, {
            workspace       : 'multi-window',
            appName         : 'MultiWindow',
            useSharedWorkers: 'yes',
            themes          : 'neo-theme-neo-light,neo-theme-neo-dark'
        });

        const merged = applyTemplateDefaults('multi-window', {appName: 'ControlDesk'});

        assert.equal(merged.appName, 'ControlDesk', 'explicit appName is preserved');
        assert.equal(merged.workspace, 'multi-window');
        assert.equal(merged.useSharedWorkers, 'yes');
        assert.equal(merged.themes, 'neo-theme-neo-light,neo-theme-neo-dark');

        const listed = spawnSync(process.execPath, [generator, '--list-templates', '--json'], {
            cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 5000
        });

        assert.equal(listed.status, 0, listed.stderr);
        const entry = JSON.parse(listed.stdout).find(item => item.name === 'multi-window');
        assert.ok(entry, '--list-templates --json includes multi-window');
        assert.equal(entry.defaults.useSharedWorkers, 'yes');
        assert.equal(entry.defaults.themes, 'neo-theme-neo-light,neo-theme-neo-dark')
    }

    // ── CLI scaffold (--skip-install): SharedWorker config, StateProvider bindings, CSS, and idioms ─
    {
        const workspace = 'mw-default';
        const result    = spawnSync(process.execPath, [
            generator, '--template', 'multi-window', '-w', workspace, '-s', 'false', '--skip-install', '--no-agent'
        ], {cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10000});

        assert.equal(result.status, 0, result.stderr);

        const expectedFiles = [
            'index.html',
            'README.md',
            'buildScripts/myApps.json',
            'apps/multiwindow/app.mjs',
            'apps/multiwindow/index.html',
            'apps/multiwindow/neo-config.json',
            'apps/multiwindow/store/SharedStore.mjs',
            'apps/multiwindow/view/ItemList.mjs',
            'apps/multiwindow/view/DetachablePanel.mjs',
            'apps/multiwindow/view/Viewport.mjs',
            'apps/multiwindow/view/ViewportController.mjs',
            'apps/multiwindow/childapps/detail/app.mjs',
            'apps/multiwindow/childapps/detail/index.html',
            'apps/multiwindow/childapps/detail/neo-config.json',
            'apps/multiwindow/childapps/detail/view/Viewport.mjs',
            'resources/css/src/apps/multiwindow/Viewport.css',
            'resources/css/src/apps/multiwindow/DetachablePanel.css'
        ];

        for (const file of expectedFiles) {
            assert.ok(exists(workspace, file), `generated workspace includes ${file}`)
        }

        const primaryConfig = readJson(workspace, 'apps/multiwindow/neo-config.json');
        const childConfig   = readJson(workspace, 'apps/multiwindow/childapps/detail/neo-config.json');
        const myApps        = readJson(workspace, 'buildScripts/myApps.json');

        assert.equal(primaryConfig.useSharedWorkers, true, 'primary neo-config.json enables SharedWorkers');
        assert.deepEqual(primaryConfig.themes, ['neo-theme-neo-light', 'neo-theme-neo-dark'],
            'primary neo-config.json pairs modern neo-light and neo-dark themes');
        assert.equal(primaryConfig.appPath, '../../apps/multiwindow/app.mjs');
        assert.equal(primaryConfig.basePath, '../../');
        assert.equal(primaryConfig.workerBasePath, '../../node_modules/neo.mjs/src/worker/');

        assert.equal(childConfig.useSharedWorkers, true, 'childapp neo-config.json enables SharedWorkers');
        assert.equal(childConfig.themeCatalog, true, 'childapp neo-config.json enables themeCatalog for theme mirroring');
        assert.deepEqual(childConfig.themes, ['neo-theme-neo-light', 'neo-theme-neo-dark'],
            'childapp neo-config.json pairs modern neo-light and neo-dark themes');
        assert.equal(childConfig.appPath, '../../apps/multiwindow/childapps/detail/app.mjs');
        assert.equal(childConfig.basePath, '../../../../');
        assert.equal(childConfig.mainPath, '../node_modules/neo.mjs/src/Main.mjs');
        assert.equal(childConfig.workerBasePath, '../../../../node_modules/neo.mjs/src/worker/');

        // Both primary and child pages must resolve to the exact same SharedWorker URL root
        const primaryWorkerUrl = new URL(primaryConfig.workerBasePath + 'App.mjs', 'http://localhost:8080/apps/multiwindow/index.html').href;
        const childWorkerUrl   = new URL(childConfig.workerBasePath   + 'App.mjs', 'http://localhost:8080/apps/multiwindow/childapps/detail/index.html').href;

        assert.equal(primaryWorkerUrl, childWorkerUrl, 'primary and childapp resolve to the exact same SharedWorker URL');
        assert.ok(myApps.apps.includes('MultiWindow'), 'myApps.json includes MultiWindow');

        // Every generated ES module must pass `node --check` and Neo authoring constraints
        const appModules = [
            'apps/multiwindow/app.mjs',
            'apps/multiwindow/store/SharedStore.mjs',
            'apps/multiwindow/view/ItemList.mjs',
            'apps/multiwindow/view/DetachablePanel.mjs',
            'apps/multiwindow/view/Viewport.mjs',
            'apps/multiwindow/view/ViewportController.mjs',
            'apps/multiwindow/childapps/detail/app.mjs',
            'apps/multiwindow/childapps/detail/view/Viewport.mjs'
        ];

        for (const rel of appModules) {
            const full  = path.join(root, workspace, rel);
            const check = spawnSync(process.execPath, ['--check', full], {encoding: 'utf8'});

            assert.equal(check.status, 0, `${rel} parses cleanly: ${check.stderr}`);

            const source = fs.readFileSync(full, 'utf8');

            assert.doesNotMatch(source, /BroadcastChannel|localStorage/, `${rel} uses zero BroadcastChannel or localStorage glue`);
            assert.doesNotMatch(source, /\bstyle\s*:\s*\{/, `${rel} keeps styles in external CSS (no inline style objects)`);
            assert.doesNotMatch(source, /^\s*#[a-zA-Z_]\w*\s*\(/m, `${rel} uses no #private methods`);
            assert.doesNotMatch(source, /\b(?:const|let|var)\s+[A-Z][A-Z0-9_]{2,}\b/, `${rel} avoids SCREAMING_SNAKE_CASE identifiers`);
        }

        const classModules = appModules.filter(rel => !rel.endsWith('/app.mjs'));

        for (const rel of classModules) {
            const source = read(workspace, rel);

            assert.match(source, /@summary\s+/, `${rel} includes @summary JSDoc`);
            assert.match(source, /@protected/, `${rel} marks className @protected`);
            assert.match(source, /export default Neo\.setupClass\(/, `${rel} registers with Neo.setupClass`)
        }

        const viewport    = read(workspace, 'apps/multiwindow/view/Viewport.mjs');
        const controller  = read(workspace, 'apps/multiwindow/view/ViewportController.mjs');
        const panel       = read(workspace, 'apps/multiwindow/view/DetachablePanel.mjs');
        const viewportCss = read(workspace, 'resources/css/src/apps/multiwindow/Viewport.css');
        const panelCss    = read(workspace, 'resources/css/src/apps/multiwindow/DetachablePanel.css');
        const readme      = read(workspace, 'README.md');

        assert.match(viewport, /src\/plugin\/Popout\.mjs/, 'Viewport reuses Neo.plugin.Popout');
        assert.match(viewport, /url\s*:\s*'\.\/childapps\/detail\/index\.html'/, 'Popout targets ./childapps/detail/index.html');
        assert.match(viewport, /popin\s*:\s*'onPanelPopin'/, 'Viewport binds popin event');
        assert.match(viewport, /popout\s*:\s*'onPanelPopout'/, 'Viewport binds popout event');
        assert.match(viewport, /selected\s*:\s*null/, 'Viewport keeps selected record in StateProvider data');
        assert.match(viewport, /data\.stores\.workspaceItems\.count/, 'Viewport binds header task count reactively to store.count');

        // RA-1: StateProvider bindings replace manual syncing in controller and panel
        assert.doesNotMatch(controller, /syncFromStore|syncPrimaryQuickEdit|syncStoreSummary|syncDetachedPresentation|recordChange/,
            'ViewportController contains zero manual sync methods or store listeners');
        assert.doesNotMatch(panel, /syncFromStore|syncDetachedPresentation|recordChange|onTitleUserChange|onNotesUserChange/,
            'DetachablePanel delegates all syncing to StateProvider bindings');
        assert.match(panel, /value\s*:\s*'selected\.title'/, 'DetachablePanel binds fields directly to selected record paths');
        assert.match(panel, /In its own window.*In the main window/, 'DetachablePanel binds mode badge to isDetached');
        assert.match(panel, /hidden\s*:\s*data\s*=>\s*!data\.isDetached/, 'DetachablePanel binds Re-attach button hidden to isDetached');
        assert.match(controller, /onFieldChange\(\{component,\s*value\}\)/, 'ViewportController exposes one write-back onFieldChange handler');
        assert.ok(panel.trim().split('\n').length <= 150, 'DetachablePanel stays concise (~130 LOC)');
        assert.ok(controller.trim().split('\n').length <= 165, 'ViewportController stays concise (~150 LOC)');

        // Truthful detached state: flips ONLY in onPanelPopout / onPanelPopin, never on open()/close() alone
        const sliceMethod = (source, signature, nextSignature) => {
            const start = source.indexOf(`\n    ${signature}`);
            const end   = source.indexOf(`\n    ${nextSignature}`, start + 1);

            assert.ok(start > -1 && end > start, `located method ${signature}`);
            return source.slice(start, end)
        };
        const toggleBody   = sliceMethod(controller, 'async onToggleDetachClick()', 'selectTask(');
        const reattachBody = sliceMethod(controller, 'async onReattachClick()', 'async onToggleDetachClick()');
        const popoutBody   = sliceMethod(controller, 'onPanelPopout(', 'async onReattachClick()');
        const popinBody    = sliceMethod(controller, 'onPanelPopin()', 'onPanelPopout(');

        assert.doesNotMatch(toggleBody, /isDetached\s*:\s*true/, 'onToggleDetachClick does not announce detached before popout');
        assert.match(toggleBody, /Popup blocked/, 'onToggleDetachClick handles popup-blocked fallback inline');
        assert.doesNotMatch(reattachBody, /isDetached\s*:\s*false/, 'onReattachClick waits for popin before clearing detached');
        assert.match(popoutBody, /isDetached\s*:\s*true/, 'onPanelPopout sets isDetached on real transfer');
        assert.match(popinBody, /isDetached\s*:\s*false/, 'onPanelPopin clears isDetached on real return');

        // RA-2 & RA-3 CSS contracts: real scrolling, 4-row Notes textarea, selected row highlight
        assert.match(viewportCss, /\.mw-viewport\s*\{[^}]*display:\s*block;[^}]*overflow:\s*auto;/s,
            'Viewport.css uses block scrolling so flex children cannot shrink out of reach');
        assert.match(viewportCss, /:is\(\.neo-selected,\s*\[aria-selected="true"\]\)/,
            'Viewport.css highlights the selected list row');
        assert.match(panelCss, /\.neo-textarea\.label-top\s+textarea\.neo-textfield-input/,
            'DetachablePanel.css gives the 4-row Notes textarea explicit readable height');
        assert.match(panelCss, /\.mw-panel\s*>\s*\*/,
            'DetachablePanel.css prevents flex shrinking in narrow/short detached windows');

        // RA-4: Generated README includes cd <workspace> before npm commands
        assert.match(readme, new RegExp(`cd ${workspace}\\n\\s*npm run server-start`),
            'README instructs cd <workspace> before npm run server-start');
        assert.match(readme, new RegExp(`cd ${workspace}\\n\\s*npm run build-all`),
            'README instructs cd <workspace> before npm run build-all');

        // Zero leftover template placeholders anywhere in the scaffolded workspace
        for (const file of walkFiles(path.join(root, workspace))) {
            const content = fs.readFileSync(file, 'utf8');

            assert.ok(!content.includes('__APP_NAME__'), `${path.relative(root, file)} has no leftover __APP_NAME__`);
            assert.ok(!content.includes('__APP_PATH__'), `${path.relative(root, file)} has no leftover __APP_PATH__`);
            assert.ok(!content.includes('__WORKSPACE__'), `${path.relative(root, file)} has no leftover __WORKSPACE__`)
        }
    }

    // ── Custom app name, modern theme-map resolution, -s false next steps, and non-empty guard ───
    {
        const workspace = 'mw-custom';
        const binDir    = createNpmStubBin('stub-bin');

        stubEngine(workspace);

        const result = spawnSync(process.execPath, [
            generator, '--template', 'multi-window', '-w', workspace, '-n', 'ControlDesk', '-s', 'false', '--no-agent'
        ], {
            cwd     : root,
            encoding: 'utf8',
            env     : {...process.env, PATH: binDir + path.delimiter + process.env.PATH},
            stdio   : 'pipe',
            timeout : 10000
        });

        assert.equal(result.status, 0, result.stderr);

        // RA-4: -s false CLI output tells the user how to enter the workspace and start the server
        assert.match(result.stdout, new RegExp(`cd ${workspace}`), '-s false output prints cd <workspace>');
        assert.match(result.stdout, /npm run server-start/, '-s false output prints npm run server-start');

        const primaryConfig = readJson(workspace, 'apps/controldesk/neo-config.json');
        const childConfig   = readJson(workspace, 'apps/controldesk/childapps/detail/neo-config.json');
        const childApp      = read(workspace, 'apps/controldesk/childapps/detail/app.mjs');

        assert.equal(primaryConfig.useSharedWorkers, true, 'custom app enables SharedWorkers');
        assert.deepEqual(primaryConfig.themes,
            ['neo-theme-neo-light', 'neo-theme-neo-dark'],
            'default multi-window themes expand to the modern Neo light/dark pair');
        assert.equal(childConfig.appPath, '../../apps/controldesk/childapps/detail/app.mjs');
        assert.match(childApp, /name\s*:\s*'ControlDeskDetail'/);
        assert.ok(exists(workspace, 'resources/css/src/apps/controldesk/Viewport.css'));
        assert.ok(exists(workspace, 'resources/css/src/apps/controldesk/DetachablePanel.css'));
        assert.ok(exists(workspace, 'resources/css/theme-neo/apps/controldesk'), 'mapped theme-neo folder created for custom app');
        assert.match(read(workspace, 'index.html'), /href="\.\/apps\/controldesk\/"/);
        assert.match(read(workspace, 'README.md'), /cd mw-custom/, 'README interpolates custom workspace folder');

        // Re-running into a non-empty workspace refuses to overwrite user files
        const readmePath = path.join(root, workspace, 'README.md');
        fs.writeFileSync(readmePath, 'Custom workspace README');

        const repeat = spawnSync(process.execPath, [
            generator, '--template', 'multi-window', '-w', workspace, '-n', 'ControlDesk', '-s', 'false', '--skip-install', '--no-agent'
        ], {cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10000});

        assert.notEqual(repeat.status, 0, 'repeated multi-window scaffold into non-empty folder exits non-zero');
        assert.equal(fs.readFileSync(readmePath, 'utf8'), 'Custom workspace README', 'existing README stays untouched')
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true})
}

console.log('template-multi-window: contract arms green.');
