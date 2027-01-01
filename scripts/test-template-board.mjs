#!/usr/bin/env node
/**
 * @summary Contract checks for the `board` starter template: registry defaults, the real CLI generating a complete
 * runnable Kanban workspace with `Neo.board.Container`, a card model and store, a state provider and external CSS,
 * valid syntax and resolvable imports, and a README that documents `--template board`. The generator runs against a
 * stand-in npm and a stub engine, so no install and no browser are needed.
 */

import assert          from 'node:assert/strict';
import {spawnSync}     from 'node:child_process';
import fs              from 'node:fs';
import os              from 'node:os';
import path            from 'node:path';
import {fileURLToPath} from 'node:url';
import {getTemplate}   from '../tasks/templates/registry.mjs';

const
    generator   = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    repoRoot    = fileURLToPath(new URL('..', import.meta.url)),
    root        = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-template-board-')),
    bin         = path.join(root, 'bin'),
    workspace   = 'board-app',
    appPath     = 'apps/boardapp',
    write       = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    exists      = (...parts) => fs.existsSync(path.join(root, ...parts)),
    read        = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8'),
    // What a real install leaves behind: the engine's theme build and its default config
    stubEngine  = () => {
        const engine = path.join(root, workspace, 'node_modules/neo.mjs');

        write(path.join(engine, 'buildScripts/build/themes.mjs'), [
            "import fs from 'node:fs';",
            "fs.mkdirSync('resources', {recursive: true});",
            "fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {",
            "    'neo-theme-neo-light': ['theme-neo', 'theme-neo-light'],",
            "    'neo-theme-neo-dark' : ['theme-neo', 'theme-neo-dark']",
            "}}));",
            "fs.mkdirSync('resources/css/theme-neo', {recursive: true});",
            "fs.mkdirSync('resources/css/theme-neo-light', {recursive: true});",
            "fs.mkdirSync('resources/css/theme-neo-dark', {recursive: true});"
        ].join('\n'));
        write(path.join(engine, 'src/DefaultConfig.mjs'), "export default {themes: ['neo-theme-neo-light', 'neo-theme-neo-dark']};\n");
        write(path.join(engine, 'buildScripts/util/fileServer.mjs'), 'export function run() {}\n')
    },
    scaffold    = (ws, ...options) => {
        stubEngine();

        return spawnSync(process.execPath, [generator, '--template', 'board', '-w', ws, '-s', 'false', '--no-agent', ...options], {
            cwd: root, encoding: 'utf8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}, stdio: 'pipe', timeout: 10000
        })
    };

