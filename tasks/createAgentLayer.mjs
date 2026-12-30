/**
 * @summary The coding-agent layer of a workspace: what an agent working in it reads first, and the skills it gets.
 *
 * A workspace `neo-app` creates is usually built by a coding agent, and an agent that knows nothing about the
 * engine writes React into it. The layer is four things, each from its single source:
 *
 * - `AGENTS.md`, emitted by the installed `neo-agent-skills` generator for the `neo-app-workspace` kind, after the
 *   workspace's own install. It is written once and then belongs to the workspace, so later installs never
 *   overwrite an edited copy.
 * - `CLAUDE.md` and `GEMINI.md`, which only import `AGENTS.md`: each harness reads its own file name.
 * - the `app` skills, linked into `.agents/skills` and `.claude/skills` by the workspace's `prepare` on every install,
 *   so they update with the package.
 * - `useAiClient` in each app's `neo-config.json`, set to the development environment, so the app connects to the
 *   Neural Link while it is being built and never in a production build.
 * - project MCP configs, `.mcp.json` for Claude Code, `.codex/config.toml` for Codex, `.vscode/mcp.json` for VS Code
 *   Copilot, and `.cursor/mcp.json` for Cursor, which start the published Neural Link package through `npx`. Never the
 *   user-home configs: a scaffold has no business there. Each client asks before it trusts a project's servers, and
 *   that consent stays the client's.
 */

/**
 * @summary The skills release a workspace takes: the caret of the release the engine pins, so the workspace gets the
 * engine's release and the newer ones in its major. `scripts/check-engine-parity.mjs` fails when it differs from the
 * caret of the pin in the engine release the scaffold's `neo.mjs` range resolves to.
 * @member {String}
 */
export const AGENT_SKILLS_RANGE = '^2.33.2';

/**
 * @summary The environment in which a scaffolded app connects to the Neural Link.
 * @member {String}
 */
export const AI_CLIENT_ENVIRONMENT = 'development';

/**
 * @summary The npm package that runs the Neural Link MCP server with no checkout.
 * @member {String}
 */
export const NEURAL_LINK_PACKAGE = 'neo-neural-link';

/**
 * @summary The npm package that runs the standalone Memory Core MCP server with no checkout.
 * @member {String}
 */
export const MEMORY_CORE_PACKAGE = 'neo-memory-core';

/**
 * @summary Normalizes an app or folder name into a portable lowercase slug (`neo-app` fallback), never a path.
 * @param {String} rawName
 * @returns {String}
 */
export function toWorkspaceSlug(rawName) {
    const cleaned = String(rawName ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    return cleaned || 'neo-app'
}

/**
 * @summary Normalizes the CLI `--memory` flag (`true`, `'yes'`, or `'no'`) into a boolean.
 * @param {Boolean|String} value
 * @returns {Boolean}
 */
export function resolveUseMemory(value) {
    return value === true || value === 'yes'
}

const
    SIMPLE_SEMVER_RE = /^(?:\^|~|>=|=)?\s*v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
    compareSemver    = (a, b) => {
        for (const key of ['major', 'minor', 'patch']) {
            if (a[key] !== b[key]) {
                return a[key] < b[key] ? -1 : 1
            }
        }

        if (!a.prerelease && !b.prerelease) {
            return 0
        }
        if (!a.prerelease) {
            return 1
        }
        if (!b.prerelease) {
            return -1
        }

        const len = Math.min(a.prerelease.length, b.prerelease.length);

        for (let i = 0; i < len; i++) {
            const left  = a.prerelease[i],
                  right = b.prerelease[i];

            if (left === right) {
                continue
            }

            const leftNum  = typeof left === 'number',
                  rightNum = typeof right === 'number';

            if (leftNum && rightNum) {
                return left < right ? -1 : 1
            }
            if (leftNum !== rightNum) {
                return leftNum ? -1 : 1
            }
            return left < right ? -1 : 1
        }

        if (a.prerelease.length === b.prerelease.length) {
            return 0
        }

        return a.prerelease.length < b.prerelease.length ? -1 : 1
    };

/**
 * @summary Parses a single simple semver range (`^`, `~`, `>=`, `=`, or exact `x.y.z`, with optional prerelease/build).
 * Returns `null` for non-semver specifiers, wildcards, dist-tags, local/git paths, or compound ranges.
 * @param {String} range
 * @returns {{major: Number, minor: Number, patch: Number, prerelease: (Array<Number|String>|null)}|null}
 */
export function parseSimpleSemver(range) {
    if (typeof range !== 'string') {
        return null
    }

    const match = SIMPLE_SEMVER_RE.exec(range.trim());

    if (!match) {
        return null
    }

    const prerelease = match[4]
        ? match[4].split('.').map(part => /^\d+$/.test(part) ? Number(part) : part)
        : null;

    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
        prerelease
    }
}

