#!/usr/bin/env node
/**
 * @summary Cross-platform end-to-end scaffold smoke matrix for `neo-app`: runs standard, every registered template
 * (`tasks/templates/registry.mjs`), `--docs`, and `--agent-only` in an isolated `os.tmpdir()` root cleaned up in `finally`.
 */

import assert                                       from 'node:assert/strict';
import {spawnSync}                                  from 'node:child_process';
import fs                                           from 'node:fs';
import os                                           from 'node:os';
import path                                         from 'node:path';
import {fileURLToPath}                              from 'node:url';
import {AI_CLIENT_ENVIRONMENT, NEURAL_LINK_PACKAGE} from '../tasks/createAgentLayer.mjs';
import {listTemplates}                              from '../tasks/templates/registry.mjs';

const
    generatorPath    = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    defaultTimeoutMs = 420_000,
    placeholderRe    = /__(?:APP_NAME|APP_PATH|WORKSPACE)__/,
    textExtensions   = new Set(['.css', '.html', '.json', '.md', '.mjs', '.toml', '.yml', '.yaml']);

/**
 * @summary Parses CLI flags (`--case <id>` and `--keep-tmp`) for the smoke runner.
 * @param {String[]} [argv=process.argv.slice(2)]
 * @returns {{cases: String[], keepTmp: Boolean}}
 */
export function parseCliArgs(argv = process.argv.slice(2)) {
    const cases = [];
    let keepTmp = false;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--keep-tmp') keepTmp = true;
        else if (arg === '--case') {
            const value = argv[++i];
            if (!value || value.startsWith('-')) throw new Error('--case requires a case id (for example: --case standard)');
            cases.push(...value.split(',').map(item => item.trim()).filter(Boolean))
        } else throw new Error(`Unknown option: ${arg}`)
    }
    return {cases, keepTmp}
}

/**
 * @summary Builds a shell-free, cross-platform `spawnSync` descriptor for invoking a Node script via `process.execPath`.
 * @param {String}   scriptPath
 * @param {String[]} args
 * @param {Object}   [opts={}]
 * @returns {{command: String, args: String[], options: Object}}
 */
export function buildNodeSpawn(scriptPath, args, {
    cwd = process.cwd(), env = process.env, execPath = process.execPath, timeout = defaultTimeoutMs
} = {}) {
    return {
        command: execPath,
        args   : [scriptPath, ...args],
        options: {cwd, encoding: 'utf8', env, shell: false, stdio: ['ignore', 'pipe', 'pipe'], timeout, windowsHide: true}
    }
}

/**
 * @summary Reads and parses a JSON file, asserting that it holds a plain JSON object.
 * @param {String} filePath
 * @param {String} [label=filePath]
 * @returns {Object}
 */
export function parseJsonFile(filePath, label = filePath) {
    assert.ok(fs.existsSync(filePath), `${label}: expected file to exist (${filePath})`);
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) }
    catch (error) { assert.fail(`${label}: invalid JSON in ${filePath}: ${error.message}`) }
    assert.ok(parsed && typeof parsed === 'object' && !Array.isArray(parsed), `${label}: expected a plain JSON object`);
    return parsed
}

/**
 * @summary Validates `.codex/config.toml` syntax and verifies every expected `[mcp_servers.<name>]` table.
 * @param {String}   tomlText
 * @param {String[]} [expectedServers=['neural-link']]
 * @param {String}   [label='.codex/config.toml']
 * @returns {Map<String, Object>}
 */
