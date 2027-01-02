#!/usr/bin/env node
/**
 * @summary Cross-platform unit tests for `scripts/ci-smoke-matrix.mjs`: CLI option parsing, JSON & Codex config
 * verification, phase-timing extraction, workspace/agent-layer checks, dynamic template coverage, bounded parallel
 * execution, and guaranteed temp-directory cleanup on both success and failure.
 */

import assert                                       from 'node:assert/strict';
import fs                                           from 'node:fs';
import os                                           from 'node:os';
import path                                         from 'node:path';
import {AI_CLIENT_ENVIRONMENT, NEURAL_LINK_PACKAGE} from '../tasks/createAgentLayer.mjs';
import {listTemplates}                              from '../tasks/templates/registry.mjs';
import {
    assertAgentLayer, assertWorkspaceOutput, buildSmokeCases,
    extractPhaseTimings, parseCliArgs, parseJsonFile, runSmokeMatrix
} from './ci-smoke-matrix.mjs';

const
    root  = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-smoke-unit-')),
    write = (file, content) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, content) };

try {
    // ── CLI argument parsing ─────────────────────────────────────────────────────────────────────
    assert.deepEqual(parseCliArgs([]), {cases: [], concurrency: 3, keepTmp: false});
    assert.deepEqual(parseCliArgs(['--keep-tmp', '--concurrency', '2', '--case', 'standard,docs']), {
        cases: ['standard', 'docs'], concurrency: 2, keepTmp: true
    });
    assert.throws(() => parseCliArgs(['--case']), /--case requires a case id/);
    assert.throws(() => parseCliArgs(['--concurrency', '0']), /--concurrency requires a positive integer/);
    assert.throws(() => parseCliArgs(['--unknown']), /Unknown option/);

    // ── Dynamic smoke matrix covers standard, every registered template, docs, and agent-only ────
    const templates = listTemplates(), cases = buildSmokeCases(templates), ids = cases.map(item => item.id);
    assert.ok(ids.includes('standard') && ids.includes('docs') && ids.includes('agent-only'));
    for (const template of templates) {
        const match = cases.find(item => item.id === `template:${template.name}`);
        assert.ok(match, `includes dynamic template:${template.name}`);
        assert.deepEqual(match.args, ['--template', template.name, '-w', `smoke-template-${template.name}`, '-s', 'false', '--timing'])
    }
    assert.ok(buildSmokeCases([{name: 'future-starter', defaults: {appName: 'Future', themes: 'all', useSharedWorkers: 'yes', workspace: 'future'}}])
        .some(item => item.id === 'template:future-starter'));

    // ── JSON validator & generator --timing phase extraction ─────────────────────────────────────
    write(path.join(root, 'valid.json'), '{"ok": true}\n');
    write(path.join(root, 'array.json'), '[1, 2]\n');
    write(path.join(root, 'broken.json'), '{broken');
    assert.deepEqual(parseJsonFile(path.join(root, 'valid.json')), {ok: true});
    assert.throws(() => parseJsonFile(path.join(root, 'array.json')), /plain JSON object/);
    assert.throws(() => parseJsonFile(path.join(root, 'broken.json')), /invalid JSON/);
    assert.throws(() => parseJsonFile(path.join(root, 'missing.json')), /expected file to exist/);

    assert.deepEqual(extractPhaseTimings(
        'Total time: 9.12s\nPhase timings:\n  scaffold: 0.08s\n  npm install: 6.40s\n  agent layer: 0.21s\n  theme build: 2.38s\n  total: 9.12s\n'
    ), ['scaffold: 0.08s', 'npm install: 6.40s', 'agent layer: 0.21s', 'theme build: 2.38s']);

    // ── Workspace & coding-agent layer verifiers against synthetic fixtures ──────────────────────
    const ws = path.join(root, 'fixture-ws');
    const fixtureFiles = {
        'package.json'                             : JSON.stringify({name: 'smokeapp', scripts: {postinstall: 'npm run bundle-parse5', 'server-start': 'node ./buildScripts/server.mjs'}, dependencies: {'neo.mjs': '^14.3.0'}, devDependencies: {'neo-agent-skills': '^2.33.2'}}),
        'buildScripts/myApps.json'                 : JSON.stringify({apps: ['Docs', 'SmokeApp']}),
        'buildScripts/server.mjs'                  : 'export {};\n',
        'src/MicroLoader.mjs'                      : 'export {};\n',
        'ServiceWorker.mjs'                        : 'export {};\n',
        '.gitignore'                               : '/node_modules\n',
        'apps/smokeapp/app.mjs'                    : 'export const onStart = () => {};\n',
        'apps/smokeapp/index.html'                 : '<!doctype html><title>SmokeApp</title>\n',
        'apps/smokeapp/neo-config.json'            : JSON.stringify({agentLights: true, appPath: '../../apps/smokeapp/app.mjs', themes: ['neo-theme-neo-light'], useAiClient: AI_CLIENT_ENVIRONMENT}),
        'node_modules/neo.mjs/dist/parse5.mjs'     : 'export default {};\n',
        'node_modules/neo.mjs/dist/marked.mjs'     : 'export default {};\n',
        'resources/theme-map.json'                 : JSON.stringify({themes: {'neo-theme-neo-light': ['theme-neo']}}),
        'AGENTS.md'                                : '# Neo App Workspace\n' + 'guidance '.repeat(20) + '\n',
        'CLAUDE.md'                                : '@AGENTS.md\n',
        'GEMINI.md'                                : '@AGENTS.md\n',
        '.mcp.json'                                : JSON.stringify({mcpServers: {custom: {command: 'npx', args: ['-y', 'custom-mcp']}, 'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}}),
        '.vscode/mcp.json'                         : JSON.stringify({servers: {'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}}),
        '.cursor/mcp.json'                         : JSON.stringify({mcpServers: {'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}}),
        '.codex/config.toml'                       : `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`,
        '.agents/skills/neo-app-authoring/SKILL.md': '# Authoring\n',
        '.agents/skills/neural-link/SKILL.md'      : '# Neural Link\n',
        '.claude/skills/neo-app-authoring/SKILL.md': '# Authoring\n',
        '.claude/skills/neural-link/SKILL.md'      : '# Neural Link\n'
    };
    for (const [rel, body] of Object.entries(fixtureFiles)) write(path.join(ws, ...rel.split('/')), body);
    for (const dir of [['dist', 'development', 'css', 'src'], ['dist', 'development', 'css', 'theme-neo'], ['resources', 'css', 'src', 'apps', 'smokeapp'], ['resources', 'css', 'theme-neo', 'apps', 'smokeapp']]) {
        fs.mkdirSync(path.join(ws, ...dir), {recursive: true})
    }

    assertWorkspaceOutput(ws, {appName: 'SmokeApp', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false, absentPaths: ['docs']});
    assertAgentLayer(ws, {extraMcpServers: ['custom']});

    write(path.join(ws, '.codex', 'config.toml'), '[mcp_servers.other]\ncommand = "npx"\n');
    assert.throws(() => assertAgentLayer(ws), /\.codex\/config\.toml configures \[mcp_servers\.neural-link\]/);
    write(path.join(ws, '.codex', 'config.toml'), `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`);

    write(path.join(ws, 'README.md'), 'Run cd __WORKSPACE__\n');
    assert.throws(() => assertWorkspaceOutput(ws, {appName: 'SmokeApp', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false}), /unreplaced placeholder/);
    fs.rmSync(path.join(ws, 'README.md'));

    write(path.join(ws, 'apps', 'smokeapp', 'broken.mjs'), 'export const bad = (\n');
    assert.throws(() => assertWorkspaceOutput(ws, {appName: 'SmokeApp', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false}), /syntax check failed/);

    // ── Bounded parallel execution & guaranteed temp cleanup on both success and failure ─────────
    let failedRoot = null;
    await assert.rejects(() => runSmokeMatrix({
        caseList : [{id: 'boom', workspace: 'boom-ws', args: [], setup(dir) { failedRoot = path.dirname(dir); fs.mkdirSync(dir, {recursive: true}) }, verify() {}}],
        spawnImpl: async () => ({status: 2, stdout: '', stderr: 'simulated failure'})
    }), /\[boom\] generator failed \(exit 2\)/);
    assert.ok(failedRoot && !fs.existsSync(failedRoot), 'temp root cleaned up even after generator failure');

    let inFlight = 0, peakInFlight = 0;
    const okRun = await runSmokeMatrix({
        concurrency: 3,
        caseList   : ['a', 'b', 'c', 'd'].map(id => ({id, workspace: `ws-${id}`, args: ['--timing'], verify() {}})),
        spawnImpl  : async () => {
            inFlight++;
            peakInFlight = Math.max(peakInFlight, inFlight);
            await new Promise(resolve => setTimeout(resolve, 25));
            inFlight--;
            return {status: 0, stdout: 'Phase timings:\n  scaffold: 0.05s\n  npm install: 1.00s\n  agent layer: 0.10s\n  theme build: 0.50s\n', stderr: ''}
        }
    });
    assert.equal(peakInFlight, 3, 'runs up to 3 cases concurrently');
    assert.equal(okRun.results.length, 4);
    assert.deepEqual(okRun.results[0].timings, ['scaffold: 0.05s', 'npm install: 1.00s', 'agent layer: 0.10s', 'theme build: 0.50s']);
    assert.equal(fs.existsSync(okRun.root), false, 'temp root cleaned up after success')
} finally {
    fs.rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 200})
}

console.log('ci-smoke-matrix unit contract: ok');