/**
 * @summary Decides whether a workspace's `neo-agent-skills` specifier should be upgraded to `targetRange`.
 * Missing/empty specifiers upgrade; lower simple semver specifiers upgrade; equal/higher or non-semver/complex
 * specifiers (`*`, `latest`, `file:...`, `workspace:...`, compound ranges) are preserved untouched.
 * @param {String|undefined} currentRange
 * @param {String}           [targetRange=AGENT_SKILLS_RANGE]
 * @returns {Boolean}
 */
export function shouldUpgradeSkillsRange(currentRange, targetRange = AGENT_SKILLS_RANGE) {
    if (currentRange == null || (typeof currentRange === 'string' && currentRange.trim() === '')) {
        return true
    }

    const current = parseSimpleSemver(currentRange),
          target  = parseSimpleSemver(targetRange);

    if (!current || !target) {
        return false
    }

    return compareSemver(current, target) < 0
}

/**
 * @summary The scripts the layer adds to a workspace's `package.json`.
 * @member {Object}
 */
export const agentScripts = {
    prepare: 'neo-agent-skills-materialize --audience app'
};

const
    CLAUDE_MD = '@AGENTS.md\n',
    GEMINI_MD = '@AGENTS.md\n',
    // The generator's declared kind for a workspace `neo-app` creates; never one of the engine's own repositories.
    AGENTS_MD_ARGS = ['--no-install', 'neo-agent-skills-agents-md', '--repo', 'neo-app-workspace', '--audience', 'app', '--out', 'AGENTS.md'],
    // Guidance appended once to AGENTS.md when --memory is enabled; kept in step with StandaloneServer#getServerInstructions.
    MEMORY_AGENTS_MD_SECTION = [
        '## Persistent Memory (neo-memory-core)',
        '',
        'This workspace configures standalone `neo-memory-core` (`npx -y neo-memory-core`) for cross-harness episodic memory:',
        '- At session start, call `query_recent_turns` (and `query_raw_memories` for targeted keyword recall) to recover prior decisions before re-deriving context.',
        '- After completing meaningful work, call `add_memory` (`prompt`, `decisionContext`, `response`) so subsequent sessions inherit durable context.'
    ].join('\n') + '\n',
    hasMemoryGuidance = text => /^## Persistent Memory \(neo-memory-core\)/m.test(text) || text.includes(MEMORY_CORE_PACKAGE),
    hasCodexMcpServer = (toml, name) => {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`^\\s*\\[mcp_servers\\.(?:"${escaped}"|'${escaped}'|${escaped})(?:\\.|\\s*\\])`, 'm').test(toml)
    },
    MCP_CONFIG_FILES  = ['.mcp.json', '.codex/config.toml', '.vscode/mcp.json', '.cursor/mcp.json'],

    /**
     * @summary Merges missing MCP server entries into a JSON config in a single pass without overwriting other servers or top-level keys. Skips malformed JSON.
     * @param {String}  file
     * @param {String}  serversKey
     * @param {Object}  entries
     * @param {Object}  fs
     * @param {Object}  path
     * @returns {Boolean}
     */
    mergeJsonMcpServers = (file, serversKey, entries, fs, path) => {
        if (!fs.existsSync(file)) {
            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, JSON.stringify({[serversKey]: {...entries}}, null, 4) + '\n');
            return true
        }

        let parsed = null;
        try {
            parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
        } catch {
            return false
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return false
        }

        const servers = parsed[serversKey] && typeof parsed[serversKey] === 'object' && !Array.isArray(parsed[serversKey])
            ? parsed[serversKey]
            : {};

        let updated = false;
        const merged = {...servers};
        for (const [name, entry] of Object.entries(entries)) {
            if (!Object.hasOwn(merged, name)) {
                merged[name] = entry;
                updated = true;
            }
        }

        if (!updated) {
            return false
        }

        parsed[serversKey] = merged;
        fs.writeFileSync(file, JSON.stringify(parsed, null, 4) + '\n');
        return true
    };

