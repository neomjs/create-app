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
    plainVersionRangeRe      = /^[\^~=]?\s*(\d+)\.(\d+)\.(\d+)$/,
    prereleaseVersionRangeRe = /^[\^~=]?\s*(\d+)\.(\d+)\.(\d+)-([0-9A-Za-z.-]+)(?:\+[0-9A-Za-z.-]+)?$/,
    compareSemverTuples      = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);

/**
 * @summary Classifies an existing workspace package version range against the canonical target range this release
 * writes, ensuring upgrades never move backwards or overwrite custom sources.
 *
 * Only missing values and plain `^`, `~`, `=`, or exact `x.y.z` ranges strictly older than `targetRange` classify as
 * `'upgrade'`. Strictly newer plain or prerelease versions classify as `'kept-newer'`; everything else (`file:...`,
 * `github:...`, `workspace:*`, `>=...`, `*`, `latest`, compound ranges, pins with a different operator at the same
 * tuple, non-string overrides, or lower/equal prereleases) classifies as `'kept-custom'`.
 * @param {String|undefined} range
 * @param {String}           targetRange
 * @returns {'upgrade'|'up-to-date'|'kept-newer'|'kept-custom'}
 */
export function classifyVersionRange(range, targetRange) {
    if (range === undefined || range === null) {
        return 'upgrade'
    }

    if (typeof range !== 'string') {
        return 'kept-custom'
    }

    const
        current = range.trim(),
        target  = String(targetRange ?? '').trim();

    if (!current) {
        return 'upgrade'
    }

    if (current === target) {
        return 'up-to-date'
    }

    const targetMatch = target.match(plainVersionRangeRe);

    if (!targetMatch) {
        return 'kept-custom'
    }

    const
        targetTuple  = [Number(targetMatch[1]), Number(targetMatch[2]), Number(targetMatch[3])],
        currentPlain = current.match(plainVersionRangeRe);

    if (currentPlain) {
        const cmp = compareSemverTuples(
            [Number(currentPlain[1]), Number(currentPlain[2]), Number(currentPlain[3])],
            targetTuple
        );

        if (cmp < 0) return 'upgrade';
        if (cmp > 0) return 'kept-newer';
        return 'kept-custom'
    }

    const currentPrerelease = current.match(prereleaseVersionRangeRe);

    if (currentPrerelease) {
        const cmp = compareSemverTuples(
            [Number(currentPrerelease[1]), Number(currentPrerelease[2]), Number(currentPrerelease[3])],
            targetTuple
        );

        return cmp > 0 ? 'kept-newer' : 'kept-custom'
    }

    return 'kept-custom'
}

/**
 * @summary Decides whether a workspace's version range is missing or strictly older than the target range this release
 * writes.
 * @param {String|undefined} range
 * @param {String}           targetRange
 * @returns {Boolean}
 */
export function shouldUpgradeRange(range, targetRange) {
    return classifyVersionRange(range, targetRange) === 'upgrade'
}

/**
 * @summary Decides whether a workspace's `neo-agent-skills` range is older than the one this release writes.
 * Only missing values, `^`, `~`, `=`, and exact `x.y.z` versions can be stale. Everything else (`>=2.33.1`, `*`,
 * `latest`, `file:...`, compound ranges) already tracks newer releases or was chosen intentionally, so it stays.
 * @param {String|undefined} range
 * @param {String}           [targetRange=AGENT_SKILLS_RANGE]
 * @returns {Boolean}
 */
