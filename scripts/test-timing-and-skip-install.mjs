#!/usr/bin/env node
/**
 * @summary Contract checks for `--skip-install` and `--timing`: `--skip-install` writes a complete workspace with no
 * npm or npx invocation and prints the exact follow-up commands; `--timing` (and `--verbose`) prints per-phase
 * elapsed durations; a failed `npm install` prints an actionable hint; the total time reports real seconds.
 */

import assert            from 'node:assert/strict';
import {spawnSync}       from 'node:child_process';
import fs                from 'node:fs';
import os                from 'node:os';
import path              from 'node:path';
import {fileURLToPath}   from 'node:url';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-timing-')),
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    exists    = (...parts) => fs.existsSync(path.join(root, ...parts)),
    readJson  = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf-8')),
    // A stand-in for npm and npx: it records every call and then runs its lines
    standIn   = (name, ...lines) => {
        const dir = path.join(root, name);

        write(path.join(dir, 'npm'), ['#!/bin/sh', 'echo npm >> "$CALL_LOG"', ...lines, ''].join('\n'));
        write(path.join(dir, 'npx'), ['#!/bin/sh', 'echo npx >> "$CALL_LOG"', ...lines, ''].join('\n'));
        fs.chmodSync(path.join(dir, 'npm'), 0o755);
        fs.chmodSync(path.join(dir, 'npx'), 0o755);
        return dir
    },
    // The slice of the installed engine the generator reads after npm install
    stubEngine = workspace => {
        const engine = path.join(root, workspace, 'node_modules/neo.mjs');

        write(path.join(engine, 'buildScripts/build/themes.mjs'), `
            import fs from 'node:fs';
            fs.mkdirSync('resources', {recursive: true});
            fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {
                'neo-theme-dark'     : ['theme-classic'],
                'neo-theme-neo-light': ['theme-neo', 'theme-neo-light']
            }}));
        `);
        write(path.join(engine, 'src/DefaultConfig.mjs'),
            "export default {themes: ['neo-theme-dark', 'neo-theme-neo-light']};\n");
        write(path.join(engine, 'docs/app/view/Viewport.mjs'), '');
        write(path.join(engine, 'docs/index.html'), '<title>Neo Docs</title>');
        write(path.join(engine, 'docs/neo-config.json'), JSON.stringify({
            basePath        : '../',
            mainPath        : '../src/Main.mjs',
            mainThreadAddons: ['DragDrop', 'LocalStorage', 'Navigator', 'ResizeObserver', 'Stylesheet'],
            themes          : ['neo-theme-dark', 'neo-theme-neo-light'],
            themeStorageKey : 'docsTheme'
        }));
        write(path.join(engine, 'docs/resources/logo.svg'), '<svg/>');
        write(path.join(engine, 'buildScripts/util/fileServer.mjs'),
            'export function run(options) {globalThis.fileServerRuns.push(options)}')
    },
    run = (cwd, binDir, logFile, ...args) => spawnSync(process.execPath, [generator, ...args], {
        cwd,
        encoding: 'utf-8',
        env: {...process.env, CALL_LOG: logFile, PATH: binDir + path.delimiter + process.env.PATH}
    }),
    calls = logFile => fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf-8').split('\n').filter(Boolean) : [];

