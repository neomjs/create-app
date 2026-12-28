import {spawnSync} from 'node:child_process';
import fs          from 'node:fs';
import os          from 'node:os';
import path        from 'node:path';

const
    DEFAULT_NODE_RANGE = '>=24.0.0',
    parseVersion       = value => String(value).replace(/^v/, '').split('.').map(part => parseInt(part, 10) || 0),
    compareVersions    = (a, b) => {
        for (let i = 0; i < 3; i++) {
            const diff = (a[i] ?? 0) - (b[i] ?? 0);

            if (diff) {
                return diff
            }
        }

        return 0
    },
    satisfiesRange     = (version, range) => {
        const current = parseVersion(version);

        return String(range).split('||').map(part => part.trim()).filter(Boolean).some(part =>
            part.split(/\s+/).filter(Boolean).every(token => {
                const match = token.match(/^(>=|<=|>|<|\^|~|=)?\s*v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?$/);

                if (!match) {
                    return true
                }

                const
                    [, op = '=', major, minor, patch] = match,
                    target = [
                        Number(major),
                        minor === undefined || /[x*]/.test(minor) ? 0 : Number(minor),
                        patch === undefined || /[x*]/.test(patch) ? 0 : Number(patch)
                    ],
                    cmp    = compareVersions(current, target);

                switch (op) {
                    case '>=': return cmp >= 0;
                    case '>' : return cmp > 0;
                    case '<=': return cmp <= 0;
                    case '<' : return cmp < 0;
                    case '^' : return cmp >= 0 && current[0] === target[0];
                    case '~' : return cmp >= 0 && current[0] === target[0] && current[1] === target[1];
                    default  : return cmp === 0
                }
            })
        )
    },
    readJson           = file => {
        if (!fs.existsSync(file)) {
            return {missing: true, error: new Error('missing')}
        }

        try {
            return {value: JSON.parse(fs.readFileSync(file, 'utf-8'))}
        } catch (error) {
            return {error}
        }
    },
    canonical          = value => value !== null && typeof value === 'object'
        ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
        : JSON.stringify(value),
    overrideDrift      = (workspace = {}, engine = {}) => [...new Set([...Object.keys(engine), ...Object.keys(workspace)])]
        .filter(name => canonical(workspace[name]) !== canonical(engine[name])),
    stripTomlComment   = line => {
        let quote = null;

        for (let i = 0; i < line.length; i++) {
            const ch = line[i];

            if (quote) {
                if (ch === '\\' && quote === '"') {
                    i++;
                    continue
                }

                if (ch === quote) {
                    quote = null
                }
            } else if (ch === '"' || ch === "'") {
                quote = ch
            } else if (ch === '#') {
                return line.slice(0, i)
            }
        }

        return line
    },
    findEquals         = line => {
        let quote = null;

        for (let i = 0; i < line.length; i++) {
            const ch = line[i];

            if (quote) {
                if (ch === '\\' && quote === '"') {
                    i++;
                    continue
                }

                if (ch === quote) {
                    quote = null
                }
            } else if (ch === '"' || ch === "'") {
                quote = ch
            } else if (ch === '=') {
                return i
            }
        }

        return -1
    },
    balanced           = value => {
        let quote = null,
            depth = 0;

        for (let i = 0; i < value.length; i++) {
            const ch = value[i];

            if (quote) {
                if (ch === '\\' && quote === '"') {
                    i++;
                    continue
                }

                if (ch === quote) {
                    quote = null
                }
            } else if (ch === '"' || ch === "'") {
                quote = ch
            } else if (ch === '[' || ch === '{') {
                depth++
            } else if (ch === ']' || ch === '}') {
                depth--;

                if (depth < 0) {
                    return false
                }
            }
        }

        return quote === null && depth === 0
    },
    checkTomlValue     = (value, lineNo) => {
        if (!balanced(value)) {
            throw new Error(`line ${lineNo}: unterminated string or unbalanced brackets`)
        }

        if (!/^["'[{]|^(true|false|[-+]?\d|inf|nan)/i.test(value)) {
            throw new Error(`line ${lineNo}: invalid value`)
        }
    },
    // shortcut: validates the TOML subset MCP configs use (tables, key = value, strings, arrays, inline tables);
    // upgrade to a full parser if workspace configs grow beyond that
    validateToml       = text => {
        const lines = text.split(/\r?\n/);
        let pending = null,
            startLine = 0;

        const flush = (line, lineNo) => {
            if (line.startsWith('[')) {
                if (!/^\[\[?[^\[\]]+\]\]?$/.test(line)) {
                    throw new Error(`line ${lineNo}: invalid table header`)
                }

                return
            }

            const eq = findEquals(line);

            if (eq === -1) {
                throw new Error(`line ${lineNo}: expected key = value`)
            }

            const key   = line.slice(0, eq).trim(),
                  value = line.slice(eq + 1).trim();

            if (!/^[A-Za-z0-9_.-]+$/.test(key)) {
                throw new Error(`line ${lineNo}: invalid key`)
            }

            if (!value) {
                throw new Error(`line ${lineNo}: missing value`)
            }

            checkTomlValue(value, lineNo)
        };

        for (let i = 0; i < lines.length; i++) {
            const line = stripTomlComment(lines[i]).trim();

            if (!line) {
                continue
            }

            if (pending !== null) {
                pending += ' ' + line;

                if (balanced(pending)) {
                    flush(pending, startLine);
                    pending = null
                }

                continue
            }

            if (line.startsWith('[')) {
                flush(line, i + 1);
                continue
            }

            if (!balanced(line)) {
                pending   = line;
                startLine = i + 1;
                continue
            }

            flush(line, i + 1)
        }

        if (pending !== null) {
            throw new Error(`line ${startLine}: unterminated value`)
        }
    };

/**
 * @summary Runs read-only workspace health checks against `workspace`.
 * @param {String} workspace
 * @param {Object} [options={}]
 * @param {String} [options.nodeVersion] Override the Node.js version (tests)
 * @param {String|null} [options.npmVersion] Override the npm version; `null` simulates a missing npm (tests)
 * @returns {{ok: Boolean, workspace: String, checks: Object[]}}
 */
export function runDoctor(workspace, options = {}) {
    const
        resolved    = path.resolve(workspace),
        checks      = [],
        add         = (id, status, message, fix) => checks.push(fix ? {id, status, message, fix} : {id, status, message}),
        inWorkspace = command => `cd "${resolved}" && ${command}`,
        engineDir   = path.join(resolved, 'node_modules/neo.mjs'),
        enginePkg   = readJson(path.join(engineDir, 'package.json')).value,
        nodeVersion = options.nodeVersion ?? process.versions.node,
        nodeRange   = enginePkg?.engines?.node ?? DEFAULT_NODE_RANGE;

    if (satisfiesRange(nodeVersion, nodeRange)) {
        add('env.node', 'ok', `Node.js v${nodeVersion} meets ${nodeRange}`)
    } else {
        const major = nodeRange.match(/\d+/)?.[0] ?? '24';

        add('env.node', 'fail', `Node.js v${nodeVersion} does not meet ${nodeRange}`, `nvm install ${major}`)
    }

    let npmVersion;

    if ('npmVersion' in options) {
        npmVersion = options.npmVersion
    } else {
        const
            npmCmd    = os.platform() === 'win32' ? 'npm.cmd' : 'npm',
            npmResult = spawnSync(npmCmd, ['--version'], {encoding: 'utf-8', shell: os.platform() === 'win32'});

        npmVersion = npmResult.status === 0 ? npmResult.stdout.trim() : null
    }

    const npmRange = enginePkg?.engines?.npm;

    if (!npmVersion) {
        add('env.npm', 'warn', 'npm was not found on PATH', 'Install npm (it ships with Node.js: https://nodejs.org/)')
    } else if (npmRange && !satisfiesRange(npmVersion, npmRange)) {
        add('env.npm', 'fail', `npm v${npmVersion} does not meet ${npmRange}`, 'npm install -g npm@latest')
    } else {
        add('env.npm', 'ok', npmRange ? `npm v${npmVersion} meets ${npmRange}` : `npm v${npmVersion}`)
    }

    const packageJsonRead = readJson(path.join(resolved, 'package.json'));

    if (packageJsonRead.error) {
        add(
            'deps.package-json',
            'fail',
            packageJsonRead.missing ? 'package.json is missing' : `package.json is invalid JSON: ${packageJsonRead.error.message}`,
            `npx neo-app -w "${resolved}" -n MyApp -t all -u no -s false`
        );

        return {ok: false, workspace: resolved, checks}
    }

    const packageJson = packageJsonRead.value;

    add('deps.package-json', 'ok', 'package.json exists');

    if (enginePkg) {
        add('deps.neo-mjs', 'ok', `neo.mjs ${enginePkg.version ?? ''}`.trim() + ' is installed')
    } else {
        add('deps.neo-mjs', 'fail', 'node_modules/neo.mjs is not installed', inWorkspace('npm install'))
    }

    if (enginePkg) {
        const drift = overrideDrift(packageJson.overrides, enginePkg.overrides);

        if (drift.length) {
            add('deps.overrides', 'warn', `overrides differ from neo.mjs: ${drift.join(', ')}`,
                'Copy "overrides" from node_modules/neo.mjs/package.json into package.json')
        } else {
            add('deps.overrides', 'ok', 'overrides match neo.mjs')
        }
    } else {
        add('deps.overrides', 'warn', 'overrides cannot be compared: node_modules/neo.mjs is missing', inWorkspace('npm install'))
    }

    const agentEnabled = Boolean(
        packageJson.devDependencies?.['neo-agent-skills'] ||
        packageJson.dependencies?.['neo-agent-skills'] ||
        packageJson.scripts?.prepare?.includes('neo-agent-skills-materialize') ||
        fs.existsSync(path.join(resolved, 'AGENTS.md'))
    );

    if (!agentEnabled) {
        add('deps.agent-skills', 'ok', 'neo-agent-skills not declared (coding-agent layer disabled)')
    } else {
        const
            declared  = packageJson.devDependencies?.['neo-agent-skills'] ?? packageJson.dependencies?.['neo-agent-skills'],
            enginePin = enginePkg?.devDependencies?.['neo-agent-skills'],
            expected  = enginePin ? `^${enginePin.replace(/^[\^~]/, '')}` : null;

        if (!declared) {
            add('deps.agent-skills', 'fail', 'neo-agent-skills is not declared',
                inWorkspace(`npm install -D neo-agent-skills@${expected ?? 'latest'}`))
        } else if (expected && declared !== expected) {
            add('deps.agent-skills', 'warn', `neo-agent-skills ${declared} differs from ${expected}`,
                `Set devDependencies["neo-agent-skills"] to "${expected}" in package.json`)
        } else {
            add('deps.agent-skills', 'ok', expected ? `neo-agent-skills ${declared} matches neo.mjs` : `neo-agent-skills ${declared}`)
        }
    }

    const themeMapRead = readJson(path.join(resolved, 'resources/theme-map.json'));

    if (themeMapRead.error) {
        add('runtime.theme-map', 'fail',
            themeMapRead.missing ? 'resources/theme-map.json is missing' : `resources/theme-map.json is invalid JSON: ${themeMapRead.error.message}`,
            inWorkspace('npm run build-themes'))
    } else {
        const themes = themeMapRead.value?.themes;

        if (!themes || typeof themes !== 'object' || Array.isArray(themes) || Object.keys(themes).length === 0) {
            add('runtime.theme-map', 'fail', 'resources/theme-map.json maps no themes', inWorkspace('npm run build-themes'))
        } else {
            add('runtime.theme-map', 'ok', `resources/theme-map.json maps ${Object.keys(themes).length} theme(s)`)
        }
    }

    const missingBundles = ['parse5.mjs', 'marked.mjs'].filter(file => !fs.existsSync(path.join(engineDir, 'dist', file)));

    if (missingBundles.length) {
        add('runtime.bundles', 'fail', `missing browser bundle(s): ${missingBundles.map(file => `dist/${file}`).join(', ')}`,
            inWorkspace('npm run postinstall'))
    } else {
        add('runtime.bundles', 'ok', 'parse5 and marked browser bundles exist')
    }

    const myAppsRead = readJson(path.join(resolved, 'buildScripts/myApps.json'));

    if (myAppsRead.error) {
        add('runtime.my-apps', 'fail',
            myAppsRead.missing ? 'buildScripts/myApps.json is missing' : `buildScripts/myApps.json is invalid JSON: ${myAppsRead.error.message}`,
            inWorkspace(`rm buildScripts/myApps.json && npx neo-app -w "${resolved}" -n MyApp -t all -u no -s false`))
    } else if (!Array.isArray(myAppsRead.value?.apps)) {
        add('runtime.my-apps', 'fail', 'buildScripts/myApps.json has no apps array',
            inWorkspace(`rm buildScripts/myApps.json && npx neo-app -w "${resolved}" -n MyApp -t all -u no -s false`))
    } else {
        const
            apps        = myAppsRead.value.apps,
            missingApps = apps.filter(name => name !== 'Docs' && !fs.existsSync(path.join(resolved, 'apps', String(name).toLowerCase())));

        if (missingApps.length) {
            add('runtime.my-apps', 'fail', `myApps.json references missing app folder(s): ${missingApps.map(name => `apps/${String(name).toLowerCase()}`).join(', ')}`,
                `npx neo-app -w "${resolved}" -n ${missingApps[0]} -t all -u no -s false`)
        } else {
            add('runtime.my-apps', 'ok', `buildScripts/myApps.json lists ${apps.length} app(s)`)
        }
    }

    if (!agentEnabled) {
        add('agent.layer', 'ok', 'coding-agent layer is not enabled')
    } else {
        if (fs.existsSync(path.join(resolved, 'AGENTS.md'))) {
            add('agent.agents-md', 'ok', 'AGENTS.md exists')
        } else {
            add('agent.agents-md', 'fail', 'AGENTS.md is missing', `npx neo-app --agent-only -w "${resolved}"`)
        }

        const skillsDir = path.join(resolved, '.agents/skills');
        let skills = [];

        try {
            skills = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).filter(name => !name.startsWith('.')) : []
        } catch {
            skills = []
        }

        if (skills.length) {
            add('agent.skills', 'ok', `.agents/skills has ${skills.length} skill(s)`)
        } else {
            add('agent.skills', 'fail', '.agents/skills has no materialized skills',
                inWorkspace(packageJson.scripts?.prepare ? 'npm run prepare' : 'npm install'))
        }

        const mcpRead = readJson(path.join(resolved, '.mcp.json'));

        if (mcpRead.error) {
            add('agent.mcp-json', 'fail',
                mcpRead.missing ? '.mcp.json is missing' : `.mcp.json is invalid JSON: ${mcpRead.error.message}`,
                mcpRead.missing
                    ? `npx neo-app --agent-only -w "${resolved}"`
                    : inWorkspace(`rm .mcp.json && npx neo-app --agent-only -w "${resolved}"`))
        } else {
            add('agent.mcp-json', 'ok', '.mcp.json parses')
        }

        const codexPath = path.join(resolved, '.codex/config.toml');

        if (!fs.existsSync(codexPath)) {
            add('agent.codex-config', 'fail', '.codex/config.toml is missing', `npx neo-app --agent-only -w "${resolved}"`)
        } else {
            try {
                validateToml(fs.readFileSync(codexPath, 'utf-8'));
                add('agent.codex-config', 'ok', '.codex/config.toml parses')
            } catch (error) {
                add('agent.codex-config', 'fail', `.codex/config.toml is invalid TOML: ${error.message}`,
                    inWorkspace(`rm .codex/config.toml && npx neo-app --agent-only -w "${resolved}"`))
            }
        }

        for (const [id, relative] of [['agent.vscode-mcp', '.vscode/mcp.json'], ['agent.cursor-mcp', '.cursor/mcp.json']]) {
            const file = path.join(resolved, relative);

            if (!fs.existsSync(file)) {
                add(id, 'ok', `${relative} is not configured`)
            } else {
                const read = readJson(file);

                if (read.error) {
                    add(id, 'fail', `${relative} is invalid JSON: ${read.error.message}`, inWorkspace(`rm ${relative}`))
                } else {
                    add(id, 'ok', `${relative} parses`)
                }
            }
        }
    }

    return {ok: checks.every(check => check.status !== 'fail'), workspace: resolved, checks}
}

/**
 * @summary Formats a doctor report as human-readable rows.
 * @param {{ok: Boolean, workspace: String, checks: Object[]}} report
 * @returns {String}
 */
export function formatReport(report) {
    const labels = {ok: 'PASS', warn: 'WARN', fail: 'FAIL'},
          lines  = [`neo-app doctor: ${report.workspace}`];

    for (const check of report.checks) {
        lines.push(`  [${labels[check.status]}] ${check.id}: ${check.message}`);

        if (check.fix) {
            lines.push(`         fix: ${check.fix}`)
        }
    }

    lines.push(report.ok ? 'Workspace is healthy.' : 'Workspace has failures.');

    return lines.join('\n')
}

export default {formatReport, runDoctor}