export function assertValidCodexToml(tomlText, expectedServers = ['neural-link'], label = '.codex/config.toml') {
    assert.ok(typeof tomlText === 'string' && tomlText.trim().length > 0, `${label}: expected non-empty TOML`);
    const sections = new Map();
    let current = '';

    for (const [idx, raw] of tomlText.split(/\r?\n/).entries()) {
        const lineNo = idx + 1;
        let quote = null, end = raw.length;
        for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            if (quote) {
                if (ch === '\\' && quote === '"') i++;
                else if (ch === quote) quote = null
            } else if (ch === '"' || ch === "'") quote = ch;
            else if (ch === '#') { end = i; break }
        }
        assert.equal(quote, null, `${label}:${lineNo}: unclosed string literal`);
        const line = raw.slice(0, end).trim();
        if (!line) continue;
        if (line.startsWith('[')) {
            const arr = line.startsWith('[[');
            assert.ok(arr ? line.endsWith(']]') : line.endsWith(']'), `${label}:${lineNo}: malformed table header "${line}"`);
            current = line.slice(arr ? 2 : 1, arr ? -2 : -1).trim();
            assert.ok(current.length > 0, `${label}:${lineNo}: empty table header`);
            if (!sections.has(current)) sections.set(current, {});
            continue
        }
        const eq = line.indexOf('=');
        assert.ok(eq > 0, `${label}:${lineNo}: expected key = value, got "${line}"`);
        const key = line.slice(0, eq).trim(), val = line.slice(eq + 1).trim();
        assert.ok(key && val, `${label}:${lineNo}: incomplete assignment`);
        if (!sections.has(current)) sections.set(current, {});
        sections.get(current)[key] = val
    }

    for (const name of expectedServers) {
        const section = sections.get(`mcp_servers.${name}`);
        assert.ok(section, `${label}: missing [mcp_servers.${name}] table`);
        assert.equal(section.command, '"npx"', `${label}: [mcp_servers.${name}] must run "npx"`);
        if (name === 'neural-link') {
            assert.ok(section.args?.startsWith('[') && section.args?.endsWith(']') && section.args.includes(NEURAL_LINK_PACKAGE),
                `${label}: [mcp_servers.neural-link] args must reference ${NEURAL_LINK_PACKAGE}`)
        }
    }
    return sections
}

/**
 * @summary Verifies coding-agent layer artifacts (`AGENTS.md`, harness pointers, MCP configs, and materialized skills).
 * @param {String}   workspace
 * @param {Object}   [opts={}]
 * @param {String[]} [opts.extraMcpServers=[]]
 */
export function assertAgentLayer(workspace, {extraMcpServers = []} = {}) {
    const agentsMd = path.join(workspace, 'AGENTS.md');
    assert.ok(fs.existsSync(agentsMd) && fs.readFileSync(agentsMd, 'utf8').trim().length >= 100, 'AGENTS.md generated');
    for (const pointer of ['CLAUDE.md', 'GEMINI.md']) {
        const full = path.join(workspace, pointer);
        assert.ok(fs.existsSync(full) && fs.readFileSync(full, 'utf8').trim() === '@AGENTS.md', `${pointer} imports AGENTS.md`)
    }
    const baseEntry = {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]};
    for (const [rel, rootKey, expected] of [
        ['.mcp.json', 'mcpServers', baseEntry],
        [path.join('.vscode', 'mcp.json'), 'servers', {type: 'stdio', ...baseEntry}],
        [path.join('.cursor', 'mcp.json'), 'mcpServers', baseEntry]
    ]) {
        const parsed = parseJsonFile(path.join(workspace, rel), rel);
        assert.deepEqual(parsed[rootKey]?.['neural-link'], expected, `${rel} configures neural-link`);
        if (rel === '.mcp.json') {
            for (const extra of extraMcpServers) assert.ok(Object.hasOwn(parsed[rootKey] ?? {}, extra), `.mcp.json preserves "${extra}"`)
        }
    }
    const codexPath = path.join(workspace, '.codex', 'config.toml');
    assert.ok(fs.existsSync(codexPath), '.codex/config.toml exists');
    assertValidCodexToml(fs.readFileSync(codexPath, 'utf8'), ['neural-link']);

    for (const relDir of [path.join('.agents', 'skills'), path.join('.claude', 'skills')]) {
        const fullDir = path.join(workspace, relDir);
        assert.ok(fs.existsSync(fullDir) && fs.statSync(fullDir).isDirectory(), `${relDir} exists`);
        const entries = fs.readdirSync(fullDir);
        assert.ok(entries.includes('neo-app-authoring') && entries.includes('neural-link'), `${relDir} has app skills`);
        const skillMd = path.join(fullDir, 'neo-app-authoring', 'SKILL.md');
        assert.ok(fs.statSync(skillMd).isFile() && fs.readFileSync(skillMd, 'utf8').trim().length > 0, `${relDir} SKILL.md readable`)
    }
}