export default {
    /**
     * @summary Creates missing project MCP configs and merges missing `neural-link` (plus `memory-core` when `useMemory` is enabled) into existing JSON and Codex TOML configs while preserving existing servers and top-level keys and skipping malformed JSON.
     * @param {String}  workspace
     * @param {Object}  fs
     * @param {Object}  path
     * @param {Object}  [options={}]
     * @param {String}  [options.appName]
     * @param {Boolean} [options.useMemory=false]
     * @returns {String[]} The files it wrote or updated, relative to the workspace
     */
    writeMcpConfigs(workspace, fs, path, {appName, useMemory = false} = {}) {
        const
            slug             = useMemory ? toWorkspaceSlug(appName || path.basename(workspace)) : null,
            memoryEntry      = useMemory ? {command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', slug]} : null,
            codexNeuralBlock = `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`,
            codexMemoryBlock = useMemory ? `[mcp_servers.memory-core]\ncommand = "npx"\nargs    = ["-y", "${MEMORY_CORE_PACKAGE}", "--workspace", "${slug}"]\n` : null,
            written          = [],
            mcpFile          = path.join(workspace, '.mcp.json'),
            codexFile        = path.join(workspace, '.codex/config.toml'),
            vscodeFile       = path.join(workspace, '.vscode/mcp.json'),
            cursorFile       = path.join(workspace, '.cursor/mcp.json'),
            neuralLinkEntry  = {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
            vscodeNeuralLink = {type: 'stdio', ...neuralLinkEntry},
            vscodeMemory     = useMemory ? {type: 'stdio', command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', slug]} : null,
            standardEntries  = useMemory ? {'neural-link': neuralLinkEntry, 'memory-core': memoryEntry} : {'neural-link': neuralLinkEntry},
            vscodeEntries    = useMemory ? {'neural-link': vscodeNeuralLink, 'memory-core': vscodeMemory} : {'neural-link': vscodeNeuralLink};

        if (mergeJsonMcpServers(mcpFile, 'mcpServers', standardEntries, fs, path)) {
            written.push('.mcp.json');
        }

        if (!fs.existsSync(codexFile)) {
            fs.mkdirSync(path.dirname(codexFile), {recursive: true});
            fs.writeFileSync(codexFile, useMemory ? `${codexNeuralBlock}\n${codexMemoryBlock}` : codexNeuralBlock);
            written.push('.codex/config.toml');
        } else {
            const
                existingToml   = fs.readFileSync(codexFile, 'utf-8'),
                blocksToAppend = [];

            if (!hasCodexMcpServer(existingToml, 'neural-link')) {
                blocksToAppend.push(codexNeuralBlock);
            }
            if (useMemory && !hasCodexMcpServer(existingToml, 'memory-core')) {
                blocksToAppend.push(codexMemoryBlock);
            }

            if (blocksToAppend.length > 0) {
                const
                    joined   = blocksToAppend.join('\n'),
                    nextToml = existingToml.trim().length > 0 ? `${existingToml.trimEnd()}\n\n${joined}` : joined;

                fs.writeFileSync(codexFile, nextToml);
                written.push('.codex/config.toml');
            }
        }

        if (mergeJsonMcpServers(vscodeFile, 'servers', vscodeEntries, fs, path)) {
            written.push('.vscode/mcp.json');
        }

        if (mergeJsonMcpServers(cursorFile, 'mcpServers', standardEntries, fs, path)) {
            written.push('.cursor/mcp.json');
        }

        return written
    },

    /**
     * @summary Writes `CLAUDE.md` into a workspace that has none.
     * @param {String} workspace
     * @param {Object} fs
     * @param {Object} path
     * @returns {Boolean} Whether the file was written
     */
    writeClaudeMd(workspace, fs, path) {
        const file = path.join(workspace, 'CLAUDE.md');

        if (fs.existsSync(file)) {
            return false
        }

        fs.writeFileSync(file, CLAUDE_MD);
        return true
    },

    /**
     * @summary Writes `GEMINI.md` into a workspace that has none.
     * @param {String} workspace
     * @param {Object} fs
     * @param {Object} path
     * @returns {Boolean} Whether the file was written
     */
    writeGeminiMd(workspace, fs, path) {
        const file = path.join(workspace, 'GEMINI.md');

        if (fs.existsSync(file)) {
            return false
        }

        fs.writeFileSync(file, GEMINI_MD);
        return true
    },

    /**
     * @summary Emits `AGENTS.md` when absent (or overwrites it with a warning when `force` is true), and when `useMemory` is enabled appends the `neo-memory-core` section once if missing.
     * @param {String}   workspace
     * @param {Object}   fs
     * @param {Object}   path
     * @param {Function} spawnSync
     * @param {String}   npxCmd
     * @param {Object}   [options={}]
     * @param {Boolean}  [options.force=false]
     * @param {Boolean}  [options.useMemory=false]
     * @returns {Boolean} Whether the file was created or updated
     */
    generateAgentsMd(workspace, fs, path, spawnSync, npxCmd, {force = false, useMemory = false} = {}) {
        const
            target                = path.join(workspace, 'AGENTS.md'),
            appendMemoryIfMissing = () => {
                if (!useMemory || !fs.existsSync(target)) {
                    return false
                }
                const existing = fs.readFileSync(target, 'utf-8');
                if (hasMemoryGuidance(existing)) {
                    return false
                }
                const next = existing.trim().length > 0 ? `${existing.trimEnd()}\n\n${MEMORY_AGENTS_MD_SECTION}` : MEMORY_AGENTS_MD_SECTION;
                fs.writeFileSync(target, next);
                return true
            };

        if (fs.existsSync(target)) {
            if (!force) {
                return appendMemoryIfMissing()
            }
            console.warn('neo-app: overwriting existing AGENTS.md (--force-agents-md).');
        }

        const result = spawnSync(npxCmd, AGENTS_MD_ARGS, {cwd: workspace, encoding: 'utf-8', shell: true, stdio: 'inherit'});

        if (result.status !== 0) {
            throw new Error(`neo-app: the AGENTS.md generator exited ${result.status ?? result.error?.message}; is neo-agent-skills ${AGENT_SKILLS_RANGE} installed?`)
        }

        appendMemoryIfMissing();
        return true
    },

    /**
     * @summary Adds the layer to an existing workspace (`--agent-only`): the skills dependency and its `prepare`, and
     * `useAiClient` in every app that does not set it. A key the workspace already sets is left as it is.
     * @param {String}  workspace
     * @param {Object}  fs
     * @param {Object}  os
     * @param {Object}  path
     * @param {Object}  [options={}]
     * @param {String}  [options.appName]
     * @param {Boolean} [options.useMemory=false]
     * @returns {String[]} The files it changed, relative to the workspace
     */
    addToWorkspace(workspace, fs, os, path, {appName, useMemory = false} = {}) {
        const
            changed         = [],
            packageJsonPath = path.join(workspace, 'package.json'),
            packageJson     = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8')),
            resolvedAppName = appName || packageJson.name || path.basename(workspace);

        packageJson.scripts         ??= {};
        packageJson.devDependencies ??= {};

        if (!packageJson.scripts.prepare && !packageJson.devDependencies['neo-agent-skills']) {
            Object.assign(packageJson.scripts, agentScripts);
            packageJson.devDependencies['neo-agent-skills'] = AGENT_SKILLS_RANGE;
            fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 4) + os.EOL);
            changed.push('package.json')
        }

        const appsDir = path.join(workspace, 'apps');

        for (const app of fs.existsSync(appsDir) ? fs.readdirSync(appsDir) : []) {
            const configPath = path.join(appsDir, app, 'neo-config.json');

            if (!fs.existsSync(configPath)) {
                continue
            }

            const neoConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

            if (!('useAiClient' in neoConfig)) {
                neoConfig.useAiClient = AI_CLIENT_ENVIRONMENT;
                fs.writeFileSync(configPath, JSON.stringify(neoConfig, null, 4));
                changed.push(path.join('apps', app, 'neo-config.json'))
            }
        }

        if (this.writeClaudeMd(workspace, fs, path)) {
            changed.push('CLAUDE.md')
        }

        if (this.writeGeminiMd(workspace, fs, path)) {
            changed.push('GEMINI.md')
        }

        changed.push(...this.writeMcpConfigs(workspace, fs, path, {appName: resolvedAppName, useMemory}));

        return changed
    },

    /**
     * @summary Refreshes an existing workspace's coding-agent layer safely (`--agent-only --sync`): upgrades stale
     * `neo-agent-skills` ranges without downgrading newer or non-semver specifiers, ensures `scripts.prepare` runs
     * `neo-agent-skills-materialize`, fills missing `useAiClient` / harness pointer files / MCP server entries, and
     * reports changed vs preserved files.
     * @param {String}  workspace
     * @param {Object}  fs
     * @param {Object}  os
     * @param {Object}  path
     * @param {Object}  [options={}]
     * @param {String}  [options.appName]
     * @param {Boolean} [options.useMemory=false]
     * @returns {{changed: String[], preserved: String[], packageJsonChanged: Boolean}}
     */
    syncWorkspace(workspace, fs, os, path, {appName, useMemory = false} = {}) {
        const
            changed         = [],
            preserved       = [],
            packageJsonPath = path.join(workspace, 'package.json'),
            packageJson     = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8')),
            resolvedAppName = appName || packageJson.name || path.basename(workspace);

        let packageJsonChanged = false;

        const hasDepSkills = Boolean(packageJson.dependencies && Object.hasOwn(packageJson.dependencies, 'neo-agent-skills')),
              hasDevSkills = Boolean(packageJson.devDependencies && Object.hasOwn(packageJson.devDependencies, 'neo-agent-skills'));

        if (hasDevSkills) {
            if (shouldUpgradeSkillsRange(packageJson.devDependencies['neo-agent-skills'], AGENT_SKILLS_RANGE)) {
                packageJson.devDependencies['neo-agent-skills'] = AGENT_SKILLS_RANGE;
                packageJsonChanged = true;
            }
        } else if (hasDepSkills) {
            if (shouldUpgradeSkillsRange(packageJson.dependencies['neo-agent-skills'], AGENT_SKILLS_RANGE)) {
                packageJson.dependencies['neo-agent-skills'] = AGENT_SKILLS_RANGE;
                packageJsonChanged = true;
            }
        } else {
            packageJson.devDependencies ??= {};
            packageJson.devDependencies['neo-agent-skills'] = AGENT_SKILLS_RANGE;
            packageJsonChanged = true;
        }

        const currentPrepare = packageJson.scripts?.prepare;

        if (!currentPrepare || typeof currentPrepare !== 'string' || currentPrepare.trim() === '') {
            packageJson.scripts ??= {};
            packageJson.scripts.prepare = agentScripts.prepare;
            packageJsonChanged = true;
        } else if (!currentPrepare.includes('neo-agent-skills-materialize')) {
            packageJson.scripts.prepare = `${currentPrepare.trimEnd()} && ${agentScripts.prepare}`;
            packageJsonChanged = true;
        }

        if (packageJsonChanged) {
            fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 4) + os.EOL);
            changed.push('package.json');
        } else {
            preserved.push('package.json');
        }

        const appsDir = path.join(workspace, 'apps');

        for (const app of fs.existsSync(appsDir) ? fs.readdirSync(appsDir) : []) {
            const configPath = path.join(appsDir, app, 'neo-config.json');

            if (!fs.existsSync(configPath)) {
                continue
            }

            const relPath   = path.join('apps', app, 'neo-config.json'),
                  neoConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

            if (!('useAiClient' in neoConfig)) {
                neoConfig.useAiClient = AI_CLIENT_ENVIRONMENT;
                fs.writeFileSync(configPath, JSON.stringify(neoConfig, null, 4));
                changed.push(relPath);
            } else {
                preserved.push(relPath);
            }
        }

        if (this.writeClaudeMd(workspace, fs, path)) {
            changed.push('CLAUDE.md');
        } else {
            preserved.push('CLAUDE.md');
        }

        if (this.writeGeminiMd(workspace, fs, path)) {
            changed.push('GEMINI.md');
        } else {
            preserved.push('GEMINI.md');
        }

        const mcpWritten = this.writeMcpConfigs(workspace, fs, path, {appName: resolvedAppName, useMemory});
        changed.push(...mcpWritten);

        for (const file of MCP_CONFIG_FILES) {
            if (!mcpWritten.includes(file) && fs.existsSync(path.join(workspace, file))) {
                preserved.push(file);
            }
        }

        return {changed, preserved, packageJsonChanged}
    }
};
