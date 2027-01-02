#!/usr/bin/env node

import chalk                                   from 'chalk';
import {spawnSync}                             from 'child_process';
import {Command, InvalidArgumentError, Option} from 'commander/esm.mjs';
import createAgentLayer, {resolveUseMemory}    from './createAgentLayer.mjs';
import createApp                               from './createApp.mjs';
import createDeployConfig                      from './createDeployConfig.mjs';
import createDocsEntry                         from './createDocsEntry.mjs';
import createGitignore                         from './createGitignore.mjs';
import createIndexHtml                         from './createIndexHtml.mjs';
import createMyAppsJson                        from './createMyAppsJson.mjs';
import createNeoConfigJson                     from './createNeoConfigJson.mjs';
import createPackageJson                       from './createPackageJson.mjs';
import createCssResources                      from './createCssResources.mjs';
import createServerScript                      from './createServerScript.mjs';
import createSrcFolder                         from './createSrcFolder.mjs';
import createServiceWorker                     from './createServiceWorker.mjs';
import createTestScaffold                      from './createTestScaffold.mjs';
import createViewport                          from './createViewport.mjs';
import createViewportController                from './createViewportController.mjs';
import upgradeWorkspace                        from './upgradeWorkspace.mjs';
import {applyTemplateDefaults,
        getTemplate,
        listTemplates}                         from './templates/registry.mjs';
import envinfo                                 from 'envinfo';
import fs                                      from 'fs-extra';
import os                                      from 'os';
import path                                    from 'path';
import {fileURLToPath, pathToFileURL}          from 'url';

