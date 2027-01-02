#!/usr/bin/env node
/**
 * @summary Cross-platform unit tests for `scripts/ci-smoke-matrix.mjs`: CLI option parsing, shell-free Windows/POSIX
 * spawn construction, JSON and Codex TOML validators, workspace/agent-layer verifiers, dynamic template coverage,
 * and guaranteed temp-directory cleanup on both success and failure.
 */

import assert                                       from 'node:assert/strict';
import fs                                           from 'node:fs';
import os                                           from 'node:os';
import path                                         from 'node:path';
import {AI_CLIENT_ENVIRONMENT, NEURAL_LINK_PACKAGE} from '../tasks/createAgentLayer.mjs';
import {listTemplates}                              from '../tasks/templates/registry.mjs';
import {
    assertAgentLayer, assertValidCodexToml, assertWorkspaceOutput,
    buildNodeSpawn, buildSmokeCases, parseCliArgs, parseJsonFile, runSmokeMatrix
} from './ci-smoke-matrix.mjs';

const
    root  = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-smoke-unit-')),
    write = (file, content) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, content) };

try {
    // ── CLI argument parsing & shell-free Windows/POSIX spawn ────────────────────────────────────
    assert.deepEqual(parseCliArgs([]), {cases: [], keepTmp: false});
    assert.deepEqual(parseCliArgs(['--keep-tmp', '--case', 'standard,docs']), {cases: ['standard', 'docs'], keepTmp: true});
    assert.throws(() => parseCliArgs(['--case']), /--case requires a case id/);
    assert.throws(() => parseCliArgs(['--unknown']), /Unknown option/);

    const winSpawn = buildNodeSpawn('C:\\Users\\Runner Admin\\create-app\\tasks\\neo-app.mjs', ['-w', 'smoke-standard', '-s', 'false'], {
        cwd: 'C:\\Users\\Runner Admin\\AppData\\Local\\Temp\\smoke', execPath: 'C:\\Program Files\\nodejs\\node.exe'
    });
    assert.equal(winSpawn.command, 'C:\\Program Files\\nodejs\\node.exe');
    assert.deepEqual(winSpawn.args, ['C:\\Users\\Runner Admin\\create-app\\tasks\\neo-app.mjs', '-w', 'smoke-standard', '-s', 'false']);
    assert.equal(winSpawn.options.shell, false);
    assert.equal(winSpawn.options.windowsHide, true);
    assert.deepEqual(winSpawn.options.stdio, ['ignore', 'pipe', 'pipe']);

    // ── Dynamic smoke matrix covers standard, every registered template, docs, and agent-only ────
    const templates = listTemplates(), cases = buildSmokeCases(templates), ids = cases.map(item => item.id);
    assert.ok(ids.includes('standard') && ids.includes('docs') && ids.includes('agent-only'));
    for (const template of templates) {
        const match = cases.find(item => item.id === `template:${template.name}`);
        assert.ok(match, `includes dynamic template:${template.name}`);
        assert.deepEqual(match.args, ['--template', template.name, '-w', `smoke-template-${template.name}`, '-s', 'false'])
    }
    assert.ok(buildSmokeCases([{name: 'future-starter', defaults: {appName: 'Future', themes: 'all', useSharedWorkers: 'yes', workspace: 'future'}}])
        .some(item => item.id === 'template:future-starter'));

    // ── JSON and Codex TOML config validators ────────────────────────────────────────────────────
    write(path.join(root, 'valid.json'), '{"ok": true}\n');
    write(path.join(root, 'array.json'), '[1, 2]\n');
    write(path.join(root, 'broken.json'), '{broken');
    assert.deepEqual(parseJsonFile(path.join(root, 'valid.json')), {ok: true});
    assert.throws(() => parseJsonFile(path.join(root, 'array.json')), /plain JSON object/);
    assert.throws(() => parseJsonFile(path.join(root, 'broken.json')), /invalid JSON/);
    assert.throws(() => parseJsonFile(path.join(root, 'missing.json')), /expected file to exist/);

    const validToml = ['# comment', '[mcp_servers.neural-link]', 'command = "npx"', `args = ["-y", "${NEURAL_LINK_PACKAGE}"]`, ''].join('\r\n');
    assert.equal(assertValidCodexToml(validToml, ['neural-link']).get('mcp_servers.neural-link').command, '"npx"');
    assert.throws(() => assertValidCodexToml('[mcp_servers.other]\ncommand = "npx"\n', ['neural-link']), /missing \[mcp_servers\.neural-link\]/);
    assert.throws(() => assertValidCodexToml('[mcp_servers.neural-link\ncommand = "npx"\n', ['neural-link']), /malformed table header/);
    assert.throws(() => assertValidCodexToml('[mcp_servers.neural-link]\ncommand = "npx\n', ['neural-link']), /unclosed string literal/);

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
        '.codex/config.toml'                       : `[mcp_servers.neural-link]\ncommand = "npx"\nargs = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`,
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

    write(path.join(ws, 'README.md'), 'Run cd __WORKSPACE__\n');
    assert.throws(() => assertWorkspaceOutput(ws, {appName: 'SmokeApp', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false}), /unreplaced placeholder/);
    fs.rmSync(path.join(ws, 'README.md'));

    write(path.join(ws, 'apps', 'smokeapp', 'broken.mjs'), 'export const bad = (\n');
    assert.throws(() => assertWorkspaceOutput(ws, {appName: 'SmokeApp', themeSpec: 'neo-theme-neo-light', useSharedWorkers: false}), /syntax check failed/);

    // ── Temp directory is removed in finally on both success and failure ─────────────────────────
    let failedRoot = null;
    assert.throws(() => runSmokeMatrix({
        caseList : [{id: 'boom', workspace: 'boom-ws', args: [], setup(dir) { failedRoot = path.dirname(dir); fs.mkdirSync(dir, {recursive: true}) }, verify() {}}],
        spawnImpl: () => ({status: 2, stdout: '', stderr: 'simulated failure'})
    }), /\[boom\] generator failed \(exit 2\)/);
    assert.ok(failedRoot && !fs.existsSync(failedRoot), 'temp root cleaned up even after generator failure');

    const okRun = runSmokeMatrix({
        caseList : [{id: 'ok', workspace: 'ok-ws', args: [], verify() {}}],
        spawnImpl: () => ({status: 0, stdout: '', stderr: ''})
    });
    assert.equal(fs.existsSync(okRun.root), false, 'temp root cleaned up after success')
} finally {
    fs.rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 200})
}

console.log('ci-smoke-matrix unit contract: ok');
