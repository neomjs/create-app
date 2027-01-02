#!/usr/bin/env node
/**
 * @summary Contract checks for `npx neo-app --upgrade [--dry-run]`: verifies single-source-of-truth package spec
 * upgrades across both `agent = false` and `agent = true` workspaces, dry-run byte-level immutability, preservation of
 * user scripts/dependencies/overrides/apps and local `src/MicroLoader.mjs` edits, upgrade of known legacy generated
 * loaders, idempotent repeat runs, `--skip-install` support, default `.` workspace resolution, and fail-fast exits.
 */

import assert                  from 'node:assert/strict';
import {spawnSync}             from 'node:child_process';
import fs                      from 'node:fs';
import os                      from 'node:os';
import path                    from 'node:path';
import {fileURLToPath}         from 'node:url';
import createPackageJson,
       {buildPackageJsonSpec,
        FIRST_RUN}             from '../tasks/createPackageJson.mjs';
import upgradeWorkspace,
       {classifyMicroLoader,
        hasAgentLayer}         from '../tasks/upgradeWorkspace.mjs';

const
    generator         = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    canonicalLoader   = fs.readFileSync(fileURLToPath(new URL('../resources/MicroLoader.mjs', import.meta.url)), 'utf-8'),
    legacyFetchLoader = [
        "fetch('./neo-config.json').then(r => r.json()).then(d => {",
        "    self.Neo = {config: {...d}};",
        "    import(d.mainPath);",
        "});"
    ].join('\n') + '\n',
    root              = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-upgrade-')),
    write             = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    readJson          = file => JSON.parse(fs.readFileSync(file, 'utf-8')),
    readLog           = logFile => fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf-8').split('\n').filter(Boolean) : [],
    makeNpmBin        = (name, exitCode = 0) => {
        const dir = path.join(root, name);

        write(path.join(dir, 'npm'), [
            '#!/bin/sh',
            'echo "npm $*" >> "$CALL_LOG"',
            `exit ${exitCode}`,
            ''
        ].join('\n'));
        fs.chmodSync(path.join(dir, 'npm'), 0o755);
        return dir
    },
    stubThemesScript  = (workspace, exitCode = 0) => {
        write(path.join(workspace, 'node_modules/neo.mjs/buildScripts/build/themes.mjs'), [
            "import fs from 'node:fs';",
            "if (process.env.CALL_LOG) {",
            "    fs.appendFileSync(process.env.CALL_LOG, `themes ${process.argv.slice(2).join(' ')}\\n`);",
            "}",
            `process.exit(${exitCode});`
        ].join('\n') + '\n');
    },
    runCli            = (cwd, binDir, logFile, ...args) => spawnSync(process.execPath, [generator, ...args], {
        cwd,
        encoding: 'utf-8',
        env     : {
            ...process.env,
            CALL_LOG: logFile,
            PATH    : binDir + path.delimiter + process.env.PATH
        }
    }),
    okBin             = makeNpmBin('bin-ok', 0),
    failNpmBin        = makeNpmBin('bin-fail', 7);