const
    __dirname     = fileURLToPath(path.dirname(import.meta.url)),
    cwd           = process.cwd(),
    requireJson   = path => JSON.parse(fs.readFileSync((path))),
    packageJson   = requireJson(path.join(__dirname, '../package.json')),
    program       = new Command(),
    startDate     = new Date(),
    sanitizeInput = value => {
        if (typeof value === 'string') {
            return value.replace(/^["']|["']$/g, '').trim();
        }
        return value;
    },
    collectAddons = (value, previous) => {
        const names = value.split(',').map(name => sanitizeInput(name)).filter(Boolean);
        return [...(previous ?? []), ...names];
    },
    assertStepOk  = (result, stepLabel, workspace) => {
        if (result.error || result.status !== 0) {
            const detail = result.error
                ? result.error.message
                : result.signal
                    ? `signal ${result.signal}`
                    : `exit ${result.status}`;
            console.error(chalk.red(`neo-app: ${stepLabel} failed (${detail}) in ${workspace}`));
            if (stepLabel === 'npm install' && !programOpts.agentOnly) {
                console.error(chalk.yellow(programOpts.upgrade
                    ? 'Hint: check your network or proxy settings, or re-run with --upgrade --skip-install to update files without installing.'
                    : 'Hint: check your network or proxy settings, or re-run with --skip-install to scaffold without installing.'));
            }
            process.exit(result.status || 1);
        }
    },
    phaseTimings  = new Map(),
    startPhase    = phase => phaseTimings.set(phase, {start: Date.now(), end: null}),
    endPhase      = phase => {
        const timing = phaseTimings.get(phase);

        if (timing) {
            timing.end = Date.now();
        }
    },
    phaseDuration = phase => {
        const timing = phaseTimings.get(phase);

        return timing?.end != null ? timing.end - timing.start : 0;
    },
    // Only the prefix every theme class carries: which classes exist is the installed engine's to say, once its
    // theme build has mapped them. Accepts `all`, `none`, one `neo-theme-*` class, or a comma-separated list.
    parseTheme = value => {
        const theme = sanitizeInput(value);

        if (/^(all|none)$/.test(theme)) {
            return theme;
        }

        const list = theme.split(',').map(item => item.trim()).filter(Boolean);

        if (!list.length || list.some(item => !/^neo-theme-\S+$/.test(item))) {
            throw new InvalidArgumentError('Use a theme class like neo-theme-neo-light, all or none.');
        }

        return [...new Set(list)].join(',');
    };

program
    .name(packageJson.name)
    .version(packageJson.version)
    .option('-i, --info',                                   'print environment debug info')
    .option('-n, --app-name <name>',                        'name of your app in PascalCase', sanitizeInput)
    .option('-m, --mainThreadAddons <names...>',             '"AmCharts", "AnalyticsByGoogle", "DragDrop", "HighlightJS", "LocalStorage", "MapboxGL", "Markdown", "Navigator", "ServiceWorker", "Stylesheet"', collectAddons)
    .option('-s, --start <name>',                           'start a web-server right after the build.', sanitizeInput, 'true')
    .addOption(new Option('-t, --themes <name>',            'theme class for your neo app, all or none').argParser(parseTheme))
    .addOption(new Option('-u, --useSharedWorkers <name>',  'use SharedWorkers').choices(['yes', 'no']).argParser(sanitizeInput))
    .addOption(new Option('-v, --useServiceWorker <value>', 'use ServiceWorker').choices(['yes', 'no']).argParser(sanitizeInput))
    .option('-w, --workspace <name>',                       'name of the project root folder', sanitizeInput)
    .addOption(new Option('--template <starter>', 'generate a starter instead of the default app').choices(listTemplates().map(template => template.name)))
    .option('--list-templates',                            'list the registered starter templates and exit')
    .option('--json',                                       'print --list-templates output as JSON')
    .option('--docs',                                       'add the API docs of the engine and your own classes; their data comes from `npm run generate-docs-json`')
    .option('--with-tests',                                 'add a Playwright smoke test scaffold (playwright.config.mjs, test/playwright/smoke.spec.mjs, npm test)')
    .addOption(new Option('--deploy <target>',              'add production deploy config (github-pages, cloudflare-pages, docker-nginx) for a new or existing (-w) workspace').choices(createDeployConfig.targets))
    .option('--no-agent',                                   'skip the coding-agent layer (AGENTS.md, CLAUDE.md, the app skills, the Neural Link in development)')
    .option('--agent-only',                                 'add the coding-agent layer to the existing workspace named by -w, then exit')
    .option('--sync',                                       'refresh neo-agent-skills, skill links, and missing MCP configs in an existing workspace (requires --agent-only)')
    .option('--force-agents-md',                            'overwrite existing AGENTS.md during --agent-only --sync (with warning)')
    .option('--upgrade',                                    'upgrade an existing workspace named by -w to the current engine, toolchain, scripts, overrides, and MicroLoader, then exit')
    .option('--dry-run',                                    'preview pending --upgrade changes without writing files or running npm install (requires --upgrade)')
    .option('--skip-install',                               'write the workspace files without running npm install, AGENTS.md generation or the theme build')
    .option('--timing',                                     'print per-phase elapsed durations at completion')
    .option('--verbose',                                    'print per-phase elapsed durations at completion')
    .addOption(new Option('--memory [value]',              'configure standalone neo-memory-core MCP server ("yes", "no")').choices(['yes', 'no']).default('no').preset('yes').argParser(value => {
        const clean = sanitizeInput(value);
        if (!['yes', 'no'].includes(clean)) {
            throw new InvalidArgumentError('Allowed choices are yes, no.');
        }
        return clean;
    }))
    .allowUnknownOption()
    .on('--help', () => {
        console.log('\nIn case you have any issues, please create a ticket here:');
        console.log(chalk.cyan(packageJson.bugs.url));
    })
    .parse(process.argv);

const
    programOpts = program.opts(),
    useMemory   = resolveUseMemory(programOpts.memory);

if (programOpts.listTemplates) {
    const templates = listTemplates();

    if (programOpts.json) {
        console.log(JSON.stringify(templates.map(({name, summary, defaults}) => ({name, summary, defaults})), null, 2));
    } else {
        for (const {name, summary, defaults} of templates) {
            const flags = Object.entries(defaults).map(([key, value]) => {
                const option = program.options.find(option => option.attributeName() === key);
                return `${option?.long ?? `--${key}`} ${value}`;
            }).join(' ');
            console.log(`${name}: ${summary}\n  defaults: ${flags}`);
        }
    }

    process.exit(0);
}

if (!programOpts.info) {
    if (programOpts.skipInstall && programOpts.docs) {
        program.error('--skip-install cannot be combined with --docs; --docs needs the installed engine.');
    }
    if (programOpts.sync && !programOpts.agentOnly) {
        program.error('--sync requires --agent-only.');
    }
    if (programOpts.forceAgentsMd && (!programOpts.agentOnly || !programOpts.sync)) {
        program.error('--force-agents-md requires --agent-only --sync.');
    }
    if (programOpts.agentOnly && programOpts.skipInstall) {
        program.error('--agent-only installs the coding-agent layer; --skip-install cannot be combined with it.');
    }
    if (programOpts.dryRun && !programOpts.upgrade) {
        program.error('--dry-run requires --upgrade.');
    }
    if (programOpts.upgrade && programOpts.agentOnly) {
        program.error('--upgrade cannot be combined with --agent-only.');
    }
    if (programOpts.agentOnly && programOpts.deploy) {
        program.error('--agent-only updates the coding-agent layer; --deploy cannot be combined with it.');
    }
}

// `--deploy <target>` against an existing workspace adds only its deploy files and exits, unless the run also
// asks to scaffold an app into it.
if (programOpts.deploy && !programOpts.info && !programOpts.agentOnly && !programOpts.appName) {
    const deployWorkspace = path.resolve(cwd, programOpts.workspace ?? '.');

    if (fs.existsSync(path.join(deployWorkspace, 'package.json'))) {
        const {written, skipped} = createDeployConfig.init(deployWorkspace, programOpts.deploy, fs, os, path);

        if (written.length) {
            console.log(`Added ${programOpts.deploy} deploy config: ${written.join(', ')}`);
        }
        if (skipped.length) {
            console.log(`Kept existing deploy config: ${skipped.join(', ')}`);
        }
        process.exit(0);
    }
}

const selectedTemplate = programOpts.template ? getTemplate(programOpts.template) : null;

if (selectedTemplate && !programOpts.info) {
    if (programOpts.agentOnly) program.error('--template creates a new workspace; --agent-only updates an existing one.');
    if (programOpts.upgrade)   program.error('--template creates a new workspace; --upgrade updates an existing one.');
    applyTemplateDefaults(selectedTemplate, programOpts);

    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(programOpts.appName)) {
        program.error('Choose an app name containing letters and digits, starting with a letter (for example MyPortfolio).');
    }

    if (fs.existsSync(programOpts.workspace) && (!fs.statSync(programOpts.workspace).isDirectory() ||
        fs.readdirSync(programOpts.workspace).some(name => !['.git', 'node_modules'].includes(name)))) {
        program.error(`Choose an empty workspace folder for the ${selectedTemplate.name} starter.`);
    }
}

if (programOpts.info) {
    console.log(chalk.bold('\nEnvironment Info:'));
    console.log(`\n  current version of ${packageJson.name}: ${packageJson.version}`);
    console.log(`  running from ${__dirname}`);

    envinfo
        .run({
            System           : ['OS', 'CPU'],
            Binaries         : ['Node', 'npm', 'Yarn'],
            Browsers         : ['Chrome', 'Edge', 'Firefox', 'Safari'],
            npmPackages      : ['neo.mjs'],
            npmGlobalPackages: ['neo-app']
        }, {
            duplicates  : true,
            showNotFound: true
        })
        .then(console.log);
} else if (programOpts.upgrade) {
    const
        npmCmd            = os.platform() === 'win32' ? 'npm.cmd' : 'npm',
        workspace         = path.resolve(cwd, programOpts.workspace ?? '.'),
        relativeWorkspace = path.relative(cwd, workspace),
        displayWorkspace  = relativeWorkspace && !relativeWorkspace.startsWith('..') ? relativeWorkspace : workspace;

    let plan;

    try {
        plan = upgradeWorkspace.planUpgrade(workspace, fs, os, path, __dirname);
    } catch (error) {
        console.error(chalk.red(error.message));
        process.exit(1);
    }

    console.log(upgradeWorkspace.formatPlan(plan, {
        dryRun   : Boolean(programOpts.dryRun),
        workspace: displayWorkspace
    }));

    if (!plan.hasChanges || programOpts.dryRun) {
        process.exit(0);
    }

    upgradeWorkspace.applyPlan(plan, fs);

    if (programOpts.skipInstall) {
        console.log(`\nUpdated workspace files. Skipped npm install and the dev theme build. Finish the upgrade with:\n  cd ${displayWorkspace} && npm install && npm run build-themes`);
        process.exit(0);
    }

    assertStepOk(
        spawnSync(npmCmd, ['i'], {encoding: 'utf-8', env: process.env, cwd: workspace, shell: true, stdio: 'inherit'}),
        'npm install',
        workspace
    );

    assertStepOk(
        spawnSync(process.execPath, ['./node_modules/neo.mjs/buildScripts/build/themes.mjs', '-e', 'dev', '-n'], {
            cwd  : workspace,
            env  : process.env,
            stdio: 'inherit'
        }),
        'theme build',
        workspace
    );

    console.log(chalk.green('\nWorkspace upgrade complete.'));
} else if (programOpts.agentOnly) {
    // An existing workspace gets the layer and nothing else: no app, no build, no server.
    const
        npmCmd    = os.platform() === 'win32' ? 'npm.cmd' : 'npm',
        npxCmd    = os.platform() === 'win32' ? 'npx.cmd' : 'npx',
        workspace = path.resolve(cwd, programOpts.workspace ?? '.');

    if (!fs.existsSync(path.join(workspace, 'package.json'))) {
        console.error(chalk.red(`neo-app --agent-only: ${workspace} has no package.json; name an existing workspace with -w.`));
        process.exit(1);
    }

    const
        {forceAgentsMd: force, sync}       = programOpts,
        options                            = {appName: programOpts.appName, useMemory},
        {changed, preserved, skipped = []} = sync
            ? createAgentLayer.syncWorkspace(workspace, fs, os, path, options)
            : {changed: createAgentLayer.addToWorkspace(workspace, fs, os, path, options), preserved: []};

    // Always install so an already-bumped range upgrades node_modules and prepare re-materializes skill links.
    assertStepOk(
        spawnSync(npmCmd, ['i'], {encoding: 'utf-8', env: process.env, cwd: workspace, shell: true, stdio: 'inherit'}),
        'npm install',
        workspace
    );

    (createAgentLayer.generateAgentsMd(workspace, fs, path, spawnSync, npxCmd, {force: Boolean(force), useMemory}) ? changed : preserved).push('AGENTS.md');

    if (sync) {
        const
            keptNote    = preserved.length ? ` (preserved: ${preserved.join(', ')})` : '',
            skippedNote = skipped.length ? ` (skipped — could not parse: ${skipped.join(', ')})` : '';

        if (changed.length) {
            console.log(`Synced the coding-agent layer: ${changed.join(', ')}${keptNote}${skippedNote}`);
        } else if (skipped.length) {
            console.log(`Agent layer sync made 0 changes; skipped unparseable config(s): ${skipped.join(', ')}.${preserved.length ? ` Preserved: ${preserved.join(', ')}` : ''}`);
        } else {
            console.log(`Agent layer is already up to date (0 changes).${preserved.length ? ` Preserved: ${preserved.join(', ')}` : ''}`);
        }
    } else {
        console.log(changed.length ? `Added the coding-agent layer: ${changed.join(', ')}` : 'The workspace already has the coding-agent layer.');
    }
} else {
    console.log(chalk.bold('Welcome to the Neo.mjs App Generator!'));
    console.log(`current version of ${packageJson.name}: ${packageJson.version}`);

    // npm binary based on OS
    const npmCmd = os.platform() === 'win32' ? 'npm.cmd' : 'npm',
          npxCmd = os.platform() === 'win32' ? 'npx.cmd' : 'npx';

    const questions = [];

    if (!programOpts.workspace) {
        questions.push({
            type   : 'input',
            name   : 'workspace',
            message: 'Please choose a name for your Neo.mjs Workspace:',
            default: 'workspace'
        });
    }

    if (!programOpts.appName) {
        questions.push({
            type   : 'input',
            name   : 'appName',
            message: 'Please choose a name for your Neo.mjs App:',
            default: 'MyApp'
        });
    }

    if (!programOpts.useSharedWorkers) {
        questions.push({
            type   : 'list',
            name   : 'useSharedWorkers',
            message: 'Do you want to use SharedWorkers? Only pick yes for multiple main threads (Browser Windows):',
            choices: ['yes', 'no'],
            default: 'no'
        });
    }

    // The theme choices come from the installed engine, but an unattended run needs the flag before writing.
    const missing = questions.map(question => question.name);

    if (!programOpts.themes && !programOpts.skipInstall) {
        missing.push('themes');
    }

    if (missing.length && !process.stdin.isTTY) {
        const flags = program.options.filter(option => missing.includes(option.attributeName())).map(option => option.flags);

        program.error(`neo-app: non-interactive input requires ${flags.join(', ')}.\n` +
            'Example: npx neo-app -w workspace -n MyApp -t all -u no -s false');
    }

    const handleError = e => {
        console.error('ERROR! An error was encountered while executing');
        console.error(e);
        console.log('Exiting with error.');
        process.exit(1);
    };

    const handleExit = () => {
        logBuildTime();
        console.log('Exiting without error.');
        process.exit();
    };

    const logBuildTime = () => {
        const processTime = ((Date.now() - startDate.getTime()) / 1000).toFixed(2);
        console.log(`Total time: ${processTime}s`);

        if (programOpts.timing || programOpts.verbose) {
            console.log('Phase timings:');
            for (const phase of ['scaffold', 'npm install', 'agent layer', 'theme build']) {
                console.log(`  ${phase}: ${(phaseDuration(phase) / 1000).toFixed(2)}s`);
            }
            console.log(`  total: ${processTime}s`);
        }
    };

    process.on('SIGINT', handleExit);
    process.on('uncaughtException', handleError);

    const inquirer = missing.length ? (await import('inquirer')).default : null,
          initial  = questions.length ? inquirer.prompt(questions) : Promise.resolve({});

    initial.then(answers => {
        let appName          = programOpts.appName          || answers['appName'],
            mainThreadAddons = [...['DragDrop', 'Navigator', 'Stylesheet'], ...(programOpts.mainThreadAddons ?? [])]
                .filter((name, index, list) => list.indexOf(name) === index),
            useSharedWorkers = programOpts.useSharedWorkers || answers.useSharedWorkers,
            useServiceWorker = programOpts.useServiceWorker || 'no',
            workspace        = path.resolve(cwd, programOpts.workspace || answers['workspace']),
            appPath          = path.join(workspace, '/apps/', appName.toLowerCase(), '/');

        const existingAppConfig = path.join(appPath, 'neo-config.json');

        if (fs.existsSync(existingAppConfig)) {
            const displayAppPath = path.relative(cwd, appPath) || appPath;
            console.error(chalk.red(
                `neo-app: ${displayAppPath} already exists. Choose another app name (-n <name>) to add a new app without overwriting it.`
            ));
            process.exit(1);
        }

        const packageJsonPath   = path.join(workspace, 'package.json'),
              existingWorkspace = fs.existsSync(packageJsonPath),
              existingPkg       = existingWorkspace ? requireJson(packageJsonPath) : null,
              workspaceHasAgent = Boolean(
                  existingPkg?.devDependencies?.['neo-agent-skills'] ||
                  existingPkg?.dependencies?.['neo-agent-skills']
              ),
              useAgent          = existingWorkspace ? (programOpts.agent && workspaceHasAgent) : programOpts.agent;

        fs.mkdirp(appPath, async err => {
            if (err) {
                throw err;
            }

            startPhase('scaffold');

            createApp.init(appName, appPath, fs, os, path);
            if (!existingWorkspace || !fs.existsSync(path.join(workspace, '.gitignore'))) {
                createGitignore.init(workspace, fs, os, path);
            }
            if (selectedTemplate) {
                selectedTemplate.generate(appName, workspace, appPath);
            } else {
                createIndexHtml.init(appName, appPath, fs, os, path);
                createViewport.init(appName, appPath, fs, os, path);
                createViewportController.init(appName, appPath, fs, os, path);
            }
            createMyAppsJson.init(appName, workspace, fs, os, path);
            if (!existingWorkspace) {
                createPackageJson.init(appName, workspace, fs, os, path, programOpts.agent);
            }
            createCssResources.init(appName, workspace, fs, os, path);
            if (!existingWorkspace || !fs.existsSync(path.join(workspace, 'buildScripts/server.mjs'))) {
                createServerScript.init(appName, workspace, fs, os, path);
            }
            if (!existingWorkspace || !fs.existsSync(path.join(workspace, 'ServiceWorker.mjs'))) {
                createServiceWorker.init(appName, workspace, fs, os, path);
            }
            createSrcFolder.init(workspace, fs, os, path, __dirname);

            if (programOpts.withTests) {
                createTestScaffold.init(appName, workspace, fs, os, path);
            }

            const deployResult = programOpts.deploy
                ? createDeployConfig.init(workspace, programOpts.deploy, fs, os, path)
                : null;

            if (deployResult?.written.length) {
                console.log(`Deploy config (${programOpts.deploy}): ${deployResult.written.join(', ')}`);
            }
            if (deployResult?.skipped.length) {
                console.log(`Kept existing deploy config: ${deployResult.skipped.join(', ')}`);
            }

            if (useAgent) {
                createAgentLayer.writeClaudeMd(workspace, fs, path);
                createAgentLayer.writeGeminiMd(workspace, fs, path);
                createAgentLayer.writeMcpConfigs(workspace, fs, path, {appName, useMemory});
            }

            for (const script of ['addBuildTools.mjs', 'copyExamples.mjs']) {
                const target = path.join(workspace, 'buildScripts', script);
                if (!existingWorkspace || !fs.existsSync(target)) {
                    fs.copySync(
                        path.join(__dirname, '../resources', script),
                        target
                    );
                }
            }

            const cpOpts = { encoding: 'utf-8', env: process.env, cwd: workspace, shell: true, stdio: 'inherit' };

            endPhase('scaffold');

            if (!programOpts.skipInstall) {
                // npm install — its `prepare` links the app skills when the agent layer is on
                startPhase('npm install');
                assertStepOk(spawnSync(npmCmd, ['i'], cpOpts), 'npm install', workspace);
                endPhase('npm install');

                startPhase('agent layer');
                useAgent && createAgentLayer.generateAgentsMd(workspace, fs, path, spawnSync, npxCmd, {useMemory});
                endPhase('agent layer');

                programOpts.docs && createDocsEntry.init(fs, path, workspace);

                // Dev mode reads only the development themes; the dist environments wait for `npm run build-all`
                startPhase('theme build');
                assertStepOk(
                    spawnSync('node', ['./node_modules/neo.mjs/buildScripts/build/themes.mjs', '-e', 'dev', '-n'], {
                        cwd  : workspace,
                        env  : process.env,
                        stdio: 'inherit'
                    }),
                    'theme build',
                    workspace
                );
                endPhase('theme build');
            }

            // The build maps each theme class to its folders: the first point where the installed engine names its themes
            const themeMap = path.join(workspace, 'resources/theme-map.json');
            let mapped;

            if (programOpts.skipInstall) {
                mapped = {};
            } else {
                ({themes: mapped} = fs.existsSync(themeMap) ? requireJson(themeMap) : {});

                if (!mapped) {
                    console.error(chalk.red(`neo-app: the theme build left no theme classes in ${themeMap}; Engine 14.1 and later write them. Run npm run build-themes in ${workspace} to see the build.`));
                    process.exit(1);
                }
            }

            let themes;

            if (programOpts.skipInstall) {
                const choice = programOpts.themes ?? 'neo-theme-neo-light';

                themes = choice === 'all' ? ['all'] : choice === 'none' ? ['none'] : choice.split(',');
            } else {
                const choices = [...Object.keys(mapped).sort(), 'all', 'none'],
                      choice  = programOpts.themes ?? (await inquirer.prompt([{
                          type   : 'list',
                          name   : 'themes',
                          message: 'Please choose a Design-Theme for your Neo.mjs App:',
                          choices,
                          default: 'all'
                      }])).themes;

                if (choice === 'all') {
                    // Every mapped class, the engine's default themes first, so the app still boots in its default theme
                    const {themes: defaults} = (await import(pathToFileURL(path.join(workspace, 'node_modules/neo.mjs/src/DefaultConfig.mjs')).href)).default;

                    themes = [...defaults.filter(theme => mapped[theme]), ...Object.keys(mapped).filter(theme => !defaults.includes(theme)).sort()]
                } else if (choice === 'none') {
                    themes = ['none'];
                } else {
                    const selected = choice.split(','),
                          unknown  = selected.find(theme => !Object.hasOwn(mapped, theme));

                    if (unknown) {
                        console.error(chalk.red(`neo-app: the installed engine maps no ${unknown}. Choose one of: ${choices.join(', ')}.`));
                        process.exit(1);
                    }

                    themes = selected;
                }
            }

            createNeoConfigJson.init(appName, appPath, fs, mainThreadAddons, os, path, themes, useSharedWorkers, useServiceWorker, useAgent);
            createCssResources .initThemes(appName, workspace, themes, mapped, fs, path);

            const relativeWorkspace = path.relative(cwd, workspace),
                  displayWorkspace  = relativeWorkspace && !relativeWorkspace.startsWith('..') ? relativeWorkspace : workspace;

            if (programOpts.skipInstall) {
                console.log(`\nSkipped npm install, AGENTS.md generation and the theme build. Finish the setup with:\n  cd ${displayWorkspace} && npm install && npm run build-themes`);
                if (useAgent) {
                    console.log(`  Then generate AGENTS.md (CLAUDE.md imports it):\n  cd ${displayWorkspace} && npx --no-install neo-agent-skills-agents-md --repo neo-app-workspace --audience app --out AGENTS.md`);
                }
            } else {
                console.log(`\nThis install holds what dev mode needs. ${chalk.cyan('npm run build-all')} adds the build tools once, then builds dist/development, dist/production and dist/esm.`);
                if (programOpts.start !== 'true') {
                    console.log(`\nNext steps:\n  ${chalk.cyan(`cd ${displayWorkspace}`)}\n  ${chalk.cyan('npm run server-start')}`);
                }
            }

            if (programOpts.withTests) {
                console.log(`Playwright smoke test scaffolded. Install Chromium once: ${chalk.cyan('npx playwright install chromium')}`);
            }

            if (programOpts.start === 'true' && !programOpts.skipInstall) {
                logBuildTime();
                spawnSync(npmCmd, ['run', 'server-start'], cpOpts);
            } else {
                // Cleanup
                handleExit();
            }
        });
    });
}
