#!/usr/bin/env node
/**
 * @summary Contract checks for `neo-app --doctor`: read-only workspace health checks, exit codes, remediation
 * commands, and the `--json` report shape.
 */

import assert               from 'node:assert/strict';
import {spawnSync}          from 'node:child_process';
import fs                   from 'node:fs';
import os                   from 'node:os';
import path                 from 'node:path';
import {fileURLToPath}      from 'node:url';
import {runDoctor}          from '../tasks/doctor.mjs';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-doctor-')),
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    enginePkg = {
        name        : 'neo.mjs',
        version     : '14.3.0',
        engines     : {node: '>=24.0.0'},
        overrides   : {dompurify: '^3.5.0', 'gray-matter': {'js-yaml': '^3.15.2'}},
        devDependencies: {'neo-agent-skills': '2.33.2'}
    },
    healthy = name => {
        const workspace = path.join(root, name);

        write(path.join(workspace, 'package.json'), JSON.stringify({
            name            : 'myapp',
            version         : '0.1.0',
            private         : true,
            type            : 'module',
            scripts         : {prepare: 'neo-agent-skills-materialize --audience app'},
            dependencies    : {'neo.mjs': '^14.3.0'},
            devDependencies : {'neo-agent-skills': '^2.33.2'},
            overrides       : enginePkg.overrides
        }, null, 4));
        write(path.join(workspace, 'node_modules/neo.mjs/package.json'), JSON.stringify(enginePkg, null, 4));
        write(path.join(workspace, 'node_modules/neo.mjs/dist/parse5.mjs'), 'export {};\n');
        write(path.join(workspace, 'node_modules/neo.mjs/dist/marked.mjs'), 'export {};\n');
        write(path.join(workspace, 'resources/theme-map.json'), JSON.stringify({themes: {'neo-theme-dark': ['theme-classic']}}));
        write(path.join(workspace, 'buildScripts/myApps.json'), JSON.stringify({apps: ['Docs', 'MyApp']}));
        fs.mkdirSync(path.join(workspace, 'apps/myapp'), {recursive: true});
        write(path.join(workspace, 'apps/myapp/app.mjs'), "export const onStart = () => Neo.app({name: 'MyApp'});\n");
        write(path.join(workspace, 'AGENTS.md'), '# AGENTS\n');
        write(path.join(workspace, '.agents/skills/neo-app-authoring/SKILL.md'), '# skill\n');
        write(path.join(workspace, '.mcp.json'), JSON.stringify({mcpServers: {'neural-link': {command: 'npx', args: ['-y', 'neo-neural-link']}}}));
        write(path.join(workspace, '.codex/config.toml'), '[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "neo-neural-link"]\n');

        return workspace
    },
    snapshot = dir => {
        const files = {};

        const walk = current => {
            for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
                const full = path.join(current, entry.name);

                if (entry.isDirectory()) {
                    walk(full)
                } else {
                    files[path.relative(dir, full)] = fs.readFileSync(full, 'utf-8')
                }
            }
        };

        walk(dir);
        return files
    },
    cli = (workspace, ...args) => spawnSync(process.execPath, [generator, '--doctor', '-w', workspace, ...args], {
        encoding: 'utf-8',
        env      : {...process.env, PATH: path.join(root, 'bin') + path.delimiter + process.env.PATH}
    }),
    syncCli = (workspace, ...args) => spawnSync(process.execPath, [generator, '--sync-my-apps', '-w', workspace, ...args], {
        encoding: 'utf-8',
        env      : {...process.env, PATH: path.join(root, 'bin') + path.delimiter + process.env.PATH}
    }),
    check = (report, id) => report.checks.find(item => item.id === id);

// A stand-in npm so the environment check is deterministic
write(path.join(root, 'bin/npm'), '#!/bin/sh\necho 11.0.0\n');
fs.chmodSync(path.join(root, 'bin/npm'), 0o755);

