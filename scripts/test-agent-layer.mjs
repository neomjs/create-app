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
    parseSimpleSemver,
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

    // ── Malformed JSON MCP configs are skipped without crashing or blocking sibling configs ─────
    for (const useMemory of [false, true]) {
        const ws        = path.join(root, `malformed-json-${useMemory ? 'mem' : 'base'}`),
              badVscode = '{ "servers": [ broken json',
              badCursor = 'not json at all',
              badMcp    = '{"mcpServers": {';

        fs.mkdirSync(path.join(ws, '.vscode'), {recursive: true});
        fs.mkdirSync(path.join(ws, '.cursor'), {recursive: true});
        fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({name: 'malformed-app'}, null, 4));
        fs.writeFileSync(path.join(ws, '.vscode', 'mcp.json'), badVscode);

        const changed1 = createAgentLayer.addToWorkspace(ws, fs, os, path, {useMemory});
        assert.ok(!changed1.includes('.vscode/mcp.json'), 'malformed .vscode/mcp.json is omitted from changed');
        assert.equal(fs.readFileSync(path.join(ws, '.vscode', 'mcp.json'), 'utf-8'), badVscode, 'malformed .vscode/mcp.json stays byte-identical');
        assert.ok(changed1.includes('.mcp.json') && changed1.includes('.cursor/mcp.json'), 'sibling JSON configs are still created');
        assert.ok(Object.hasOwn(read(ws, '.cursor', 'mcp.json').mcpServers, 'neural-link'));
        if (useMemory) {
            assert.ok(Object.hasOwn(read(ws, '.cursor', 'mcp.json').mcpServers, 'memory-core'));
        }

        // Also cover malformed .cursor/mcp.json and .mcp.json alongside a valid .vscode/mcp.json
        const ws2 = path.join(root, `malformed-siblings-${useMemory ? 'mem' : 'base'}`);
        fs.mkdirSync(path.join(ws2, '.cursor'), {recursive: true});
        fs.writeFileSync(path.join(ws2, 'package.json'), JSON.stringify({name: 'malformed-app-2'}, null, 4));
        fs.writeFileSync(path.join(ws2, '.cursor', 'mcp.json'), badCursor);
        fs.writeFileSync(path.join(ws2, '.mcp.json'), badMcp);

        const changed2 = createAgentLayer.addToWorkspace(ws2, fs, os, path, {useMemory});
        assert.ok(!changed2.includes('.cursor/mcp.json') && !changed2.includes('.mcp.json'), 'malformed configs are omitted from changed');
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

    // ── Pure-JS semver comparator for --agent-only --sync (AC1, zero-dep) ──────────────────────
    {
        assert.deepEqual(parseSimpleSemver('^2.33.2'), {major: 2, minor: 33, patch: 2, prerelease: null});
        assert.deepEqual(parseSimpleSemver('~2.33.0'), {major: 2, minor: 33, patch: 0, prerelease: null});
        assert.deepEqual(parseSimpleSemver('>=2.33.1'), {major: 2, minor: 33, patch: 1, prerelease: null});
        assert.deepEqual(parseSimpleSemver('2.33.2-rc.1+build.5'), {major: 2, minor: 33, patch: 2, prerelease: ['rc', 1]});
        for (const nonSimple of ['*', 'latest', 'next', 'file:../skills', 'workspace:*', 'github:neomjs/neo-agent-skills', '>=1.0.0 <3.0.0', '^2.10.0 || ^3.0.0', '<=2.33.2']) {
            assert.equal(parseSimpleSemver(nonSimple), null, `non-simple specifier returns null: ${nonSimple}`);
            assert.equal(shouldUpgradeSkillsRange(nonSimple, AGENT_SKILLS_RANGE), false, `preserves non-semver/complex specifier: ${nonSimple}`);
        }

        // Missing/empty or strictly older -> upgrade
        for (const stale of [undefined, null, '', '   ', '^2.10.0', '~2.33.0', '2.33.1', '>=2.33.1', '=2.33.1', '^2.33.2-rc.1']) {
            assert.equal(shouldUpgradeSkillsRange(stale, '^2.33.2'), true, `upgrades stale/missing range: ${String(stale)}`);
        }
        assert.equal(shouldUpgradeSkillsRange('2.33.2-alpha.2', '2.33.2-alpha.10'), true, 'numeric prerelease identifiers compare numerically');

        // Equal or higher -> NEVER downgrade
        for (const currentOrNewer of ['^2.33.2', '2.33.2', '~2.33.2', '>=2.33.2', '^2.34.0', '^3.0.0', '^9.0.0']) {
            assert.equal(shouldUpgradeSkillsRange(currentOrNewer, '^2.33.2'), false, `never downgrades or churns: ${currentOrNewer}`);
        }
        assert.equal(shouldUpgradeSkillsRange('2.33.2-beta.1', '2.33.2-alpha.2'), false, 'higher prerelease is never downgraded');
    }

    // ── syncWorkspace: skills range upgrade / no-downgrade / prepare preservation (AC1) ────────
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
            assert.equal(res.packageJsonChanged, true, `${stale}: marks packageJsonChanged`);
            assert.ok(res.changed.includes('package.json'), `${stale}: package.json in changed`);

            const pkg = read(ws, 'package.json');
            assert.equal(pkg.devDependencies['neo-agent-skills'], AGENT_SKILLS_RANGE, `${stale}: upgraded to AGENT_SKILLS_RANGE`);
            assert.equal(pkg.scripts.prepare, 'husky && neo-agent-skills-materialize --audience app', `${stale}: custom prepare preserved with materialize appended`);
        }

        for (const keep of ['^2.34.0', '^3.0.0', '^9.0.0', '*', 'latest', 'file:../skills', 'workspace:*']) {
            const ws = path.join(root, `sync-keep-${keep.replace(/[^a-z0-9]/gi, '_')}`);
            fs.mkdirSync(ws, {recursive: true});
            fs.writeFileSync(path.join(ws, 'package.json'), JSON.stringify({
                name           : 'keep-ws',
                scripts        : {prepare: 'neo-agent-skills-materialize --audience app'},
                devDependencies: {'neo-agent-skills': keep}
            }, null, 4) + '\n');

            const res = createAgentLayer.syncWorkspace(ws, fs, os, path);
            assert.equal(res.packageJsonChanged, false, `${keep}: package.json stays unchanged`);
            assert.ok(res.preserved.includes('package.json'), `${keep}: package.json in preserved`);
            assert.equal(read(ws, 'package.json').devDependencies['neo-agent-skills'], keep, `${keep}: specifier preserved untouched`);
        }
    }

    // ── syncWorkspace + writeMcpConfigs: preserves custom servers across all 4 MCP configs & repairs .codex/config.toml (AC2 & AC4) ─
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
        assert.equal(first.packageJsonChanged, true);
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

        // AC4: Second sync run is 100% idempotent (0 changes, byte-identical files)
        const filesToCheck = ['package.json', 'CLAUDE.md', 'GEMINI.md', 'AGENTS.md', '.mcp.json', '.codex/config.toml', '.vscode/mcp.json', '.cursor/mcp.json'];
        const before = Object.fromEntries(filesToCheck.map(rel => [rel, fs.readFileSync(path.join(ws, rel), 'utf-8')]));

        const second = createAgentLayer.syncWorkspace(ws, fs, os, path, {useMemory: false});
        assert.equal(second.packageJsonChanged, false);
        assert.deepEqual(second.changed, [], 'second sync run reports 0 changes');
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

        // Quoted [mcp_servers."neural-link"] in .codex/config.toml is recognized and not duplicated
        const quotedWs = path.join(root, 'codex-quoted');
        fs.mkdirSync(path.join(quotedWs, '.codex'), {recursive: true});
        const quotedToml = '[mcp_servers."neural-link"]\ncommand = "npx"\nargs = ["-y", "neo-neural-link"]\n';
        fs.writeFileSync(path.join(quotedWs, '.codex', 'config.toml'), quotedToml);
        const quotedWritten = createAgentLayer.writeMcpConfigs(quotedWs, fs, path, {useMemory: false});
        assert.ok(!quotedWritten.includes('.codex/config.toml'), 'quoted neural-link header is recognized');
        assert.equal(fs.readFileSync(path.join(quotedWs, '.codex', 'config.toml'), 'utf-8'), quotedToml);

        // AC3: generateAgentsMd with force: true prints a warning and regenerates AGENTS.md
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
