#!/usr/bin/env node
/**
 * @summary Contract checks for the coding-agent layer: what a new workspace gets with and without it, and what
 * `--agent-only` adds to an existing one — against real files in a throwaway directory, with no install.
 */

import assert                                                from 'node:assert/strict';
// node:fs, not fs-extra: the CI job runs this with no install, and the tasks need only the plain calls.
import fs                                                    from 'node:fs';
import os                                                    from 'node:os';
import path                                                  from 'node:path';
import createAgentLayer, {
    AGENT_SKILLS_RANGE,
    AI_CLIENT_ENVIRONMENT,
    MEMORY_CORE_PACKAGE,
    NEURAL_LINK_PACKAGE,
    resolveUseMemory,
    shouldUpgradeSkillsRange,
    toWorkspaceSlug
} from '../tasks/createAgentLayer.mjs';
import createNeoConfigJson                                   from '../tasks/createNeoConfigJson.mjs';
import createPackageJson                                     from '../tasks/createPackageJson.mjs';

const
    root    = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-agent-')),
    read    = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), 'utf-8')),
    scaffold = (name, agent) => {
        const workspace = path.join(root, name),
              appPath   = path.join(workspace, 'apps', 'myapp');

        fs.mkdirSync(appPath, {recursive: true});
        createPackageJson.init('MyApp', workspace, fs, os, path, agent);
        createNeoConfigJson.init('MyApp', appPath, fs, ['DragDrop', 'Navigator', 'Stylesheet'], os, path, ['all'], 'no', 'no', agent);
        if (agent) {
            createAgentLayer.writeClaudeMd(workspace, fs, path);
            createAgentLayer.writeGeminiMd(workspace, fs, path);
            createAgentLayer.writeMcpConfigs(workspace, fs, path);
        }

        return workspace
    };

