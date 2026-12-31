#!/usr/bin/env node
/**
 * @summary Contract checks for the first run: `server-start` starts the engine's file server, no webpack, and opens
 * the app the generator wrote, with the app name as data in the workspace's server script and never in a shell line;
 * a workspace gets no `src/index.js`, no `webpack-dev-server` and no command that runs the engine's own test suite,
 * its styles are plain CSS under `resources/css` with no Sass, in `src` and the folders the workspace's theme map names
 * for its themes, and only `--docs` adds the entry that opens the engine's docs app.
 * A workspace declares only the packages its first run imports; the build tools stand under `neo.buildTools` as a
 * recipe, and `buildScripts/addBuildTools.mjs` installs them once. The generator runs for real in a throwaway
 * directory; the stand-in for npm it runs with installs nothing, so each workspace gets the slice of the installed
 * engine the run reads.
 */

import assert                             from 'node:assert/strict';
import {spawn, spawnSync}                 from 'node:child_process';
import fs                                 from 'node:fs';
import os                                 from 'node:os';
import path                               from 'node:path';
import {fileURLToPath,
        pathToFileURL}                    from 'node:url';
import {declareTools, missingBuildTools}  from '../resources/addBuildTools.mjs';
import {ADD_BUILD_TOOLS, FIRST_RUN,
        NEEDS_BUILD_TOOLS}                from '../tasks/createPackageJson.mjs';
import createServerScript                 from '../tasks/createServerScript.mjs';
import {AGENT_SKILLS_RANGE,
        NEURAL_LINK_PACKAGE}              from '../tasks/createAgentLayer.mjs';

const
    generator   = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root        = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-first-run-')),
    bin         = path.join(root, 'bin'),
    serverStart = 'node ./buildScripts/server.mjs',
    exists      = (...parts) => fs.existsSync(path.join(root, ...parts)),
    write       = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    // The engine's file server, reduced to its `run` entry, which records what the workspace script hands it
    writeEngineFileServer = workspace => write(
        path.join(workspace, 'node_modules/neo.mjs/buildScripts/util/fileServer.mjs'),
        'export function run(options) {globalThis.fileServerRuns.push(options)}'
    ),
    // The route the workspace's server script hands the engine, read by importing the script
    openedRoute = async workspace => {
        globalThis.fileServerRuns = [];
        await import(pathToFileURL(path.join(workspace, 'buildScripts/server.mjs')).href);
        assert.equal(globalThis.fileServerRuns.length, 1, 'the script starts the server once');
        return globalThis.fileServerRuns[0].open
    },
    // What the engine's theme build maps for a workspace: each theme class's folders, with Engine 14.1 names. The
    // engine maps any `.neo-theme-*` class a stylesheet declares, beyond the names create-theme writes.
    themeMap = {themes: {
        'neo-theme-Brand_acme': ['theme-brand'],
        'neo-theme-cyberpunk' : ['theme-cyberpunk'],
        'neo-theme-dark'      : ['theme-classic'],
        'neo-theme-light'     : ['theme-classic'],
        'neo-theme-neo-light' : ['theme-neo', 'theme-neo-light']
    }},
    // The folders under resources/css that hold the app's folder
    appFolders = workspace => fs.readdirSync(path.join(root, workspace, 'resources/css'))
        .filter(folder => exists(workspace, 'resources/css', folder, 'apps/myapp')).sort(),
    attemptWithMap = (workspace, map, ...options) => {
        const engine = path.join(root, workspace, 'node_modules/neo.mjs');

        // What a real install leaves behind: the docs app is always there, so only the option decides the entry
        write(path.join(engine, 'buildScripts/build/themes.mjs'),
            `import fs from 'node:fs';\nfs.mkdirSync('resources', {recursive: true});\nfs.writeFileSync('resources/theme-map.json', ${JSON.stringify(JSON.stringify(map))});\n`);
        write(path.join(engine, 'src/DefaultConfig.mjs'),
            "export default {themes: ['neo-theme-light', 'neo-theme-dark', 'neo-theme-neo-light']};\n");
        write(path.join(engine, 'docs/app/view/Viewport.mjs'),    '');
        write(path.join(engine, 'docs/index.html'),               '<title>Neo Docs</title><script src="../src/MicroLoader.mjs" type="module"></script>');
        write(path.join(engine, 'docs/neo-config.json'),          JSON.stringify({
            basePath        : '../',
            mainPath        : '../src/Main.mjs',
            mainThreadAddons: ['DragDrop', 'LocalStorage', 'Navigator', 'ResizeObserver', 'Stylesheet'],
            themes          : ['neo-theme-neo-dark', 'neo-theme-neo-light', 'neo-theme-light', 'neo-theme-dark'],
            themeStorageKey : 'docsTheme'
        }));
        write(path.join(engine, 'docs/resources/logo.svg'),       '<svg/>');
        writeEngineFileServer(path.join(root, workspace));

        return spawnSync(process.execPath, [
            generator, '-w', workspace, '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent', ...options
        ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}})
    },
    attempt = (workspace, ...options) => attemptWithMap(workspace, themeMap, ...options),
    run = (workspace, ...options) => {
        const result = attempt(workspace, ...options);

        assert.equal(result.status, 0, result.stderr);
        return JSON.parse(fs.readFileSync(path.join(root, workspace, 'package.json'), 'utf-8'))
    };