try {
    // ── Single source of truth: buildPackageJsonSpec matches createPackageJson.init on both agent settings ────────
    {
        for (const agent of [false, true]) {
            const
                ws   = path.join(root, `spec-check-${agent ? 'on' : 'off'}`),
                spec = buildPackageJsonSpec('MyApp', agent);

            fs.mkdirSync(ws, {recursive: true});
            createPackageJson.init('MyApp', ws, fs, os, path, agent);

            const written = readJson(path.join(ws, 'package.json'));

            assert.deepEqual(written, spec, `agent=${agent}: createPackageJson.init writes buildPackageJsonSpec verbatim`);
            assert.equal(hasAgentLayer(written), agent, `agent=${agent}: hasAgentLayer reflects workspace setting`);
            assert.equal(Object.keys(written.devDependencies).length, FIRST_RUN.size + (agent ? 1 : 0),
                `agent=${agent}: expected first-run devDependency count`);
            assert.equal(Object.keys(written.neo.buildTools).length, 15,
                `agent=${agent}: expected deferred buildTools count`);
            assert.ok(written.overrides['gray-matter']?.['js-yaml'],
                `agent=${agent}: includes nested gray-matter js-yaml override`);
        }
    }

    // ── MicroLoader classification distinguishes canonical, known legacy variants, and local edits ────────────────
    {
        assert.deepEqual(classifyMicroLoader(canonicalLoader, canonicalLoader), {status: 'up-to-date'});
        assert.deepEqual(classifyMicroLoader(canonicalLoader.replaceAll('\n', '\r\n'), canonicalLoader), {status: 'up-to-date'});

        const fetchCheck = classifyMicroLoader(legacyFetchLoader, canonicalLoader);
        assert.equal(fetchCheck.status, 'upgrade');
        assert.equal(fetchCheck.variant, 'legacy fetch loader');

        const legacyImportAssert = [
            "import('./neo-config.json', {assert: {type: 'json'}}).then(({default: d}) => {",
            "    globalThis.Neo = {config: {...d}};",
            "    import(d.mainPath)",
            "})"
        ].join('\n') + '\n';

        const importCheck = classifyMicroLoader(legacyImportAssert, canonicalLoader);
        assert.equal(importCheck.status, 'upgrade');
        assert.equal(importCheck.variant, 'legacy import loader');

        const localEdit = [
            "// Custom telemetry bootstrap",
            "fetch('./neo-config.json').then(r => r.json()).then(d => {",
            "    d.customTelemetry = true;",
            "    globalThis.Neo = {config: {...d}};",
            "    import(d.mainPath);",
            "});"
        ].join('\n') + '\n';

        assert.deepEqual(classifyMicroLoader(localEdit, canonicalLoader), {status: 'skipped-local-edits'});
        assert.deepEqual(classifyMicroLoader('console.log("custom loader");\n', canonicalLoader), {status: 'skipped-local-edits'});
    }

    // ── End-to-end upgrade for both agent = false and agent = true workspaces ─────────────────────────────────────
    for (const agent of [false, true]) {
        const
            label         = agent ? 'agent-on' : 'agent-off',
            ws            = path.join(root, `ws-${label}`),
            pkgPath       = path.join(ws, 'package.json'),
            loaderPath    = path.join(ws, 'src/MicroLoader.mjs'),
            customAppPath = path.join(ws, 'apps/myapp/Custom.mjs'),
            customAppCode = "export const customMarker = 'user-owned';\n",
            canonicalSpec = buildPackageJsonSpec('MyApp', agent),
            logFile       = path.join(root, `calls-${label}.log`);

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, agent);

        // Age managed keys and inject user customizations
        const aged = readJson(pkgPath);

        aged.dependencies['neo.mjs']                 = '^14.2.0';
        aged.dependencies['date-fns']                = '^4.1.0';
        aged.devDependencies.esbuild                 = '^0.27.0';
        aged.devDependencies.eslint                  = '^9.0.0';
        aged.neo.buildTools.webpack                  = '^5.100.0';
        aged.neo.buildTools['custom-tool']           = '^0.9.0';
        aged.neo.esmSourceRoots                      = ['examples/custom'];
        aged.overrides.dompurify                     = '^3.2.0';
        aged.overrides['gray-matter']['js-yaml']     = '^3.14.0';
        aged.overrides['gray-matter']['custom-nest'] = '^2.0.0';
        aged.overrides['custom-override']            = '^1.2.3';
        aged.scripts.deploy                          = 'echo deploy-custom';

        if (agent) {
            aged.devDependencies['neo-agent-skills'] = '^2.10.0';
        }

        const beforePkgText = JSON.stringify(aged, null, 4) + os.EOL;

        write(pkgPath, beforePkgText);
        write(loaderPath, legacyFetchLoader);
        write(customAppPath, customAppCode);
        stubThemesScript(ws, 0);

        // 1. --upgrade --dry-run prints exact before → after plan and mutates ZERO files or installs
        const dryRun = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);

        assert.equal(dryRun.status, 0, dryRun.stderr);
        assert.match(dryRun.stdout, new RegExp(`dependencies\\.neo\\.mjs: \\^14\\.2\\.0 → ${canonicalSpec.dependencies['neo.mjs'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        assert.match(dryRun.stdout, new RegExp(`devDependencies\\.esbuild: \\^0\\.27\\.0 → ${canonicalSpec.devDependencies.esbuild.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        assert.match(dryRun.stdout, new RegExp(`neo\\.buildTools\\.webpack: \\^5\\.100\\.0 → ${canonicalSpec.neo.buildTools.webpack.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        assert.match(dryRun.stdout, new RegExp(`overrides\\.dompurify: \\^3\\.2\\.0 → ${canonicalSpec.overrides.dompurify.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        assert.match(dryRun.stdout, new RegExp(`overrides\\.gray-matter\\.js-yaml: \\^3\\.14\\.0 → ${canonicalSpec.overrides['gray-matter']['js-yaml'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        assert.match(dryRun.stdout, /src\/MicroLoader\.mjs:\n\s+legacy fetch loader → canonical resources\/MicroLoader\.mjs/);
        assert.match(dryRun.stdout, /Dry run: no files were modified/);

        if (agent) {
            assert.match(dryRun.stdout, new RegExp(`devDependencies\\.neo-agent-skills: \\^2\\.10\\.0 → ${canonicalSpec.devDependencies['neo-agent-skills'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        } else {
            assert.doesNotMatch(dryRun.stdout, /neo-agent-skills/, 'agent=false dry-run must not propose neo-agent-skills');
        }

        assert.equal(fs.readFileSync(pkgPath, 'utf-8'), beforePkgText, `${label}: dry-run leaves package.json byte-identical`);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), legacyFetchLoader, `${label}: dry-run leaves src/MicroLoader.mjs byte-identical`);
        assert.equal(fs.readFileSync(customAppPath, 'utf-8'), customAppCode, `${label}: dry-run leaves apps/** byte-identical`);
        assert.deepEqual(readLog(logFile), [], `${label}: dry-run invokes neither npm nor themes.mjs`);

        // 2. Real --upgrade updates managed keys + legacy MicroLoader, preserves user customizations, runs npm i + themes
        const upgrade = runCli(root, okBin, logFile, '--upgrade', '-w', ws);

        assert.equal(upgrade.status, 0, upgrade.stderr);
        assert.match(upgrade.stdout, /Workspace upgrade complete\./);

        const
            afterPkgText = fs.readFileSync(pkgPath, 'utf-8'),
            afterPkg     = JSON.parse(afterPkgText);

        // 4-space indentation + trailing EOL preserved
        assert.equal(afterPkgText, JSON.stringify(afterPkg, null, 4) + os.EOL, `${label}: preserves 4-space indent + trailing EOL`);

        // Managed keys match canonical spec
        assert.equal(afterPkg.dependencies['neo.mjs'], canonicalSpec.dependencies['neo.mjs']);
        assert.equal(afterPkg.devDependencies.esbuild, canonicalSpec.devDependencies.esbuild);
        assert.equal(afterPkg.neo.buildTools.webpack, canonicalSpec.neo.buildTools.webpack);
        assert.equal(afterPkg.overrides.dompurify, canonicalSpec.overrides.dompurify);
        assert.equal(afterPkg.overrides['gray-matter']['js-yaml'], canonicalSpec.overrides['gray-matter']['js-yaml']);

        // Deferred buildTools were NOT pulled into devDependencies
        assert.equal(afterPkg.devDependencies.webpack, undefined, `${label}: deferred build tool stays out of devDependencies`);

        // Agent opt-out / opt-in strictly preserved
        if (agent) {
            assert.equal(afterPkg.devDependencies['neo-agent-skills'], canonicalSpec.devDependencies['neo-agent-skills']);
            assert.equal(afterPkg.scripts.prepare, canonicalSpec.scripts.prepare);
            assert.equal(Object.keys(afterPkg.devDependencies).length, FIRST_RUN.size + 2, '13 first-run + neo-agent-skills + custom eslint');
        } else {
            assert.equal(afterPkg.devDependencies['neo-agent-skills'], undefined, 'agent=false stays free of neo-agent-skills');
            assert.equal(afterPkg.scripts.prepare, undefined, 'agent=false stays free of prepare script');
            assert.equal(Object.keys(afterPkg.devDependencies).length, FIRST_RUN.size + 1, '13 first-run + custom eslint');
        }

        // User customizations preserved intact
        assert.equal(afterPkg.scripts.deploy, 'echo deploy-custom');
        assert.equal(afterPkg.dependencies['date-fns'], '^4.1.0');
        assert.equal(afterPkg.devDependencies.eslint, '^9.0.0');
        assert.equal(afterPkg.neo.buildTools['custom-tool'], '^0.9.0');
        assert.deepEqual(afterPkg.neo.esmSourceRoots, ['examples/custom']);
        assert.equal(afterPkg.overrides['custom-override'], '^1.2.3');
        assert.equal(afterPkg.overrides['gray-matter']['custom-nest'], '^2.0.0');
        assert.equal(fs.readFileSync(customAppPath, 'utf-8'), customAppCode, `${label}: apps/** untouched`);

        // Legacy MicroLoader upgraded byte-for-byte to canonical
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), canonicalLoader, `${label}: legacy MicroLoader upgraded to canonical`);

        // npm install and dev theme build were invoked in order
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n'], `${label}: runs npm i then themes -e dev -n`);

        // 3. Idempotent second run: reports already up to date, exits 0, writes nothing, runs no install/theme build
        const second = runCli(root, okBin, logFile, '--upgrade', '-w', ws);

        assert.equal(second.status, 0, second.stderr);
        assert.match(second.stdout, /already up to date — no changes needed/);
        assert.equal(fs.readFileSync(pkgPath, 'utf-8'), afterPkgText, `${label}: second run leaves package.json byte-identical`);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), canonicalLoader, `${label}: second run leaves src/MicroLoader.mjs byte-identical`);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n'], `${label}: second run calls no npm or themes.mjs`);
    }

    // ── Locally edited src/MicroLoader.mjs is preserved with an explicit skip notice ──────────────────────────────
    {
        const
            ws         = path.join(root, 'ws-local-loader'),
            pkgPath    = path.join(ws, 'package.json'),
            loaderPath = path.join(ws, 'src/MicroLoader.mjs'),
            logFile    = path.join(root, 'calls-local-loader.log'),
            edited     = "// local custom loader\nfetch('./neo-config.json').then(r => r.json()).then(d => { d.env = 'custom'; globalThis.Neo = {config: d}; import(d.mainPath); });\n";

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, false);
        const pkg = readJson(pkgPath);
        pkg.dependencies['neo.mjs'] = '^14.1.0';
        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);
        write(loaderPath, edited);
        stubThemesScript(ws, 0);

        const dry = runCli(root, okBin, logFile, '--upgrade', '--dry-run', '-w', ws);
        assert.equal(dry.status, 0, dry.stderr);
        assert.match(dry.stdout, /src\/MicroLoader\.mjs:\n\s+skipped \(local edits preserved\)/);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), edited);

        const applied = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(applied.status, 0, applied.stderr);
        assert.match(applied.stdout, /skipped \(local edits preserved\)/);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), edited, 'local MicroLoader edit stays byte-identical after --upgrade');
        assert.equal(readJson(pkgPath).dependencies['neo.mjs'], buildPackageJsonSpec('MyApp', false).dependencies['neo.mjs']);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n']);

        // Second run: package.json up to date + local MicroLoader preserved → exits 0 with no install
        const repeat = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(repeat.status, 0, repeat.stderr);
        assert.match(repeat.stdout, /skipped \(local edits preserved\)/);
        assert.match(repeat.stdout, /already up to date — no changes needed/);
        assert.equal(fs.readFileSync(loaderPath, 'utf-8'), edited);
        assert.deepEqual(readLog(logFile), ['npm i', 'themes -e dev -n'], 'local-edit-only workspace triggers no npm install');
    }

    // ── Built workspace (build tools in devDependencies), missing FIRST_RUN entry, and non-downgrading skills ─────
    {
        const
            ws            = path.join(root, 'ws-built'),
            pkgPath       = path.join(ws, 'package.json'),
            logFile       = path.join(root, 'calls-built.log'),
            canonicalSpec = buildPackageJsonSpec('MyApp', true);

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, true);

        const pkg = readJson(pkgPath);
        // Simulate a workspace that previously ran build-all (so webpack/terser live in devDependencies too)
        pkg.devDependencies.webpack              = '^5.99.0';
        pkg.devDependencies.terser               = '^5.40.0';
        pkg.neo.buildTools.webpack               = '^5.99.0';
        pkg.neo.buildTools.terser                = '^5.40.0';
        // Simulate a newly added FIRST_RUN dependency missing from an older workspace
        delete pkg.devDependencies.acorn;
        // Simulate an intentional open skills specifier that must not be downgraded or churned
        pkg.devDependencies['neo-agent-skills']  = '>=2.33.1';

        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);
        stubThemesScript(ws, 0);

        const res = runCli(root, okBin, logFile, '--upgrade', '-w', ws);
        assert.equal(res.status, 0, res.stderr);
        assert.match(res.stdout, /devDependencies\.acorn: \(missing\) →/);
        assert.match(res.stdout, /devDependencies\.webpack: \^5\.99\.0 →/);
        assert.match(res.stdout, /neo\.buildTools\.webpack: \^5\.99\.0 →/);
        assert.doesNotMatch(res.stdout, /neo-agent-skills/, 'open >= range on neo-agent-skills is not churned');

        const updated = readJson(pkgPath);
        assert.equal(updated.devDependencies.acorn, canonicalSpec.devDependencies.acorn, 'missing FIRST_RUN dep added');
        assert.equal(updated.devDependencies.webpack, canonicalSpec.neo.buildTools.webpack, 'present build tool in devDependencies updated');
        assert.equal(updated.devDependencies.terser, canonicalSpec.neo.buildTools.terser, 'present build tool in devDependencies updated');
        assert.equal(updated.devDependencies.mermaid, undefined, 'absent build tool not pulled into devDependencies');
        assert.equal(updated.neo.buildTools.webpack, canonicalSpec.neo.buildTools.webpack);
        assert.equal(updated.devDependencies['neo-agent-skills'], '>=2.33.1', 'custom open skills range preserved');
    }

    // ── Default workspace (omitted -w targets cwd) and --upgrade --skip-install ───────────────────────────────────
    {
        const
            ws      = path.join(root, 'ws-default-cwd'),
            pkgPath = path.join(ws, 'package.json'),
            logFile = path.join(root, 'calls-default-cwd.log');

        fs.mkdirSync(ws, {recursive: true});
        createPackageJson.init('MyApp', ws, fs, os, path, false);
        const pkg = readJson(pkgPath);
        pkg.dependencies['neo.mjs'] = '^14.0.0';
        write(pkgPath, JSON.stringify(pkg, null, 4) + os.EOL);

        // Run from inside workspace without -w
        const dry = runCli(ws, okBin, logFile, '--upgrade', '--dry-run');
        assert.equal(dry.status, 0, dry.stderr);
        assert.match(dry.stdout, /dependencies\.neo\.mjs: \^14\.0\.0 →/);
        assert.equal(readJson(pkgPath).dependencies['neo.mjs'], '^14.0.0');

        const skip = runCli(ws, okBin, logFile, '--upgrade', '--skip-install');
        assert.equal(skip.status, 0, skip.stderr);
        assert.equal(readJson(pkgPath).dependencies['neo.mjs'], buildPackageJsonSpec('MyApp', false).dependencies['neo.mjs']);
        assert.match(skip.stdout, /Skipped npm install and the dev theme build/);
        assert.deepEqual(readLog(logFile), [], '--upgrade --skip-install runs neither npm nor themes.mjs');
    }

    // ── Fail-fast validation and install/theme error propagation ──────────────────────────────────────────────────
    {
        const logFile = path.join(root, 'calls-errors.log');

        // Missing package.json
        const emptyDir = path.join(root, 'ws-empty');
        fs.mkdirSync(emptyDir, {recursive: true});
        const missing = runCli(root, okBin, logFile, '--upgrade', '-w', emptyDir);
        assert.equal(missing.status, 1);
        assert.match(missing.stderr, /has no package\.json/);

        // Malformed package.json
        const badJsonDir = path.join(root, 'ws-bad-json');
        write(path.join(badJsonDir, 'package.json'), '{ not valid json');
        const malformed = runCli(root, okBin, logFile, '--upgrade', '-w', badJsonDir);
        assert.equal(malformed.status, 1);
        assert.match(malformed.stderr, /not valid JSON/);

        // Non-Neo package.json (no neo.mjs dependency)
        const nonNeoDir = path.join(root, 'ws-non-neo');
        write(path.join(nonNeoDir, 'package.json'), JSON.stringify({name: 'other', dependencies: {react: '^19.0.0'}}, null, 4) + '\n');
        const nonNeo = runCli(root, okBin, logFile, '--upgrade', '-w', nonNeoDir);
        assert.equal(nonNeo.status, 1);
        assert.match(nonNeo.stderr, /does not appear to be a Neo\.mjs workspace/);

        // Flag combination guards
        const dryOnly = runCli(root, okBin, logFile, '--dry-run');
        assert.equal(dryOnly.status, 1);
        assert.match(dryOnly.stderr, /--dry-run requires --upgrade/);

        const conflictAgent = runCli(root, okBin, logFile, '--upgrade', '--agent-only');
        assert.equal(conflictAgent.status, 1);
        assert.match(conflictAgent.stderr, /--upgrade cannot be combined with --agent-only/);

        const conflictTemplate = runCli(root, okBin, logFile, '--upgrade', '--template', 'portfolio');
        assert.equal(conflictTemplate.status, 1);
        assert.match(conflictTemplate.stderr, /--upgrade updates an existing one/);

        // Failing npm install aborts with exit code and hint, without running themes.mjs
        const npmFailWs = path.join(root, 'ws-npm-fail');
        fs.mkdirSync(npmFailWs, {recursive: true});
        createPackageJson.init('MyApp', npmFailWs, fs, os, path, false);
        const npmFailPkg = readJson(path.join(npmFailWs, 'package.json'));
        npmFailPkg.dependencies['neo.mjs'] = '^14.1.0';
        write(path.join(npmFailWs, 'package.json'), JSON.stringify(npmFailPkg, null, 4) + os.EOL);
        stubThemesScript(npmFailWs, 0);

        const npmFailLog = path.join(root, 'calls-npm-fail.log');
        const npmFail    = runCli(root, failNpmBin, npmFailLog, '--upgrade', '-w', npmFailWs);
        assert.equal(npmFail.status, 7);
        assert.match(npmFail.stderr, /npm install failed \(exit 7\)/);
        assert.match(npmFail.stderr, /--upgrade --skip-install/);
        assert.doesNotMatch(npmFail.stdout, /Workspace upgrade complete/);
        assert.deepEqual(readLog(npmFailLog), ['npm i'], 'failing npm install does not run themes.mjs');

        // Failing themes.mjs aborts with exit code
        const themeFailWs = path.join(root, 'ws-theme-fail');
        fs.mkdirSync(themeFailWs, {recursive: true});
        createPackageJson.init('MyApp', themeFailWs, fs, os, path, false);
        const themeFailPkg = readJson(path.join(themeFailWs, 'package.json'));
        themeFailPkg.dependencies['neo.mjs'] = '^14.1.0';
        write(path.join(themeFailWs, 'package.json'), JSON.stringify(themeFailPkg, null, 4) + os.EOL);
        stubThemesScript(themeFailWs, 3);

        const themeFailLog = path.join(root, 'calls-theme-fail.log');
        const themeFail    = runCli(root, okBin, themeFailLog, '--upgrade', '-w', themeFailWs);
        assert.equal(themeFail.status, 3);
        assert.match(themeFail.stderr, /theme build failed \(exit 3\)/);
        assert.doesNotMatch(themeFail.stdout, /Workspace upgrade complete/);
    }

    // ── Direct planUpgrade API returns deterministic empty plan on missing optional MicroLoader ──────────────────
    {
        const
            ws  = path.join(root, 'ws-no-loader'),
            pkg = buildPackageJsonSpec('MyApp', false);

        write(path.join(ws, 'package.json'), JSON.stringify(pkg, null, 4) + os.EOL);
        const plan = upgradeWorkspace.planUpgrade(ws, fs, os, path, fileURLToPath(new URL('../tasks', import.meta.url)));

        assert.equal(plan.hasChanges, false);
        assert.equal(plan.microLoader.status, 'absent');
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true});
}

console.log('upgrade-workspace: contract arms green.');
