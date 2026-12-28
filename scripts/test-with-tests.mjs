#!/usr/bin/env node
/**
 * @summary Contract checks for `--with-tests`: the opt-in Playwright smoke scaffold writes `playwright.config.mjs`
 * and `test/playwright/smoke.spec.mjs`, wires the `test` script behind the build-tools guard, and stays out of the
 * default workspace when the flag is omitted. The generator runs for real in a throwaway directory against a
 * stand-in npm and a stub engine, so no install and no browser are needed.
 */

import assert                    from 'node:assert/strict';
import {spawnSync}               from 'node:child_process';
import fs                        from 'node:fs';
import os                        from 'node:os';
import path                      from 'node:path';
import {fileURLToPath}           from 'node:url';
import {ADD_BUILD_TOOLS}         from '../tasks/createPackageJson.mjs';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-with-tests-')),
    bin       = path.join(root, 'bin'),
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    exists    = (...parts) => fs.existsSync(path.join(root, ...parts)),
    // What a real install leaves behind for the generator's theme build and server script
    stubEngine = workspace => {
        const engine = path.join(root, workspace, 'node_modules/neo.mjs');

        write(path.join(engine, 'buildScripts/build/themes.mjs'), [
            "import fs from 'node:fs';",
            "fs.mkdirSync('resources', {recursive: true});",
            "fs.writeFileSync('resources/theme-map.json', JSON.stringify({themes: {'neo-theme-neo-light': ['theme-neo', 'theme-neo-light']}}));",
            "fs.mkdirSync('resources/css/theme-neo', {recursive: true});",
            "fs.mkdirSync('resources/css/theme-neo-light', {recursive: true});"
        ].join('\n'));
        write(path.join(engine, 'src/DefaultConfig.mjs'), "export default {themes: ['neo-theme-neo-light']};\n");
        write(path.join(engine, 'buildScripts/util/fileServer.mjs'), 'export function run() {}\n')
    },
    scaffold = (workspace, ...options) => {
        stubEngine(workspace);

        return spawnSync(process.execPath, [
            generator, '-w', workspace, '-n', 'MyApp', '-t', 'neo-theme-neo-light', '-u', 'no', '-s', 'false', '--no-agent', ...options
        ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}})
    },
    scaffoldApp = (workspace, appName, ...options) => spawnSync(process.execPath, [
        generator, '-w', workspace, '-n', appName, '-t', 'neo-theme-neo-light', '-u', 'no', '-s', 'false', '--no-agent', ...options
    ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}}),
    readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf-8'));

write(path.join(bin, 'npm'), '#!/bin/sh\nexit 0\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);

try {
    // ── --with-tests writes the config, the smoke spec and the guarded test script ───────────────────────────────
    {
        const result = scaffold('with-tests', '--with-tests');

        assert.equal(result.status, 0, result.stderr);
        assert.ok(exists('with-tests', 'playwright.config.mjs'), 'playwright.config.mjs is written');
        assert.ok(exists('with-tests', 'test/playwright/smoke.spec.mjs'), 'test/playwright/smoke.spec.mjs is written');

        const
            config      = fs.readFileSync(path.join(root, 'with-tests/playwright.config.mjs'), 'utf-8'),
            spec        = fs.readFileSync(path.join(root, 'with-tests/test/playwright/smoke.spec.mjs'), 'utf-8'),
            {scripts}   = readJson('with-tests', 'package.json'),
            scriptNames = Object.keys(scripts);

        assert.equal(scripts.test, `${ADD_BUILD_TOOLS} && npx playwright test`, 'the test script installs the build tools first');
        assert.deepEqual(scriptNames, [...scriptNames].sort(), 'the scripts stay alphabetical');

        assert.match(config, /node \.\/buildScripts\/server\.mjs --no-open --port \$\{PORT\}/, 'the webServer starts the workspace server without opening a browser');
        assert.match(config, /http:\/\/127\.0\.0\.1:\$\{PORT\}/, 'on loopback with the resolved port');
        assert.match(config, /url\s*:\s*`\$\{baseURL\}\/apps\/myapp\/`/, 'and waits on the generated app URL');
        assert.match(config, /reuseExistingServer: false/, 'a foreign server on the port is never reused');
        assert.match(config, /devices\['Desktop Chrome'\]/, 'the project runs Chromium');

        assert.match(spec, /page\.on\('pageerror'/, 'the smoke spec records uncaught page errors');
        assert.match(spec, /message\.type\(\) === 'error'/, 'and console errors');
        assert.match(spec, /page\.locator\('\.neo-viewport'\)/, 'it waits for the root Neo viewport');
        assert.match(spec, /page\.goto\('\/apps\/myapp\/'\)/, 'and opens the generated app');

        for (const file of ['playwright.config.mjs', 'test/playwright/smoke.spec.mjs']) {
            const check = spawnSync(process.execPath, ['--check', path.join(root, 'with-tests', file)], {encoding: 'utf-8'});

            assert.equal(check.status, 0, `${file} parses: ${check.stderr}`)
        }

        assert.match(result.stdout, /npx playwright install chromium/, 'the run prints the Chromium install hint');
    }

    // ── Omitting --with-tests leaves the default workspace untouched ──────────────────────────────────────────────
    {
        const result = scaffold('without-tests');

        assert.equal(result.status, 0, result.stderr);
        assert.equal(exists('without-tests', 'playwright.config.mjs'), false, 'no playwright.config.mjs');
        assert.equal(exists('without-tests', 'test'), false, 'no test folder');
        assert.equal(readJson('without-tests', 'package.json').scripts.test, undefined, 'no test script');
        assert.doesNotMatch(result.stdout, /playwright/i, 'and no Playwright hint is printed');
    }

    // ── A repeated --with-tests run keeps an edited config and spec ───────────────────────────────────────────────
    {
        const
            configFile = path.join(root, 'with-tests/playwright.config.mjs'),
            specFile   = path.join(root, 'with-tests/test/playwright/smoke.spec.mjs');

        fs.appendFileSync(configFile, '// user edit\n');
        fs.appendFileSync(specFile, '// user edit\n');

        const result = scaffoldApp('with-tests', 'SecondApp', '--with-tests');

        assert.equal(result.status, 0, result.stderr);
        assert.match(fs.readFileSync(configFile, 'utf-8'), /\/\/ user edit/, 'an edited config stays');
        assert.match(fs.readFileSync(specFile, 'utf-8'), /\/\/ user edit/, 'an edited spec stays')
    }
} finally {
    fs.rmSync(root, {recursive: true, force: true})
}

console.log('neo-app --with-tests contract: ok');