try {
    // ── --skip-install: zero npm/npx calls, complete workspace, exact follow-up commands ─────────────────────────
    {
        const
            binDir = standIn('silent-bin', 'exit 0'),
            log    = path.join(root, 'skip-calls.log'),
            result = run(root, binDir, log,
                '-w', 'skipws', '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--skip-install');

        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(calls(log), [], '--skip-install invokes neither npm nor npx');

        const pkg = readJson('skipws/package.json');
        assert.equal(pkg.name, 'myapp', 'package.json is valid and named after the app');
        assert.ok(pkg.dependencies['neo.mjs'], 'package.json declares the engine');
        assert.ok(pkg.scripts['server-start'], 'package.json carries the workspace scripts');

        const config = readJson('skipws/apps/myapp/neo-config.json');
        assert.deepEqual(config.themes, ['neo-theme-dark'], 'neo-config.json keeps the requested theme');

        for (const file of [
            'apps/myapp/app.mjs',
            'apps/myapp/view/Viewport.mjs',
            'apps/myapp/view/ViewportController.mjs',
            'buildScripts/server.mjs',
            'buildScripts/myApps.json',
            'src/MicroLoader.mjs',
            'ServiceWorker.mjs',
            '.gitignore'
        ]) {
            assert.ok(exists('skipws', file), `--skip-install writes ${file}`)
        }

        assert.equal(exists('skipws/AGENTS.md'), false, '--skip-install skips the agent layer');
        assert.equal(exists('skipws/resources/theme-map.json'), false, '--skip-install skips the theme build');
        assert.match(result.stdout, /cd skipws && npm install && npm run build-themes/,
            'prints the exact follow-up commands');
    }

    // ── --skip-install without -t: defaults to neo-theme-neo-light and needs no theme prompt ─────────────────────
    {
        const
            binDir = standIn('silent-bin', 'exit 0'),
            log    = path.join(root, 'skip-default-calls.log'),
            result = run(root, binDir, log,
                '-w', 'skipdefault', '-n', 'MyApp', '-u', 'no', '-s', 'false', '--skip-install');

        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(calls(log), [], 'no npm or npx call without -t');
        assert.deepEqual(readJson('skipdefault/apps/myapp/neo-config.json').themes, ['neo-theme-neo-light'],
            'the default theme is neo-theme-neo-light');
        assert.match(result.stdout, /cd skipdefault && npm install && npm run build-themes/);
    }

    // ── --skip-install with --docs: writes the workspace, defers the docs entry that reads node_modules ──────────
    {
        const
            binDir = standIn('silent-bin', 'exit 0'),
            log    = path.join(root, 'skip-docs-calls.log'),
            result = run(root, binDir, log,
                '-w', 'skipdocs', '-n', 'MyApp', '-t', 'none', '-u', 'no', '-s', 'false', '--skip-install', '--docs');

        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(calls(log), [], 'no npm or npx call with --docs');
        assert.deepEqual(readJson('skipdocs/apps/myapp/neo-config.json').themes, [], '-t none selects no theme');
        assert.equal(exists('skipdocs/docs'), false, 'the docs entry waits for the install');
        assert.match(result.stdout, /cd skipdocs && npm install && npm run build-themes/);
    }

    // ── --timing: per-phase durations at completion, and total time in real seconds ──────────────────────────────
    {
        const
            workspace = 'timed',
            binDir    = standIn('slow-bin', 'sleep 1', 'exit 0'),
            log       = path.join(root, 'timed-calls.log');

        stubEngine(workspace);

        const result = run(root, binDir, log,
            '-w', workspace, '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent', '--timing');

        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(calls(log), ['npm'], 'the normal flow still invokes npm install');

        assert.match(result.stdout, /Phase timings:/, '--timing prints the phase section');
        for (const phase of ['scaffold', 'npm install', 'agent layer', 'theme build', 'total']) {
            assert.match(result.stdout, new RegExp(`^\\s+${phase}: \\d+\\.\\d{2}s$`, 'm'),
                `--timing prints a duration for ${phase}`);
        }

        const total = Number(result.stdout.match(/^Total time: (\d+\.\d{2})s$/m)?.[1]);

        assert.ok(Number.isFinite(total) && total >= 0.9 && total < 10,
            `Total time reports real seconds (got ${total}s for a 1s npm install)`);
    }

    // ── --verbose prints the same phase timings; without either flag they stay out of the output ─────────────────
    {
        const binDir = standIn('fast-bin', 'exit 0');

        stubEngine('verbose');
        const verbose = run(root, binDir, path.join(root, 'verbose-calls.log'),
            '-w', 'verbose', '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent', '--verbose');

        assert.equal(verbose.status, 0, verbose.stderr);
        assert.match(verbose.stdout, /Phase timings:/, '--verbose prints the phase section');

        stubEngine('quiet');
        const quiet = run(root, binDir, path.join(root, 'quiet-calls.log'),
            '-w', 'quiet', '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent');

        assert.equal(quiet.status, 0, quiet.stderr);
        assert.doesNotMatch(quiet.stdout, /Phase timings:/, 'without --timing or --verbose no phase section is printed');
        assert.match(quiet.stdout, /^Total time: \d+\.\d{2}s$/m, 'Total time is still printed');
    }

    // ── A failed npm install prints an actionable hint ────────────────────────────────────────────────────────────
    {
        const
            binDir = standIn('fail-bin', 'exit 7'),
            result = run(root, binDir, path.join(root, 'fail-calls.log'),
                '-w', 'failws', '-n', 'MyApp', '-t', 'neo-theme-dark', '-u', 'no', '-s', 'false', '--no-agent');

        assert.equal(result.status, 7, 'the npm exit status is preserved');
        assert.match(result.stderr, /npm install failed \(exit 7\)/);
        assert.match(result.stderr, /--skip-install/, 'the failure hint suggests --skip-install');
    }
} finally {
    fs.rmSync(root, {recursive: true, force: true})
}

console.log('timing and --skip-install contract: ok');