/** @summary Recursively lists regular files under `dir`, skipping `node_modules` and `.git`. */
function walkFiles(dir) {
    const files = [];
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walkFiles(full));
        else if (entry.isFile()) files.push(full)
    }
    return files
}

/** @summary Verifies JavaScript module syntax via `node --check` without a shell. */
function assertSyntaxOk(filePath) {
    const check = spawnSync(process.execPath, ['--check', filePath], {
        encoding: 'utf8', shell: false, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
    });
    assert.ifError(check.error);
    assert.equal(check.status, 0, `syntax check failed for ${filePath}:\n${check.stderr}`)
}

/**
 * @summary Validates a scaffolded + installed workspace (manifest, bundles, theme map, CSS output, app config, and syntax).
 * @param {String} workspace
 * @param {Object} spec
 */
export function assertWorkspaceOutput(workspace, {appName, themeSpec, useSharedWorkers, extraFiles = [], absentPaths = []}) {
    const slug = appName.toLowerCase();
    const pkg  = parseJsonFile(path.join(workspace, 'package.json'), 'package.json');
    assert.equal(pkg.name, slug, 'package.json name matches app slug');
    assert.ok(pkg.dependencies?.['neo.mjs'] && pkg.devDependencies?.['neo-agent-skills'], 'engine & skills declared');
    assert.ok(pkg.scripts?.['server-start'] && pkg.scripts?.postinstall, 'server-start & postinstall declared');

    const myApps = parseJsonFile(path.join(workspace, 'buildScripts', 'myApps.json'), 'buildScripts/myApps.json');
    assert.ok(Array.isArray(myApps.apps) && myApps.apps.includes(appName), `myApps.json includes ${appName}`);

    for (const rel of [
        path.join('buildScripts', 'server.mjs'), path.join('src', 'MicroLoader.mjs'), 'ServiceWorker.mjs', '.gitignore',
        path.join('apps', slug, 'app.mjs'), path.join('apps', slug, 'index.html'), path.join('apps', slug, 'neo-config.json'), ...extraFiles
    ]) assert.ok(fs.existsSync(path.join(workspace, rel)), `expected scaffolded file ${rel}`);
    for (const rel of absentPaths) assert.equal(fs.existsSync(path.join(workspace, rel)), false, `expected ${rel} absent`);
    for (const bundle of ['parse5.mjs', 'marked.mjs']) {
        const bundlePath = path.join(workspace, 'node_modules', 'neo.mjs', 'dist', bundle);
        assert.ok(fs.existsSync(bundlePath) && fs.statSync(bundlePath).size > 0, `postinstall bundle ${bundle} exists`)
    }

    const mapped    = parseJsonFile(path.join(workspace, 'resources', 'theme-map.json'), 'resources/theme-map.json').themes;
    const devCssDir = path.join(workspace, 'dist', 'development', 'css');
    assert.ok(mapped && typeof mapped === 'object' && Object.keys(mapped).length > 0, 'theme-map.json has themes');
    assert.ok(fs.existsSync(devCssDir) && fs.readdirSync(devCssDir).includes('theme-neo'), 'dist/development/css built');

    const neoConfig = parseJsonFile(path.join(workspace, 'apps', slug, 'neo-config.json'), `apps/${slug}/neo-config.json`);
    assert.equal(neoConfig.appPath, `../../apps/${slug}/app.mjs`);
    assert.equal(neoConfig.useAiClient, AI_CLIENT_ENVIRONMENT);
    assert.equal(neoConfig.agentLights, true);
    assert.equal(neoConfig.useSharedWorkers, useSharedWorkers ? true : undefined);
    assert.ok(fs.existsSync(path.join(workspace, 'resources', 'css', 'src', 'apps', slug)), 'app CSS src folder exists');

    if (themeSpec === 'all') assert.ok(Array.isArray(neoConfig.themes) && neoConfig.themes.length === Object.keys(mapped).length);
    else if (themeSpec === 'none') assert.deepEqual(neoConfig.themes, []);
    else {
        const expectedThemes = themeSpec.split(',').map(item => item.trim()).filter(Boolean);
        assert.deepEqual(neoConfig.themes, expectedThemes);
        for (const theme of expectedThemes) {
            assert.ok(Array.isArray(mapped[theme]) && mapped[theme].length > 0, `theme-map.json maps ${theme}`);
            for (const folder of mapped[theme]) {
                assert.ok(fs.existsSync(path.join(workspace, 'resources', 'css', folder, 'apps', slug)), `theme folder ${folder} exists`)
            }
        }
    }

    const appFiles = walkFiles(path.join(workspace, 'apps', slug));
    assert.ok(appFiles.some(file => file.endsWith('.mjs')), `apps/${slug} contains .mjs modules`);
    for (const file of appFiles) {
        if (file.endsWith('.mjs')) assertSyntaxOk(file);
        if (textExtensions.has(path.extname(file))) {
            assert.doesNotMatch(fs.readFileSync(file, 'utf8'), placeholderRe, `unreplaced placeholder in ${path.relative(workspace, file)}`)
        }
    }
    for (const rootFile of ['index.html', 'README.md']) {
        const full = path.join(workspace, rootFile);
        if (fs.existsSync(full)) assert.doesNotMatch(fs.readFileSync(full, 'utf8'), placeholderRe, `unreplaced placeholder in ${rootFile}`)
    }
}

