#!/usr/bin/env node
/**
 * @summary Contract checks for `--template grid-workbench`: registry defaults, CLI scaffolding,
 * `neo-config.json` / `myApps.json` parity, JS syntax validation across every generated module,
 * decimal currency editing (`stepSize: 0.01`, `Float` model fields, unbounded quantity),
 * unified `onFilterChange` controller, empty-search state, desktop light/dark theme pairing,
 * `-s false` next-step output, and `__WORKSPACE__` README interpolation.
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
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-template-grid-workbench-')),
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
        assert.ok(Object.isFrozen(TEMPLATES['grid-workbench']), 'grid-workbench descriptor is frozen');
        assert.ok(Object.isFrozen(TEMPLATES['grid-workbench'].defaults), 'grid-workbench defaults are frozen');

        const template = getTemplate('grid-workbench');

        assert.equal(template.name, 'grid-workbench');
        assert.equal(typeof template.summary, 'string');
        assert.equal(typeof template.generate, 'function');
        assert.deepEqual(template.defaults, {
            workspace       : 'grid-workbench',
            appName         : 'GridWorkbench',
            useSharedWorkers: 'no',
            themes          : 'neo-theme-neo-light,neo-theme-neo-dark'
        });

        const merged = applyTemplateDefaults('grid-workbench', {appName: 'OrderDesk'});

        assert.equal(merged.appName, 'OrderDesk', 'explicit appName is preserved');
        assert.equal(merged.workspace, 'grid-workbench');
        assert.equal(merged.useSharedWorkers, 'no');
        assert.equal(merged.themes, 'neo-theme-neo-light,neo-theme-neo-dark');

        const listed = spawnSync(process.execPath, [generator, '--list-templates', '--json'], {
            cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 5000
        });

        assert.equal(listed.status, 0, listed.stderr);
        const entry = JSON.parse(listed.stdout).find(item => item.name === 'grid-workbench');
        assert.ok(entry, '--list-templates --json includes grid-workbench');
        assert.equal(entry.defaults.appName, 'GridWorkbench');
        assert.equal(entry.defaults.useSharedWorkers, 'no');
        assert.equal(entry.defaults.themes, 'neo-theme-neo-light,neo-theme-neo-dark')
    }

    // ── CLI scaffold (--skip-install): file layout, config parity, syntax, and Neo v14.3 idioms ──
    {
        const workspace = 'gw-default';
        const result    = spawnSync(process.execPath, [
            generator, '--template', 'grid-workbench', '-w', workspace, '-s', 'false', '--skip-install', '--no-agent'
        ], {cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10000});

        assert.equal(result.status, 0, result.stderr);

        const expectedFiles = [
            'apps/gridworkbench/app.mjs',
            'apps/gridworkbench/index.html',
            'apps/gridworkbench/neo-config.json',
            'apps/gridworkbench/model/MainModel.mjs',
            'apps/gridworkbench/store/MainStore.mjs',
            'apps/gridworkbench/view/GridContainer.mjs',
            'apps/gridworkbench/view/Viewport.mjs',
            'apps/gridworkbench/view/ViewportController.mjs',
            'resources/css/src/apps/gridworkbench/Viewport.css',
            'buildScripts/myApps.json',
            'index.html',
            'README.md'
        ];

        for (const rel of expectedFiles) {
            assert.ok(exists(workspace, rel), `generated ${rel}`)
        }

        const neoConfig  = readJson(workspace, 'apps/gridworkbench/neo-config.json');
        const myAppsJson = readJson(workspace, 'buildScripts/myApps.json');

        assert.equal(neoConfig.appPath, '../../apps/gridworkbench/app.mjs');
        assert.equal(neoConfig.useSharedWorkers, undefined, 'default useSharedWorkers: no omits useSharedWorkers');
        assert.deepEqual(neoConfig.themes, ['neo-theme-neo-light', 'neo-theme-neo-dark'],
            'default themes pairs neo-theme-neo-light and neo-theme-neo-dark');
        assert.ok(myAppsJson.apps.includes('GridWorkbench'), 'myApps.json registers GridWorkbench');

        // Every generated .mjs file parses cleanly with Node's syntax checker
        const mjsFiles = [
            'apps/gridworkbench/app.mjs',
            'apps/gridworkbench/model/MainModel.mjs',
            'apps/gridworkbench/store/MainStore.mjs',
            'apps/gridworkbench/view/GridContainer.mjs',
            'apps/gridworkbench/view/Viewport.mjs',
            'apps/gridworkbench/view/ViewportController.mjs'
        ];

        for (const rel of mjsFiles) {
            const check = spawnSync(process.execPath, ['--check', path.join(root, workspace, rel)], {
                encoding: 'utf8', stdio: 'pipe', timeout: 5000
            });
            assert.equal(check.status, 0, `syntax check failed for ${rel}: ${check.stderr}`);

            const content = read(workspace, rel);
            assert.doesNotMatch(content, /\bstyle\s*:\s*\{/, `${rel} keeps styles in external CSS`);
            assert.doesNotMatch(content, /^\s*#[A-Za-z0-9_]+\s*\(/m, `${rel} avoids #private methods`)
        }

        const model      = read(workspace, 'apps/gridworkbench/model/MainModel.mjs');
        const store      = read(workspace, 'apps/gridworkbench/store/MainStore.mjs');
        const grid       = read(workspace, 'apps/gridworkbench/view/GridContainer.mjs');
        const viewport   = read(workspace, 'apps/gridworkbench/view/Viewport.mjs');
        const controller = read(workspace, 'apps/gridworkbench/view/ViewportController.mjs');
        const css        = read(workspace, 'resources/css/src/apps/gridworkbench/Viewport.css');
        const readme     = read(workspace, 'README.md');

        assert.match(model, /className\s*:\s*'GridWorkbench\.model\.MainModel'/);
        assert.match(model, /name\s*:\s*'lineTotal',\s*type\s*:\s*'Float'/);
        assert.match(model, /name\s*:\s*'unitPrice',\s*type\s*:\s*'Float'/);
        assert.match(model, /name\s*:\s*'status'/);

        assert.match(store, /import StoreHistory from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/data\/StoreHistory\.mjs';/);
        assert.match(store, /autoInitRecords\s*:\s*false/);
        assert.match(store, /defaultRowCount\s*=\s*50000/);
        assert.match(store, /history\s*:\s*\{\s*module\s*:\s*StoreHistory\s*\}/);
        assert.equal((store.match(/reapplyOnRecordChange\s*:\s*true/g) || []).length, 3,
            'search, category, and status filters all opt into reapplyOnRecordChange');

        const summaryStart = store.indexOf('getSummary()');
        const summaryEnd   = store.indexOf('hasActiveFilters()', summaryStart);
        assert.ok(summaryStart > -1 && summaryEnd > summaryStart, 'located MainStore#getSummary');
        const summaryBody = store.slice(summaryStart, summaryEnd);
        assert.doesNotMatch(summaryBody, /\.forEach\s*\(|\.getAt\s*\(|\.get\s*\(/,
            'MainStore#getSummary reads raw items without hydrating Turbo records');

        // Unit price keeps cents (stepSize: 0.01) and neither quantity nor unitPrice clamps at an arbitrary maxValue
        assert.match(grid, /import CellEditing\s+from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/grid\/plugin\/CellEditing\.mjs';/);
        assert.match(grid, /plugins\s*:\s*\[CellEditing\]/);
        assert.match(grid, /module\s*:\s*NumberField/);
        assert.match(grid, /module\s*:\s*TextField/);
        assert.match(grid, /dataField:\s*'unitPrice'[\s\S]*?stepSize\s*:\s*0\.01/);
        assert.match(grid, /dataField:\s*'unitPrice'[\s\S]*?maxValue\s*:\s*null/);
        assert.match(grid, /dataField:\s*'quantity'[\s\S]*?maxValue\s*:\s*null/);
        assert.doesNotMatch(grid, /maxValue\s*:\s*500/, 'quantity editor removes arbitrary 500 cap');

        // Unified filter handler, empty-filter state, and desktop theme inheritance
        assert.match(viewport, /name\s*:\s*'search'/);
        assert.match(viewport, /name\s*:\s*'category'/);
        assert.match(viewport, /name\s*:\s*'status'/);
        assert.equal((viewport.match(/change:\s*'onFilterChange'/g) || []).length, 3,
            'all three filter fields route to one onFilterChange handler');
        assert.match(viewport, /reference\s*:\s*'undoButton'/);
        assert.match(viewport, /reference\s*:\s*'redoButton'/);
        assert.match(viewport, /disabled\s*:\s*data\s*=>\s*!data\.canUndo/);
        assert.match(viewport, /disabled\s*:\s*data\s*=>\s*!data\.canRedo/);
        assert.match(viewport, /No orders match the current filters\./);
        assert.match(viewport, /hidden:\s*data\s*=>\s*data\.visibleRows > 0/);
        assert.match(viewport, /import ThemeSwitcher\s+from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/button\/ThemeSwitcher\.mjs';/);
        assert.match(viewport, /module\s*:\s*ThemeSwitcher/);
        assert.doesNotMatch(viewport, /^\s*theme\s*:\s*'neo-theme-neo-light'/m,
            'Viewport omits hardcoded light theme so desktop dark/light preference takes effect');

        assert.match(controller, /onFilterChange\(\{component,\s*value\}\)/);
        assert.doesNotMatch(controller, /\b(?:onCategoryChange|onStatusChange|onSearchChange|clearingFilters|onThemeToggleClick|syncThemeButton)\b/,
            'ViewportController eliminates duplicate filter handlers, re-entrancy flag, and hand-rolled theme toggle');
        assert.ok(controller.split('\n').length <= 170,
            `ViewportController stays concise (${controller.split('\n').length} lines <= 170)`);
        assert.match(controller, /observeConfig\(history,\s*'canUndo'/);
        assert.match(controller, /observeConfig\(history,\s*'canRedo'/);

        assert.doesNotMatch(css, /--gw-/, 'Viewport.css uses Engine theme roles instead of private --gw-* palette');
        assert.match(css, /--neo-color-background-canvas/);
        assert.match(css, /\.gw-empty-state/);

        // README includes cd <workspace> before commands and describes double-click cell editing accurately
        assert.match(readme, /cd gw-default\nnpm run server-start/);
        assert.match(readme, /cd gw-default\nnpm run build-all/);
        assert.doesNotMatch(readme, /\(or press `Enter` on\)/, 'README does not falsely claim Enter opens editing without mouse');

        // Zero leftover template placeholders anywhere in the scaffolded workspace
        for (const file of walkFiles(path.join(root, workspace))) {
            const content = fs.readFileSync(file, 'utf8');

            assert.ok(!content.includes('__APP_NAME__'), `${path.relative(root, file)} has no leftover __APP_NAME__`);
            assert.ok(!content.includes('__APP_PATH__'), `${path.relative(root, file)} has no leftover __APP_PATH__`);
            assert.ok(!content.includes('__WORKSPACE__'), `${path.relative(root, file)} has no leftover __WORKSPACE__`)
        }
    }

    // ── Custom app name, paired theme resolution, -s false next steps, and non-empty protection ──
    {
        const workspace = 'gw-custom';
        const binDir    = createNpmStubBin('stub-bin');

        stubEngine(workspace);

        const result = spawnSync(process.execPath, [
            generator, '--template', 'grid-workbench', '-w', workspace, '-n', 'OrderDesk', '-s', 'false', '--no-agent'
        ], {
            cwd     : root,
            encoding: 'utf8',
            env     : {...process.env, PATH: binDir + path.delimiter + process.env.PATH},
            stdio   : 'pipe',
            timeout : 10000
        });

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /Next steps:/, '-s false prints Next steps');
        assert.match(result.stdout, /cd gw-custom/, '-s false prints cd <workspace>');
        assert.match(result.stdout, /npm run server-start/, '-s false prints npm run server-start');

        const neoConfig  = readJson(workspace, 'apps/orderdesk/neo-config.json');
        const myAppsJson = readJson(workspace, 'buildScripts/myApps.json');

        assert.equal(neoConfig.appPath, '../../apps/orderdesk/app.mjs');
        assert.deepEqual(neoConfig.themes,
            ['neo-theme-neo-light', 'neo-theme-neo-dark'],
            'paired modern themes resolve cleanly from comma-separated default');
        assert.ok(myAppsJson.apps.includes('OrderDesk'), 'myApps.json registers custom appName');
        assert.match(read(workspace, 'apps/orderdesk/store/MainStore.mjs'), /className\s*:\s*'OrderDesk\.store\.MainStore'/);
        assert.ok(exists(workspace, 'resources/css/src/apps/orderdesk/Viewport.css'));
        assert.ok(exists(workspace, 'resources/css/theme-neo/apps/orderdesk'), 'mapped theme folders created for custom app');
        assert.match(read(workspace, 'index.html'), /href="\.\/apps\/orderdesk\/"/);
        assert.match(read(workspace, 'README.md'), /cd gw-custom\nnpm run server-start/);

        // Unknown theme inside a comma-separated list fails cleanly
        const badThemeWs = 'gw-bad-theme';
        stubEngine(badThemeWs);
        const badTheme = spawnSync(process.execPath, [
            generator, '--template', 'grid-workbench', '-w', badThemeWs, '-t', 'neo-theme-neo-light,neo-theme-missing', '-s', 'false', '--no-agent'
        ], {
            cwd     : root,
            encoding: 'utf8',
            env     : {...process.env, PATH: binDir + path.delimiter + process.env.PATH},
            stdio   : 'pipe',
            timeout : 10000
        });
        assert.notEqual(badTheme.status, 0, 'unknown theme inside comma list exits non-zero');
        assert.match(badTheme.stderr, /maps no neo-theme-missing/, 'diagnostic names the missing theme');

        // Re-running into a non-empty workspace refuses to overwrite user files
        const readmePath = path.join(root, workspace, 'README.md');
        fs.writeFileSync(readmePath, 'Custom workspace README');

        const repeat = spawnSync(process.execPath, [
            generator, '--template', 'grid-workbench', '-w', workspace, '-n', 'OrderDesk', '-s', 'false', '--skip-install', '--no-agent'
        ], {cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10000});

        assert.notEqual(repeat.status, 0, 'repeated grid-workbench scaffold into non-empty folder exits non-zero');
        assert.equal(fs.readFileSync(readmePath, 'utf8'), 'Custom workspace README', 'existing README stays untouched')
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true})
}

console.log('template-grid-workbench: contract arms green.');