try {
    // ── A healthy workspace passes, mutates nothing, and reports every check ─────────────────────
    {
        const workspace = healthy('healthy'),
              before    = snapshot(workspace),
              report    = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, true, 'a healthy workspace passes');
        assert.equal(report.workspace, path.resolve(workspace));
        assert.ok(report.checks.every(item => item.status === 'ok'), JSON.stringify(report.checks));
        assert.deepEqual(snapshot(workspace), before, 'the doctor mutates no file');

        const result = cli(workspace);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /\[PASS\] runtime\.theme-map/);
        assert.match(result.stdout, /Workspace is healthy/);
        assert.deepEqual(snapshot(workspace), before, 'the CLI mutates no file');
    }

    // ── Missing package.json fails cleanly with exit 1 ───────────────────────────────────────────
    {
        const workspace = path.join(root, 'empty');

        fs.mkdirSync(workspace, {recursive: true});

        const report = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, false);
        assert.equal(check(report, 'deps.package-json').status, 'fail');
        assert.ok(check(report, 'deps.package-json').fix, 'names a fix command');

        const result = cli(workspace);

        assert.equal(result.status, 1);
        assert.match(result.stdout, /\[FAIL\] deps\.package-json/);
    }

    // ── Missing theme-map fails and names the theme build ────────────────────────────────────────
    {
        const workspace = healthy('no-theme-map');

        fs.rmSync(path.join(workspace, 'resources/theme-map.json'));

        const report = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, false);
        assert.equal(check(report, 'runtime.theme-map').status, 'fail');
        assert.match(check(report, 'runtime.theme-map').fix, /npm run build-themes/);

        const result = cli(workspace);

        assert.equal(result.status, 1);
        assert.match(result.stdout, /fix: .*npm run build-themes/);
    }

    // ── Missing parse5/marked bundles fail and name the bundle command ───────────────────────────
    {
        const workspace = healthy('no-bundles');

        fs.rmSync(path.join(workspace, 'node_modules/neo.mjs/dist/parse5.mjs'));
        fs.rmSync(path.join(workspace, 'node_modules/neo.mjs/dist/marked.mjs'));

        const report = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, false);
        assert.equal(check(report, 'runtime.bundles').status, 'fail');
        assert.match(check(report, 'runtime.bundles').message, /parse5\.mjs/);
        assert.match(check(report, 'runtime.bundles').message, /marked\.mjs/);
        assert.match(check(report, 'runtime.bundles').fix, /npm run postinstall/);
    }

    // ── Malformed .mcp.json fails, and --json still emits valid JSON ─────────────────────────────
    {
        const workspace = healthy('bad-mcp');

        write(path.join(workspace, '.mcp.json'), '{not json');

        const report = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, false);
        assert.equal(check(report, 'agent.mcp-json').status, 'fail');

        const result = cli(workspace, '--json');

        assert.equal(result.status, 1);

        const parsed = JSON.parse(result.stdout);

        assert.equal(parsed.ok, false);
        assert.equal(parsed.workspace, path.resolve(workspace));
        assert.ok(Array.isArray(parsed.checks));
        assert.ok(parsed.checks.every(item => item.id && item.status && item.message));
        assert.equal(parsed.checks.find(item => item.id === 'agent.mcp-json').status, 'fail');
    }

    // ── --json on a healthy workspace exits 0 with the documented shape ──────────────────────────
    {
        const result = cli(healthy('healthy-json'), '--json');

        assert.equal(result.status, 0, result.stderr);

        const parsed = JSON.parse(result.stdout);

        assert.equal(parsed.ok, true);
        assert.equal(typeof parsed.workspace, 'string');
        assert.ok(parsed.checks.length > 0);
        assert.ok(parsed.checks.every(item => typeof item.id === 'string' && ['ok', 'warn', 'fail'].includes(item.status) && typeof item.message === 'string'));
    }

    // ── Drift and broken runtime artifacts warn or fail with concrete fixes ─────────────────────
    {
        const workspace = healthy('drift');

        write(path.join(workspace, 'package.json'), JSON.stringify({
            ...JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf-8')),
            devDependencies: {'neo-agent-skills': '^1.0.0'},
            overrides      : {dompurify: '^3.0.0'}
        }));
        write(path.join(workspace, 'buildScripts/myApps.json'), JSON.stringify({apps: ['MissingApp']}));
        write(path.join(workspace, '.codex/config.toml'), '[mcp_servers.neural-link\ncommand = "npx"\n');
        fs.rmSync(path.join(workspace, '.agents/skills'), {recursive: true, force: true});

        const report = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, false);
        assert.equal(check(report, 'deps.overrides').status, 'warn');
        assert.equal(check(report, 'deps.agent-skills').status, 'warn');
        assert.equal(check(report, 'runtime.my-apps').status, 'fail');
        assert.equal(check(report, 'agent.skills').status, 'fail');
        assert.equal(check(report, 'agent.codex-config').status, 'fail');
        assert.ok(check(report, 'agent.skills').fix, 'names a fix command');
    }

    // ── Old Node.js fails the environment check ──────────────────────────────────────────────────
    {
        const report = runDoctor(healthy('old-node'), {nodeVersion: '20.11.0', npmVersion: '11.0.0'});

        assert.equal(report.ok, false);
        assert.equal(check(report, 'env.node').status, 'fail');
        assert.ok(check(report, 'env.node').fix);
    }

    // ── TOML validation accepts valid quoted keys and rejects malformed TOML ─────────────────────
    {
        const workspace = healthy('toml-quoted');

        write(path.join(workspace, '.codex/config.toml'),
            '[mcp_servers."neural-link"]\n"command" = "npx"\n"args" = ["-y", "neo-neural-link"]\n');

        const report = runDoctor(workspace, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(check(report, 'agent.codex-config').status, 'ok', 'a quoted key is valid TOML');

        const malformed = {
            'duplicate-key' : '[mcp_servers.neural-link]\ncommand = "npx"\ncommand = "npx"\n',
            'missing-comma' : '[mcp_servers.neural-link]\nargs = ["one" "two"]\n',
            'invalid-bool'  : '[mcp_servers.neural-link]\nenabled = falsey\n'
        };

        for (const [name, toml] of Object.entries(malformed)) {
            const bad = healthy(`toml-${name}`);

            write(path.join(bad, '.codex/config.toml'), toml);

            const badReport = runDoctor(bad, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});
            const badCheck  = check(badReport, 'agent.codex-config');

            assert.equal(badReport.ok, false, `${name} fails`);
            assert.equal(badCheck.status, 'fail', `${name} is invalid TOML`);
            assert.match(badCheck.message, /invalid TOML/, `${name} keeps the structured message`);
            assert.ok(badCheck.fix, `${name} names a repair`);

            const result = cli(bad, '--json');

            assert.equal(result.status, 1, `${name} exits 1`);

            const parsed = JSON.parse(result.stdout);

            assert.equal(parsed.checks.find(item => item.id === 'agent.codex-config').status, 'fail');
        }
    }

    // ── Repair hints preserve existing files and custom entries ──────────────────────────────────
    {
        // A missing myApps.json starts from the missing state: no command that removes an absent file, and the
        // suggested command restores the app list for an existing app without hitting the existing-app guard
        const missingApps = healthy('missing-my-apps');

        fs.rmSync(path.join(missingApps, 'buildScripts/myApps.json'));

        const missingReport = runDoctor(missingApps, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});
        const missingFix    = check(missingReport, 'runtime.my-apps').fix;

        assert.doesNotMatch(missingFix, /\brm\b/, 'a missing file is not removed');
        assert.match(missingFix, /npx neo-app --sync-my-apps -w/, 'and points at the non-scaffolding recovery command');
        assert.doesNotMatch(missingFix, / -n /, 'and does not ask to scaffold an app that already exists');

        const existingAppFiles = snapshot(missingApps);
        const missingCli       = syncCli(missingApps);

        assert.equal(missingCli.status, 0, missingCli.stderr);
        assert.equal(missingCli.stderr, '', 'follows the suggested flags without the existing-app guard');
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(missingApps, 'buildScripts/myApps.json'), 'utf-8')).apps,
            ['Docs', 'MyApp'], 'restores the existing app into the list');
        assert.deepEqual(snapshot(missingApps), {...existingAppFiles, 'buildScripts/myApps.json': fs.readFileSync(path.join(missingApps, 'buildScripts/myApps.json'), 'utf-8')},
            'and changes nothing else');
        assert.equal(cli(missingApps).status, 0, 'the workspace passes the doctor after recovery');
        assert.ok(fs.existsSync(path.join(missingApps, 'apps/myapp/app.mjs')), 'the existing app is untouched');

        // --sync-my-apps extends a customized list by the folders already in apps/ and keeps its custom keys and entries
        const customList = healthy('custom-my-apps');

        write(path.join(customList, 'buildScripts/myApps.json'), JSON.stringify({
            mainInput    : './custom/Main.mjs',
            customSetting: {keep: true},
            apps         : ['Docs', 'MyApp']
        }, null, 4));
        fs.mkdirSync(path.join(customList, 'apps/legacyapp'), {recursive: true});
        write(path.join(customList, 'apps/legacyapp/app.mjs'), "export const onStart = () => Neo.app({name: 'LegacyApp'});\n");

        const extendCli = syncCli(customList);

        assert.equal(extendCli.status, 0, extendCli.stderr);

        const extended = JSON.parse(fs.readFileSync(path.join(customList, 'buildScripts/myApps.json'), 'utf-8'));

        assert.deepEqual(extended.apps, ['Docs', 'LegacyApp', 'MyApp'], 'adds the existing app folder to the list');
        assert.equal(extended.mainInput, './custom/Main.mjs', 'keeps the custom mainInput');
        assert.deepEqual(extended.customSetting, {keep: true}, 'keeps custom keys');
        assert.ok(!fs.existsSync(path.join(customList, 'buildScripts/myApps.json.bak')), 'a valid file is updated in place, with no backup');
        assert.ok(fs.existsSync(path.join(customList, 'apps/myapp/app.mjs')) && fs.existsSync(path.join(customList, 'apps/legacyapp/app.mjs')),
            'no app folder is scaffolded or changed');

        // A damaged list is moved aside to a backup before the list is rebuilt from apps/
        const damagedList = healthy('damaged-custom-my-apps');

        write(path.join(damagedList, 'buildScripts/myApps.json'), '{not json');

        const damagedCustomReport = runDoctor(damagedList, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});
        const damagedCustomFix    = check(damagedCustomReport, 'runtime.my-apps').fix;

        assert.match(damagedCustomFix, /--sync-my-apps/, 'damaged file names the recovery command');
        assert.match(damagedCustomFix, /myApps\.json\.bak|backup/i, 'and keeps a recoverable copy');

        const damagedCli = syncCli(damagedList);

        assert.equal(damagedCli.status, 0, damagedCli.stderr);
        assert.ok(fs.existsSync(path.join(damagedList, 'buildScripts/myApps.json.bak')), 'the damaged list is moved aside, not deleted');
        assert.equal(fs.readFileSync(path.join(damagedList, 'buildScripts/myApps.json.bak'), 'utf-8'), '{not json');
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(damagedList, 'buildScripts/myApps.json'), 'utf-8')).apps,
            ['Docs', 'MyApp'], 'rebuilds the list from apps/ and keeps the existing apps');
        assert.equal(cli(damagedList).status, 0, 'the workspace passes the doctor after recovery');

        // --sync-my-apps refuses a folder that is not a workspace, and never scaffolds an app
        const notWorkspace = path.join(root, 'not-a-workspace');

        fs.mkdirSync(notWorkspace, {recursive: true});

        const refused = syncCli(notWorkspace);

        assert.equal(refused.status, 1, 'a folder without package.json is refused');
        assert.match(refused.stderr, /no package\.json/);
        assert.deepEqual(fs.readdirSync(notWorkspace), [], 'and nothing is written');

        // A damaged myApps.json guides to a recoverable repair
        const damagedApps = healthy('damaged-my-apps');

        write(path.join(damagedApps, 'buildScripts/myApps.json'), '{not json');

        const damagedReport = runDoctor(damagedApps, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});
        const damagedFix    = check(damagedReport, 'runtime.my-apps').fix;

        assert.match(damagedFix, /backup|\.bak/i, 'a damaged file is backed up before regeneration');
        assert.match(damagedFix, /re-add|merge/i, 'and custom entries are restored');

        // A customized MCP config is read-only, and a damaged one keeps its custom servers recoverable
        const customMcp = healthy('custom-mcp');

        write(path.join(customMcp, '.mcp.json'),
            JSON.stringify({mcpServers: {'neural-link': {command: 'npx', args: ['-y', 'neo-neural-link']}, custom: {command: 'npx', args: ['-y', 'custom-mcp']}}}, null, 4));
        write(path.join(customMcp, '.codex/config.toml'),
            '[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "neo-neural-link"]\n\n[mcp_servers.custom]\ncommand = "npx"\nargs    = ["-y", "custom-mcp"]\n');

        const customBefore = snapshot(customMcp);
        const customReport = runDoctor(customMcp, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});

        assert.equal(customReport.ok, true, 'a customized MCP config passes');
        assert.deepEqual(snapshot(customMcp), customBefore, 'the doctor leaves it untouched');

        write(path.join(customMcp, '.codex/config.toml'), '[mcp_servers.custom]\ncommand = "npx"\nargs = ["one" "two"]\n');

        const damagedMcpReport = runDoctor(customMcp, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});
        const damagedMcpFix    = check(damagedMcpReport, 'agent.codex-config').fix;

        assert.match(damagedMcpFix, /\.bak/, 'a damaged TOML config is moved aside, not deleted');
        assert.match(damagedMcpFix, /merge|re-add/i, 'and custom servers are restored');
        assert.doesNotMatch(damagedMcpFix, /\brm\b/, 'no destructive removal is suggested');

        // A missing app folder names the app to add without touching the existing list
        const missingApp = healthy('missing-app-folder');

        write(path.join(missingApp, 'buildScripts/myApps.json'), JSON.stringify({apps: ['Docs', 'MyApp', 'Other']}));

        const missingAppReport = runDoctor(missingApp, {nodeVersion: '24.1.0', npmVersion: '11.0.0'});
        const missingAppCheck  = check(missingAppReport, 'runtime.my-apps');

        assert.equal(missingAppCheck.status, 'fail');
        assert.match(missingAppCheck.fix, /-n Other\b/, 'names the missing app');
        assert.doesNotMatch(missingAppCheck.fix, /\brm\b/, 'and preserves the existing list');
    }
} finally {
    fs.rmSync(root, {recursive: true, force: true})
}

console.log('neo-app doctor contract: ok');
