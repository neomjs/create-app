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
} finally {
    fs.rmSync(root, {recursive: true, force: true})
}

console.log('neo-app doctor contract: ok');