try {
    // ── A new workspace gets the layer by default ────────────────────────────────────────────────
    {
        const workspace   = scaffold('with', true),
              packageJson = read(workspace, 'package.json');

        assert.equal(packageJson.scripts.prepare, 'neo-agent-skills-materialize --audience app', 'its install links the app skills');
        assert.equal(packageJson.devDependencies['neo-agent-skills'], AGENT_SKILLS_RANGE, 'from the release that declares them');
        assert.deepEqual(Object.keys(packageJson.devDependencies), [...Object.keys(packageJson.devDependencies)].sort(), 'devDependencies stay alphabetical');
        assert.deepEqual(Object.keys(packageJson.scripts), [...Object.keys(packageJson.scripts)].sort(), 'and so do the scripts');
        assert.equal(read(workspace, 'apps', 'myapp', 'neo-config.json').useAiClient, AI_CLIENT_ENVIRONMENT, 'the app connects to the Neural Link in development');
        assert.equal(read(workspace, 'apps', 'myapp', 'neo-config.json').agentLights, true, 'the app shows who changed it');
        assert.equal(fs.readFileSync(path.join(workspace, 'CLAUDE.md'), 'utf-8'), '@AGENTS.md\n', 'and CLAUDE.md only imports AGENTS.md');
        assert.equal(fs.readFileSync(path.join(workspace, 'GEMINI.md'), 'utf-8'), '@AGENTS.md\n', 'and GEMINI.md only imports AGENTS.md');

        // Project MCP configs start the published Neural Link package; nothing in a user's home is touched.
        assert.deepEqual(read(workspace, '.mcp.json'), {mcpServers: {'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}},
            'Claude Code starts the Neural Link from npm');
        assert.equal(fs.readFileSync(path.join(workspace, '.codex', 'config.toml'), 'utf-8'),
            `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`, 'and so does Codex');
        assert.deepEqual(read(workspace, '.vscode', 'mcp.json'), {servers: {'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}},
            'VS Code starts the Neural Link from npm');
        assert.deepEqual(read(workspace, '.cursor', 'mcp.json'), {mcpServers: {'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}}},
            'Cursor starts the Neural Link from npm');
    }

    // ── --no-agent writes none of it ─────────────────────────────────────────────────────────────
    {
        const workspace   = scaffold('without', false),
              packageJson = read(workspace, 'package.json');

        assert.equal(packageJson.scripts.prepare, undefined, 'no prepare');
        assert.equal(packageJson.devDependencies['neo-agent-skills'], undefined, 'no skills dependency');
        assert.equal(read(workspace, 'apps', 'myapp', 'neo-config.json').useAiClient, undefined, 'no Neural Link client');
        assert.equal(read(workspace, 'apps', 'myapp', 'neo-config.json').agentLights, undefined, 'no agent lights');
        assert.ok(!fs.existsSync(path.join(workspace, 'CLAUDE.md')), 'no CLAUDE.md');
        assert.ok(!fs.existsSync(path.join(workspace, 'GEMINI.md')), 'no GEMINI.md');
        assert.ok(!fs.existsSync(path.join(workspace, '.mcp.json')) && !fs.existsSync(path.join(workspace, '.codex')), 'and no MCP config');
        assert.ok(!fs.existsSync(path.join(workspace, '.vscode', 'mcp.json')) && !fs.existsSync(path.join(workspace, '.cursor', 'mcp.json')), 'and no IDE MCP config');
    }

    // ── --agent-only adds the layer to an existing workspace, and only once ──────────────────────
    {
        const workspace = scaffold('existing', false),
              other     = path.join(workspace, 'apps', 'other');

        fs.mkdirSync(other, {recursive: true});
        fs.writeFileSync(path.join(other, 'neo-config.json'), JSON.stringify({useAiClient: false}, null, 4));
        fs.writeFileSync(path.join(workspace, 'README.md'), 'mine\n');
        fs.writeFileSync(path.join(workspace, '.mcp.json'), '{"mcpServers": {"custom": {"command": "npx", "args": ["-y", "custom"]}}}\n');
        fs.mkdirSync(path.join(workspace, '.vscode'), {recursive: true});
        fs.mkdirSync(path.join(workspace, '.cursor'), {recursive: true});
        fs.writeFileSync(path.join(workspace, '.vscode/mcp.json'), '{\n  "servers": {\n    "custom": {\n      "type": "stdio",\n      "command": "npx",\n      "args": ["-y", "custom"]\n    }\n  }\n}\n');
        fs.writeFileSync(path.join(workspace, '.cursor/mcp.json'), '{"mcpServers": {"custom": {"command": "npx", "args": ["-y", "custom"]}}}\n');
        fs.writeFileSync(path.join(workspace, 'GEMINI.md'), '# custom gemini\n');

        const changed = createAgentLayer.addToWorkspace(workspace, fs, os, path);

        assert.deepEqual(changed.sort(), [
            '.codex/config.toml',
            '.cursor/mcp.json',
            '.mcp.json',
            '.vscode/mcp.json',
            'CLAUDE.md',
            path.join('apps', 'myapp', 'neo-config.json'),
            'package.json'
        ].sort(),
            'it changes the package and the app without the switch, and adds missing harness files/config entries');
        assert.deepEqual(read(workspace, '.mcp.json').mcpServers, {
            custom       : {command: 'npx', args: ['-y', 'custom']},
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        }, 'an existing .mcp.json keeps its servers and gains neural-link');
        assert.deepEqual(read(workspace, '.vscode', 'mcp.json').servers, {
            custom       : {type: 'stdio', command: 'npx', args: ['-y', 'custom']},
            'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        }, 'an existing VS Code config keeps its servers and gains neural-link');
        assert.deepEqual(read(workspace, '.cursor', 'mcp.json').mcpServers, {
            custom       : {command: 'npx', args: ['-y', 'custom']},
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        }, 'an existing Cursor config keeps its servers and gains neural-link');
        assert.equal(fs.readFileSync(path.join(workspace, 'GEMINI.md'), 'utf-8'), '# custom gemini\n', 'an existing GEMINI.md is never overwritten');
        assert.equal(read(other, 'neo-config.json').useAiClient, false, 'an app that already sets useAiClient keeps its choice');
        assert.equal(fs.readFileSync(path.join(workspace, 'README.md'), 'utf-8'), 'mine\n', 'and no other file changes');
        assert.deepEqual(createAgentLayer.addToWorkspace(workspace, fs, os, path), [], 'a second run changes nothing');
    }

    // ── AGENTS.md: an existing file is the workspace's, never regenerated ───────────────────────
    {
        const workspace = path.join(root, 'with');

        fs.writeFileSync(path.join(workspace, 'AGENTS.md'), 'edited\n');

        const spawned = [];

        assert.equal(createAgentLayer.generateAgentsMd(workspace, fs, path, (...args) => {spawned.push(args); return {status: 0}}, 'npx'), false);
        assert.equal(spawned.length, 0, 'the generator is not even started');
        assert.equal(fs.readFileSync(path.join(workspace, 'AGENTS.md'), 'utf-8'), 'edited\n');
    }

    // ── A generator that fails is a loud failure, not a missing file ────────────────────────────
    {
        const workspace = path.join(root, 'without');

        assert.throws(() => createAgentLayer.generateAgentsMd(workspace, fs, path, () => ({status: 1}), 'npx'), /AGENTS\.md generator exited 1/);
    }

    // ── Opt-in --memory wiring: slug normalization, MCP configs, AGENTS.md & --agent-only ──────
    {
        assert.equal(resolveUseMemory(true), true);
        assert.equal(resolveUseMemory('yes'), true);
        assert.equal(resolveUseMemory('no'), false);
        assert.equal(resolveUseMemory(false), false);
        assert.equal(resolveUseMemory(undefined), false);

        assert.equal(toWorkspaceSlug('MyApp'), 'myapp');
        assert.equal(toWorkspaceSlug('My Cool App'), 'my-cool-app');
        assert.equal(toWorkspaceSlug('.'), 'neo-app');
        assert.equal(toWorkspaceSlug(path.basename('/tmp/Demo_App')), 'demo-app');

        const workspace = path.join(root, 'with-memory');

        fs.mkdirSync(workspace, {recursive: true});
        createAgentLayer.writeMcpConfigs(workspace, fs, path, {appName: 'MyApp', useMemory: true});

        const mcpJson = read(workspace, '.mcp.json');

        assert.deepEqual(mcpJson, {
            mcpServers: {
                'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
                'memory-core': {command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'myapp']}
            }
        });
        assert.ok(!mcpJson.mcpServers['memory-core'].args.some(arg => arg === '.' || path.isAbsolute(arg)));

        assert.equal(
            fs.readFileSync(path.join(workspace, '.codex', 'config.toml'), 'utf-8'),
            `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n\n` +
            `[mcp_servers.memory-core]\ncommand = "npx"\nargs    = ["-y", "${MEMORY_CORE_PACKAGE}", "--workspace", "myapp"]\n`
        );
        assert.deepEqual(read(workspace, '.vscode', 'mcp.json'), {
            servers: {
                'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
                'memory-core': {type: 'stdio', command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'myapp']}
            }
        });
        assert.deepEqual(read(workspace, '.cursor', 'mcp.json'), {
            mcpServers: {
                'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
                'memory-core': {command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'myapp']}
            }
        });

        const spawnStub = (targetDir) => () => {
            fs.writeFileSync(path.join(targetDir, 'AGENTS.md'), '# AGENTS\n');
            return {status: 0}
        };

        assert.equal(createAgentLayer.generateAgentsMd(workspace, fs, path, spawnStub(workspace), 'npx', {useMemory: true}), true);
        const agentsMd = fs.readFileSync(path.join(workspace, 'AGENTS.md'), 'utf-8');
        assert.match(agentsMd, /^# AGENTS\n\n## Persistent Memory \(neo-memory-core\)/);
        assert.match(agentsMd, /query_recent_turns/);
        assert.match(agentsMd, /add_memory/);
        assert.equal(createAgentLayer.generateAgentsMd(workspace, fs, path, () => {
            throw new Error('should not spawn when AGENTS.md exists')
        }, 'npx', {useMemory: true}), false);
        assert.equal(fs.readFileSync(path.join(workspace, 'AGENTS.md'), 'utf-8'), agentsMd);

        const defaultAgentsWorkspace = path.join(root, 'default-agents');
        fs.mkdirSync(defaultAgentsWorkspace, {recursive: true});
        assert.equal(createAgentLayer.generateAgentsMd(defaultAgentsWorkspace, fs, path, spawnStub(defaultAgentsWorkspace), 'npx', {useMemory: false}), true);
        assert.equal(fs.readFileSync(path.join(defaultAgentsWorkspace, 'AGENTS.md'), 'utf-8'), '# AGENTS\n');

        const existingWorkspace = path.join(root, 'existing-memory');
        fs.mkdirSync(path.join(existingWorkspace, 'apps', 'demo'), {recursive: true});
        createPackageJson.init('ExistingApp', existingWorkspace, fs, os, path, false);
        const changed = createAgentLayer.addToWorkspace(existingWorkspace, fs, os, path, {useMemory: true});
        assert.ok(changed.includes('.mcp.json') && changed.includes('.codex/config.toml') && changed.includes('.vscode/mcp.json') && changed.includes('.cursor/mcp.json') && changed.includes('GEMINI.md'));
        assert.deepEqual(read(existingWorkspace, '.mcp.json').mcpServers['memory-core'], {
            command: 'npx',
            args   : ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'existingapp']
        });
        assert.deepEqual(read(existingWorkspace, '.vscode', 'mcp.json').servers['memory-core'], {
            type   : 'stdio',
            command: 'npx',
            args   : ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'existingapp']
        });
        assert.deepEqual(read(existingWorkspace, '.cursor', 'mcp.json').mcpServers['memory-core'], {
            command: 'npx',
            args   : ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'existingapp']
        });
        assert.equal(fs.readFileSync(path.join(existingWorkspace, 'GEMINI.md'), 'utf-8'), '@AGENTS.md\n');

        // Upgrading a workspace that already has the agent layer adds memory-core idempotently.
        const upgradeWs   = scaffold('upgrade-existing-layer', true);
        const initialMcp  = read(upgradeWs, '.mcp.json');
        initialMcp.mcpServers.custom = {command: 'npx', args: ['-y', 'custom-mcp']};
        fs.writeFileSync(path.join(upgradeWs, '.mcp.json'), JSON.stringify(initialMcp, null, 4) + '\n');
        fs.appendFileSync(path.join(upgradeWs, '.codex', 'config.toml'), '\n[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n');
        fs.mkdirSync(path.join(upgradeWs, '.vscode'), {recursive: true});
        fs.mkdirSync(path.join(upgradeWs, '.cursor'), {recursive: true});
        fs.writeFileSync(path.join(upgradeWs, '.vscode/mcp.json'), JSON.stringify({
            servers: {
                'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
                custom       : {type: 'stdio', command: 'npx', args: ['-y', 'custom-mcp']}
            }
        }, null, 4) + '\n');
        fs.writeFileSync(path.join(upgradeWs, '.cursor/mcp.json'), JSON.stringify({
            mcpServers: {
                'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
                custom       : {command: 'npx', args: ['-y', 'custom-mcp']}
            }
        }, null, 4) + '\n');
        fs.writeFileSync(path.join(upgradeWs, 'AGENTS.md'), '# AGENTS\n\nCustom rule.\n');

        assert.deepEqual(createAgentLayer.addToWorkspace(upgradeWs, fs, os, path, {useMemory: false}), []);
        assert.equal(createAgentLayer.generateAgentsMd(upgradeWs, fs, path, () => {
            throw new Error('must not regenerate existing AGENTS.md');
        }, 'npx', {useMemory: false}), false);

        const upgradeChanged = createAgentLayer.addToWorkspace(upgradeWs, fs, os, path, {useMemory: true});
        assert.deepEqual(upgradeChanged.sort(), ['.codex/config.toml', '.cursor/mcp.json', '.mcp.json', '.vscode/mcp.json']);
        assert.deepEqual(read(upgradeWs, '.mcp.json').mcpServers, {
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
            custom       : {command: 'npx', args: ['-y', 'custom-mcp']},
            'memory-core': {command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'myapp']}
        });
        assert.equal(
            fs.readFileSync(path.join(upgradeWs, '.codex', 'config.toml'), 'utf-8'),
            `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n\n` +
            '[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n\n' +
            `[mcp_servers.memory-core]\ncommand = "npx"\nargs    = ["-y", "${MEMORY_CORE_PACKAGE}", "--workspace", "myapp"]\n`
        );
        assert.deepEqual(read(upgradeWs, '.vscode', 'mcp.json').servers, {
            'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
            custom       : {type: 'stdio', command: 'npx', args: ['-y', 'custom-mcp']},
            'memory-core': {type: 'stdio', command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'myapp']}
        });
        assert.deepEqual(read(upgradeWs, '.cursor', 'mcp.json').mcpServers, {
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
            custom       : {command: 'npx', args: ['-y', 'custom-mcp']},
            'memory-core': {command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'myapp']}
        });
        assert.equal(createAgentLayer.generateAgentsMd(upgradeWs, fs, path, () => {
            throw new Error('must not regenerate existing AGENTS.md');
        }, 'npx', {useMemory: true}), true);
        const upgradedAgents = fs.readFileSync(path.join(upgradeWs, 'AGENTS.md'), 'utf-8');
        assert.match(upgradedAgents, /^# AGENTS\n\nCustom rule\.\n\n## Persistent Memory \(neo-memory-core\)/);

        const snapshotMcp    = fs.readFileSync(path.join(upgradeWs, '.mcp.json'), 'utf-8');
        const snapshotCodex  = fs.readFileSync(path.join(upgradeWs, '.codex', 'config.toml'), 'utf-8');
        const snapshotVscode = fs.readFileSync(path.join(upgradeWs, '.vscode', 'mcp.json'), 'utf-8');
        const snapshotCursor = fs.readFileSync(path.join(upgradeWs, '.cursor', 'mcp.json'), 'utf-8');
        assert.deepEqual(createAgentLayer.addToWorkspace(upgradeWs, fs, os, path, {useMemory: true}), []);
        assert.equal(createAgentLayer.generateAgentsMd(upgradeWs, fs, path, () => {
            throw new Error('must not regenerate existing AGENTS.md');
        }, 'npx', {useMemory: true}), false);
        assert.equal(fs.readFileSync(path.join(upgradeWs, '.mcp.json'), 'utf-8'), snapshotMcp);
        assert.equal(fs.readFileSync(path.join(upgradeWs, '.codex', 'config.toml'), 'utf-8'), snapshotCodex);
        assert.equal(fs.readFileSync(path.join(upgradeWs, '.vscode', 'mcp.json'), 'utf-8'), snapshotVscode);
        assert.equal(fs.readFileSync(path.join(upgradeWs, '.cursor', 'mcp.json'), 'utf-8'), snapshotCursor);
        assert.equal(fs.readFileSync(path.join(upgradeWs, 'AGENTS.md'), 'utf-8'), upgradedAgents);
    }

    // ── Malformed JSON MCP configs are skipped with warnings without crashing or blocking sibling configs ──
    for (const useMemory of [false, true]) {
        const ws        = path.join(root, `malformed-json-${useMemory ? 'mem' : 'base'}`),
              badVscode = '{ "servers": [ broken json',
              badCursor = 'not json at all',
              badMcp    = '{"mcpServers": {',
              warnings  = [],
              origWarn  = console.warn;

        fs.mkdirSync(path.join(ws, '.vscode'), {recursive: true});
        fs.mkdirSync(path.join(ws, '.cursor'), {recursive: true});
        fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({name: 'malformed-app'}, null, 4));
        fs.writeFileSync(path.join(ws, '.vscode', 'mcp.json'), badVscode);

        console.warn = msg => warnings.push(String(msg));
        let changed1;
        try {
            changed1 = createAgentLayer.addToWorkspace(ws, fs, os, path, {useMemory});
        } finally {
            console.warn = origWarn;
        }
        assert.ok(!changed1.includes('.vscode/mcp.json'), 'malformed .vscode/mcp.json is omitted from changed');
        assert.ok(warnings.some(msg => msg.includes('.vscode/mcp.json') && msg.includes('neural-link')), 'warns naming malformed .vscode/mcp.json and neural-link');
        assert.equal(fs.readFileSync(path.join(ws, '.vscode', 'mcp.json'), 'utf-8'), badVscode, 'malformed .vscode/mcp.json stays byte-identical');
        assert.ok(changed1.includes('.mcp.json') && changed1.includes('.cursor/mcp.json'), 'sibling JSON configs are still created');
        assert.ok(Object.hasOwn(read(ws, '.cursor', 'mcp.json').mcpServers, 'neural-link'));
        if (useMemory) {
            assert.ok(Object.hasOwn(read(ws, '.cursor', 'mcp.json').mcpServers, 'memory-core'));
        }

        // Also cover malformed .cursor/mcp.json and .mcp.json alongside a valid .vscode/mcp.json
        const ws2       = path.join(root, `malformed-siblings-${useMemory ? 'mem' : 'base'}`),
              warnings2 = [];
        fs.mkdirSync(path.join(ws2, '.cursor'), {recursive: true});
        fs.writeFileSync(path.join(ws2, 'package.json'), JSON.stringify({name: 'malformed-app-2'}, null, 4));
        fs.writeFileSync(path.join(ws2, '.cursor', 'mcp.json'), badCursor);
        fs.writeFileSync(path.join(ws2, '.mcp.json'), badMcp);

        console.warn = msg => warnings2.push(String(msg));
        let changed2;
        try {
            changed2 = createAgentLayer.addToWorkspace(ws2, fs, os, path, {useMemory});
        } finally {
            console.warn = origWarn;
        }
        assert.ok(!changed2.includes('.cursor/mcp.json') && !changed2.includes('.mcp.json'), 'malformed configs are omitted from changed');
        assert.ok(warnings2.some(msg => msg.includes('.cursor/mcp.json')), 'warns naming malformed .cursor/mcp.json');
        assert.ok(warnings2.some(msg => msg.includes('.mcp.json')), 'warns naming malformed .mcp.json');
        assert.equal(fs.readFileSync(path.join(ws2, '.cursor', 'mcp.json'), 'utf-8'), badCursor, 'malformed .cursor/mcp.json stays byte-identical');
        assert.equal(fs.readFileSync(path.join(ws2, '.mcp.json'), 'utf-8'), badMcp, 'malformed .mcp.json stays byte-identical');
        assert.ok(changed2.includes('.vscode/mcp.json'), 'valid sibling .vscode/mcp.json is still created');
        assert.ok(Object.hasOwn(read(ws2, '.vscode', 'mcp.json').servers, 'neural-link'));
        if (useMemory) {
            assert.ok(Object.hasOwn(read(ws2, '.vscode', 'mcp.json').servers, 'memory-core'));
        }
    }

    // ── Existing .vscode/mcp.json preserves top-level inputs alongside custom servers ───────────
    {
        const ws     = path.join(root, 'vscode-inputs'),
              inputs = [{type: 'promptString', id: 'api-key', description: 'API Key', password: true}];

        fs.mkdirSync(path.join(ws, '.vscode'), {recursive: true});
        fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({name: 'inputs-app'}, null, 4));
        fs.writeFileSync(path.join(ws, '.vscode', 'mcp.json'), JSON.stringify({
            inputs,
            servers: {
                custom: {type: 'stdio', command: 'npx', args: ['-y', 'custom-mcp']}
            }
        }, null, 4) + '\n');

        const changed = createAgentLayer.addToWorkspace(ws, fs, os, path, {useMemory: true});
        assert.ok(changed.includes('.vscode/mcp.json'));
        const vscodeJson = read(ws, '.vscode', 'mcp.json');
        assert.deepEqual(vscodeJson.inputs, inputs, 'top-level inputs array is preserved');
        assert.deepEqual(vscodeJson.servers, {
            custom       : {type: 'stdio', command: 'npx', args: ['-y', 'custom-mcp']},
            'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
            'memory-core': {type: 'stdio', command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', 'inputs-app']}
        });
    }

    // ── Built-in range comparator for --agent-only --sync ──────────────────────────────────────
    {
        // Non-semver, compound, and open `>=` ranges stay untouched
        for (const kept of ['*', 'latest', 'next', 'file:../skills', 'workspace:*', 'github:neomjs/neo-agent-skills', '>=1.0.0 <3.0.0', '^2.10.0 || ^3.0.0', '<=2.33.2', '>=2.33.1', '>=2.0.0']) {
            assert.equal(shouldUpgradeSkillsRange(kept, AGENT_SKILLS_RANGE), false, `preserves open or custom specifier: ${kept}`);
        }

        // Missing/empty or strictly older `^`, `~`, `=`, exact versions -> upgrade
        for (const stale of [undefined, null, '', '   ', '^2.9.0', '^2.10.0', '~2.33.0', '2.33.1', '=2.33.1']) {
            assert.equal(shouldUpgradeSkillsRange(stale, '^2.33.2'), true, `upgrades stale/missing range: ${String(stale)}`);
        }

        // Equal or higher -> NEVER downgrade (including multi-digit numeric comparison)
        for (const currentOrNewer of ['^2.33.2', '2.33.2', '~2.33.2', '>=2.33.2', '^2.34.0', '^3.0.0', '^9.0.0', '^10.0.0']) {
            assert.equal(shouldUpgradeSkillsRange(currentOrNewer, '^2.33.2'), false, `never downgrades or churns: ${currentOrNewer}`);
        }
        assert.equal(shouldUpgradeSkillsRange('^2.33.2', '^2.33.10'), true, 'numeric comparison handles multi-digit patch');
    }

    // ── syncWorkspace: skills range upgrade, open `>=` & custom preservation, indentation preservation ──
    {
        for (const stale of ['^2.10.0', '~2.33.0', '2.33.1']) {
            const ws = path.join(root, `sync-stale-${stale.replace(/[^a-z0-9]/gi, '_')}`);
            fs.mkdirSync(ws, {recursive: true});
            fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({
                name           : 'stale-ws',
                scripts        : {prepare: 'husky'},
                devDependencies: {'neo-agent-skills': stale}
            }, null, 4) + '\n');

            const res = createAgentLayer.syncWorkspace(ws, fs, os, path);
            assert.ok(res.changed.includes('package.json'), `${stale}: package.json in changed`);
            assert.deepEqual(res.skipped, []);

            const pkg = read(ws, 'package.json');
            assert.equal(pkg.devDependencies['neo-agent-skills'], AGENT_SKILLS_RANGE, `${stale}: upgraded to AGENT_SKILLS_RANGE`);
            assert.equal(pkg.scripts.prepare, 'husky && neo-agent-skills-materialize --audience app', `${stale}: custom prepare preserved with materialize appended`);
        }

        for (const keep of ['>=2.33.1', '^2.34.0', '^3.0.0', '^9.0.0', '*', 'latest', 'file:../skills', 'workspace:*']) {
            const ws = path.join(root, `sync-keep-${keep.replace(/[^a-z0-9]/gi, '_')}`);
            fs.mkdirSync(ws, {recursive: true});
            fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({
                name           : 'keep-ws',
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': keep}
            }, null, 4) + '\n');

            const res = createAgentLayer.syncWorkspace(ws, fs, os, path);
            assert.ok(res.preserved.includes('package.json'), `${keep}: package.json in preserved`);
            assert.equal(read(ws, 'package.json').devDependencies['neo-agent-skills'], keep, `${keep}: specifier preserved untouched`);
        }

        // Preserve 2-space indentation in package.json (only the version line changes)
        {
            const ws  = path.join(root, 'sync-indent-2'),
                  two = JSON.stringify({
                      name           : 'two-space-ws',
                      version        : '1.0.0',
                      private        : true,
                      description    : 'keeps 2-space formatting',
                      scripts        : {prepare: 'neo-agent-skills-materialize --audience app', start: 'a', test: 'b'},
                      devDependencies: {'neo-agent-skills': '^2.10.0'}
                  }, null, 2) + '\n';

            fs.mkdirSync(ws, {recursive: true});
            fs.writeFileSync(path.join(ws, 'package.json'), two);

            const res = createAgentLayer.syncWorkspace(ws, fs, os, path);
            assert.ok(res.changed.includes('package.json'));

            const after        = fs.readFileSync(path.join(ws, 'package.json'), 'utf-8'),
                  beforeLines  = two.split('\n'),
                  afterLines   = after.split('\n'),
                  changedLines = afterLines.filter((line, idx) => line !== beforeLines[idx]);

            assert.equal(afterLines.length, beforeLines.length, 'line count stays unchanged');
            assert.equal(changedLines.length, 1, 'only the neo-agent-skills version line changes');
            assert.equal(changedLines[0], `    "neo-agent-skills": "${AGENT_SKILLS_RANGE}"`, '2-space indent is preserved');
        }

        // Preserve tab indentation and CRLF line endings in package.json
        {
            const ws  = path.join(root, 'sync-indent-tab'),
                  tab = JSON.stringify({
                      name           : 'tab-ws',
                      scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                      devDependencies: {'neo-agent-skills': '^2.10.0'}
                  }, null, '\t').replaceAll('\n', '\r\n') + '\r\n';

            fs.mkdirSync(ws, {recursive: true});
            fs.writeFileSync(path.join(ws, 'package.json'), tab);

            createAgentLayer.syncWorkspace(ws, fs, os, path);

            const after = fs.readFileSync(path.join(ws, 'package.json'), 'utf-8');
            assert.ok(after.includes(`\t\t"neo-agent-skills": "${AGENT_SKILLS_RANGE}"\r\n`), 'tab indentation and CRLF are preserved');
        }
    }

    // ── syncWorkspace + writeMcpConfigs: preserves custom servers across all 4 MCP configs & repairs .codex/config.toml ──
    {
        const ws = path.join(root, 'sync-mcp-all');
        fs.mkdirSync(path.join(ws, 'apps', 'demo'), {recursive: true});
        fs.mkdirSync(path.join(ws, '.codex'), {recursive: true});
        fs.mkdirSync(path.join(ws, '.vscode'), {recursive: true});
        fs.mkdirSync(path.join(ws, '.cursor'), {recursive: true});

        fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({
            name           : 'sync-demo',
            scripts        : {prepare: 'husky'},
            devDependencies: {'neo-agent-skills': '^2.10.0'}
        }, null, 4) + '\n');
        fs.writeFileSync(path.join(ws, 'apps', 'demo', 'neo-config.json'), JSON.stringify({useAiClient: false}, null, 4));
        fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# Custom AGENTS\nKeep me.\n');
        fs.writeFileSync(path.join(ws, '.mcp.json'), JSON.stringify({
            mcpServers: {custom: {command: 'npx', args: ['-y', 'custom-mcp']}}
        }, null, 4) + '\n');
        fs.writeFileSync(path.join(ws, '.codex', 'config.toml'), '[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n');
        fs.writeFileSync(path.join(ws, '.vscode', 'mcp.json'), JSON.stringify({
            servers: {custom: {type: 'stdio', command: 'npx', args: ['-y', 'custom-mcp']}}
        }, null, 4) + '\n');
        fs.writeFileSync(path.join(ws, '.cursor', 'mcp.json'), JSON.stringify({
            mcpServers: {custom: {command: 'npx', args: ['-y', 'custom-mcp']}}
        }, null, 4) + '\n');

        const first = createAgentLayer.syncWorkspace(ws, fs, os, path, {useMemory: false});
        assert.deepEqual(first.changed.sort(), [
            '.codex/config.toml',
            '.cursor/mcp.json',
            '.mcp.json',
            '.vscode/mcp.json',
            'CLAUDE.md',
            'GEMINI.md',
            'package.json'
        ]);
        assert.deepEqual(first.preserved, [path.join('apps', 'demo', 'neo-config.json')]);
        assert.deepEqual(first.skipped, []);

        // Verify custom servers preserved and neural-link added across all 4 configs (including .codex/config.toml!)
        assert.deepEqual(read(ws, '.mcp.json').mcpServers, {
            custom       : {command: 'npx', args: ['-y', 'custom-mcp']},
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        });
        assert.equal(
            fs.readFileSync(path.join(ws, '.codex', 'config.toml'), 'utf-8'),
            '[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n\n' +
            `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`
        );
        assert.deepEqual(read(ws, '.vscode', 'mcp.json').servers, {
            custom       : {type: 'stdio', command: 'npx', args: ['-y', 'custom-mcp']},
            'neural-link': {type: 'stdio', command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        });
        assert.deepEqual(read(ws, '.cursor', 'mcp.json').mcpServers, {
            custom       : {command: 'npx', args: ['-y', 'custom-mcp']},
            'neural-link': {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]}
        });

        // AGENTS.md preserved when force is false
        assert.equal(createAgentLayer.generateAgentsMd(ws, fs, path, () => {
            throw new Error('must not regenerate AGENTS.md without force')
        }, 'npx', {useMemory: false, force: false}), false);
        assert.equal(fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf-8'), '# Custom AGENTS\nKeep me.\n');

        // Second sync run is 100% idempotent (0 changes, byte-identical files)
        const filesToCheck = ['package.json', 'CLAUDE.md', 'GEMINI.md', 'AGENTS.md', '.mcp.json', '.codex/config.toml', '.vscode/mcp.json', '.cursor/mcp.json'];
        const before = Object.fromEntries(filesToCheck.map(rel => [rel, fs.readFileSync(path.join(ws, rel), 'utf-8')]));

        const second = createAgentLayer.syncWorkspace(ws, fs, os, path, {useMemory: false});
        assert.deepEqual(second.changed, [], 'second sync run reports 0 changes');
        assert.deepEqual(second.skipped, [], 'second sync run skips nothing');
        assert.deepEqual(second.preserved.sort(), [
            '.codex/config.toml',
            '.cursor/mcp.json',
            '.mcp.json',
            '.vscode/mcp.json',
            'CLAUDE.md',
            'GEMINI.md',
            path.join('apps', 'demo', 'neo-config.json'),
            'package.json'
        ]);
        for (const rel of filesToCheck) {
            assert.equal(fs.readFileSync(path.join(ws, rel), 'utf-8'), before[rel], `${rel} stays byte-identical on second sync`);
        }

        // Sync with useMemory: true appends memory-core to .codex/config.toml and JSON configs idempotently
        const withMem = createAgentLayer.syncWorkspace(ws, fs, os, path, {useMemory: true});
        assert.deepEqual(withMem.changed.sort(), ['.codex/config.toml', '.cursor/mcp.json', '.mcp.json', '.vscode/mcp.json']);
        assert.equal(
            fs.readFileSync(path.join(ws, '.codex', 'config.toml'), 'utf-8'),
            '[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n\n' +
            `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n\n` +
            `[mcp_servers.memory-core]\ncommand = "npx"\nargs    = ["-y", "${MEMORY_CORE_PACKAGE}", "--workspace", "sync-demo"]\n`
        );
        const withMemRepeat = createAgentLayer.syncWorkspace(ws, fs, os, path, {useMemory: true});
        assert.deepEqual(withMemRepeat.changed, [], 'second useMemory sync reports 0 changes');

        // Unparseable JSONC / trailing-comma JSON / broken TOML configs are reported in skipped, NEVER preserved
        {
            const badWs     = path.join(root, 'sync-unparseable'),
                  jsoncText = '{\n    // our database\n    "servers": {\n        "db": {"type": "stdio", "command": "npx", "args": ["-y", "db-mcp"]}\n    }\n}\n',
                  trailText = '{"mcpServers": {"db": {"command": "npx", "args": ["-y", "db-mcp"]},}}\n',
                  badToml   = '[mcp_servers.broken\nnot valid toml\n',
                  warnings  = [],
                  origWarn  = console.warn;

            fs.mkdirSync(path.join(badWs, '.vscode'), {recursive: true});
            fs.mkdirSync(path.join(badWs, '.cursor'), {recursive: true});
            fs.mkdirSync(path.join(badWs, '.codex'), {recursive: true});
            fs.writeFileSync(path.join(badWs, 'package.json'), JSON.stringify({
                name           : 'unparseable-ws',
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': AGENT_SKILLS_RANGE}
            }, null, 4) + '\n');
            fs.writeFileSync(path.join(badWs, '.vscode', 'mcp.json'), jsoncText);
            fs.writeFileSync(path.join(badWs, '.cursor', 'mcp.json'), trailText);
            fs.writeFileSync(path.join(badWs, '.codex', 'config.toml'), badToml);

            console.warn = msg => warnings.push(String(msg));
            let res;
            try {
                res = createAgentLayer.syncWorkspace(badWs, fs, os, path, {useMemory: false});
            } finally {
                console.warn = origWarn;
            }

            assert.deepEqual(res.skipped.sort(), ['.codex/config.toml', '.cursor/mcp.json', '.vscode/mcp.json']);
            assert.ok(!res.preserved.includes('.vscode/mcp.json'), 'unparseable .vscode/mcp.json is never counted as preserved');
            assert.ok(!res.preserved.includes('.cursor/mcp.json'), 'unparseable .cursor/mcp.json is never counted as preserved');
            assert.ok(!res.preserved.includes('.codex/config.toml'), 'unparseable .codex/config.toml is never counted as preserved');
            assert.ok(!res.changed.includes('.vscode/mcp.json') && !res.changed.includes('.cursor/mcp.json') && !res.changed.includes('.codex/config.toml'));
            assert.equal(fs.readFileSync(path.join(badWs, '.vscode', 'mcp.json'), 'utf-8'), jsoncText, 'JSONC .vscode/mcp.json stays untouched');
            assert.equal(fs.readFileSync(path.join(badWs, '.cursor', 'mcp.json'), 'utf-8'), trailText, 'trailing-comma .cursor/mcp.json stays untouched');
            assert.equal(fs.readFileSync(path.join(badWs, '.codex', 'config.toml'), 'utf-8'), badToml, 'malformed .codex/config.toml stays untouched');
            assert.ok(warnings.some(msg => msg.includes('.vscode/mcp.json') && msg.includes('neural-link') && /not added/i.test(msg)));
            assert.ok(warnings.some(msg => msg.includes('.cursor/mcp.json') && msg.includes('neural-link') && /not added/i.test(msg)));
            assert.ok(warnings.some(msg => msg.includes('.codex/config.toml') && msg.includes('neural-link') && /not added/i.test(msg)));
        }

        // Every valid TOML spelling of neural-link under mcp_servers is recognized without duplicating
        const codexSpellings = [
            ['quoted-table', '[mcp_servers."neural-link"]\ncommand = "npx"\nargs = ["-y", "neo-neural-link"]\n'],
            ['inline-under-table', '[mcp_servers]\nneural-link = { command = "npx", args = ["-y", "neo-neural-link"] }\n'],
            ['quoted-inline-under-table', '[mcp_servers]\n"neural-link" = { command = "npx", args = ["-y", "neo-neural-link"] }\n'],
            ['dotted-key-root', 'mcp_servers.neural-link.command = "npx"\nmcp_servers.neural-link.args = ["-y", "neo-neural-link"]\n'],
            ['quoted-dotted-key-root', 'mcp_servers."neural-link".command = "npx"\nmcp_servers."neural-link".args = ["-y", "neo-neural-link"]\n'],
            ['inline-root', 'mcp_servers = { neural-link = { command = "npx", args = ["-y", "neo-neural-link"] } }\n']
        ];

        for (const [label, toml] of codexSpellings) {
            const spellingWs = path.join(root, `codex-${label}`);
            fs.mkdirSync(path.join(spellingWs, '.codex'), {recursive: true});
            fs.writeFileSync(path.join(spellingWs, 'package.json'), JSON.stringify({
                name           : `codex-${label}`,
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': AGENT_SKILLS_RANGE}
            }, null, 4) + '\n');
            fs.writeFileSync(path.join(spellingWs, '.codex', 'config.toml'), toml);

            const res = createAgentLayer.syncWorkspace(spellingWs, fs, os, path, {useMemory: false});
            assert.ok(!res.changed.includes('.codex/config.toml'), `${label}: recognized without editing`);
            assert.ok(res.preserved.includes('.codex/config.toml'), `${label}: counted as preserved`);
            assert.equal(fs.readFileSync(path.join(spellingWs, '.codex', 'config.toml'), 'utf-8'), toml, `${label}: stays byte-identical`);
        }

        // Commented-out or unrelated-section neural-link does NOT suppress adding [mcp_servers.neural-link]
        {
            const negWs   = path.join(root, 'codex-negative'),
                  negToml = '# [mcp_servers.neural-link]\n[projects.neural-link]\ntrust = true\n\n[mcp_servers.custom]\ncommand = "npx"\nargs = [\n    "-y",\n    "custom-mcp"\n]\n';
            fs.mkdirSync(path.join(negWs, '.codex'), {recursive: true});
            fs.writeFileSync(path.join(negWs, '.codex', 'config.toml'), negToml);

            const written = createAgentLayer.writeMcpConfigs(negWs, fs, path, {useMemory: false});
            assert.ok(written.includes('.codex/config.toml'), 'commented/unrelated neural-link still adds [mcp_servers.neural-link]');
            assert.match(fs.readFileSync(path.join(negWs, '.codex', 'config.toml'), 'utf-8'), /^\[mcp_servers\.neural-link\]$/m);
        }

        // generateAgentsMd with force: true prints a warning and regenerates AGENTS.md
        const warnings = [],
              origWarn = console.warn;
        console.warn = msg => warnings.push(String(msg));
        try {
            const regenerated = createAgentLayer.generateAgentsMd(ws, fs, path, () => {
                fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# Regenerated AGENTS\n');
                return {status: 0}
            }, 'npx', {useMemory: false, force: true});

            assert.equal(regenerated, true, 'force: true regenerates AGENTS.md');
        } finally {
            console.warn = origWarn;
        }
        assert.equal(warnings.length, 1, 'prints exactly one overwrite warning');
        assert.match(warnings[0], /overwriting existing AGENTS\.md.*--force-agents-md/);
        assert.equal(fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf-8'), '# Regenerated AGENTS\n');
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true});
}

console.log('agent-layer: contract arms green.');
