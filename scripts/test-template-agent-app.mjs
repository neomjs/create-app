#!/usr/bin/env node
/**
 * @summary Contract checks for the `agent-app` starter: the real CLI generates a Neural-Link-ready workspace
 * (`useAiClient: 'development'`, MCP configs, `AGENTS.md`, `AGENT_PROMPTS.md`), the generated views use semantic
 * component references, a `Neo.state.Provider`, a `Neo.data.Store`, external CSS and named controller methods with no
 * anonymous handler closures, and `--template agent-app --no-agent` fails fast with no workspace files written.
 */

import assert           from 'node:assert/strict';
import {spawnSync}      from 'node:child_process';
import fs               from 'node:fs';
import os               from 'node:os';
import path             from 'node:path';
import {fileURLToPath}  from 'node:url';
import {AI_CLIENT_ENVIRONMENT,
        AGENT_SKILLS_RANGE,
        NEURAL_LINK_PACKAGE} from '../tasks/createAgentLayer.mjs';
import {getTemplate,
        listTemplates}  from '../tasks/templates/registry.mjs';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-agent-app-template-')),
    bin       = path.join(root, 'bin'),
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    readJson  = file => JSON.parse(fs.readFileSync(file, 'utf-8'));

write(path.join(bin, 'npm'), '#!/bin/sh\nexit 0\n');
write(path.join(bin, 'npx'), '#!/bin/sh\nprintf "# AGENTS\\n" > AGENTS.md\nexit 0\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);
fs.chmodSync(path.join(bin, 'npx'), 0o755);

// The slice of the installed engine the generator reads after npm install, plus the theme build's map.
const stubEngine = workspace => {
    const engine = path.join(workspace, 'node_modules/neo.mjs');

    write(path.join(engine, 'buildScripts/build/themes.mjs'), [
        "import fs from 'node:fs';",
        "fs.mkdirSync('resources', {recursive: true});",
        "fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {'neo-theme-neo-light': ['theme-neo', 'theme-neo-light']}}));"
    ].join('\n'));
    write(path.join(engine, 'src/DefaultConfig.mjs'), "export default {themes: ['neo-theme-neo-light']};\n");
    write(path.join(engine, 'buildScripts/util/fileServer.mjs'), 'export function run() {}\n')
};

const
    env       = {...process.env, PATH: bin + path.delimiter + process.env.PATH},
    run       = (cwd, ...args) => spawnSync(process.execPath, [generator, ...args], {cwd, encoding: 'utf-8', env}),
    checkNode = file => {
        const result = spawnSync(process.execPath, ['--check', file], {encoding: 'utf-8'});
        assert.equal(result.status, 0, `${path.basename(file)} parses: ${result.stderr}`)
    };

try {
    // ── Registry: agent-app is listed and requires the coding-agent layer ────────────────────────
    {
        const template = getTemplate('agent-app');

        assert.equal(template.name, 'agent-app');
        assert.equal(template.requiresAgent, true, 'agent-app declares that it requires the agent layer');
        assert.equal(template.defaults.workspace, 'agent-app');
        assert.equal(template.defaults.appName, 'AgentApp');
        assert.equal(template.defaults.themes, 'all');
        assert.equal(template.defaults.useSharedWorkers, 'no');
        assert.ok(listTemplates().some(({name}) => name === 'agent-app'));

        const listed = run(root, '--list-templates', '--json');

        assert.equal(listed.status, 0, listed.stderr);

        const parsed = JSON.parse(listed.stdout);

        assert.equal(parsed.find(({name}) => name === 'agent-app')?.requiresAgent, true, '--list-templates --json reports the agent-layer requirement');
        assert.equal(parsed.find(({name}) => name === 'portfolio')?.requiresAgent, false, 'portfolio needs no agent layer');

        const text = run(root, '--list-templates');

        assert.equal(text.status, 0, text.stderr);
        assert.match(text.stdout, /agent-app: .*requires the coding-agent layer/, 'the text listing explains the requirement');
    }

    // ── The generated workspace is complete and Neural-Link-ready ──────────────────────────────────
    {
        const cwd       = path.join(root, 'fresh'),
              workspace = path.join(cwd, 'agent-app');

        // A workspace holding only node_modules counts as empty, so the engine stub is seeded before the real run.
        stubEngine(workspace);

        const scaffold = run(cwd, '--template', 'agent-app', '-w', workspace, '-s', 'false');

        assert.equal(scaffold.status, 0, `agent-app scaffold succeeds: ${scaffold.stderr}`);

        for (const file of [
            'apps/agentapp/app.mjs',
            'apps/agentapp/view/Viewport.mjs',
            'apps/agentapp/view/ViewportController.mjs',
            'apps/agentapp/view/ViewportStateProvider.mjs',
            'apps/agentapp/store/ItemsStore.mjs',
            'apps/agentapp/index.html',
            'resources/css/src/apps/agentapp/Viewport.css',
            'AGENT_PROMPTS.md',
            'README.md',
            'AGENTS.md',
            'CLAUDE.md',
            'GEMINI.md',
            '.mcp.json',
            '.codex/config.toml',
            '.vscode/mcp.json',
            '.cursor/mcp.json'
        ]) {
            assert.ok(fs.existsSync(path.join(workspace, file)), `agent-app scaffold writes ${file}`)
        }

        const neoConfig = readJson(path.join(workspace, 'apps/agentapp/neo-config.json'));

        assert.equal(neoConfig.useAiClient, AI_CLIENT_ENVIRONMENT, 'the generated app connects to the Neural Link in development');
        assert.equal(neoConfig.agentLights, true, 'the generated app lights up agent changes');
        assert.ok(Array.isArray(neoConfig.themes), 'the generated app maps every selected theme (defaults: all)');

        const packageJson = readJson(path.join(workspace, 'package.json'));

        assert.equal(packageJson.devDependencies['neo-agent-skills'], AGENT_SKILLS_RANGE, 'the workspace installs the agent skills');
        assert.equal(packageJson.scripts.prepare, 'neo-agent-skills-materialize --audience app', 'and its install links the app skills');
        assert.deepEqual(readJson(path.join(workspace, '.mcp.json')).mcpServers, {
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        }, 'Claude Code starts the published Neural Link package');
        assert.match(fs.readFileSync(path.join(workspace, '.codex/config.toml'), 'utf-8'), new RegExp(NEURAL_LINK_PACKAGE));
        assert.match(fs.readFileSync(path.join(workspace, 'AGENT_PROMPTS.md'), 'utf-8'), /inspect_state_provider/);
        assert.match(fs.readFileSync(path.join(workspace, 'AGENT_PROMPTS.md'), 'utf-8'), /patch_code/);

        // app.mjs points at the generated viewport
        assert.match(fs.readFileSync(path.join(workspace, 'apps/agentapp/app.mjs'), 'utf-8'), /import Viewport from '\.\/view\/Viewport\.mjs'/);

        const viewSource       = fs.readFileSync(path.join(workspace, 'apps/agentapp/view/Viewport.mjs'), 'utf-8'),
              controllerSource = fs.readFileSync(path.join(workspace, 'apps/agentapp/view/ViewportController.mjs'), 'utf-8'),
              providerSource   = fs.readFileSync(path.join(workspace, 'apps/agentapp/view/ViewportStateProvider.mjs'), 'utf-8'),
              storeSource      = fs.readFileSync(path.join(workspace, 'apps/agentapp/store/ItemsStore.mjs'), 'utf-8');

        // Every generated module parses
        for (const file of [
            'apps/agentapp/view/Viewport.mjs',
            'apps/agentapp/view/ViewportController.mjs',
            'apps/agentapp/view/ViewportStateProvider.mjs',
            'apps/agentapp/store/ItemsStore.mjs'
        ]) {
            checkNode(path.join(workspace, file))
        }

        // Class names carry the app name
        assert.match(viewSource, /className\s*:\s*'AgentApp\.view\.Viewport'/);
        assert.match(controllerSource, /className\s*:\s*'AgentApp\.view\.ViewportController'/);
        assert.match(providerSource, /className\s*:\s*'AgentApp\.view\.ViewportStateProvider'/);
        assert.match(storeSource, /className\s*:\s*'AgentApp\.store\.ItemsStore'/);

        // The architectural pieces the issue asks for
        assert.match(viewSource, /stateProvider\s*:\s*ViewportStateProvider/);
        assert.match(viewSource, /import ViewportStateProvider\s+from '\.\/ViewportStateProvider\.mjs'/, 'the viewport owns the workspace state provider');
        assert.match(providerSource, /from '.*state\/Provider\.mjs'/, 'the state provider imports the engine state provider');
        assert.match(providerSource, /extends StateProvider/, 'state provider extends Neo.state.Provider');
        assert.match(storeSource, /extends Store/, 'items store extends Neo.data.Store');
        assert.match(viewSource, /from '.*list\/Base\.mjs'/, 'the items list uses Neo.list.Base');
        assert.match(viewSource, /reference\s*:\s*'items-list'/, 'the items list carries a semantic reference');
        assert.match(viewSource, /reference\s*:\s*'search-field'/, 'the search field carries a semantic reference');
        assert.match(viewSource, /reference\s*:\s*'metric-visible'/, 'the live metric carries a semantic reference');
        assert.match(viewSource, /reference\s*:\s*'status-message'/, 'the status line carries a semantic reference');
        assert.ok(fs.readFileSync(path.join(workspace, 'resources/css/src/apps/agentapp/Viewport.css'), 'utf-8').includes('.agent-app-viewport'), 'external CSS holds the workspace styles');
        assert.doesNotMatch(viewSource, /\bstyle\s*:\s*\{/, 'the view uses no inline style objects');

        // No anonymous inline closures on interactive handlers: every handler and listener is a named method string
        const handlerValues = [...viewSource.matchAll(/\b(handler|actionHandler)\s*:\s*([^\n,}]+)/g)].map(match => match[2].trim());

        assert.ok(handlerValues.length >= 6, 'the view declares interactive handlers');
        for (const value of handlerValues) {
            assert.match(value, /^'[A-Za-z][A-Za-z0-9]*'$/, `handler ${value} is a named controller method string`);
            assert.match(controllerSource, new RegExp(`\\b${value.slice(1, -1)}\\s*\\(`), `controller defines ${value}`)
        }

        assert.match(viewSource, /listeners\s*:\s*\{\s*change\s*:\s*'onSearchChange'\s*\}/, 'search change uses a named listener');
        assert.match(viewSource, /listeners\s*:\s*\{\s*selectionChange\s*:\s*'onItemSelectionChange'\s*\}/, 'list selection uses a named listener');
        assert.doesNotMatch(viewSource, /handler\s*:\s*(?:\([^)]*\)\s*=>|function\b|[A-Za-z_$][\w$]*\s*=>)/, 'no arrow-function handler');
        assert.doesNotMatch(controllerSource, /handler\s*:\s*(?:\([^)]*\)\s*=>|function\b)/, 'the controller declares no inline handler closures');

        // The cookbook covers the five promised prompts
        const prompts = fs.readFileSync(path.join(workspace, 'AGENT_PROMPTS.md'), 'utf-8');

        for (const tool of ['get_component_tree', 'inspect_state_provider', 'modify_state_provider', 'inspect_store', 'query_vdom', 'get_method_source', 'patch_code', 'create_component']) {
            assert.ok(prompts.includes(tool), `AGENT_PROMPTS.md covers ${tool}`)
        }
    }

    // ── --template agent-app --no-agent fails fast and writes nothing ──────────────────────────────
    {
        const cwd    = path.join(root, 'no-agent-cwd'),
              target = path.join(cwd, 'agent-app');

        fs.mkdirSync(cwd, {recursive: true});

        const result = run(cwd, '--template', 'agent-app', '-w', target, '--no-agent', '-s', 'false');

        assert.notEqual(result.status, 0, '--template agent-app --no-agent exits non-zero');
        assert.match(result.stderr, /agent-app starter needs the coding-agent layer/i, 'the error names the requirement');
        assert.match(result.stderr, /--no-agent/, 'the error names the flag');
        assert.equal(fs.existsSync(target), false, 'a refused agent-app run writes no workspace folder');

        // A pre-existing empty folder stays empty
        fs.mkdirSync(target, {recursive: true});

        const existing = run(cwd, '--template', 'agent-app', '-w', target, '--no-agent', '-s', 'false');

        assert.notEqual(existing.status, 0);
        assert.deepEqual(fs.readdirSync(target), [], 'a pre-existing empty folder stays empty on refusal');
    }

    // ── Positive control: portfolio still accepts --no-agent ───────────────────────────────────────
    {
        const cwd    = path.join(root, 'portfolio-cwd'),
              target = path.join(cwd, 'portfolio');

        fs.mkdirSync(cwd, {recursive: true});

        const result = run(cwd, '--template', 'portfolio', '-w', target, '--no-agent', '-s', 'false', '--skip-install');

        assert.equal(result.status, 0, `portfolio --no-agent still succeeds: ${result.stderr}`);
        assert.ok(fs.existsSync(path.join(target, 'apps/portfolio/view/Viewport.mjs')))
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true})
}

console.log('agent-app template: contract arms green.');