/**
 * @summary Builds the smoke-test case list covering standard, every registered template, `--docs`, and `--agent-only`.
 * @param {Object[]} [templates=listTemplates()]
 * @returns {Object[]}
 */
export function buildSmokeCases(templates = listTemplates()) {
    const cases = [{
        id: 'standard', workspace: 'smoke-standard',
        args: ['-w', 'smoke-standard', '-n', 'SmokeApp', '-t', 'neo-theme-neo-light', '-u', 'no', '-s', 'false'],
        verify(workspace) {
            assertWorkspaceOutput(workspace, {
                appName: 'SmokeApp', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false, absentPaths: ['docs'],
                extraFiles: [path.join('apps', 'smokeapp', 'view', 'Viewport.mjs'), path.join('apps', 'smokeapp', 'view', 'ViewportController.mjs')]
            });
            assertAgentLayer(workspace)
        }
    }];
    for (const template of templates) {
        const ws = `smoke-template-${template.name}`;
        cases.push({
            id: `template:${template.name}`, workspace: ws, args: ['--template', template.name, '-w', ws, '-s', 'false'],
            verify(workspace) {
                assertWorkspaceOutput(workspace, {
                    appName: template.defaults.appName, themeSpec: template.defaults.themes,
                    useSharedWorkers: template.defaults.useSharedWorkers === 'yes'
                });
                assertAgentLayer(workspace)
            }
        })
    }
    cases.push({
        id: 'docs', workspace: 'smoke-docs',
        args: ['-w', 'smoke-docs', '-n', 'DocsSmoke', '-t', 'neo-theme-neo-light', '-u', 'no', '-s', 'false', '--docs'],
        verify(workspace) {
            assertWorkspaceOutput(workspace, {
                appName: 'DocsSmoke', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false,
                extraFiles: [path.join('docs', 'app.mjs'), path.join('docs', 'index.html'), path.join('docs', 'neo-config.json')]
            });
            assertAgentLayer(workspace);
            const myApps = parseJsonFile(path.join(workspace, 'buildScripts', 'myApps.json'), 'docs myApps.json');
            assert.ok(myApps.apps.includes('Docs') && myApps.apps.includes('DocsSmoke'));
            const docsEntry = path.join(workspace, 'docs', 'app.mjs');
            assertSyntaxOk(docsEntry);
            assert.match(fs.readFileSync(docsEntry, 'utf8'), /node_modules\/neo\.mjs\/docs\/app\/view\/Viewport\.mjs/);
            const docsConfig = parseJsonFile(path.join(workspace, 'docs', 'neo-config.json'), 'docs/neo-config.json');
            assert.equal(docsConfig.appPath, '../../docs/app.mjs');
            assert.equal(docsConfig.mainPath, '../node_modules/neo.mjs/src/Main.mjs');
            assert.equal(docsConfig.workerBasePath, '../node_modules/neo.mjs/src/worker/');
            assert.ok(Array.isArray(docsConfig.themes) && docsConfig.themes.length > 0)
        }
    }, {
        id: 'agent-only', workspace: 'smoke-agent-only', args: ['--agent-only', '-w', 'smoke-agent-only'],
        setup(workspace) {
            fs.mkdirSync(path.join(workspace, 'apps', 'existing'), {recursive: true});
            fs.writeFileSync(path.join(workspace, 'package.json'), JSON.stringify({name: 'existing-app', version: '0.1.0', private: true}, null, 4) + '\n');
            fs.writeFileSync(path.join(workspace, 'apps', 'existing', 'neo-config.json'), JSON.stringify({appPath: '../../apps/existing/app.mjs'}, null, 4) + '\n');
            fs.writeFileSync(path.join(workspace, 'README.md'), '# Existing User App\nKeep untouched.\n');
            fs.writeFileSync(path.join(workspace, '.mcp.json'), JSON.stringify({mcpServers: {custom: {command: 'npx', args: ['-y', 'custom-mcp']}}}, null, 4) + '\n')
        },
        verify(workspace) {
            assertAgentLayer(workspace, {extraMcpServers: ['custom']});
            assert.equal(fs.readFileSync(path.join(workspace, 'README.md'), 'utf8'), '# Existing User App\nKeep untouched.\n');
            const cfg = parseJsonFile(path.join(workspace, 'apps', 'existing', 'neo-config.json'), 'existing neo-config.json');
            assert.equal(cfg.appPath, '../../apps/existing/app.mjs');
            assert.equal(cfg.useAiClient, AI_CLIENT_ENVIRONMENT);
            const pkg = parseJsonFile(path.join(workspace, 'package.json'), 'agent-only package.json');
            assert.ok(pkg.devDependencies?.['neo-agent-skills'] && /neo-agent-skills-materialize/.test(pkg.scripts?.prepare ?? ''))
        }
    });
    return cases
}