write(path.join(bin, 'npm'), '#!/bin/sh\nexit 0\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);

try {
    // Missing prompt inputs must fail before scaffolding, including the theme chosen after installation.
    {
        const flags = [
            ['-w', 'sample', '--workspace'],
            ['-n', 'MyApp', '--app-name'],
            ['-t', 'all', '--themes'],
            ['-u', 'no', '--useSharedWorkers']
        ];

        for (const omitted of [flags, ...flags.map(flag => [flag])]) {
            const cwd    = fs.mkdtempSync(path.join(root, 'unattended-')),
                  args   = flags.filter(flag => !omitted.includes(flag)).flatMap(([key, value]) => [key, value]),
                  result = spawnSync(process.execPath, [generator, ...args, '-s', 'false', '--no-agent'], {
                      cwd, encoding: 'utf8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH},
                      stdio: 'pipe', timeout: 5000
                  });

            assert.ifError(result.error);
            assert.equal(result.status, 1, result.stderr);
            assert.deepEqual(fs.readdirSync(cwd), [], 'even the theme prompt is checked before any write');
            assert.match(result.stderr, /npx neo-app -w workspace -n MyApp -t all -u no -s false/);
            for (const flag of flags) {
                assert.equal(result.stderr.includes(flag[2]), omitted.includes(flag), result.stderr)
            }
        }
    }

    // ── The app name stays data: the server script holds the route as a string ─────────────────────────────────────
    // `%CD%` and `ͻ` (UTF-8 CD BB) are the names a percent-encoded route in a cmd.exe line would expand
    const names = ['MyApp', 'Sales Desk', "O'Brien", 'x; touch pwned', '$(id)', '`id`', 'a&b|c>d', '"q"', 'Ünïcödé',
        '~(!*)', '%CD%', 'ͻ', '</script>\\', ' '];

    for (const [index, name] of names.entries()) {
        const workspace = path.join(root, 'names', String(index));

        writeEngineFileServer(workspace);
        createServerScript.init(name, workspace, fs, os, path);

        const open = await openedRoute(workspace);

        assert.match(open, /^apps\/[^/]+\/$/, `${name} → ${open}`);
        assert.equal(decodeURIComponent(open.slice(5, -1)), name.toLowerCase(), `${open} decodes to the folder name`)
    }

    // ── A name with a space: the folder keeps it, the route encodes it, the shell line never sees it ───────────────
    {
        const {scripts} = run('spaced', '-n', 'Sales Desk');

        assert.equal(scripts['server-start'], serverStart, 'the shell line holds no app name');
        assert.equal(await openedRoute(path.join(root, 'spaced')), 'apps/sales%20desk/');
        assert.ok(exists('spaced', 'apps/sales desk/index.html'), 'the folder the route decodes to')
    }

    // ── The defaults: the file server opens the app; no webpack dev server, no src/index.js, no docs app ───────────
    {
        const {devDependencies, scripts} = run('plain');

        assert.equal(scripts['server-start'], serverStart, 'the same shell line for every app name');
        assert.doesNotMatch(scripts['server-start'], /webpack/, 'server-start starts no webpack process');
        assert.equal(devDependencies['webpack-dev-server'], undefined, 'a workspace installs no webpack dev server');
        // The engine's Playwright configs test the engine's own tree, and its specs are not in the npm package
        assert.deepEqual(Object.keys(scripts).filter(name => /^test(-|$)/.test(name)), [], 'a workspace carries no engine test command');
        assert.equal(await openedRoute(path.join(root, 'plain')), 'apps/myapp/', 'server-start opens the app the generator wrote');
        assert.equal(exists('plain', 'src/index.js'), false, 'no webpack entry is written');
        const view       = path.join(root, 'plain/apps/myapp/view/Viewport.mjs'),
              controller = path.join(root, 'plain/apps/myapp/view/ViewportController.mjs');

        for (const file of [view, controller]) {
            assert.ok(fs.existsSync(file), path.basename(file) + ' is written for the default app');
            const check = spawnSync(process.execPath, ['--check', file], {encoding: 'utf8'});
            assert.equal(check.status, 0, check.stderr)
        }

        const source = fs.readFileSync(view, 'utf8'),
              logic  = fs.readFileSync(controller, 'utf8');

        assert.match(source, /^import ViewportController\s+from '\.\/ViewportController\.mjs';/m);
        assert.match(source, /^\s*controller\s*:\s*ViewportController,/m);
        assert.match(source, /\/\*\*\s*\* @member \{Object\} layout=.*\s+\* @reactive\s+\*\//);
        assert.match(source, /\/\*\*\s*\* @member \{Object\[\]\} items\s+\* @reactive\s+\*\//);
        assert.match(logic, /^import Component\s+from '\.\.\/\.\.\/\.\.\/node_modules\/neo\.mjs\/src\/controller\/Component\.mjs';/m);
        assert.match(logic, /class ViewportController extends Component\b/);
        assert.match(logic, /className\s*:\s*'MyApp\.view\.ViewportController'/);
        assert.match(logic, /export default Neo\.setupClass\(ViewportController\)/);

        const edited = logic.replace('extends Component {', 'extends Component {\n    activate() {}');
        fs.writeFileSync(controller, edited);
        const repeat = attempt('plain');
        assert.equal(repeat.status, 1, 'a repeated scaffold for a finished app exits 1');
        assert.equal(fs.readFileSync(controller, 'utf8'), edited, 'a repeated scaffold keeps user controller code');

        for (const file of ['src/MicroLoader.mjs', 'src/main/addon/README.md']) {
            assert.ok(exists('plain', file), `${file} is still written`)
        }

        for (const folder of ['docs', 'dist/development/docs', 'dist/production/docs', 'resources/lib']) {
            assert.equal(exists('plain', folder), false, `without --docs there is no ${folder}`)
        }
    }

    // ── The portfolio template is selected through the real CLI and writes its core app files ────────────────────
    {
        const workspace = 'portfolio';
        const result = attempt(workspace, '--template', 'portfolio', '-n', 'StudioPortfolio', '-w', path.join(root, workspace));

        assert.equal(result.status, 0, result.stderr);

        for (const file of [
            'apps/studioportfolio/view/Viewport.mjs',
            'apps/studioportfolio/profile.mjs',
            'resources/css/src/apps/studioportfolio/Viewport.css',
            'README.md',
            '.github/workflows/pages.yml'
        ]) {
            assert.ok(exists(workspace, file), `portfolio CLI output includes ${file}`)
        }

        const portfolioView  = path.join(root, workspace, 'apps/studioportfolio/view/Viewport.mjs'),
              portfolioCheck = spawnSync(process.execPath, ['--check', portfolioView], {encoding: 'utf8'});

        assert.equal(portfolioCheck.status, 0, portfolioCheck.stderr);

        const portfolioSource = fs.readFileSync(portfolioView, 'utf8');

        assert.match(portfolioSource, /\/\*\*\s*\* @member \{String\} className='StudioPortfolio\.view\.Viewport'\s+\* @protected\s+\*\//);
        assert.match(portfolioSource, /\/\*\*\s*\* @member \{String\[\]\} cls=.*\s+\* @reactive\s+\*\//);
        assert.match(portfolioSource, /\/\*\*\s*\* @member \{Object\|null\} layout=null\s+\* @reactive\s+\*\//);
        assert.match(portfolioSource, /\/\*\*\s*\* @member \{Object\} stateProvider\s+\* @reactive\s+\*\//);
        assert.match(portfolioSource, /\/\*\*\s*\* @member \{Object\[\]\} items\s+\* @reactive\s+\*\//);

        assert.match(fs.readFileSync(path.join(root, workspace, 'index.html'), 'utf8'), /href="\.\/apps\/studioportfolio\/"/);
        assert.equal(exists(workspace, 'apps/studioportfolio/view/ViewportController.mjs'), false);
        const readme = path.join(root, workspace, 'README.md');
        fs.writeFileSync(readme, 'My existing portfolio');
        assert.notEqual(attempt(workspace, '--template', 'portfolio').status, 0);
        assert.equal(fs.readFileSync(readme, 'utf8'), 'My existing portfolio');

        const rejected = attempt('unknown-template', '--template', 'not-a-template');

        assert.notEqual(rejected.status, 0, 'an unknown template is rejected by the CLI');
    }

    // ── -m merges into the defaults, never writes a string: #86 ───────────────────────────────────────────────────
    {
        const neoConfig = workspace => JSON.parse(fs.readFileSync(path.join(root, workspace, 'apps/myapp/neo-config.json'), 'utf-8')),
            defaults    = ['DragDrop', 'Navigator', 'Stylesheet'];

        // AC-3: without -m, no mainThreadAddons key at all
        assert.equal(neoConfig('plain').mainThreadAddons, undefined, 'without -m there is no mainThreadAddons key');

        // AC-1: -m HighlightJS appends to the defaults
        run('addons1', '-m', 'HighlightJS');
        assert.deepEqual(neoConfig('addons1').mainThreadAddons, [...defaults, 'HighlightJS'], '-m HighlightJS merges with the defaults');

        // AC-2: a comma list and two flags write the same list
        run('addons2', '-m', 'HighlightJS,Markdown');
        assert.deepEqual(neoConfig('addons2').mainThreadAddons, [...defaults, 'HighlightJS', 'Markdown'], '-m HighlightJS,Markdown splits on commas');

        run('addons3', '-m', 'HighlightJS', '-m', 'Markdown');
        assert.deepEqual(neoConfig('addons3').mainThreadAddons, [...defaults, 'HighlightJS', 'Markdown'], 'two -m flags accumulate the same way');

        // AC-2: -m Stylesheet repeats a default, so the key stays out of neo-config.json
        run('addons4', '-m', 'Stylesheet');
        assert.equal(neoConfig('addons4').mainThreadAddons, undefined, '-m Stylesheet writes no mainThreadAddons key');
    }

    // ── Styles are plain CSS: the app's folder in src and in each folder its themes map to, and no Sass anywhere ───
    {
        const {devDependencies, neo} = JSON.parse(fs.readFileSync(path.join(root, 'plain/package.json'), 'utf-8')),
              {themes}               = JSON.parse(fs.readFileSync(path.join(root, 'plain/resources/theme-map.json'), 'utf-8')),
              neoConfig              = workspace => JSON.parse(fs.readFileSync(path.join(root, workspace, 'apps/myapp/neo-config.json'), 'utf-8'));

        // AC-1: the folders come from the workspace's theme map, so no 14.0 folder name survives a move
        assert.deepEqual(appFolders('plain'), ['src', ...themes['neo-theme-dark']].sort(), '-t neo-theme-dark: src and the mapped folders');
        assert.equal(exists('plain', 'resources/css/theme-dark'), false, 'no theme-dark folder');
        assert.equal(exists('plain', 'resources/css/theme-light'), false, 'no theme-light folder');
        assert.deepEqual(neoConfig('plain').themes, ['neo-theme-dark'], 'the app selects the checked class');

        // -t all: the folders and the app's themes come from one list, the engine's default themes first
        run('allthemes', '-t', 'all');
        assert.deepEqual(appFolders('allthemes'), ['src', ...new Set(Object.values(themes).flat())].sort(), '-t all: every mapped folder');
        assert.deepEqual(neoConfig('allthemes').themes,
            ['neo-theme-light', 'neo-theme-dark', 'neo-theme-neo-light', 'neo-theme-Brand_acme', 'neo-theme-cyberpunk'],
            '-t all: every mapped class, the default first');

        // -t selects every class the map holds, as the theme question does
        run('brandtheme', '-t', 'neo-theme-Brand_acme');
        assert.deepEqual(appFolders('brandtheme'), ['src', 'theme-brand'], '-t takes a mapped class beyond the create-theme names');
        assert.deepEqual(neoConfig('brandtheme').themes, ['neo-theme-Brand_acme'], 'and the app selects it');

        // AC-3
        run('nothemes', '-t', 'none');
        assert.deepEqual(appFolders('nothemes'), ['src'], '-t none creates no theme folder');
        assert.deepEqual(neoConfig('nothemes').themes, [], '-t none selects no theme');

        // AC-2: the map decides which classes exist; the parser only checks the shape, before any file is written
        const unmapped = attempt('unmapped', '-t', 'neo-theme-acme');
        assert.notEqual(unmapped.status, 0, 'an unmapped class fails');
        assert.match(unmapped.stderr, /maps no neo-theme-acme/, 'it names the class');
        Object.keys(themes).forEach(theme => assert.match(unmapped.stderr, new RegExp(theme), `it lists ${theme}`));
        assert.equal(exists('unmapped', 'apps/myapp/neo-config.json'), false, 'and writes no neo-config.json');

        const shapeless = attempt('shapeless', '-t', 'acme');
        assert.notEqual(shapeless.status, 0, 'a value that is no theme class fails');
        assert.equal(exists('shapeless', 'apps'), false, 'at parse time, before the workspace has an app');

        // Engine 14.0 maps no theme classes: no folder is guessed, even for -t all
        const classless = attemptWithMap('classless', {Neo: {}}, '-t', 'all');
        assert.notEqual(classless.status, 0, 'a map without theme classes fails');
        assert.match(classless.stderr, /no theme classes/, 'it says so');
        assert.deepEqual(appFolders('classless'), ['src'], 'and creates no theme folder');

        assert.equal(exists('plain', 'resources/scss'), false, 'no resources/scss');
        assert.deepEqual(fs.readdirSync(path.join(root, 'plain'), {recursive: true}).filter(file => file.endsWith('.scss')), [], 'no .scss file');
        assert.equal(devDependencies.sass, undefined, 'a workspace installs no Sass');
        // The parity check compares only declared ranges, so it cannot see this one missing
        assert.ok(neo.buildTools['highlight.js'], 'the engine builds its highlight.js bundle from the workspace install')
    }

    // ── Every generated script is sorted: it needs a build tool, it chains sorted scripts, or the first run runs it ─
    // Kept apart from NEEDS_BUILD_TOOLS on purpose. A script that loses its wrapper fails here, and so does a new
    // script that nobody sorted.
    {
        const
            {scripts} = JSON.parse(fs.readFileSync(path.join(root, 'plain/package.json'), 'utf-8')),
            builds    = ['build-all', 'build-all-questions', 'build-dist-esm', 'build-highlightjs', 'build-threads', 'bundle-mermaid',
                'bundle-monaco', 'create-theme', 'generate-docs-json'],
            chains    = ['bundle-browser-deps', 'postinstall'],
            firstRun  = ['add-build-tools', 'add-config', 'add-reactive-tags', 'build-themes', 'bundle-marked', 'bundle-parse5',
                'check-reactive-tags', 'copy-examples', 'create-app', 'create-app-minimal', 'create-class', 'create-component',
                'server-start', 'watch-themes'];

        assert.deepEqual(Object.keys(scripts).sort(), [...builds, ...chains, ...firstRun].sort(), 'every generated script stands in one list');
        assert.equal(scripts['add-build-tools'], ADD_BUILD_TOOLS);

        for (const name of builds) {
            assert.ok(scripts[name].startsWith(`${ADD_BUILD_TOOLS} && node `), `${name} adds the build tools first`)
        }

        for (const name of firstRun.slice(1)) {
            assert.doesNotMatch(scripts[name], /addBuildTools/, `${name} runs on the first install`)
        }

        for (const name of chains) {
            for (const part of scripts[name].split(' && ')) {
                assert.ok(/^npm run [\w-]+$/.test(part) && part.slice(8) in scripts, `${name} runs only the workspace's own scripts`)
            }
        }

        assert.deepEqual([...NEEDS_BUILD_TOOLS].sort(), builds, 'and the generator wraps exactly the builds');
        assert.equal(scripts.postinstall, 'npm run bundle-parse5 && npm run bundle-marked', 'the install installs nothing inside the engine')
    }

    // ── The first run installs what it runs; the build tools stand as a recipe, and one step installs them once ────
    {
        const
            workspace = path.join(root, 'plain'),
            manifest  = path.join(workspace, 'package.json'),
            read      = () => fs.readFileSync(manifest, 'utf-8'),
            lean      = read(),
            {devDependencies, neo} = JSON.parse(lean),
            tools     = Object.keys(neo.buildTools),
            toolFile  = name => path.join(workspace, 'node_modules', name, 'package.json'),
            present   = () => tools.filter(name => fs.existsSync(toolFile(name))),
            remove    = () => tools.forEach(name => fs.rmSync(path.dirname(toolFile(name)), {force: true, recursive: true})),
            lockDir   = path.join(workspace, 'node_modules/.neo-build-tools.lock'),
            npmLog    = path.join(root, 'npm.log'),
            npmRuns   = () => fs.existsSync(npmLog) ? fs.readFileSync(npmLog, 'utf-8').split('\n').filter(Boolean).length : 0,
            options   = npmBin => ({cwd: workspace, encoding: 'utf-8', env: {...process.env, NPM_LOG: npmLog, PATH: npmBin + path.delimiter + process.env.PATH}}),
            addTools  = npmBin => spawnSync(process.execPath, ['buildScripts/addBuildTools.mjs'], options(npmBin)),
            helper    = (name, lines) => {
                write(path.join(root, name), lines.join('\n'));
                return path.join(root, name)
            },
            // What an install leaves behind: a folder with a package.json for every declared devDependency
            installer = helper('install.mjs', [
                "import fs from 'node:fs';",
                "for (const name of Object.keys(JSON.parse(fs.readFileSync('package.json', 'utf8')).devDependencies || {})) {",
                "    fs.mkdirSync(`node_modules/${name}`, {recursive: true});",
                "    fs.writeFileSync(`node_modules/${name}/package.json`, '{}')",
                "}"
            ]),
            // A person's edit of package.json while npm runs
            editor    = helper('edit.mjs', [
                "import fs from 'node:fs';",
                "const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));",
                "packageJson.scripts.mine = 'echo';",
                "fs.writeFileSync('package.json', JSON.stringify(packageJson, null, 4) + '\\n')"
            ]),
            // Loaded with -r: the first call of fs[PAUSE_AT] on a path that matches PAUSE_PATH leaves PAUSE_FILE and
            // waits there until PAUSE_FILE.go stands. With PAUSE_EMPTY the wait stands inside a write: the file is
            // opened and emptied first, and its content follows after the wait.
            pauser    = helper('pause.cjs', [
                "const fs = require('node:fs'), {existsSync, writeFileSync} = fs;",
                "const original = fs[process.env.PAUSE_AT], pattern = new RegExp(process.env.PAUSE_PATH);",
                "let done = false;",
                "fs[process.env.PAUSE_AT] = (...args) => {",
                "    if (!done && pattern.test(String(args[0]).replaceAll('\\\\', '/'))) {",
                "        const fd = process.env.PAUSE_EMPTY && fs.openSync(args[0], 'w');",
                "        done = true;",
                "        writeFileSync(process.env.PAUSE_FILE, '');",
                "        while (!existsSync(`${process.env.PAUSE_FILE}.go`)) {",
                "            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)",
                "        }",
                "        if (fd) {",
                "            fs.writeSync(fd, args[1]);",
                "            return fs.closeSync(fd)",
                "        }",
                "    }",
                "    return original(...args)",
                "};",
                "require('node:module').syncBuiltinESMExports();"
            ]),
            // Loaded with -r: every rename is refused, as Windows refuses one onto a file another process holds open
            refuser   = helper('refuse.cjs', [
                "const fs = require('node:fs');",
                "fs.renameSync = () => {throw Object.assign(new Error('EPERM: operation not permitted, rename'), {code: 'EPERM'})};",
                "require('node:module').syncBuiltinESMExports();"
            ]),
            // A stand-in for npm: it notes the call, then runs its lines
            standIn   = (name, ...lines) => {
                write(path.join(root, name, 'npm'), ['#!/bin/sh', 'echo run >> "$NPM_LOG"', ...lines, ''].join('\n'));
                fs.chmodSync(path.join(root, name, 'npm'), 0o755);
                return path.join(root, name)
            },
            node      = file => `"${process.execPath}" "${file}"`,
            failing   = standIn('failing', 'exit 1'),
            editing   = standIn('editing', node(editor), 'exit 1'),
            working   = standIn('working', node(installer)),
            slow      = standIn('slow', 'sleep 1', node(installer));

        assert.deepEqual(Object.keys(devDependencies).sort(), [...FIRST_RUN].sort(), 'devDependencies hold what the first run imports');

        assert.ok(devDependencies.acorn, 'both reactive-tag commands import the parser before the first build');

        for (const name of ['jsdoc-api', 'url', 'webpack-hook-plugin']) {
            assert.ok(!(name in devDependencies || name in neo.buildTools), `${name} left the engine`)
        }

        for (const name of ['webpack', 'webpack-cli', 'terser', 'monaco-editor', 'mermaid', '@playwright/test']) {
            assert.ok(neo.buildTools[name], `${name} stands with the build tools`)
        }

        // A failed install: the recipe stays, nothing is installed, and the next run tries again
        assert.equal(addTools(failing).status, 1, 'a failed install fails the run');
        assert.deepEqual(JSON.parse(read()).neo, neo, 'the recipe stays where it is');
        assert.deepEqual(present(), [], 'and nothing is installed');

        assert.equal(addTools(editing).status, 1);
        assert.equal(JSON.parse(read()).scripts.mine, 'echo', 'an edit made while npm runs stays after a failure');

        let runs = npmRuns();

        assert.equal(addTools(working).status, 0, 'the next run repeats a failed install');
        assert.equal(npmRuns(), runs + 1);
        assert.deepEqual(present(), tools, 'every build tool is installed');

        const
            text   = read(),
            merged = JSON.parse(text);

        assert.deepEqual(Object.keys(merged.devDependencies).sort(), [...Object.keys(devDependencies), ...tools].sort(),
            'every build tool is declared, each once');
        assert.equal(merged.devDependencies.webpack, neo.buildTools.webpack, 'with the range of the recipe');
        assert.deepEqual(merged.neo, neo, 'and the recipe stays');

        runs = npmRuns();
        assert.equal(addTools(working).status, 0);
        assert.equal(read(), text, 'a second run changes nothing');
        assert.equal(npmRuns(), runs, 'and starts no install');

        // An install that was interrupted: the tools are declared and not there
        remove();
        assert.equal(addTools(working).status, 0, 'tools that are declared and not installed get installed');
        assert.deepEqual(present(), tools);
        assert.equal(read(), text, 'with no change to package.json');

        // npm reports success and the tools are not there
        remove();

        const idle = addTools(bin);

        assert.equal(idle.status, 1, 'an install that ends without the tools fails the run');
        assert.match(idle.stderr, /ended without these build tools/);

        // The workspace's own range of a build tool
        fs.writeFileSync(manifest, text.replace(`"webpack": "${neo.buildTools.webpack}"`, '"webpack": "5.0.0"'));
        assert.equal(addTools(working).status, 0);
        assert.equal(JSON.parse(read()).devDependencies.webpack, '5.0.0', 'a range the workspace declares stays');
        fs.writeFileSync(manifest, text);

        // An entry whose run is gone
        const gone = `${spawnSync(process.execPath, ['-e', '']).pid}-1`;

        remove();
        fs.mkdirSync(lockDir, {recursive: true});
        fs.writeFileSync(path.join(lockDir, gone), '');
        assert.equal(addTools(working).status, 0, 'a run that is gone holds no lock');
        assert.deepEqual(present(), tools);
        assert.deepEqual(fs.readdirSync(lockDir), [], 'and the lock folder is empty again');

        // Two runs at once: one installs, the other waits for it and finds the tools
        remove();
        runs = npmRuns();

        const
            start = pause => {
                const
                    {env, ...spawnOptions} = options(slow),
                    run   = {out: ''},
                    child = spawn(process.execPath, [...(pause ? ['-r', pauser] : []), 'buildScripts/addBuildTools.mjs'],
                        {...spawnOptions, env: {...env, ...pause}});

                child.stdout.on('data', chunk => run.out += chunk);
                run.done = new Promise(resolve => child.on('close', status => resolve(Object.assign(run, {status}))));
                run.kill = () => child.kill('SIGKILL');
                return run
            },
            first = start();

        await new Promise(resolve => setTimeout(resolve, 400));

        let [one, two] = await Promise.all([first.done, start().done]);

        assert.deepEqual([one.status, two.status], [0, 0], 'two runs at once both end well');
        assert.equal(npmRuns(), runs + 1, 'with one install between them');
        assert.match(two.out, /Waiting for the run that adds the build tools/, 'the second one waited');
        assert.deepEqual(present(), tools);
        assert.equal(read(), text, 'and package.json is as one run leaves it');

        // One run stopped inside the step that takes the lock, and a second run started beside it. The second one gets
        // the time to wait or to start npm before the first goes on.
        const
            until  = async (what, condition) => {
                const end = Date.now() + 20000;

                while (!condition()) {
                    assert.ok(Date.now() < end, what);
                    await new Promise(resolve => setTimeout(resolve, 20))
                }
            },
            paused = async (name, at, pattern, settled, more, second = start) => {
                const
                    file    = path.join(root, `${name}.paused`),
                    stopped = start({PAUSE_AT: at, PAUSE_FILE: file, PAUSE_PATH: pattern, ...more});

                await until(`${name}: the first run reaches ${at}`, () => fs.existsSync(file));

                const beside = second();

                await until(`${name}: the second run waits or installs`, () => settled(beside));
                fs.writeFileSync(`${file}.go`, '');

                return Promise.all([stopped.done, beside.done])
            };

        // Both find an entry whose run is gone, and the first is stopped before it removes what it found
        remove();
        runs = npmRuns();
        fs.writeFileSync(path.join(lockDir, gone), '');
        [one, two] = await paused('gone', 'rmSync', `\\.neo-build-tools\\.lock(/${gone})?$`,
            beside => /Waiting for the run/.test(beside.out) || npmRuns() > runs);

        assert.deepEqual([one.status, two.status], [0, 0], 'two runs that find a run gone both end well');
        assert.equal(npmRuns(), runs + 1, 'and only one of them installs');
        assert.deepEqual(fs.readdirSync(lockDir), [], 'and no entry stays');

        // The first is stopped before it writes its entry, and goes on while the second one installs
        remove();
        runs = npmRuns();
        [one, two] = await paused('entry', 'writeFileSync', '\\.neo-build-tools\\.lock/\\d+-\\d+$', () => npmRuns() > runs);

        assert.deepEqual([one.status, two.status], [0, 0], 'a run that arrives during an install ends well');
        assert.equal(npmRuns(), runs + 1, 'and starts no second one');

        // The first is stopped inside its write of the new package.json, with the written file empty: a run beside it
        // waits for the writer
        const
            bare    = JSON.parse(text),
            draft   = `${manifest}.neo-build-tools.tmp`,
            written = '/package\\.json(\\.neo-build-tools\\.tmp)?$',
            waiting = beside => 'status' in beside || /Waiting for the run/.test(beside.out),
            strip   = () => {
                fs.writeFileSync(manifest, JSON.stringify(bare, null, 4) + '\n');
                remove();
                runs = npmRuns()
            };

        tools.forEach(name => delete bare.devDependencies[name]);
        strip();
        [one, two] = await paused('manifest', 'writeFileSync', written, waiting, {PAUSE_EMPTY: '1'});

        assert.deepEqual([one.status, two.status], [0, 0], 'a run that arrives during the write of package.json ends well');
        assert.match(two.out, /Waiting for the run that adds the build tools/, 'it waited for the writer');
        assert.equal(npmRuns(), runs + 1, 'with one install between them');
        assert.equal(read(), text, 'and package.json is as one run leaves it');

        // The same stop, met through npm itself. npm reads package.json before it starts a script, so no check inside
        // the loader can cover that read: the manifest has to be whole at every moment of the write.
        const
            npmFile = process.env.PATH.split(path.delimiter).map(folder => path.join(folder, 'npm')).find(file => fs.existsSync(file)),
            viaNpm  = () => {
                const
                    run   = {out: ''},
                    child = spawn(npmFile, ['run', 'add-build-tools'], options(slow));

                child.stdout.on('data', chunk => run.out += chunk);
                child.stderr.on('data', chunk => run.out += chunk);
                run.done = new Promise(resolve => child.on('close', status => resolve(Object.assign(run, {status}))));
                return run
            };

        strip();
        [one, two] = await paused('npm', 'writeFileSync', written, waiting, {PAUSE_EMPTY: '1'}, viaNpm);

        assert.doesNotMatch(two.out, /EJSONPARSE/, 'npm finds a whole package.json during the write');
        assert.deepEqual([one.status, two.status], [0, 0], 'an npm run that arrives during the write of package.json ends well');
        assert.match(two.out, /Waiting for the run that adds the build tools/, 'its loader waited for the writer');
        assert.equal(npmRuns(), runs + 1, 'with one install between them');
        assert.equal(read(), text, 'and package.json is as one run leaves it');

        // A platform that refuses the rename while another process holds the manifest: the text goes in place, and the
        // draft of this run and one left by a run that was killed are both gone
        strip();
        fs.writeFileSync(draft, 'left by a run that was killed');

        const refused = spawnSync(process.execPath, ['-r', refuser, 'buildScripts/addBuildTools.mjs'], options(working));

        assert.equal(refused.status, 0, 'a refused rename does not fail the run');
        assert.equal(read(), text, 'the tools are declared in place');
        assert.equal(fs.existsSync(draft), false, 'and no draft stays beside package.json');

        // The first run is killed alone and its npm goes on: a run beside it waits for that npm
        remove();
        runs = npmRuns();

        const killed = start();

        await until('the first run starts npm', () => npmRuns() > runs);
        await new Promise(resolve => setTimeout(resolve, 100));
        killed.kill();
        [one, two] = await Promise.all([killed.done, start().done]);

        assert.equal(one.status, null, 'the first run was killed');
        assert.equal(two.status, 0, 'a run beside an npm whose run was killed ends well');
        assert.equal(npmRuns(), runs + 1, 'and starts no second npm');
        assert.match(two.out, /Waiting for the run that adds the build tools/, 'it waited for that npm');
        assert.deepEqual(present(), tools);
        assert.deepEqual(fs.readdirSync(lockDir), [], 'and no entry stays');

        // The two decisions as data
        assert.deepEqual(missingBuildTools({devDependencies: {a: '^1'}, neo: {buildTools: {a: '^2', b: '^3', c: '^4'}}}, name => name === 'c'),
            {missing: ['a', 'b'], undeclared: {b: '^3'}}, 'an installed tool is left alone, a declared range is not replaced');
        assert.deepEqual(missingBuildTools({}, () => false), {missing: [], undeclared: {}}, 'no recipe, nothing to add');
        assert.equal(declareTools('{\r\n  "name": "x"\r\n}\r\n', {b: '^3'}),
            '{\r\n  "name": "x",\r\n  "devDependencies": {\r\n    "b": "^3"\r\n  }\r\n}\r\n', 'the indent and the line ending stay')
    }

    // ── --docs: a page, a config and the entry; the docs app itself stays in the engine ─────────────────────────────
    {
        run('withdocs', '--docs');

        const
            docs    = path.join(root, 'withdocs/docs'),
            read    = file => fs.readFileSync(path.join(docs, file), 'utf-8'),
            entry   = read('app.mjs'),
            [, view] = entry.match(/^import Viewport from '(.+)';\n/);

        assert.deepEqual(fs.readdirSync(docs).sort(), ['app.mjs', 'index.html', 'neo-config.json'], '--docs copies no app');
        assert.ok(fs.existsSync(path.join(docs, view)), `the entry opens a view the engine has: ${view}`);
        assert.ok(entry.includes("Neo.app({mainView: Viewport, name: 'Docs'})"), 'and starts it');
        assert.equal(read('index.html'), '<title>Neo Docs</title><script src="../src/MicroLoader.mjs" type="module"></script>', "the page is the engine's with standard ../src/MicroLoader.mjs");
        assert.deepEqual(JSON.parse(read('neo-config.json')), {
            appPath         : '../../docs/app.mjs',
            basePath        : '../',
            mainPath        : '../node_modules/neo.mjs/src/Main.mjs',
            mainThreadAddons: ['DragDrop', 'LocalStorage', 'Navigator', 'ResizeObserver', 'Stylesheet'],
            themes          : ['neo-theme-neo-dark', 'neo-theme-neo-light', 'neo-theme-light', 'neo-theme-dark'],
            themeStorageKey : 'docsTheme',
            workerBasePath  : '../node_modules/neo.mjs/src/worker/'
        }, "the config propagates Engine themes, LocalStorage, and themeStorageKey with workspace paths");

        const templatePath  = fileURLToPath(new URL('../resources/MicroLoader.mjs', import.meta.url)),
              templateBytes = fs.readFileSync(templatePath),
              loaderBytes   = fs.readFileSync(path.join(root, 'withdocs/src/MicroLoader.mjs')),
              loaderSource  = loaderBytes.toString('utf-8');
        assert.ok(loaderBytes.equals(templateBytes), 'workspace src/MicroLoader.mjs matches resources/MicroLoader.mjs byte-for-byte');
        assert.equal(loaderSource.trim().split('\n').length, 4, 'MicroLoader.mjs stays minimal at 4 lines');
        assert.match(loaderSource, /import\(new URL\('\.\/neo-config\.json', document\.baseURI\)\.href, \{with: \{type: 'json'\}\}\)/, 'MicroLoader.mjs loads neo-config.json relative to document.baseURI');
        assert.doesNotMatch(loaderSource, /resolveStartTheme|loadThemeCatalog|localStorage|matchMedia|fetch\(/, 'MicroLoader.mjs keeps theme resolution out of Main (owned by Engine App worker)');

        for (const folder of ['dist/development/docs', 'dist/production/docs', 'resources/lib']) {
            assert.equal(exists('withdocs', folder), false, `--docs adds no ${folder}`)
        }
    }

    // ── Fail fast on npm install or theme build errors ──────────────────────────────────────────────────────────────
    {
        const failBin = path.join(root, 'fail-bin');
        write(path.join(failBin, 'npm'), '#!/bin/sh\nexit 7\n');
        fs.chmodSync(path.join(failBin, 'npm'), 0o755);

        const portfolioRoot = fs.mkdtempSync(path.join(root, 'unattended-portfolio-')),
              portfolio     = spawnSync(process.execPath, [generator, '--template', 'portfolio', '--no-agent', '-s', 'false'], {
                  cwd: portfolioRoot, encoding: 'utf8', env: {...process.env, PATH: failBin + path.delimiter + process.env.PATH}
              });

        assert.equal(portfolio.status, 7, 'portfolio defaults reach the installer without prompting');
        assert.ok(fs.existsSync(path.join(portfolioRoot, 'portfolio/apps/portfolio/view/Viewport.mjs')));

        // AC-1 (standard scaffold): failing npm install aborts immediately without falling through to theme-map.json
        const failInstall = spawnSync(process.execPath, [
            generator, '-w', 'fail-npm', '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent'
        ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: failBin + path.delimiter + process.env.PATH}});

        assert.equal(failInstall.status, 7, 'standard scaffold exits with npm install failure status');
        assert.match(failInstall.stderr, /npm install failed \(exit 7\)/, 'stderr names the failed npm install step');
        assert.doesNotMatch(failInstall.stderr, /theme-map\.json/, 'stderr does not show the misleading theme-map.json diagnostic');

        // AC-1 (--agent-only): failing npm install aborts immediately without printing success summary
        const agentWorkspace = path.join(root, 'fail-agent-only');
        write(path.join(agentWorkspace, 'package.json'), JSON.stringify({name: 'existing', dependencies: {'neo.mjs': '14.2.0'}}));
        const failAgentOnly = spawnSync(process.execPath, [
            generator, '--agent-only', '-w', agentWorkspace
        ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: failBin + path.delimiter + process.env.PATH}});

        assert.equal(failAgentOnly.status, 7, '--agent-only exits with npm install failure status');
        assert.match(failAgentOnly.stderr, /npm install failed \(exit 7\)/, '--agent-only stderr names npm install failure');
        assert.doesNotMatch(failAgentOnly.stdout, /Added the coding-agent layer/, '--agent-only does not print misleading success summary');

        // AC-2 (theme build): failing themes.mjs aborts immediately with a theme-build diagnostic
        const failThemeWs = 'fail-theme';
        const engine = path.join(root, failThemeWs, 'node_modules/neo.mjs');
        write(path.join(engine, 'buildScripts/build/themes.mjs'), 'process.exit(3);\n');
        write(path.join(engine, 'src/DefaultConfig.mjs'), "export default {themes: ['neo-theme-dark']};\n");
        writeEngineFileServer(path.join(root, failThemeWs));

        const failTheme = spawnSync(process.execPath, [
            generator, '-w', failThemeWs, '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent'
        ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}});

        assert.equal(failTheme.status, 3, 'standard scaffold exits with theme build failure status');
        assert.match(failTheme.stderr, /theme build failed \(exit 3\)/, 'stderr names the failed theme build step');
        assert.doesNotMatch(failTheme.stderr, /theme-map\.json/, 'stderr does not fall through to theme-map.json diagnostic');
    }

    // ── Second-run safety in an existing workspace (#109) ───────────────────────────────────────────────────────────
    {
        const snapshotFiles = dir => {
            const out = new Map();
            const walk = current => {
                for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
                    if (entry.name === 'node_modules') continue;
                    const full = path.join(current, entry.name);
                    if (entry.isDirectory()) {
                        walk(full);
                    } else {
                        out.set(path.relative(dir, full), fs.readFileSync(full));
                    }
                }
            };
            walk(dir);
            return out;
        };

        const wsName = 'repeat-guard',
              wsDir  = path.join(root, wsName);

        // Seed stub engine in the workspace so fake npm succeeds and theme build completes
        const stubEngine = path.join(wsDir, 'node_modules/neo.mjs');
        write(path.join(stubEngine, 'buildScripts/build/themes.mjs'), `
            import fs from 'node:fs';
            import path from 'node:path';
            fs.mkdirSync('resources', {recursive: true});
            fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {'neo-theme-dark': ['theme-dark']}}));
            fs.mkdirSync('resources/css/neo-theme-dark', {recursive: true});
        `);
        write(path.join(stubEngine, 'src/DefaultConfig.mjs'), "export default {themes: ['neo-theme-dark']};\n");
        write(path.join(stubEngine, 'docs/index.html'), '<title>Neo Docs</title>\n');
        write(path.join(stubEngine, 'docs/neo-config.json'), '{}');
        writeEngineFileServer(wsDir);

        const noSkillsBin = path.join(root, 'no-skills-bin');
        write(path.join(noSkillsBin, 'npm'), '#!/bin/sh\nexit 0\n');
        write(path.join(noSkillsBin, 'npx'), '#!/bin/sh\necho "neo-agent-skills not installed" >&2\nexit 1\n');
        fs.chmodSync(path.join(noSkillsBin, 'npm'), 0o755);
        fs.chmodSync(path.join(noSkillsBin, 'npx'), 0o755);

        const okEnv = {...process.env, PATH: noSkillsBin + path.delimiter + process.env.PATH};
        const firstRun = spawnSync(process.execPath, [
            generator, '-w', wsName, '-n', 'FirstApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent', '--docs'
        ], {cwd: root, encoding: 'utf-8', env: okEnv});
        assert.equal(firstRun.status, 0, `first run succeeds: ${firstRun.stderr}`);

        // Edit package.json and FirstApp's Viewport to simulate user work
        const pkgPath = path.join(wsDir, 'package.json');
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        pkg.dependencies['custom-user-pkg'] = '1.2.3';
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 4) + '\n');
        const pkgBefore = fs.readFileSync(pkgPath);

        const viewportPath = path.join(wsDir, 'apps/firstapp/view/Viewport.mjs');
        fs.appendFileSync(viewportPath, '// user edit\n');

        // AC-1 & AC-2: repeating the same finished app exits 1 and leaves every file byte-identical
        const beforeSnap = snapshotFiles(wsDir);
        const dupRun = spawnSync(process.execPath, [
            generator, '-w', wsName, '-n', 'FirstApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent'
        ], {cwd: root, encoding: 'utf-8', env: okEnv});

        assert.equal(dupRun.status, 1, 'second run for existing app with neo-config.json exits 1');
        assert.match(dupRun.stderr, /apps[\\/]firstapp/i, 'stderr names the existing app folder');
        assert.match(dupRun.stderr, /another app name/i, 'stderr explains how to proceed');

        const afterSnap = snapshotFiles(wsDir);
        assert.deepEqual([...afterSnap.keys()].sort(), [...beforeSnap.keys()].sort(), 'no files added or removed on refused second run');
        for (const [rel, buf] of beforeSnap.entries()) {
            assert.ok(buf.equals(afterSnap.get(rel)), `${rel} is byte-identical after refused second run`);
        }

        // AC-3: adding a second app with DEFAULT flags after a --no-agent first run succeeds without local Skills binary,
        // keeps package.json byte-identical, and avoids a partial agent setup
        const secondAppRun = spawnSync(process.execPath, [
            generator, '-w', wsName, '-n', 'SecondApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false'
        ], {cwd: root, encoding: 'utf-8', env: okEnv});
        assert.equal(secondAppRun.status, 0, `second app run with default flags succeeds: ${secondAppRun.stderr}`);
        assert.ok(fs.existsSync(path.join(wsDir, 'apps/secondapp/neo-config.json')), 'new app was scaffolded');
        assert.ok(pkgBefore.equals(fs.readFileSync(pkgPath)), 'package.json is byte-identical after adding second app');
        assert.ok(!fs.existsSync(path.join(wsDir, 'CLAUDE.md')), 'no partial CLAUDE.md written in a --no-agent workspace');
        assert.ok(!fs.existsSync(path.join(wsDir, 'AGENTS.md')), 'no partial AGENTS.md written in a --no-agent workspace');
        assert.ok(!fs.existsSync(path.join(wsDir, '.mcp.json')), 'no partial .mcp.json written in a --no-agent workspace');
        assert.ok(!fs.existsSync(path.join(wsDir, '.codex/config.toml')), 'no partial .codex/config.toml written in a --no-agent workspace');
        const secondCfg = JSON.parse(fs.readFileSync(path.join(wsDir, 'apps/secondapp/neo-config.json'), 'utf-8'));
        assert.equal(secondCfg.useAiClient, undefined, 'SecondApp keeps workspace no-agent policy');
        const myApps = JSON.parse(fs.readFileSync(path.join(wsDir, 'buildScripts/myApps.json'), 'utf-8'));
        assert.ok(myApps.apps.includes('FirstApp') && myApps.apps.includes('SecondApp'), 'myApps.json lists both apps');

        // Individual workspace output protection: edited addon README, customized docs/neo-config.json, docs/index.html,
        // and customized src/MicroLoader.mjs survive a second --docs run without overwrite; missing files still restore.
        const addonReadmePath = path.join(wsDir, 'src/main/addon/README.md'),
              microLoaderPath = path.join(wsDir, 'src/MicroLoader.mjs'),
              docsPagePath    = path.join(wsDir, 'docs/index.html'),
              docsConfigPath  = path.join(wsDir, 'docs/neo-config.json'),
              docsEntryPath   = path.join(wsDir, 'docs/app.mjs');
        fs.appendFileSync(addonReadmePath, '\n// custom addon note\n');
        const addonReadmeBefore = fs.readFileSync(addonReadmePath);
        fs.appendFileSync(microLoaderPath, '\n// custom loader edit\n');
        const microLoaderBefore = fs.readFileSync(microLoaderPath);
        fs.appendFileSync(docsPagePath, '<!-- custom docs edit -->\n');
        const docsPageBefore = fs.readFileSync(docsPagePath);
        const customDocsCfg  = {...JSON.parse(fs.readFileSync(docsConfigPath, 'utf-8')), themeStorageKey: 'customDocsTheme'};
        fs.writeFileSync(docsConfigPath, JSON.stringify(customDocsCfg, null, 4));
        const docsConfigBefore = fs.readFileSync(docsConfigPath);
        fs.rmSync(docsEntryPath);

        const thirdAppRun = spawnSync(process.execPath, [
            generator, '-w', wsName, '-n', 'ThirdApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent', '--docs'
        ], {cwd: root, encoding: 'utf-8', env: okEnv});
        assert.equal(thirdAppRun.status, 0, `third app --docs run succeeds: ${thirdAppRun.stderr}`);
        assert.ok(microLoaderBefore.equals(fs.readFileSync(microLoaderPath)), 'edited src/MicroLoader.mjs was not overwritten');
        assert.ok(addonReadmeBefore.equals(fs.readFileSync(addonReadmePath)), 'edited src/main/addon/README.md was not overwritten');
        assert.ok(docsPageBefore.equals(fs.readFileSync(docsPagePath)), 'edited docs/index.html was not overwritten');
        assert.ok(docsConfigBefore.equals(fs.readFileSync(docsConfigPath)), 'edited docs/neo-config.json was not overwritten');
        assert.ok(fs.existsSync(docsEntryPath), 'missing docs/app.mjs was restored');

        // Customize the restored docs/app.mjs and remove src/MicroLoader.mjs; a fourth --docs rerun restores the
        // missing loader while preserving both edited docs/app.mjs and edited docs/neo-config.json byte-for-byte.
        fs.appendFileSync(docsEntryPath, '\n// custom docs entry edit\n');
        const docsEntryBefore = fs.readFileSync(docsEntryPath);
        fs.rmSync(microLoaderPath);
        const fourthAppRun = spawnSync(process.execPath, [
            generator, '-w', wsName, '-n', 'FourthApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent', '--docs'
        ], {cwd: root, encoding: 'utf-8', env: okEnv});
        assert.equal(fourthAppRun.status, 0, `fourth app --docs run succeeds: ${fourthAppRun.stderr}`);
        assert.ok(fs.existsSync(microLoaderPath), 'missing MicroLoader.mjs was restored');
        assert.ok(docsEntryBefore.equals(fs.readFileSync(docsEntryPath)), 'edited docs/app.mjs stayed intact across fourth run');
        assert.ok(docsConfigBefore.equals(fs.readFileSync(docsConfigPath)), 'edited docs/neo-config.json stayed intact across fourth run');

        // AC-4: after a failed install, repeating the same command completes and lists the app once in myApps.json
        const retryWs   = 'retry-after-fail',
              retryDir  = path.join(root, retryWs),
              retryBin  = path.join(root, 'fail-bin'),
              retryEng  = path.join(retryDir, 'node_modules/neo.mjs');
        write(path.join(retryEng, 'buildScripts/build/themes.mjs'), `
            import fs from 'node:fs';
            fs.mkdirSync('resources', {recursive: true});
            fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {'neo-theme-dark': ['theme-dark']}}));
            fs.mkdirSync('resources/css/neo-theme-dark', {recursive: true});
        `);
        write(path.join(retryEng, 'src/DefaultConfig.mjs'), "export default {themes: ['neo-theme-dark']};\n");
        writeEngineFileServer(retryDir);

        const failedFirst = spawnSync(process.execPath, [
            generator, '-w', retryWs, '-n', 'RetryApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent'
        ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: retryBin + path.delimiter + process.env.PATH}});
        assert.equal(failedFirst.status, 7, 'first run fails at npm install');
        assert.ok(!fs.existsSync(path.join(retryDir, 'apps/retryapp/neo-config.json')), 'neo-config.json not written yet');

        // Simulate user edits after the failed install (including ViewportController.mjs)
        const retryCtrlPath = path.join(retryDir, 'apps/retryapp/view/ViewportController.mjs'),
              retryViewPath = path.join(retryDir, 'apps/retryapp/view/Viewport.mjs');
        fs.appendFileSync(retryCtrlPath, '// custom controller edit\n');
        fs.appendFileSync(retryViewPath, '// custom viewport edit\n');
        const retryCtrlBefore = fs.readFileSync(retryCtrlPath),
              retryViewBefore = fs.readFileSync(retryViewPath);

        const retrySecond = spawnSync(process.execPath, [
            generator, '-w', retryWs, '-n', 'RetryApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent'
        ], {cwd: root, encoding: 'utf-8', env: okEnv});
        assert.equal(retrySecond.status, 0, `retry after failed install completes: ${retrySecond.stderr}`);
        assert.ok(fs.existsSync(path.join(retryDir, 'apps/retryapp/neo-config.json')), 'retry wrote neo-config.json');
        assert.ok(retryCtrlBefore.equals(fs.readFileSync(retryCtrlPath)), 'edited ViewportController.mjs preserved across interrupted retry');
        assert.ok(retryViewBefore.equals(fs.readFileSync(retryViewPath)), 'edited Viewport.mjs preserved across interrupted retry');
        const retryApps = JSON.parse(fs.readFileSync(path.join(retryDir, 'buildScripts/myApps.json'), 'utf-8'));
        assert.equal(retryApps.apps.filter(a => a === 'RetryApp').length, 1, 'myApps.json lists RetryApp exactly once');
        assert.doesNotMatch(retrySecond.stdout, /Overriding/, 'no Overriding warning printed');
    }

    // ── --agent-only --sync & --force-agents-md CLI contract ────────────────────────────────────────────────────
    {
        const syncBin        = path.join(root, 'sync-bin'),
              syncLog        = path.join(root, 'sync-calls.log'),
              npmWorkerPath  = path.join(root, 'sync-npm-worker.mjs'),
              targetVersion  = AGENT_SKILLS_RANGE.replace(/^[\^~=]\s*/, '');

        // Simulated npm install: resolves declared neo-agent-skills range into node_modules and runs prepare links.
        write(npmWorkerPath, [
            "import fs from 'node:fs';",
            "const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));",
            "const range = pkg.devDependencies?.['neo-agent-skills'] ?? pkg.dependencies?.['neo-agent-skills'] ?? '';",
            "const ver = range.replace(/^[\\^~>=]+\\s*/, '') || '0.0.0';",
            "fs.mkdirSync('node_modules/neo-agent-skills', {recursive: true});",
            "fs.writeFileSync('node_modules/neo-agent-skills/package.json', JSON.stringify({name: 'neo-agent-skills', version: ver}) + '\\n');",
            "if (pkg.scripts?.prepare?.includes('neo-agent-skills-materialize')) {",
            "    fs.mkdirSync('.agents/skills/neo-app-authoring', {recursive: true});",
            "    fs.mkdirSync('.claude/skills/neo-app-authoring', {recursive: true});",
            "}"
        ].join('\n'));

        write(path.join(syncBin, 'npm'), [
            '#!/bin/sh',
            'echo npm >> "$SYNC_CALL_LOG"',
            `"${process.execPath}" "${npmWorkerPath}"`,
            'exit 0',
            ''
        ].join('\n'));
        write(path.join(syncBin, 'npx'), [
            '#!/bin/sh',
            'echo npx >> "$SYNC_CALL_LOG"',
            'printf "# Fresh AGENTS.md\\n" > AGENTS.md',
            'exit 0',
            ''
        ].join('\n'));
        fs.chmodSync(path.join(syncBin, 'npm'), 0o755);
        fs.chmodSync(path.join(syncBin, 'npx'), 0o755);

        const syncEnv    = {...process.env, SYNC_CALL_LOG: syncLog, PATH: syncBin + path.delimiter + process.env.PATH},
              readCalls  = () => fs.existsSync(syncLog) ? fs.readFileSync(syncLog, 'utf-8').split('\n').filter(Boolean) : [],
              resetCalls = () => fs.rmSync(syncLog, {force: true});

        // Flag validation: --sync without --agent-only, --force-agents-md without --agent-only --sync
        const syncAlone = spawnSync(process.execPath, [generator, '--sync', '-w', 'any'], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(syncAlone.status, 1, '--sync without --agent-only fails fast');
        assert.match(syncAlone.stderr, /--sync requires --agent-only/);

        const forceAlone = spawnSync(process.execPath, [generator, '--force-agents-md', '-w', 'any'], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(forceAlone.status, 1, '--force-agents-md without --agent-only --sync fails fast');
        assert.match(forceAlone.stderr, /--force-agents-md requires --agent-only --sync/);

        const forceWithoutSync = spawnSync(process.execPath, [generator, '--agent-only', '--force-agents-md', '-w', 'any'], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(forceWithoutSync.status, 1, '--agent-only --force-agents-md without --sync fails fast');
        assert.match(forceWithoutSync.stderr, /--force-agents-md requires --agent-only --sync/);

        const syncWithSkip = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '--skip-install', '-w', 'any'], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(syncWithSkip.status, 1, '--agent-only --sync --skip-install fails fast');
        assert.match(syncWithSkip.stderr, /--agent-only .*--skip-install/);
        assert.deepEqual(readCalls(), [], 'rejected flag combos invoke neither npm nor npx');

        // End-to-end --agent-only --sync on a stale workspace
        const syncWs = path.join(root, 'cli-sync-ws');
        write(path.join(syncWs, 'package.json'), JSON.stringify({
            name           : 'cli-sync-ws',
            scripts        : {prepare: 'husky'},
            devDependencies: {'neo-agent-skills': '^2.10.0'}
        }, null, 4) + '\n');
        write(path.join(syncWs, 'AGENTS.md'), '# My Custom AGENTS\n');
        write(path.join(syncWs, '.codex/config.toml'), '[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n');
        write(path.join(syncWs, '.mcp.json'), JSON.stringify({mcpServers: {custom: {command: 'npx', args: ['-y', 'custom-mcp']}}}, null, 4) + '\n');

        const run1 = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', syncWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(run1.status, 0, `first --agent-only --sync succeeds: ${run1.stderr}`);
        assert.match(run1.stdout, /Synced the coding-agent layer:/);
        assert.match(run1.stdout, /preserved:.*AGENTS\.md/);
        assert.deepEqual(readCalls(), ['npm'], 'first sync runs npm install and skips npx when AGENTS.md exists');
        assert.equal(JSON.parse(fs.readFileSync(path.join(syncWs, 'package.json'), 'utf-8')).devDependencies['neo-agent-skills'], AGENT_SKILLS_RANGE);
        assert.equal(JSON.parse(fs.readFileSync(path.join(syncWs, 'package.json'), 'utf-8')).scripts.prepare, 'husky && neo-agent-skills-materialize --audience app');
        assert.equal(fs.readFileSync(path.join(syncWs, 'AGENTS.md'), 'utf-8'), '# My Custom AGENTS\n', 'customized AGENTS.md preserved');
        assert.match(fs.readFileSync(path.join(syncWs, '.codex/config.toml'), 'utf-8'), /\[mcp_servers\.custom\]/);
        assert.match(fs.readFileSync(path.join(syncWs, '.codex/config.toml'), 'utf-8'), new RegExp(`\\[mcp_servers\\.neural-link\\][\\s\\S]*${NEURAL_LINK_PACKAGE}`));

        // Second run: 0 file changes, npm install still runs, AGENTS.md never regenerated, files stay byte-identical
        const beforeRun2 = Object.fromEntries(
            ['package.json', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.mcp.json', '.codex/config.toml', '.vscode/mcp.json', '.cursor/mcp.json']
                .map(rel => [rel, fs.readFileSync(path.join(syncWs, rel), 'utf-8')])
        );
        const run2 = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', syncWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(run2.status, 0, `second --agent-only --sync succeeds: ${run2.stderr}`);
        assert.match(run2.stdout, /Agent layer is already up to date \(0 changes\)\./);
        assert.deepEqual(readCalls(), ['npm', 'npm'], 'second sync still runs npm install and never spawns npx');
        for (const [rel, content] of Object.entries(beforeRun2)) {
            assert.equal(fs.readFileSync(path.join(syncWs, rel), 'utf-8'), content, `${rel} stays byte-identical on second CLI sync`);
        }

        // Third run with --force-agents-md: warns and regenerates AGENTS.md
        const run3 = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '--force-agents-md', '-w', syncWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
        assert.equal(run3.status, 0, `--force-agents-md succeeds: ${run3.stderr}`);
        assert.match(run3.stderr, /overwriting existing AGENTS\.md.*--force-agents-md/);
        assert.match(run3.stdout, /Synced the coding-agent layer: AGENTS\.md/);
        assert.deepEqual(readCalls(), ['npm', 'npm', 'npm', 'npx'], '--force-agents-md runs npm install and regenerates AGENTS.md through npx');
        assert.equal(fs.readFileSync(path.join(syncWs, 'AGENTS.md'), 'utf-8'), '# Fresh AGENTS.md\n');

        // Real-world sync cases: teammate-pulled package.json with stale node_modules
        {
            resetCalls();
            const pulledWs = path.join(root, 'sync-pulled-ws');
            write(path.join(pulledWs, 'package.json'), JSON.stringify({
                name           : 'pulled-ws',
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': AGENT_SKILLS_RANGE}
            }, null, 4) + '\n');
            write(path.join(pulledWs, 'node_modules/neo-agent-skills/package.json'), JSON.stringify({name: 'neo-agent-skills', version: '2.10.0'}) + '\n');
            write(path.join(pulledWs, 'AGENTS.md'), '# AGENTS\n');

            const res = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', pulledWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
            assert.equal(res.status, 0, res.stderr);
            assert.deepEqual(readCalls(), ['npm'], 'runs npm install even when package.json range was already bumped');
            assert.equal(
                JSON.parse(fs.readFileSync(path.join(pulledWs, 'node_modules/neo-agent-skills/package.json'), 'utf-8')).version,
                targetVersion,
                'brings stale node_modules/neo-agent-skills up to the declared range'
            );
        }

        // Real-world sync cases: deleted gitignored .agents/skills and .claude/skills with unchanged package.json
        {
            resetCalls();
            fs.rmSync(path.join(syncWs, '.agents'), {recursive: true, force: true});
            fs.rmSync(path.join(syncWs, '.claude'), {recursive: true, force: true});
            assert.equal(fs.existsSync(path.join(syncWs, '.agents/skills')), false);
            assert.equal(fs.existsSync(path.join(syncWs, '.claude/skills')), false);

            const res = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', syncWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
            assert.equal(res.status, 0, res.stderr);
            assert.deepEqual(readCalls(), ['npm'], 'runs npm install even with 0 manifest changes');
            assert.ok(fs.existsSync(path.join(syncWs, '.agents/skills/neo-app-authoring')), 'restores .agents/skills');
            assert.ok(fs.existsSync(path.join(syncWs, '.claude/skills/neo-app-authoring')), 'restores .claude/skills');
        }

        // Real-world sync cases: JSONC .vscode/mcp.json with comment is skipped honestly, never counted as preserved
        {
            resetCalls();
            const jsoncWs   = path.join(root, 'sync-jsonc-ws'),
                  jsoncBody = '{\n    // team database server\n    "servers": {\n        "db": {"type": "stdio", "command": "npx", "args": ["-y", "db-mcp"]}\n    }\n}\n';

            write(path.join(jsoncWs, 'package.json'), JSON.stringify({
                name           : 'jsonc-ws',
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': AGENT_SKILLS_RANGE}
            }, null, 4) + '\n');
            write(path.join(jsoncWs, 'AGENTS.md'), '# AGENTS\n');
            write(path.join(jsoncWs, 'CLAUDE.md'), '@AGENTS.md\n');
            write(path.join(jsoncWs, 'GEMINI.md'), '@AGENTS.md\n');
            write(path.join(jsoncWs, '.mcp.json'), JSON.stringify({mcpServers: {'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}}, null, 4) + '\n');
            write(path.join(jsoncWs, '.codex/config.toml'), `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`);
            write(path.join(jsoncWs, '.cursor/mcp.json'), JSON.stringify({mcpServers: {'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}}, null, 4) + '\n');
            write(path.join(jsoncWs, '.vscode/mcp.json'), jsoncBody);

            const res = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', jsoncWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
            assert.equal(res.status, 0, res.stderr);
            assert.equal(fs.readFileSync(path.join(jsoncWs, '.vscode/mcp.json'), 'utf-8'), jsoncBody, 'JSONC .vscode/mcp.json stays untouched');
            assert.equal(fs.readFileSync(path.join(jsoncWs, '.vscode/mcp.json'), 'utf-8').includes('neural-link'), false, 'neural-link is not injected into JSONC');
            assert.match(res.stderr, /\.vscode\/mcp\.json/, 'stderr explicitly names .vscode/mcp.json');
            assert.match(res.stderr, /neural-link.*not added/i, 'stderr explicitly reports neural-link was not added');
            assert.match(res.stdout, /skipped.*\.vscode\/mcp\.json/i, 'stdout reports .vscode/mcp.json as skipped');
            assert.doesNotMatch(res.stdout, /already up to date/i, 'stdout does not claim already up to date when a config was skipped');
            assert.doesNotMatch(res.stdout, /preserved:.*\.vscode\/mcp\.json/i, 'stdout never lists unparseable .vscode/mcp.json under preserved');
        }

        // Real-world sync cases: inline TOML in .codex/config.toml, open `>=` range, and 2-space package.json
        {
            resetCalls();
            const tomlWs    = path.join(root, 'sync-toml-open-ws'),
                  inlineCfg = '[mcp_servers]\nneural-link = { command = "npx", args = ["-y", "neo-neural-link"] }\n';

            write(path.join(tomlWs, 'package.json'), JSON.stringify({
                name           : 'toml-open-ws',
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': '>=2.33.1'}
            }, null, 2) + '\n');
            write(path.join(tomlWs, 'AGENTS.md'), '# AGENTS\n');
            write(path.join(tomlWs, '.codex/config.toml'), inlineCfg);

            const res = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', tomlWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
            assert.equal(res.status, 0, res.stderr);
            assert.equal(fs.readFileSync(path.join(tomlWs, '.codex/config.toml'), 'utf-8'), inlineCfg, 'inline TOML neural-link is kept untouched with no duplicate');
            assert.equal(JSON.parse(fs.readFileSync(path.join(tomlWs, 'package.json'), 'utf-8')).devDependencies['neo-agent-skills'], '>=2.33.1', 'open >= range is preserved');

            // 2-space package.json with stale range updates only the version line and preserves 2-space indent
            const indentWs   = path.join(root, 'sync-indent-cli-ws'),
                  twoSpace   = JSON.stringify({
                      name           : 'indent-cli-ws',
                      version        : '1.0.0',
                      private        : true,
                      scripts        : {prepare: 'neo-agent-skills-materialize --audience app', start: 'a'},
                      devDependencies: {'neo-agent-skills': '^2.10.0'}
                  }, null, 2) + '\n';

            write(path.join(indentWs, 'package.json'), twoSpace);
            write(path.join(indentWs, 'AGENTS.md'), '# AGENTS\n');

            const indentRes = spawnSync(process.execPath, [generator, '--agent-only', '--sync', '-w', indentWs], {cwd: root, encoding: 'utf-8', env: syncEnv});
            assert.equal(indentRes.status, 0, indentRes.stderr);
            const afterPkg   = fs.readFileSync(path.join(indentWs, 'package.json'), 'utf-8'),
                  beforeLns  = twoSpace.split('\n'),
                  afterLns   = afterPkg.split('\n'),
                  diffLns    = afterLns.filter((line, i) => line !== beforeLns[i]);
            assert.equal(diffLns.length, 1, 'updating 2-space package.json changes only 1 line');
            assert.equal(diffLns[0], `    "neo-agent-skills": "${AGENT_SKILLS_RANGE}"`);
        }
    }
} finally {
    fs.rmSync(root, {recursive: true, force: true})
}

console.log('neo-app first-run contract: ok');
