#!/usr/bin/env node
/**
 * @summary Contract checks for `npx neo-app --upgrade [--dry-run]`: verifies non-downgrading version classification
 * across Engine, devDependencies, neo.buildTools, and overrides (newer, prerelease, file:, github:, pin, and raised
 * dependency/override cases), exact historical script and companion helper (`buildScripts/server.mjs`,
 * `buildScripts/addBuildTools.mjs`) upgrades starting from real 13.4.1 and 14.0.0 workspaces, verification that every
 * file referenced by upgraded scripts exists in the workspace or Engine, single-mechanism MicroLoader SHA-256
 * classification, dry-run immutability, idempotency, `--skip-install`, default `.` workspace resolution, and fail-fast
 * error exits.
 */

import assert                       from 'node:assert/strict';
import {execFileSync, spawnSync}    from 'node:child_process';
import fs                           from 'node:fs';
import os                           from 'node:os';
import path                         from 'node:path';
import {fileURLToPath}              from 'node:url';
import {classifyVersionRange,
        shouldUpgradeRange}         from '../tasks/createAgentLayer.mjs';
import createPackageJson,
       {ADD_BUILD_TOOLS,
        buildPackageJsonSpec,
        FIRST_RUN}                  from '../tasks/createPackageJson.mjs';
import {buildServerScriptContent}   from '../tasks/createServerScript.mjs';
import upgradeWorkspace,
       {classifyMicroLoader,
        hasAgentLayer}              from '../tasks/upgradeWorkspace.mjs';