/**
 * @summary Runs selected smoke cases in an isolated `os.tmpdir()` root and always deletes it in `finally`.
 * @param {Object}   [opts={}]
 * @returns {{root: String, results: Object[], totalMs: Number}}
 */
export function runSmokeMatrix({cases: selectedIds = [], keepTmp = false, caseList = null, spawnImpl = spawnSync} = {}) {
    const allCases = caseList ?? buildSmokeCases();
    const selected = selectedIds.length > 0
        ? selectedIds.map(id => {
            const match = allCases.find(item => item.id === id);
            if (!match) throw new Error(`Unknown smoke case "${id}". Available: ${allCases.map(item => item.id).join(', ')}`);
            return match
        })
        : allCases;

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-smoke-matrix-'));
    const results = [], started = Date.now();
    console.log(`ci-smoke-matrix: running ${selected.length} case(s) on ${process.platform} (${process.arch}, Node ${process.version})`);

    try {
        for (const smokeCase of selected) {
            const workspace = path.join(root, smokeCase.workspace), caseStart = Date.now();
            smokeCase.setup?.(workspace);
            const spec = buildNodeSpawn(generatorPath, smokeCase.args, {cwd: root});
            const run  = spawnImpl(spec.command, spec.args, spec.options);
            if (run.error || run.status !== 0) {
                const detail = run.error ? run.error.message : `exit ${run.status ?? run.signal}`;
                throw new Error(`[${smokeCase.id}] generator failed (${detail})\n--- stdout ---\n${(run.stdout || '').slice(-4000)}\n--- stderr ---\n${(run.stderr || '').slice(-4000)}`)
            }
            smokeCase.verify(workspace);
            const elapsedMs = Date.now() - caseStart;
            results.push({id: smokeCase.id, elapsedMs});
            console.log(`  [PASS] ${smokeCase.id} (${(elapsedMs / 1000).toFixed(2)}s)`)
        }
        const totalMs = Date.now() - started;
        console.log(`ci-smoke-matrix: all ${results.length} case(s) passed in ${(totalMs / 1000).toFixed(2)}s.`);
        return {root, results, totalMs}
    } finally {
        if (keepTmp) console.log(`ci-smoke-matrix: kept temp directory at ${root}`);
        else {
            fs.rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
            if (fs.existsSync(root)) throw new Error(`ci-smoke-matrix: failed to remove temporary directory ${root}`)
        }
    }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
    try { runSmokeMatrix(parseCliArgs()) }
    catch (error) { console.error(`ci-smoke-matrix: FAILED\n${error.stack || error.message}`); process.exit(1) }
}