write(path.join(bin, 'npm'), '#!/bin/sh\nexit 0\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);

try {
    // ── The registry carries the board descriptor and its defaults ───────────────────────────────────────────────
    {
        const template = getTemplate('board');

        assert.equal(template.name, 'board');
        assert.equal(typeof template.summary, 'string');
        assert.equal(typeof template.generate, 'function');
        assert.deepEqual(template.defaults, {
            workspace       : 'board-app',
            appName         : 'BoardApp',
            useSharedWorkers: 'no',
            themes          : 'all'
        });
        assert.ok(Object.isFrozen(template) && Object.isFrozen(template.defaults), 'board descriptor is frozen');
    }

    // ── The real CLI generates the default workspace with no interactive input ───────────────────────────────────
    {
        const result = scaffold(workspace);

        assert.equal(result.status, 0, result.stderr);

        for (const file of [
            `${appPath}/view/Viewport.mjs`,
            `${appPath}/view/ViewportController.mjs`,
            `${appPath}/view/ViewportStateProvider.mjs`,
            `${appPath}/view/BoardContainer.mjs`,
            `${appPath}/model/TaskModel.mjs`,
            `${appPath}/store/TaskStore.mjs`,
            `${appPath}/index.html`,
            'resources/css/src/apps/boardapp/Viewport.css',
            'README.md',
            'index.html'
        ]) {
            assert.ok(exists(workspace, file), `board CLI output includes ${file}`)
        }

        const
            neoConfig = JSON.parse(read(workspace, `${appPath}/neo-config.json`)),
            myApps    = JSON.parse(read(workspace, 'buildScripts/myApps.json'));

        assert.equal(neoConfig.appPath, `../../apps/boardapp/app.mjs`, 'the generated config opens the board app');
        assert.equal(neoConfig.useSharedWorkers, undefined, 'board defaults to single window');
        assert.ok(myApps.apps.includes('BoardApp'), 'myApps.json lists the generated app');
        assert.match(read(workspace, `${appPath}/index.html`), /<title>BoardApp<\/title>/);
        assert.match(read(workspace, 'index.html'), /href="\.\/apps\/boardapp\/"/, 'workspace index redirects to the app');
    }

    // ── Generated app uses the board, model, store and provider APIs with external CSS ──────────────────────────
    {
        const
            viewport = read(workspace, `${appPath}/view/Viewport.mjs`),
            board    = read(workspace, `${appPath}/view/BoardContainer.mjs`),
            controller = read(workspace, `${appPath}/view/ViewportController.mjs`),
            provider = read(workspace, `${appPath}/view/ViewportStateProvider.mjs`),
            model    = read(workspace, `${appPath}/model/TaskModel.mjs`),
            store    = read(workspace, `${appPath}/store/TaskStore.mjs`),
            css      = read(workspace, 'resources/css/src/apps/boardapp/Viewport.css'),
            readme   = read(workspace, 'README.md');

        assert.match(board, /import Board from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/board\/Container\.mjs'/, 'the board container is Neo.board.Container');
        assert.match(board, /class BoardContainer extends Board/, 'a class extends Neo.board.Container');
        assert.match(board, /Neo\.setupClass\(BoardContainer\)/);
        assert.match(board, /status: 'backlog'[\s\S]*status: 'in-progress'[\s\S]*status: 'review'[\s\S]*status: 'done'/, 'four columns: Backlog, In Progress, Review, Done');
        assert.match(board, /title: 'Backlog'[\s\S]*title: 'In Progress'[\s\S]*title: 'Review'[\s\S]*title: 'Done'/);
        assert.match(board, /bind\s*:\s*\{store: 'stores\.tasks'\}/, 'the board binds the provider store');

        assert.match(model, /import Model from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/data\/Model\.mjs'/, 'model extends Neo.data.Model');
        assert.match(model, /class TaskModel extends Model/);
        assert.match(model, /export default Neo\.setupClass\(TaskModel\)/);

        assert.match(store, /import Store\s+from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/data\/Store\.mjs'/, 'store extends Neo.data.Store');
        assert.match(store, /class TaskStore extends Store/);
        assert.match(store, /model: TaskModel/);

        assert.match(provider, /import StateProvider from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/state\/Provider\.mjs'/, 'provider extends Neo.state.Provider');
        assert.match(provider, /class ViewportStateProvider extends StateProvider/);
        assert.match(provider, /counts\s*:\s*\{/, 'provider holds live column counts');
        assert.match(provider, /statusFilter\s*:\s*'all'/, 'provider holds the active column filter');
        assert.match(provider, /store\.filters = /, 'the provider filters the task store');

        assert.match(controller, /class ViewportController extends ComponentController/);
        assert.match(controller, /onAddCard\(\)/, 'add-card handler is a class method');
        assert.match(controller, /onAddTitleKeyDown\(\{key\}\)/, 'Enter in the title field adds a card');
        assert.match(controller, /store\.addTask\(\{title, status\}\)/, 'adding writes a task to the store');

        assert.match(viewport, /controller: ViewportController/);
        assert.match(viewport, /stateProvider: ViewportStateProvider/);
        assert.match(viewport, /handler\s*:\s*'onAddCard'/, 'the button uses a class-method handler');
        assert.match(viewport, /module\s*:\s*BoardContainer/, 'the viewport embeds the board container');
        assert.doesNotMatch(viewport, /\bstyle\s*:/, 'no inline-style layout hacks in the viewport');
        assert.doesNotMatch(board, /\bstyle\s*:/, 'no inline-style layout hacks in the board');
        assert.match(css, /\.board-viewport\s*\{/, 'external stylesheet styles the viewport');

        assert.match(readme, /--template board|Task board|task board/, 'the starter README explains the board');
    }

    // ── Every generated module parses and its relative imports resolve in the workspace ───────────────────────────
    {
        const modules = [
            `${appPath}/view/Viewport.mjs`,
            `${appPath}/view/ViewportController.mjs`,
            `${appPath}/view/ViewportStateProvider.mjs`,
            `${appPath}/view/BoardContainer.mjs`,
            `${appPath}/model/TaskModel.mjs`,
            `${appPath}/store/TaskStore.mjs`
        ];

        for (const file of modules) {
            const check = spawnSync(process.execPath, ['--check', path.join(root, workspace, file)], {encoding: 'utf8'});

            assert.equal(check.status, 0, `${file}: ${check.stderr}`);

            const source = read(workspace, file);

            for (const [, specifier] of source.matchAll(/from\s+'([^']+)'/g)) {
                const target = path.resolve(path.dirname(path.join(root, workspace, file)), specifier);

                if (specifier.startsWith('../../../node_modules/neo.mjs/src/')) {
                    assert.ok(target.startsWith(path.join(root, workspace, 'node_modules/neo.mjs/src')), `${file}: engine import resolves inside the workspace install`)
                } else {
                    assert.ok(specifier.startsWith('.'), `${file}: import ${specifier} stays inside the workspace`);
                    assert.ok(fs.existsSync(target), `${file}: local import ${specifier} resolves to a generated file`)
                }
            }
        }
    }

    // ── A second run refuses the non-empty workspace and keeps existing files untouched ─────────────────────────
    {
        const readme = path.join(root, workspace, 'README.md');

        fs.writeFileSync(readme, 'My existing board');

        const again = scaffold(workspace);

        assert.notEqual(again.status, 0, 'a repeated scaffold into a non-empty workspace exits non-zero');
        assert.equal(fs.readFileSync(readme, 'utf8'), 'My existing board', 'existing workspace files are preserved');
    }

    // ── The repository README documents `--template board` ───────────────────────────────────────────────────────
    {
        const repoReadme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

        assert.match(repoReadme, /--template board/, 'README.md documents --template board');
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true});
}

console.log('template-board: contract arms green.');