export function shouldUpgradeSkillsRange(range, targetRange = AGENT_SKILLS_RANGE) {
    return shouldUpgradeRange(range, targetRange)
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

    stringifyJsonPreservingStyle = (before, data, fallbackEol = '\n') => {
        const
            indent = before.match(/^[ \t]+(?=")/m)?.[0] ?? 4,
            eol    = before.includes('\r\n') ? '\r\n' : (before.includes('\n') ? '\n' : fallbackEol);

        return JSON.stringify(data, null, indent).replaceAll('\n', eol) + eol
    },

    tomlKey = key => {
        const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return `(?:${escaped}|"${escaped}"|'${escaped}')`
    },

    // Strips an unquoted `#` comment and returns the trimmed text plus net `[` minus `]` depth change outside strings.
    scanTomlLine = raw => {
        let quote = null, delta = 0, end = raw.length;

        for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            if (quote) {
                if (ch === '\\' && quote === '"') i++;
                else if (ch === quote) quote = null;
            } else if (ch === '"' || ch === "'") {
                quote = ch;
            } else if (ch === '#') {
                end = i;
                break
            } else if (ch === '[') {
                delta++;
            } else if (ch === ']') {
                delta--;
            }
        }

        return {text: raw.slice(0, end).trim(), delta}
    },

    // Scans Codex TOML once for structural validity and every valid spelling of `mcp_servers.<name>`.
    inspectCodexToml = toml => {
        const
            mcpKey       = tomlKey('mcp_servers'),
            mcpHeaderRe  = new RegExp(`^\\[\\s*${mcpKey}\\s*\\]$`),
            rootInlineRe = new RegExp(`^${mcpKey}\\s*=\\s*\\{`),
            entries      = [],
            invalid      = {valid: false, rootInlineMcp: false, hasServer: () => false};

        let section = '', arrayDepth = 0, multiQuote = null, rootInlineMcp = false;

        for (const raw of toml.split(/\r?\n/)) {
            if (multiQuote) {
                if (raw.includes(multiQuote)) multiQuote = null;
                continue
            }

            const {text: line, delta} = scanTomlLine(raw);
            if (!line) continue;

            if (arrayDepth > 0) {
                if ((arrayDepth += delta) < 0) return invalid;
                continue
            }

            if (line.startsWith('[')) {
                const isArr = line.startsWith('[[');
                if (isArr ? (!line.endsWith(']]') || !line.slice(2, -2).trim()) : (!line.endsWith(']') || !line.slice(1, -1).trim())) {
                    return invalid
                }
                entries.push({header: true, line, section});
                section = mcpHeaderRe.test(line) ? 'mcp_servers' : 'other';
                continue
            }

            const eq = line.indexOf('=');
            if (eq === -1) return invalid;

            const rhs = line.slice(eq + 1).trim();
            if (section === '' && rootInlineRe.test(line)) rootInlineMcp = true;
            entries.push({header: false, line, section});

            if ((rhs.startsWith('"""') && rhs.indexOf('"""', 3) === -1) || (rhs.startsWith("'''") && rhs.indexOf("'''", 3) === -1)) {
                multiQuote = rhs.slice(0, 3);
            } else if ((arrayDepth += scanTomlLine(rhs).delta) < 0) {
                return invalid
            }
        }

        if (multiQuote || arrayDepth !== 0) return invalid;

        return {
            valid: true,
            rootInlineMcp,
            hasServer(name) {
                const
                    nameKey     = tomlKey(name),
                    tableRe     = new RegExp(`^\\[{1,2}\\s*${mcpKey}\\s*\\.\\s*${nameKey}(?:\\s*\\.|\\s*\\])`),
                    rootDotRe   = new RegExp(`^${mcpKey}\\s*\\.\\s*${nameKey}(?:\\s*\\.|\\s*=)`),
                    inlineKeyRe = new RegExp(`(?:^|[{,])\\s*${nameKey}\\s*=`),
                    subKeyRe    = new RegExp(`^${nameKey}(?:\\s*\\.|\\s*=)`);

                return entries.some(({header, line, section: s}) =>
                    header ? tableRe.test(line)
                        : s === '' ? rootDotRe.test(line) || (rootInlineRe.test(line) && inlineKeyRe.test(line))
                            : s === 'mcp_servers' && subKeyRe.test(line)
                )
            }
        }
    },

    /**
     * @summary Merges missing MCP server entries into a JSON config without overwriting other servers or top-level keys.
     * Warns and returns `'skipped'` when the existing file cannot be parsed as a plain JSON object.
     * @param {String} workspace
     * @param {String} relPath
     * @param {String} serversKey
     * @param {Object} entries
     * @param {Object} fs
     * @param {Object} path
     * @returns {'changed'|'preserved'|'skipped'}
     */
    mergeJsonMcpServers = (workspace, relPath, serversKey, entries, fs, path) => {
        const file = path.join(workspace, relPath);

        if (!fs.existsSync(file)) {
            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, JSON.stringify({[serversKey]: {...entries}}, null, 4) + '\n');
            return 'changed'
        }

        const before = fs.readFileSync(file, 'utf-8');
        let parsed = null;

        try {
            parsed = JSON.parse(before);
        } catch {
            console.warn(`neo-app: ${relPath} is not valid plain JSON (e.g. comments or trailing commas); ${Object.keys(entries).join(' and ')} was not added.`);
            return 'skipped'
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            console.warn(`neo-app: ${relPath} is not a plain JSON object; ${Object.keys(entries).join(' and ')} was not added.`);
            return 'skipped'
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
            return 'preserved'
        }

        parsed[serversKey] = merged;
        fs.writeFileSync(file, stringifyJsonPreservingStyle(before, parsed));
        return 'changed'
    },

    /**
     * @summary Creates or appends missing MCP server blocks to `.codex/config.toml` while recognizing every valid TOML
     * declaration spelling and skipping malformed or non-appendable TOML with an explicit warning.
     * @param {String}  workspace
     * @param {String}  relPath
     * @param {Object}  blocks
     * @param {String}  blocks.codexNeuralBlock
     * @param {String}  [blocks.codexMemoryBlock]
     * @param {Boolean} blocks.useMemory
     * @param {Object}  fs
     * @param {Object}  path
     * @returns {'changed'|'preserved'|'skipped'}
     */
    mergeCodexMcpServers = (workspace, relPath, {codexNeuralBlock, codexMemoryBlock, useMemory}, fs, path) => {
        const file = path.join(workspace, relPath);

        if (!fs.existsSync(file)) {
            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, useMemory ? `${codexNeuralBlock}\n${codexMemoryBlock}` : codexNeuralBlock);
            return 'changed'
        }

        const
            existingToml  = fs.readFileSync(file, 'utf-8'),
            expectedNames = useMemory ? ['neural-link', 'memory-core'] : ['neural-link'],
            inspected     = inspectCodexToml(existingToml);

        if (!inspected.valid) {
            console.warn(`neo-app: ${relPath} could not be parsed as valid TOML; ${expectedNames.join(' and ')} was not added.`);
            return 'skipped'
        }

        const
            blocksToAppend = [],
            missingNames   = [];

        if (!inspected.hasServer('neural-link')) {
            blocksToAppend.push(codexNeuralBlock);
            missingNames.push('neural-link');
        }
        if (useMemory && !inspected.hasServer('memory-core')) {
            blocksToAppend.push(codexMemoryBlock);
            missingNames.push('memory-core');
        }

        if (blocksToAppend.length === 0) {
            return 'preserved'
        }

        if (inspected.rootInlineMcp) {
            console.warn(`neo-app: ${relPath} declares mcp_servers as an inline table; ${missingNames.join(' and ')} was not added.`);
            return 'skipped'
        }

        const
            joined   = blocksToAppend.join('\n'),
            nextToml = existingToml.trim().length > 0 ? `${existingToml.trimEnd()}\n\n${joined}` : joined;

        fs.writeFileSync(file, nextToml);
        return 'changed'
    },

    // Single source of truth for all project MCP configs: creates, merges, preserves, or skips with warning.
    syncMcpConfigs = (workspace, fs, path, {appName, useMemory = false} = {}) => {
        const
            slug             = useMemory ? toWorkspaceSlug(appName || path.basename(workspace)) : null,
            memoryEntry      = useMemory ? {command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', slug]} : null,
            codexNeuralBlock = `[mcp_servers.neural-link]\ncommand = "npx"\nargs    = ["-y", "${NEURAL_LINK_PACKAGE}"]\n`,
            codexMemoryBlock = useMemory ? `[mcp_servers.memory-core]\ncommand = "npx"\nargs    = ["-y", "${MEMORY_CORE_PACKAGE}", "--workspace", "${slug}"]\n` : null,
            neuralLinkEntry  = {command: 'npx', args: ['-y', NEURAL_LINK_PACKAGE]},
            vscodeNeuralLink = {type: 'stdio', ...neuralLinkEntry},
            vscodeMemory     = useMemory ? {type: 'stdio', command: 'npx', args: ['-y', MEMORY_CORE_PACKAGE, '--workspace', slug]} : null,
            standardEntries  = useMemory ? {'neural-link': neuralLinkEntry, 'memory-core': memoryEntry} : {'neural-link': neuralLinkEntry},
            vscodeEntries    = useMemory ? {'neural-link': vscodeNeuralLink, 'memory-core': vscodeMemory} : {'neural-link': vscodeNeuralLink},
            out              = {changed: [], preserved: [], skipped: []};

        for (const [relPath, status] of [
            ['.mcp.json',          mergeJsonMcpServers(workspace, '.mcp.json', 'mcpServers', standardEntries, fs, path)],
            ['.codex/config.toml', mergeCodexMcpServers(workspace, '.codex/config.toml', {codexNeuralBlock, codexMemoryBlock, useMemory}, fs, path)],
            ['.vscode/mcp.json',   mergeJsonMcpServers(workspace, '.vscode/mcp.json', 'servers', vscodeEntries, fs, path)],
            ['.cursor/mcp.json',   mergeJsonMcpServers(workspace, '.cursor/mcp.json', 'mcpServers', standardEntries, fs, path)]
        ]) {
            out[status].push(relPath);
        }

        return out
    };

export default {
    /**
     * @summary Creates missing project MCP configs and merges missing `neural-link` (plus `memory-core` when `useMemory` is enabled) into existing JSON and Codex TOML configs while preserving existing servers and top-level keys and skipping unparseable files with a warning.
     * @param {String}  workspace
     * @param {Object}  fs
     * @param {Object}  path
     * @param {Object}  [options={}]
     * @param {String}  [options.appName]
     * @param {Boolean} [options.useMemory=false]
     * @returns {String[]} The files it wrote or updated, relative to the workspace
     */
    writeMcpConfigs(workspace, fs, path, options = {}) {
        return syncMcpConfigs(workspace, fs, path, options).changed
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
     * @summary Writes the parts of the coding-agent layer a workspace lacks (`useAiClient`, harness pointer files, and
     * MCP configs) and reports which files changed, which were preserved, and which were skipped as unparseable.
     * @param {String}  workspace
     * @param {Object}  fs
     * @param {Object}  path
     * @param {Object}  [options={}]
     * @param {String}  [options.appName]
     * @param {Boolean} [options.useMemory=false]
     * @returns {{changed: String[], preserved: String[], skipped: String[]}} Files relative to the workspace
     */
    addMissingFiles(workspace, fs, path, {appName, useMemory = false} = {}) {
        const
            appsDir   = path.join(workspace, 'apps'),
            changed   = [],
            preserved = [],
            report    = (isWritten, file) => (isWritten ? changed : preserved).push(file);

        for (const app of fs.existsSync(appsDir) ? fs.readdirSync(appsDir) : []) {
            const configPath = path.join(appsDir, app, 'neo-config.json');

            if (!fs.existsSync(configPath)) {
                continue
            }

            const before    = fs.readFileSync(configPath, 'utf-8'),
                  neoConfig = JSON.parse(before),
                  isMissing = !('useAiClient' in neoConfig);

            if (isMissing) {
                neoConfig.useAiClient = AI_CLIENT_ENVIRONMENT;
                fs.writeFileSync(configPath, JSON.stringify(neoConfig, null, before.match(/^[ \t]+(?=")/m)?.[0] ?? 4));
            }

            report(isMissing, path.join('apps', app, 'neo-config.json'));
        }

        report(this.writeClaudeMd(workspace, fs, path), 'CLAUDE.md');
        report(this.writeGeminiMd(workspace, fs, path), 'GEMINI.md');

        const mcp = syncMcpConfigs(workspace, fs, path, {appName, useMemory});

        changed.push(...mcp.changed);
        preserved.push(...mcp.preserved);

        return {changed, preserved, skipped: mcp.skipped}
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
            before          = fs.readFileSync(packageJsonPath, 'utf-8'),
            packageJson     = JSON.parse(before),
            resolvedAppName = appName || packageJson.name || path.basename(workspace);

        packageJson.scripts         ??= {};
        packageJson.devDependencies ??= {};

        if (!packageJson.scripts.prepare && !packageJson.devDependencies['neo-agent-skills']) {
            Object.assign(packageJson.scripts, agentScripts);
            packageJson.devDependencies['neo-agent-skills'] = AGENT_SKILLS_RANGE;
            fs.writeFileSync(packageJsonPath, stringifyJsonPreservingStyle(before, packageJson, os.EOL));
            changed.push('package.json');
        }

        changed.push(...this.addMissingFiles(workspace, fs, path, {appName: resolvedAppName, useMemory}).changed);

        return changed
    },

    /**
     * @summary Refreshes an existing workspace's coding-agent layer (`--agent-only --sync`): upgrades stale
     * `neo-agent-skills` ranges without downgrading newer, `>=`, or custom specifiers, ensures `scripts.prepare` runs
     * `neo-agent-skills-materialize`, preserves `package.json` formatting, fills missing `useAiClient` / harness
     * pointer files / MCP server entries, and reports changed, preserved, and skipped files.
     * @param {String}  workspace
     * @param {Object}  fs
     * @param {Object}  os
     * @param {Object}  path
     * @param {Object}  [options={}]
     * @param {String}  [options.appName]
     * @param {Boolean} [options.useMemory=false]
     * @returns {{changed: String[], preserved: String[], skipped: String[]}} Files relative to the workspace
     */
    syncWorkspace(workspace, fs, os, path, {appName, useMemory = false} = {}) {
        const
            packageJsonPath = path.join(workspace, 'package.json'),
            before          = fs.readFileSync(packageJsonPath, 'utf-8'),
            packageJson     = JSON.parse(before),
            resolvedAppName = appName || packageJson.name || path.basename(workspace),
            scripts         = packageJson.scripts ??= {},
            owner           = packageJson.dependencies?.['neo-agent-skills'] && !packageJson.devDependencies?.['neo-agent-skills'] ? 'dependencies' : 'devDependencies',
            ranges          = packageJson[owner] ??= {},
            isStale         = shouldUpgradeSkillsRange(ranges['neo-agent-skills']),
            currentPrepare  = typeof scripts.prepare === 'string' ? scripts.prepare : '',
            needsPrepare    = !currentPrepare.includes('neo-agent-skills-materialize');

        if (isStale) {
            ranges['neo-agent-skills'] = AGENT_SKILLS_RANGE;
        }

        if (needsPrepare) {
            scripts.prepare = [currentPrepare.trim(), agentScripts.prepare].filter(Boolean).join(' && ');
        }

        const {changed, preserved, skipped} = this.addMissingFiles(workspace, fs, path, {appName: resolvedAppName, useMemory});

        if (isStale || needsPrepare) {
            fs.writeFileSync(packageJsonPath, stringifyJsonPreservingStyle(before, packageJson, os.EOL));
            changed.unshift('package.json');
        } else {
            preserved.unshift('package.json');
        }

        return {changed, preserved, skipped}
    }
};