const
    repoRoot                  = fileURLToPath(new URL('..', import.meta.url)),
    generator                 = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    canonicalLoader           = fs.readFileSync(fileURLToPath(new URL('../resources/MicroLoader.mjs', import.meta.url)), 'utf-8'),
    canonicalAddBuildTools    = fs.readFileSync(fileURLToPath(new URL('../resources/addBuildTools.mjs', import.meta.url)), 'utf-8'),
    canonicalCopyExamples     = fs.readFileSync(fileURLToPath(new URL('../resources/copyExamples.mjs', import.meta.url)), 'utf-8'),
    legacyFetchLoader         = [
        "fetch('./neo-config.json').then(r => r.json()).then(d => {",
        "    self.Neo = {config: {...d}};",
        "    import(d.mainPath);",
        "});"
    ].join('\n') + '\n',
    root                      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-upgrade-')),
    write                     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    readJson                  = file => JSON.parse(fs.readFileSync(file, 'utf-8')),
    readLog                   = logFile => fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf-8').split('\n').filter(Boolean) : [],
    escapeRe                  = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    makeNpmBin                = (name, exitCode = 0) => {
        const dir = path.join(root, name);

        write(path.join(dir, 'npm'), [
            '#!/bin/sh',
            'echo "npm $*" >> "$CALL_LOG"',
            `exit ${exitCode}`,
            ''
        ].join('\n'));
        fs.chmodSync(path.join(dir, 'npm'), 0o755);
        return dir
    },
    stubThemesScript          = (workspace, exitCode = 0) => {
        write(path.join(workspace, 'node_modules/neo.mjs/buildScripts/build/themes.mjs'), [
            "import fs from 'node:fs';",
            "if (process.env.CALL_LOG) {",
            "    fs.appendFileSync(process.env.CALL_LOG, `themes ${process.argv.slice(2).join(' ')}\\n`);",
            "}",
            `process.exit(${exitCode});`
        ].join('\n') + '\n');
    },
    seedCurrentBuildScripts   = (workspace, appName = 'MyApp') => {
        write(path.join(workspace, 'buildScripts/server.mjs'), buildServerScriptContent(appName, os.EOL));
        write(path.join(workspace, 'buildScripts/addBuildTools.mjs'), canonicalAddBuildTools);
        write(path.join(workspace, 'buildScripts/copyExamples.mjs'), canonicalCopyExamples);
    },
    runCli                    = (cwd, binDir, logFile, ...args) => spawnSync(process.execPath, [generator, ...args], {
        cwd,
        encoding: 'utf-8',
        env     : {
            ...process.env,
            CALL_LOG: logFile,
            PATH    : binDir + path.delimiter + process.env.PATH
        }
    }),
    okBin                     = makeNpmBin('bin-ok', 0),
    failNpmBin                = makeNpmBin('bin-fail', 7),

    // Exact package.json manifest that create-app 13.4.1 (commit 13715b2) generated
    buildRelease1341Package   = (appName = 'MyApp', agent = false) => {
        const pkg = {
            name   : appName.toLowerCase(),
            version: '0.1.0',
            private: true,
            type   : 'module',
            scripts: {
                'add-config'         : 'node ./node_modules/neo.mjs/buildScripts/create/addConfig.mjs',
                'add-reactive-tags'  : 'node ./node_modules/neo.mjs/buildScripts/helpers/addReactiveTags.mjs',
                'build-all'          : 'node ./node_modules/neo.mjs/buildScripts/build/all.mjs -n',
                'build-all-questions': 'node ./node_modules/neo.mjs/buildScripts/build/all.mjs',
                'build-dist-esm'     : 'node ./node_modules/neo.mjs/buildScripts/build/esmodules.mjs',
                'build-highlightjs'  : 'node ./node_modules/neo.mjs/buildScripts/build/highlightJs.mjs',
                'build-themes'       : 'node ./node_modules/neo.mjs/buildScripts/build/themes.mjs',
                'build-threads'      : 'node ./node_modules/neo.mjs/buildScripts/webpack/buildThreads.mjs',
                'bundle-browser-deps': 'npm run bundle-parse5 && npm run bundle-marked && npm run bundle-mermaid && npm run bundle-monaco && npm run build-highlightjs',
                'bundle-marked'      : 'node ./node_modules/neo.mjs/buildScripts/build/marked.mjs',
                'bundle-mermaid'     : 'node ./node_modules/neo.mjs/buildScripts/build/mermaid.mjs',
                'bundle-monaco'      : 'node ./node_modules/neo.mjs/buildScripts/build/monaco.mjs',
                'bundle-parse5'      : 'node ./node_modules/neo.mjs/buildScripts/build/parse5.mjs',
                'check-reactive-tags': 'node ./node_modules/neo.mjs/buildScripts/helpers/checkReactiveTags.mjs',
                'copy-examples'      : 'node ./buildScripts/copyExamples.mjs',
                'create-app'         : 'node ./node_modules/neo.mjs/buildScripts/create/app.mjs',
                'create-app-minimal' : 'node ./node_modules/neo.mjs/buildScripts/create/appMinimal.mjs',
                'create-class'       : 'node ./node_modules/neo.mjs/buildScripts/create/class.mjs',
                'create-component'   : 'node ./node_modules/neo.mjs/buildScripts/create/component.mjs',
                'generate-docs-json' : 'node ./node_modules/neo.mjs/buildScripts/docs/generateDocsJson.mjs',
                postinstall          : 'cd node_modules/neo.mjs && npm i && npm run bundle-parse5 && npm run bundle-marked',
                'server-start'       : 'webpack serve -c ./node_modules/neo.mjs/buildScripts/webpack/webpack.server.config.mjs --open',
                test                 : 'playwright test -c node_modules/neo.mjs/test/playwright/playwright.config.mjs',
                'test-components'    : 'playwright test -c node_modules/neo.mjs/test/playwright/playwright.config.component.mjs',
                'test-e2e'           : 'playwright test -c node_modules/neo.mjs/test/playwright/playwright.config.e2e.mjs',
                'test-unit'          : 'playwright test -c node_modules/neo.mjs/test/playwright/playwright.config.unit.mjs',
                'watch-themes'       : 'node ./node_modules/neo.mjs/buildScripts/helpers/watchThemes.mjs'
            },
            dependencies: {
                'neo.mjs': '^13.4.0'
            },
            devDependencies: {
                '@fortawesome/fontawesome-free': '^7.3.1',
                '@playwright/test'             : '^1.63.0',
                acorn                          : '^8.19.0',
                astring                        : '^1.9.0',
                autoprefixer                   : '^10.6.1',
                chalk                          : '^6.0.1',
                commander                      : '^15.0.0',
                cssnano                        : '^9.3.2',
                envinfo                        : '^7.21.0',
                esbuild                        : '^0.28.2',
                'fast-glob'                    : '^3.3.3',
                'fs-extra'                     : '^11.4.1',
                'gray-matter'                  : '^4.0.3',
                'highlightjs-line-numbers.js'  : '^2.9.1',
                'html-minifier-terser'         : '^7.2.0',
                inquirer                       : '^14.2.3',
                'jsdoc-api'                    : '^9.3.6',
                'js-yaml'                      : '^5.4.3',
                marked                         : '^18.1.0',
                mermaid                        : '^12.1.0',
                'monaco-editor'                : '0.57.0',
                parse5                         : '^8.0.1',
                postcss                        : '^8.5.29',
                sass                           : '^1.105.1',
                semver                         : '^7.8.5',
                terser                         : '^5.51.2',
                url                            : '^0.11.4',
                webpack                        : '^5.111.1',
                'webpack-cli'                  : '^7.2.3',
                'webpack-dev-server'           : '^6.0.0',
                'webpack-hook-plugin'          : '^1.0.7',
                ws                             : '^8.22.0'
            },
            overrides: {
                dompurify    : '^3.4.17',
                'gray-matter': {'js-yaml': '^3.15.2'},
                katex        : '^0.18.2',
                'lodash-es'  : '^4.18.0'
            }
        };

        if (agent) {
            pkg.scripts.prepare                     = 'neo-agent-skills-materialize --audience app';
            pkg.devDependencies['neo-agent-skills'] = '^1.2.0';
            pkg.scripts                             = Object.fromEntries(Object.entries(pkg.scripts).sort(([a], [b]) => a.localeCompare(b)));
            pkg.devDependencies                     = Object.fromEntries(Object.entries(pkg.devDependencies).sort(([a], [b]) => a.localeCompare(b)));
        }

        return pkg
    },

    // Exact package.json manifest that create-app 14.0.0 (commit c6b5bd9) generated
    buildRelease1400Package   = (appName = 'MyApp', agent = false) => {
        const pkg = {
            name   : appName.toLowerCase(),
            version: '0.1.0',
            private: true,
            type   : 'module',
            scripts: {
                'add-config'         : 'node ./node_modules/neo.mjs/buildScripts/create/addConfig.mjs',
                'add-reactive-tags'  : 'node ./node_modules/neo.mjs/buildScripts/helpers/addReactiveTags.mjs',
                'build-all'          : 'node ./node_modules/neo.mjs/buildScripts/build/all.mjs -n',
                'build-all-questions': 'node ./node_modules/neo.mjs/buildScripts/build/all.mjs',
                'build-dist-esm'     : 'node ./node_modules/neo.mjs/buildScripts/build/esmodules.mjs',
                'build-highlightjs'  : 'node ./node_modules/neo.mjs/buildScripts/build/highlightJs.mjs',
                'build-themes'       : 'node ./node_modules/neo.mjs/buildScripts/build/themes.mjs',
                'build-threads'      : 'node ./node_modules/neo.mjs/buildScripts/webpack/buildThreads.mjs',
                'bundle-browser-deps': 'npm run bundle-parse5 && npm run bundle-marked && npm run bundle-mermaid && npm run bundle-monaco && npm run build-highlightjs',
                'bundle-marked'      : 'node ./node_modules/neo.mjs/buildScripts/build/marked.mjs',
                'bundle-mermaid'     : 'node ./node_modules/neo.mjs/buildScripts/build/mermaid.mjs',
                'bundle-monaco'      : 'node ./node_modules/neo.mjs/buildScripts/build/monaco.mjs',
                'bundle-parse5'      : 'node ./node_modules/neo.mjs/buildScripts/build/parse5.mjs',
                'check-reactive-tags': 'node ./node_modules/neo.mjs/buildScripts/helpers/checkReactiveTags.mjs',
                'copy-examples'      : 'node ./buildScripts/copyExamples.mjs',
                'create-app'         : 'node ./node_modules/neo.mjs/buildScripts/create/app.mjs',
                'create-app-minimal' : 'node ./node_modules/neo.mjs/buildScripts/create/appMinimal.mjs',
                'create-class'       : 'node ./node_modules/neo.mjs/buildScripts/create/class.mjs',
                'create-component'   : 'node ./node_modules/neo.mjs/buildScripts/create/component.mjs',
                'generate-docs-json' : 'node ./node_modules/neo.mjs/buildScripts/docs/generateDocsJson.mjs',
                postinstall          : 'cd node_modules/neo.mjs && npm i && npm run bundle-parse5 && npm run bundle-marked',
                'server-start'       : 'node ./buildScripts/server.mjs',
                'watch-themes'       : 'node ./node_modules/neo.mjs/buildScripts/helpers/watchThemes.mjs'
            },
            dependencies: {
                'neo.mjs': '^14.0.0'
            },
            devDependencies: {
                '@fortawesome/fontawesome-free': '^7.3.1',
                '@playwright/test'             : '^1.63.0',
                acorn                          : '^8.19.0',
                astring                        : '^1.9.0',
                autoprefixer                   : '^10.6.1',
                chalk                          : '^6.0.1',
                commander                      : '^15.0.0',
                cssnano                        : '^9.3.2',
                envinfo                        : '^7.21.0',
                esbuild                        : '^0.28.2',
                'fast-glob'                    : '^3.3.3',
                'fs-extra'                     : '^11.4.1',
                'gray-matter'                  : '^4.0.3',
                'highlight.js'                 : '^11.12.0',
                'highlightjs-line-numbers.js'  : '^2.9.1',
                'html-minifier-terser'         : '^7.2.0',
                inquirer                       : '^14.2.3',
                'jsdoc-api'                    : '^9.3.6',
                'js-yaml'                      : '^5.4.3',
                marked                         : '^18.1.0',
                mermaid                        : '^12.1.0',
                'monaco-editor'                : '0.57.0',
                parse5                         : '^8.0.1',
                postcss                        : '^8.5.29',
                semver                         : '^7.8.5',
                terser                         : '^5.51.2',
                url                            : '^0.11.4',
                webpack                        : '^5.111.1',
                'webpack-cli'                  : '^7.2.3',
                'webpack-hook-plugin'          : '^1.0.7',
                ws                             : '^8.22.0'
            },
            overrides: {
                dompurify    : '^3.4.17',
                'gray-matter': {'js-yaml': '^3.15.2'},
                katex        : '^0.18.2',
                'lodash-es'  : '^4.18.0'
            }
        };

        if (agent) {
            pkg.scripts.prepare                     = 'neo-agent-skills-materialize --audience app';
            pkg.devDependencies['neo-agent-skills'] = '^2.0.1';
            pkg.scripts                             = Object.fromEntries(Object.entries(pkg.scripts).sort(([a], [b]) => a.localeCompare(b)));
            pkg.devDependencies                     = Object.fromEntries(Object.entries(pkg.devDependencies).sort(([a], [b]) => a.localeCompare(b)));
        }

        return pkg
    },

    // Resolves Engine file existence against a sibling ../neo checkout when present, else the published npm tarball
    // matching the scaffold's pinned neo.mjs range (so the check works both locally and in CI).
    createEngineFileChecker   = () => {
        const siblingEngine = path.resolve(repoRoot, '../neo');

        if (fs.existsSync(path.join(siblingEngine, 'package.json'))) {
            try {
                if (readJson(path.join(siblingEngine, 'package.json')).name === 'neo.mjs') {
                    return relPath => fs.existsSync(path.join(siblingEngine, relPath))
                }
            } catch {
                // Fall back to npm tarball lookup
            }
        }

        const
            range        = buildPackageJsonSpec('MyApp', false).dependencies['neo.mjs'],
            viewText     = execFileSync('npm', ['view', `neo.mjs@${range}`, 'version', '--json'], {encoding: 'utf-8'}).trim(),
            version      = [].concat(JSON.parse(viewText)).at(-1),
            packDir      = path.join(root, 'engine-pack'),
            [{filename}] = (fs.mkdirSync(packDir, {recursive: true}),
                JSON.parse(execFileSync('npm', ['pack', `neo.mjs@${version}`, '--json', '--pack-destination', packDir], {encoding: 'utf-8'}))),
            entries      = new Set(
                execFileSync('tar', ['-tzf', path.join(packDir, filename)], {encoding: 'utf-8'})
                    .split('\n')
                    .filter(Boolean)
                    .map(entry => entry.replace(/^package\//, ''))
            );

        return relPath => entries.has(relPath)
    },

    // Verifies every file named by every script in package.json (and every engine import inside buildScripts/server.mjs)
    // exists either in the workspace or in the Engine, and every `npm run <script>` target exists in package.json.
    assertAllScriptTargetsExist = (ws, pkg, engineHasFile, label) => {
        const
            fileRefRe = /(?:^|[\s"'=])((?:\.\/)?(?:buildScripts|node_modules\/neo\.mjs)\/[\w./-]+\.(?:mjs|cjs|js|json))\b/g,
            npmRunRe  = /\bnpm run ([A-Za-z0-9:_-]+)/g;

        let checkedFiles = 0;

        for (const [scriptName, cmd] of Object.entries(pkg.scripts || {})) {
            for (const [, rawRef] of cmd.matchAll(fileRefRe)) {
                checkedFiles++;
                const normalized = rawRef.replace(/^\.\//, '');

                if (normalized.startsWith('node_modules/neo.mjs/')) {
                    const engineRel = normalized.slice('node_modules/neo.mjs/'.length);
                    assert.ok(engineHasFile(engineRel), `${label}: script "${scriptName}" names missing Engine file ${engineRel}`);
                } else {
                    const wsFile = path.join(ws, normalized);
                    assert.ok(fs.existsSync(wsFile), `${label}: script "${scriptName}" names missing workspace file ${normalized}`);
                }
            }

            for (const [, targetScript] of cmd.matchAll(npmRunRe)) {
                assert.ok(
                    Object.hasOwn(pkg.scripts, targetScript),
                    `${label}: script "${scriptName}" invokes missing npm script "${targetScript}"`
                );
            }
        }

        assert.ok(checkedFiles > 0, `${label}: expected at least one script file target to verify`);

        const serverScriptPath = path.join(ws, 'buildScripts/server.mjs');
        if (fs.existsSync(serverScriptPath)) {
            const serverSource = fs.readFileSync(serverScriptPath, 'utf-8');
            for (const [, engineRel] of serverSource.matchAll(/\.\.\/node_modules\/neo\.mjs\/([\w./-]+\.mjs)/g)) {
                assert.ok(engineHasFile(engineRel), `${label}: buildScripts/server.mjs imports missing Engine file ${engineRel}`);
            }
        }
    };

try {
    const engineHasFile = createEngineFileChecker();

    // ── Single source of truth: buildPackageJsonSpec matches createPackageJson.init on both agent settings ────────
    {
        for (const agent of [false, true]) {
            const
                ws   = path.join(root, `spec-check-${agent ? 'on' : 'off'}`),
                spec = buildPackageJsonSpec('MyApp', agent);

            fs.mkdirSync(ws, {recursive: true});
            createPackageJson.init('MyApp', ws, fs, os, path, agent);

            const written = readJson(path.join(ws, 'package.json'));

            assert.deepEqual(written, spec, `agent=${agent}: createPackageJson.init writes buildPackageJsonSpec verbatim`);
            assert.equal(hasAgentLayer(written), agent, `agent=${agent}: hasAgentLayer reflects workspace setting`);
            assert.equal(Object.keys(written.devDependencies).length, FIRST_RUN.size + (agent ? 1 : 0),
                `agent=${agent}: expected first-run devDependency count`);
            assert.equal(Object.keys(written.neo.buildTools).length, 15,
                `agent=${agent}: expected deferred buildTools count`);
            assert.ok(written.overrides['gray-matter']?.['js-yaml'],
                `agent=${agent}: includes nested gray-matter js-yaml override`);
        }
    }

    // ── Generalized non-downgrading version classifier ────────────────────────────────────────────────────────────
    {
        assert.equal(classifyVersionRange(undefined, '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange(null, '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('', '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('^13.4.0', '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('^14.2.9', '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('~14.2.0', '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('14.2.0', '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('=14.0.0', '^14.3.0'), 'upgrade');
        assert.equal(classifyVersionRange('0.57.0', '0.58.0'), 'upgrade');

        assert.equal(classifyVersionRange('^14.3.0', '^14.3.0'), 'up-to-date');
        assert.equal(classifyVersionRange('0.58.0', '0.58.0'), 'up-to-date');

        assert.equal(classifyVersionRange('^14.4.0', '^14.3.0'), 'kept-newer');
        assert.equal(classifyVersionRange('^14.10.0', '^14.3.0'), 'kept-newer');
        assert.equal(classifyVersionRange('15.0.0-alpha.1', '^14.3.0'), 'kept-newer');
        assert.equal(classifyVersionRange('^8.6.0', '^8.5.29'), 'kept-newer');
        assert.equal(classifyVersionRange('^3.16.0', '^3.15.2'), 'kept-newer');
        assert.equal(classifyVersionRange('^5.120.0', '^5.111.1'), 'kept-newer');

        assert.equal(classifyVersionRange('14.3.0', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('~14.3.0', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('14.3.0-rc.1', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('file:../neo', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('github:neomjs/neo#dev', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('workspace:*', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('>=14.0.0', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('*', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange('latest', '^14.3.0'), 'kept-custom');
        assert.equal(classifyVersionRange({'.': '^3.5.0'}, '^3.5.0'), 'kept-custom');

        assert.equal(shouldUpgradeRange('^14.2.0', '^14.3.0'), true);
        assert.equal(shouldUpgradeRange('^14.4.0', '^14.3.0'), false);
        assert.equal(shouldUpgradeRange('15.0.0-alpha.1', '^14.3.0'), false);
        assert.equal(shouldUpgradeRange('file:../neo', '^14.3.0'), false);
    }

    // ── Single-mechanism MicroLoader SHA-256 classification ───────────────────────────────────────────────────────
    {
        assert.deepEqual(classifyMicroLoader(canonicalLoader, canonicalLoader), {status: 'up-to-date'});
        assert.deepEqual(classifyMicroLoader(canonicalLoader.replaceAll('\n', '\r\n'), canonicalLoader), {status: 'up-to-date'});

        const fetchCheck = classifyMicroLoader(legacyFetchLoader, canonicalLoader);
        assert.equal(fetchCheck.status, 'upgrade');
        assert.equal(fetchCheck.variant, 'legacy fetch loader');

        // Any modified or unrecognized loader is preserved untouched (no fuzzy regex fallback)
        const modifiedImportLoader = [
            "import('./neo-config.json', {assert: {type: 'json'}}).then(({default: d}) => {",
            "    globalThis.Neo = {config: {...d}};",
            "    import(d.mainPath)",
            "})"
        ].join('\n') + '\n';

        assert.deepEqual(classifyMicroLoader(modifiedImportLoader, canonicalLoader), {status: 'skipped-local-edits'});

        const localEdit = [
            "// Custom telemetry bootstrap",
            "fetch('./neo-config.json').then(r => r.json()).then(d => {",
            "    d.customTelemetry = true;",
            "    globalThis.Neo = {config: {...d}};",
            "    import(d.mainPath);",
            "});"
        ].join('\n') + '\n';

        assert.deepEqual(classifyMicroLoader(localEdit, canonicalLoader), {status: 'skipped-local-edits'});
        assert.deepEqual(classifyMicroLoader('console.log("custom loader");\n', canonicalLoader), {status: 'skipped-local-edits'});
    }

    // ── Real 13.4.1 workspace upgrade (both agent = false and agent = true) ───────────────────────────────────────
    for (const agent of [false, true]) {
        const
            label           = `release-13.4.1-${agent ? 'agent-on' : 'agent-off'}`,
            ws              = path.join(root, `ws-${label}`),
            pkgPath         = path.join(ws, 'package.json'),
            loaderPath      = path.join(ws, 'src/MicroLoader.mjs'),
            serverPath      = path.join(ws, 'buildScripts/server.mjs'),
            addToolsPath    = path.join(ws, 'buildScripts/addBuildTools.mjs'),
            copyExPath      = path.join(ws, 'buildScripts/copyExamples.mjs'),
            appConfigPath   = path.join(ws, 'apps/myapp/neo-config.json'),
            customAppPath   = path.join(ws, 'apps/myapp/Custom.mjs'),
            customAppCode   = "export const customMarker = 'user-owned-13-4-1';\n",
            existingCopyEx  = '// existing 13.4.1 copyExamples.mjs\n',
            canonicalSpec   = buildPackageJsonSpec('MyApp', agent),
            logFile         = path.join(root, `calls-${label}.log`),
            pkg1341         = buildRelease1341Package('MyApp', agent);

        pkg1341.scripts.deploy = 'echo deploy-custom';
        const beforePkgText = JSON.stringify(pkg1341, null, 4) + os.EOL;

        write(pkgPath, beforePkgText);
        write(loaderPath, legacyFetchLoader);
        write(copyExPath, existingCopyEx);
        write(appConfigPath, JSON.stringify({appPath: '../../apps/myapp/app.mjs', basePath: '../../'}, null, 4) + '\n');
        write(customAppPath, customAppCode);
        stubThemesScript(ws, 0);

        // 1. --upgrade --dry-run plans all package, script, helper file, and loader updates without writing anything
        const dryRun = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);

        assert.equal(dryRun.status, 0, dryRun.stderr);
        assert.match(dryRun.stdout, new RegExp(`dependencies\\.neo\\.mjs: \\^13\\.4\\.0 → ${escapeRe(canonicalSpec.dependencies['neo.mjs'])}`));
        assert.match(dryRun.stdout, new RegExp(`devDependencies\\.cssnano: \\^9\\.3\\.2 → ${escapeRe(canonicalSpec.devDependencies.cssnano)}`));
        assert.match(dryRun.stdout, new RegExp(`devDependencies\\.inquirer: \\^14\\.2\\.3 → ${escapeRe(canonicalSpec.devDependencies.inquirer)}`));
        assert.match(dryRun.stdout, new RegExp(`devDependencies\\.mermaid: \\^12\\.1\\.0 → ${escapeRe(canonicalSpec.neo.buildTools.mermaid)}`));
        assert.match(dryRun.stdout, new RegExp(`devDependencies\\.monaco-editor: 0\\.57\\.0 → ${escapeRe(canonicalSpec.neo.buildTools['monaco-editor'])}`));
        assert.match(dryRun.stdout, new RegExp(`overrides\\.dompurify: \\^3\\.4\\.17 → ${escapeRe(canonicalSpec.overrides.dompurify)}`));
        assert.match(dryRun.stdout, /scripts\.add-build-tools: \(missing\) → node \.\/buildScripts\/addBuildTools\.mjs/);
        assert.match(dryRun.stdout, /scripts\.postinstall: cd node_modules\/neo\.mjs && npm i && npm run bundle-parse5 && npm run bundle-marked → npm run bundle-parse5 && npm run bundle-marked/);
        assert.match(dryRun.stdout, /scripts\.server-start: webpack serve -c \.\/node_modules\/neo\.mjs\/buildScripts\/webpack\/webpack\.server\.config\.mjs --open → node \.\/buildScripts\/server\.mjs/);
        assert.match(dryRun.stdout, /scripts\.build-all: node \.\/node_modules\/neo\.mjs\/buildScripts\/build\/all\.mjs -n → node \.\/buildScripts\/addBuildTools\.mjs && node \.\/node_modules\/neo\.mjs\/buildScripts\/build\/all\.mjs -n/);
        assert.match(dryRun.stdout, /buildScripts\/server\.mjs:\n\s+\(missing\) → generated server script \(apps\/myapp\/\)/);
        assert.match(dryRun.stdout, /buildScripts\/addBuildTools\.mjs:\n\s+\(missing\) → canonical resources\/addBuildTools\.mjs/);
        assert.match(dryRun.stdout, /src\/MicroLoader\.mjs:\n\s+legacy fetch loader → canonical resources\/MicroLoader\.mjs/);
        assert.match(dryRun.stdout, /Dry run: no files were modified/);

        if (agent) {
            assert.match(dryRun.stdout, new RegExp(`devDependencies\\.neo-agent-skills: \\^1\\.2\\.0 → ${escapeRe(canonicalSpec.devDependencies['neo-agent-skills'])}`));
        } else {
            assert.doesNotMatch(dryRun.stdout, /neo-agent-skills/, `${label}: agent=false dry-run must not add neo-agent-skills`);
        }

        assert.equal(fs.readFileSync(pkgPath, 'utf-8'), beforePkgText, `${label}: dry-run leaves package.json byte-identical`);
        assert.equal(fs.existsSync(serverPath), false, `${label}: dry-run creates no buildScripts/server.mjs`);
        assert.equal(fs.existsSync(addToolsPath), false, `${label}: dry-run creates no buildScripts/addBuildTools.mjs`);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), legacyFetchLoader, `${label}: dry-run leaves src/MicroLoader.mjs untouched`);
        assert.deepEqual(readLog(logFile), [], `${label}: dry-run invokes neither npm nor themes.mjs`);

        // 2. Real --upgrade applies all updates, writes server.mjs + addBuildTools.mjs, preserves custom files/scripts
        const upgrade = runCli(root, okBin, logFile, '--upgrade', '-w', ws);

        assert.equal(upgrade.status, 0, upgrade.stderr);
        assert.match(upgrade.stdout, /Workspace upgrade complete\./);

        const
            afterPkgText = fs.readFileSync(pkgPath, 'utf-8'),
            afterPkg     = JSON.parse(afterPkgText);

        assert.equal(afterPkg.dependencies['neo.mjs'], canonicalSpec.dependencies['neo.mjs']);
        assert.equal(afterPkg.scripts['server-start'], 'node ./buildScripts/server.mjs');
        assert.equal(afterPkg.scripts.postinstall, 'npm run bundle-parse5 && npm run bundle-marked');
        assert.equal(afterPkg.scripts['add-build-tools'], ADD_BUILD_TOOLS);
        assert.equal(afterPkg.scripts['build-all'], canonicalSpec.scripts['build-all']);
        assert.equal(afterPkg.scripts['build-threads'], canonicalSpec.scripts['build-threads']);
        assert.equal(afterPkg.scripts['generate-docs-json'], canonicalSpec.scripts['generate-docs-json']);
        assert.equal(afterPkg.scripts.deploy, 'echo deploy-custom', `${label}: custom user script preserved`);
        assert.equal(afterPkg.devDependencies.cssnano, canonicalSpec.devDependencies.cssnano);
        assert.equal(afterPkg.devDependencies.inquirer, canonicalSpec.devDependencies.inquirer);
        assert.equal(afterPkg.devDependencies.mermaid, canonicalSpec.neo.buildTools.mermaid);
        assert.equal(afterPkg.devDependencies['monaco-editor'], canonicalSpec.neo.buildTools['monaco-editor']);
        assert.deepEqual(afterPkg.neo.buildTools, canonicalSpec.neo.buildTools);
        assert.equal(afterPkg.overrides.dompurify, canonicalSpec.overrides.dompurify);
        assert.equal(afterPkg.overrides['gray-matter']['js-yaml'], canonicalSpec.overrides['gray-matter']['js-yaml']);

        if (agent) {
            assert.equal(afterPkg.devDependencies['neo-agent-skills'], canonicalSpec.devDependencies['neo-agent-skills']);
            assert.equal(afterPkg.scripts.prepare, canonicalSpec.scripts.prepare);
        } else {
            assert.equal(afterPkg.devDependencies['neo-agent-skills'], undefined);
            assert.equal(afterPkg.scripts.prepare, undefined);
        }

        // Companion helper scripts written; existing copyExamples.mjs and apps/** untouched
        assert.equal(fs.readFileSync(serverPath, 'utf-8'), buildServerScriptContent('myapp', os.EOL));
        assert.equal(fs.readFileSync(addToolsPath, 'utf-8'), canonicalAddBuildTools);
        assert.equal(fs.readFileSync(copyExPath, 'utf-8'), existingCopyEx, `${label}: existing copyExamples.mjs untouched`);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), canonicalLoader);
        assert.equal(fs.readFileSync(customAppPath, 'utf-8'), customAppCode);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);

        // Every file path referenced by every upgraded script exists in the workspace or in the Engine
        assert.doesNotMatch(JSON.stringify(afterPkg.scripts), /webpack\.server\.config\.mjs/);
        assertAllScriptTargetsExist(ws, afterPkg, engineHasFile, label);

        // 3. Repeat run is 100% idempotent
        const repeat = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(repeat.status, 0, repeat.stderr);
        assert.match(repeat.stdout, /already up to date — no changes needed/);
        assert.equal(fs.readFileSync(pkgPath, 'utf-8'), afterPkgText);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);
    }

    // ── Real 14.0.0 workspace upgrade (keeps existing buildScripts/server.mjs, adds addBuildTools.mjs) ────────────
    {
        const
            label          = 'release-14.0.0',
            ws             = path.join(root, `ws-${label}`),
            pkgPath        = path.join(ws, 'package.json'),
            serverPath     = path.join(ws, 'buildScripts/server.mjs'),
            addToolsPath   = path.join(ws, 'buildScripts/addBuildTools.mjs'),
            copyExPath     = path.join(ws, 'buildScripts/copyExamples.mjs'),
            existingServer = "// owner-customized 14.0.0 server.mjs\nimport {run} from '../node_modules/neo.mjs/buildScripts/util/fileServer.mjs';\nrun({open: 'apps/myapp/', port: 9090});\n",
            canonicalSpec  = buildPackageJsonSpec('MyApp', true),
            logFile        = path.join(root, `calls-${label}.log`),
            pkg1400        = buildRelease1400Package('MyApp', true);

        write(pkgPath, JSON.stringify(pkg1400, null, 4) + os.EOL);
        write(serverPath, existingServer);
        write(copyExPath, canonicalCopyExamples);
        write(path.join(ws, 'src/MicroLoader.mjs'), legacyFetchLoader);
        write(path.join(ws, 'apps/myapp/neo-config.json'), JSON.stringify({appPath: '../../apps/myapp/app.mjs'}, null, 4) + '\n');

        const dry = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);
        assert.equal(dry.status, 0, dry.stderr);
        assert.doesNotMatch(dry.stdout, /buildScripts\/server\.mjs/, '14.0.0: existing buildScripts/server.mjs is never overwritten');
        assert.match(dry.stdout, /buildScripts\/addBuildTools\.mjs:\n\s+\(missing\) → canonical resources\/addBuildTools\.mjs/);
        assert.match(dry.stdout, /scripts\.postinstall: cd node_modules\/neo\.mjs && npm i && npm run bundle-parse5 && npm run bundle-marked → npm run bundle-parse5 && npm run bundle-marked/);
        assert.match(dry.stdout, /scripts\.add-build-tools: \(missing\) → node \.\/buildScripts\/addBuildTools\.mjs/);
        assert.equal(fs.existsSync(addToolsPath), false, '14.0.0 dry-run writes no files');

        const applied = runCli(root, okBin, logFile, '--upgrade', '--skip-install', '-w', ws);
        assert.equal(applied.status, 0, applied.stderr);

        const afterPkg = readJson(pkgPath);
        assert.equal(afterPkg.dependencies['neo.mjs'], canonicalSpec.dependencies['neo.mjs']);
        assert.equal(afterPkg.devDependencies['neo-agent-skills'], canonicalSpec.devDependencies['neo-agent-skills']);
        assert.equal(afterPkg.scripts.postinstall, 'npm run bundle-parse5 && npm run bundle-marked');
        assert.equal(afterPkg.scripts['add-build-tools'], ADD_BUILD_TOOLS);
        assert.equal(afterPkg.scripts['build-all'], canonicalSpec.scripts['build-all']);
        assert.equal(fs.readFileSync(serverPath, 'utf-8'), existingServer, '14.0.0: existing server.mjs preserved byte-for-byte');
        assert.equal(fs.readFileSync(addToolsPath, 'utf-8'), canonicalAddBuildTools, '14.0.0: missing addBuildTools.mjs created');
        assert.equal(fs.readFileSync(path.join(ws, 'src/MicroLoader.mjs'), 'utf-8'), canonicalLoader);

        assertAllScriptTargetsExist(ws, afterPkg, engineHasFile, label);

        const repeat = runCli(root, okBin, logFile, '--upgrade', '--skip-install', '-w', ws);
        assert.equal(repeat.status, 0, repeat.stderr);
        assert.match(repeat.stdout, /already up to date — no changes needed/);
    }

    // ── Customized owner scripts stay untouched (never clobbered) ─────────────────────────────────────────────────
    {
        const
            ws         = path.join(root, 'ws-custom-scripts'),
            pkgPath    = path.join(ws, 'package.json'),
            serverPath = path.join(ws, 'buildScripts/server.mjs'),
            logFile    = path.join(root, 'calls-custom-scripts.log'),
            pkg        = buildRelease1341Package('MyApp', false);

        pkg.scripts['server-start'] = 'node ./my-own-server.mjs --port 4000';
        pkg.scripts.postinstall     = 'echo custom-postinstall && npm run bundle-parse5 && npm run bundle-marked';

        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);
        write(path.join(ws, 'buildScripts/copyExamples.mjs'), canonicalCopyExamples);

        const res = runCli(root, okBin, logFile, '--upgrade', '--skip-install', '-w', ws);
        assert.equal(res.status, 0, res.stderr);
        assert.match(res.stdout, /scripts\.server-start: node \.\/my-own-server\.mjs --port 4000 \(kept, local edits preserved\)/);
        assert.match(res.stdout, /scripts\.postinstall: echo custom-postinstall && npm run bundle-parse5 && npm run bundle-marked \(kept, local edits preserved\)/);

        const after = readJson(pkgPath);
        assert.equal(after.scripts['server-start'], 'node ./my-own-server.mjs --port 4000', 'owner server-start preserved');
        assert.equal(after.scripts.postinstall, 'echo custom-postinstall && npm run bundle-parse5 && npm run bundle-marked', 'owner postinstall preserved');
        assert.equal(fs.existsSync(serverPath), false, 'does not generate server.mjs when owner uses custom server-start');

        const repeat = runCli(root, okBin, logFile, '--upgrade', '--skip-install', '-w', ws);
        assert.equal(repeat.status, 0, repeat.stderr);
        assert.match(repeat.stdout, /scripts\.server-start: .* \(kept, local edits preserved\)/);
        assert.match(repeat.stdout, /already up to date — no changes needed/);
    }

    // ── Newer ranges and custom sources stay untouched with explicit kept lines in the plan ───────────────────────
    {
        const cases = [
            {
                name    : 'engine-newer',
                mutate  : pkg => {pkg.dependencies['neo.mjs'] = '^14.4.0'},
                read    : pkg => pkg.dependencies['neo.mjs'],
                expected: '^14.4.0',
                line    : 'dependencies.neo.mjs: ^14.4.0 (kept, newer than ours)'
            },
            {
                name    : 'engine-prerelease',
                mutate  : pkg => {pkg.dependencies['neo.mjs'] = '15.0.0-alpha.1'},
                read    : pkg => pkg.dependencies['neo.mjs'],
                expected: '15.0.0-alpha.1',
                line    : 'dependencies.neo.mjs: 15.0.0-alpha.1 (kept, newer than ours)'
            },
            {
                name    : 'engine-file-source',
                mutate  : pkg => {pkg.dependencies['neo.mjs'] = 'file:../neo'},
                read    : pkg => pkg.dependencies['neo.mjs'],
                expected: 'file:../neo',
                line    : 'dependencies.neo.mjs: file:../neo (kept, your own source)'
            },
            {
                name    : 'engine-github-source',
                mutate  : pkg => {pkg.dependencies['neo.mjs'] = 'github:neomjs/neo#dev'},
                read    : pkg => pkg.dependencies['neo.mjs'],
                expected: 'github:neomjs/neo#dev',
                line    : 'dependencies.neo.mjs: github:neomjs/neo#dev (kept, your own source)'
            },
            {
                name    : 'engine-exact-pin',
                mutate  : pkg => {pkg.dependencies['neo.mjs'] = '14.3.0'},
                read    : pkg => pkg.dependencies['neo.mjs'],
                expected: '14.3.0',
                line    : 'dependencies.neo.mjs: 14.3.0 (kept, your own source)'
            },
            {
                name    : 'postcss-dependabot-newer',
                mutate  : pkg => {pkg.devDependencies.postcss = '^8.6.0'},
                read    : pkg => pkg.devDependencies.postcss,
                expected: '^8.6.0',
                line    : 'devDependencies.postcss: ^8.6.0 (kept, newer than ours)'
            },
            {
                name    : 'override-js-yaml-newer',
                mutate  : pkg => {pkg.overrides['gray-matter']['js-yaml'] = '^3.16.0'},
                read    : pkg => pkg.overrides['gray-matter']['js-yaml'],
                expected: '^3.16.0',
                line    : 'overrides.gray-matter.js-yaml: ^3.16.0 (kept, newer than ours)'
            },
            {
                name    : 'buildtools-webpack-newer',
                mutate  : pkg => {pkg.neo.buildTools.webpack = '^5.120.0'},
                read    : pkg => pkg.neo.buildTools.webpack,
                expected: '^5.120.0',
                line    : 'neo.buildTools.webpack: ^5.120.0 (kept, newer than ours)'
            }
        ];

        for (const testCase of cases) {
            const
                ws      = path.join(root, `ws-kept-${testCase.name}`),
                pkgPath = path.join(ws, 'package.json'),
                logFile = path.join(root, `calls-kept-${testCase.name}.log`),
                pkg     = buildPackageJsonSpec('MyApp', false);

            testCase.mutate(pkg);
            const beforeText = JSON.stringify(pkg, null, 4) + os.EOL;

            write(pkgPath, beforeText);
            seedCurrentBuildScripts(ws, 'MyApp');
            write(path.join(ws, 'src/MicroLoader.mjs'), canonicalLoader);

            const dry = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);
            assert.equal(dry.status, 0, `${testCase.name}: ${dry.stderr}`);
            assert.ok(dry.stdout.includes(testCase.line), `${testCase.name}: expected "${testCase.line}" in:\n${dry.stdout}`);
            assert.match(dry.stdout, /already up to date — no changes needed/, `${testCase.name}: kept-only workspace has no pending changes`);

            const applied = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
            assert.equal(applied.status, 0, `${testCase.name}: ${applied.stderr}`);
            assert.ok(applied.stdout.includes(testCase.line), `${testCase.name}: apply prints kept line`);
            assert.match(applied.stdout, /already up to date — no changes needed/);
            assert.equal(fs.readFileSync(pkgPath, 'utf-8'), beforeText, `${testCase.name}: package.json stays byte-identical`);
            assert.equal(testCase.read(readJson(pkgPath)), testCase.expected, `${testCase.name}: owner value preserved`);
            assert.deepEqual(readLog(logFile), [], `${testCase.name}: zero npm/theme calls when only kept entries differ`);
        }

        // Mixed workspace: an older key upgrades in the same run while newer/custom entries stay untouched
        const
            mixedWs      = path.join(root, 'ws-kept-mixed'),
            mixedPkgPath = path.join(mixedWs, 'package.json'),
            mixedLog     = path.join(root, 'calls-kept-mixed.log'),
            mixedPkg     = buildPackageJsonSpec('MyApp', false);

        mixedPkg.dependencies['neo.mjs']             = 'file:../neo';
        mixedPkg.devDependencies.esbuild             = '^0.27.0';
        mixedPkg.devDependencies.postcss             = '^8.6.0';
        mixedPkg.neo.buildTools.webpack              = '^5.120.0';
        mixedPkg.overrides['gray-matter']['js-yaml'] = '^3.16.0';

        write(mixedPkgPath, JSON.stringify(mixedPkg, null, 4) + os.EOL);
        seedCurrentBuildScripts(mixedWs, 'MyApp');

        const mixedRes = runCli(root, okBin, mixedLog, '--upgrade', '--skip-install', '-w', mixedWs);
        assert.equal(mixedRes.status, 0, mixedRes.stderr);
        assert.match(mixedRes.stdout, /devDependencies\.esbuild: \^0\.27\.0 →/);
        assert.ok(mixedRes.stdout.includes('dependencies.neo.mjs: file:../neo (kept, your own source)'));
        assert.ok(mixedRes.stdout.includes('devDependencies.postcss: ^8.6.0 (kept, newer than ours)'));
        assert.ok(mixedRes.stdout.includes('neo.buildTools.webpack: ^5.120.0 (kept, newer than ours)'));
        assert.ok(mixedRes.stdout.includes('overrides.gray-matter.js-yaml: ^3.16.0 (kept, newer than ours)'));

        const afterMixed = readJson(mixedPkgPath);
        assert.equal(afterMixed.devDependencies.esbuild, buildPackageJsonSpec('MyApp', false).devDependencies.esbuild);
        assert.equal(afterMixed.dependencies['neo.mjs'], 'file:../neo');
        assert.equal(afterMixed.devDependencies.postcss, '^8.6.0');
        assert.equal(afterMixed.neo.buildTools.webpack, '^5.120.0');
        assert.equal(afterMixed.overrides['gray-matter']['js-yaml'], '^3.16.0');
    }

    // ── End-to-end upgrade for current-shape aged workspaces (agent = false and agent = true) ─────────────────────
    for (const agent of [false, true]) {
        const
            label         = agent ? 'agent-on' : 'agent-off',
            ws            = path.join(root, `ws-${label}`),
            pkgPath       = path.join(ws, 'package.json'),
            loaderPath    = path.join(ws, 'src/MicroLoader.mjs'),
            customAppPath = path.join(ws, 'apps/myapp/Custom.mjs'),
            customAppCode = "export const customMarker = 'user-owned';\n",
            canonicalSpec = buildPackageJsonSpec('MyApp', agent),
            logFile       = path.join(root, `calls-${label}.log`);

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, agent);
        seedCurrentBuildScripts(ws, 'MyApp');

        const aged = readJson(pkgPath);

        aged.dependencies['neo.mjs']                 = '^14.2.0';
        aged.dependencies['date-fns']                = '^4.1.0';
        aged.devDependencies.esbuild                 = '^0.27.0';
        aged.devDependencies.eslint                  = '^9.0.0';
        aged.neo.buildTools.webpack                  = '^5.100.0';
        aged.neo.buildTools['custom-tool']           = '^0.9.0';
        aged.neo.esmSourceRoots                      = ['examples/custom'];
        aged.overrides.dompurify                     = '^3.2.0';
        aged.overrides['gray-matter']['js-yaml']     = '^3.14.0';
        aged.overrides['gray-matter']['custom-nest'] = '^2.0.0';
        aged.overrides['custom-override']            = '^1.2.3';
        aged.scripts.deploy                          = 'echo deploy-custom';

        if (agent) {
            aged.devDependencies['neo-agent-skills'] = '^2.10.0';
        }

        const beforePkgText = JSON.stringify(aged, null, 4) + os.EOL;

        write(pkgPath, beforePkgText);
        write(loaderPath, legacyFetchLoader);
        write(customAppPath, customAppCode);
        stubThemesScript(ws, 0);

        const dryRun = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);
        assert.equal(dryRun.status, 0, dryRun.stderr);
        assert.match(dryRun.stdout, new RegExp(`dependencies\\.neo\\.mjs: \\^14\\.2\\.0 → ${escapeRe(canonicalSpec.dependencies['neo.mjs'])}`));
        assert.match(dryRun.stdout, new RegExp(`devDependencies\\.esbuild: \\^0\\.27\\.0 → ${escapeRe(canonicalSpec.devDependencies.esbuild)}`));
        assert.match(dryRun.stdout, new RegExp(`neo\\.buildTools\\.webpack: \\^5\\.100\\.0 → ${escapeRe(canonicalSpec.neo.buildTools.webpack)}`));
        assert.match(dryRun.stdout, new RegExp(`overrides\\.dompurify: \\^3\\.2\\.0 → ${escapeRe(canonicalSpec.overrides.dompurify)}`));
        assert.match(dryRun.stdout, new RegExp(`overrides\\.gray-matter\\.js-yaml: \\^3\\.14\\.0 → ${escapeRe(canonicalSpec.overrides['gray-matter']['js-yaml'])}`));
        assert.match(dryRun.stdout, /src\/MicroLoader\.mjs:\n\s+legacy fetch loader → canonical resources\/MicroLoader\.mjs/);
        assert.equal(fs.readFileSync(pkgPath, 'utf-8'), beforePkgText);
        assert.deepEqual(readLog(logFile), []);

        const upgrade = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(upgrade.status, 0, upgrade.stderr);
        assert.match(upgrade.stdout, /Workspace upgrade complete\./);

        const
            afterPkgText = fs.readFileSync(pkgPath, 'utf-8'),
            afterPkg     = JSON.parse(afterPkgText);

        assert.equal(afterPkgText, JSON.stringify(afterPkg, null, 4) + os.EOL, `${label}: preserves 4-space indent + trailing EOL`);
        assert.equal(afterPkg.dependencies['neo.mjs'], canonicalSpec.dependencies['neo.mjs']);
        assert.equal(afterPkg.devDependencies.esbuild, canonicalSpec.devDependencies.esbuild);
        assert.equal(afterPkg.devDependencies.webpack, undefined, `${label}: deferred build tool stays out of devDependencies`);
        assert.equal(afterPkg.neo.buildTools.webpack, canonicalSpec.neo.buildTools.webpack);
        assert.equal(afterPkg.overrides.dompurify, canonicalSpec.overrides.dompurify);
        assert.equal(afterPkg.overrides['gray-matter']['js-yaml'], canonicalSpec.overrides['gray-matter']['js-yaml']);
        assert.equal(afterPkg.scripts.deploy, 'echo deploy-custom');
        assert.equal(afterPkg.dependencies['date-fns'], '^4.1.0');
        assert.equal(afterPkg.devDependencies.eslint, '^9.0.0');
        assert.equal(afterPkg.neo.buildTools['custom-tool'], '^0.9.0');
        assert.deepEqual(afterPkg.neo.esmSourceRoots, ['examples/custom']);
        assert.equal(afterPkg.overrides['custom-override'], '^1.2.3');
        assert.equal(afterPkg.overrides['gray-matter']['custom-nest'], '^2.0.0');
        assert.equal(fs.readFileSync(customAppPath, 'utf-8'), customAppCode);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), canonicalLoader);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);

        const second = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(second.status, 0, second.stderr);
        assert.match(second.stdout, /already up to date — no changes needed/);
        assert.equal(fs.readFileSync(pkgPath, 'utf-8'), afterPkgText);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);
    }

    // ── Locally edited src/MicroLoader.mjs is preserved with an explicit skip notice ──────────────────────────────
    {
        const
            ws         = path.join(root, 'ws-local-loader'),
            pkgPath    = path.join(ws, 'package.json'),
            loaderPath = path.join(ws, 'src/MicroLoader.mjs'),
            logFile    = path.join(root, 'calls-local-loader.log'),
            edited     = "// local custom loader\nfetch('./neo-config.json').then(r => r.json()).then(d => { d.env = 'custom'; globalThis.Neo = {config: d}; import(d.mainPath); });\n";

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, false);
        seedCurrentBuildScripts(ws, 'MyApp');
        const pkg = readJson(pkgPath);
        pkg.dependencies['neo.mjs'] = '^14.1.0';
        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);
        write(loaderPath, edited);
        stubThemesScript(ws, 0);

        const dry = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);
        assert.equal(dry.status, 0, dry.stderr);
        assert.match(dry.stdout, /src\/MicroLoader\.mjs:\n\s+skipped \(local edits preserved\)/);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), edited);

        const applied = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(applied.status, 0, applied.stderr);
        assert.match(applied.stdout, /skipped \(local edits preserved\)/);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), edited);
        assert.equal(readJson(pkgPath).dependencies['neo.mjs'], buildPackageJsonSpec('MyApp', false).dependencies['neo.mjs']);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);

        const repeat = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(repeat.status, 0, repeat.stderr);
        assert.match(repeat.stdout, /skipped \(local edits preserved\)/);
        assert.match(repeat.stdout, /already up to date — no changes needed/);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), edited);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);
    }

    // ── Built workspace (build tools in devDependencies), missing FIRST_RUN entry, and open skills specifier ──────
    {
        const
            ws            = path.join(root, 'ws-built'),
            pkgPath       = path.join(ws, 'package.json'),
            logFile       = path.join(root, 'calls-built.log'),
            canonicalSpec = buildPackageJsonSpec('MyApp', true);

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, true);
        seedCurrentBuildScripts(ws, 'MyApp');

        const pkg = readJson(pkgPath);
        pkg.devDependencies.webpack             = '^5.99.0';
        pkg.devDependencies.terser              = '^5.40.0';
        pkg.neo.buildTools.webpack              = '^5.99.0';
        pkg.neo.buildTools.terser               = '^5.40.0';
        delete pkg.devDependencies.acorn;
        pkg.devDependencies['neo-agent-skills'] = '>=2.33.1';

        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);
        stubThemesScript(ws, 0);

        const res = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(res.status, 0, res.stderr);
        assert.match(res.stdout, /devDependencies\.acorn: \(missing\) →/);
        assert.match(res.stdout, /devDependencies\.webpack: \^5\.99\.0 →/);
        assert.match(res.stdout, /neo\.buildTools\.webpack: \^5\.99\.0 →/);
        assert.ok(res.stdout.includes('devDependencies.neo-agent-skills: >=2.33.1 (kept, your own source)'),
            'open >= range on neo-agent-skills stays with explicit kept line');

        const updated = readJson(pkgPath);
        assert.equal(updated.devDependencies.acorn, canonicalSpec.devDependencies.acorn);
        assert.equal(updated.devDependencies.webpack, canonicalSpec.neo.buildTools.webpack);
        assert.equal(updated.devDependencies.terser, canonicalSpec.neo.buildTools.terser);
        assert.equal(updated.devDependencies.mermaid, undefined);
        assert.equal(updated.neo.buildTools.webpack, canonicalSpec.neo.buildTools.webpack);
        assert.equal(updated.devDependencies['neo-agent-skills'], '>=2.33.1');
    }

    // ── Default workspace (omitted -w targets cwd) and --upgrade --skip-install ───────────────────────────────────
    {
        const
            ws      = path.join(root, 'ws-default-cwd'),
            pkgPath = path.join(ws, 'package.json'),
            logFile = path.join(root, 'calls-default-cwd.log');

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, false);
        seedCurrentBuildScripts(ws, 'MyApp');
        const pkg = readJson(pkgPath);
        pkg.dependencies['neo.mjs'] = '^14.0.0';
        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);

        const dry = runCli(ws, okBin, logFile, '--upgrade', '--dry-run');
        assert.equal(dry.status, 0, dry.stderr);
        assert.match(dry.stdout, /dependencies\.neo\.mjs: \^14\.0\.0 →/);
        assert.equal(readJson(pkgPath).dependencies['neo.mjs'], '^14.0.0');

        const skip = runCli(ws, okBin, logFile, '--upgrade', '--skip-install');
        assert.equal(skip.status, 0, skip.stderr);
        assert.equal(readJson(pkgPath).dependencies['neo.mjs'], buildPackageJsonSpec('MyApp', false).dependencies['neo.mjs']);
        assert.match(skip.stdout, /Skipped npm install and the dev theme build/);
        assert.deepEqual(readLog(logFile), []);
    }

    // ── Fail-fast validation and install/theme error propagation ──────────────────────────────────────────────────
    {
        const logFile = path.join(root, 'calls-errors.log');

        const emptyDir = path.join(root, 'ws-empty');
        fs.mkdirSync(emptyDir, {recursive: true});
        const missing = runCli(root, okBin, logFile, '--upgrade', '-w', emptyDir);
        assert.equal(missing.status, 1);
        assert.match(missing.stderr, /has no package\.json/);

        const badJsonDir = path.join(root, 'ws-bad-json');
        write(path.join(badJsonDir, 'package.json'), '{ not valid json');
        const malformed = runCli(root, okBin, logFile, '--upgrade', '-w', badJsonDir);
        assert.equal(malformed.status, 1);
        assert.match(malformed.stderr, /not valid JSON/);

        const nonNeoDir = path.join(root, 'ws-non-neo');
        write(path.join(nonNeoDir, 'package.json'), JSON.stringify({name: 'other', dependencies: {react: '^19.0.0'}}, null, 4) + '\n');
        const nonNeo = runCli(root, okBin, logFile, '--upgrade', '-w', nonNeoDir);
        assert.equal(nonNeo.status, 1);
        assert.match(nonNeo.stderr, /does not appear to be a Neo\.mjs workspace/);

        const dryOnly = runCli(root, okBin, logFile, '--dry-run');
        assert.equal(dryOnly.status, 1);
        assert.match(dryOnly.stderr, /--dry-run requires --upgrade/);

        const conflictAgent = runCli(root, okBin, logFile, '--upgrade', '--agent-only');
        assert.equal(conflictAgent.status, 1);
        assert.match(conflictAgent.stderr, /--upgrade cannot be combined with --agent-only/);

        const conflictTemplate = runCli(root, okBin, logFile, '--upgrade', '--template', 'portfolio');
        assert.equal(conflictTemplate.status, 1);
        assert.match(conflictTemplate.stderr, /--upgrade updates an existing one/);

        const npmFailWs = path.join(root, 'ws-npm-fail');
        fs.mkdirSync(npmFailWs, {recursive: true});
        createPackageJson.init('MyApp', npmFailWs, fs, os, path, false);
        seedCurrentBuildScripts(npmFailWs, 'MyApp');
        const npmFailPkg = readJson(path.join(npmFailWs, 'package.json'));
        npmFailPkg.dependencies['neo.mjs'] = '^14.1.0';
        write(path.join(npmFailWs, 'package.json'), JSON.stringify(npmFailPkg, null, 4) + os.EOL);
        stubThemesScript(npmFailWs, 0);

        const npmFailLog = path.join(root, 'calls-npm-fail.log');
        const npmFail    = runCli(root, failNpmBin, npmFailLog, '--upgrade', '-w', npmFailWs);
        assert.equal(npmFail.status, 7);
        assert.match(npmFail.stderr, /npm install failed \(exit 7\)/);
        assert.match(npmFail.stderr, /--upgrade --skip-install/);
        assert.doesNotMatch(npmFail.stdout, /Workspace upgrade complete/);
        assert.deepEqual(readLog(npmFailLog), ['npm i']);

        const themeFailWs = path.join(root, 'ws-theme-fail');
        fs.mkdirSync(themeFailWs, {recursive: true});
        createPackageJson.init('MyApp', themeFailWs, fs, os, path, false);
        seedCurrentBuildScripts(themeFailWs, 'MyApp');
        const themeFailPkg = readJson(path.join(themeFailWs, 'package.json'));
        themeFailPkg.dependencies['neo.mjs'] = '^14.1.0';
        write(path.join(themeFailWs, 'package.json'), JSON.stringify(themeFailPkg, null, 4) + os.EOL);
        stubThemesScript(themeFailWs, 3);

        const themeFailLog = path.join(root, 'calls-theme-fail.log');
        const themeFail    = runCli(root, okBin, themeFailLog, '--upgrade', '-w', themeFailWs);
        assert.equal(themeFail.status, 3);
        assert.match(themeFail.stderr, /theme build failed \(exit 3\)/);
        assert.doesNotMatch(themeFail.stdout, /Workspace upgrade complete/);
    }

    // ── Direct planUpgrade API returns deterministic empty plan on missing optional MicroLoader ──────────────────
    {
        const
            ws  = path.join(root, 'ws-no-loader'),
            pkg = buildPackageJsonSpec('MyApp', false);

        write(path.join(ws, 'package.json'), JSON.stringify(pkg, null, 4) + os.EOL);
        seedCurrentBuildScripts(ws, 'MyApp');
        const plan = upgradeWorkspace.planUpgrade(ws, fs, os, path, fileURLToPath(new URL('../tasks', import.meta.url)));

        assert.equal(plan.hasChanges, false);
        assert.equal(plan.microLoader.status, 'absent');
        assert.deepEqual(plan.helperFiles, []);
        assert.deepEqual(plan.packageKept, []);
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true});
}

console.log('upgrade-workspace: contract arms green.');
