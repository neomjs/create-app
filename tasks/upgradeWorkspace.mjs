import {createHash}              from 'node:crypto';
import {classifyVersionRange}      from './createAgentLayer.mjs';
import {ADD_BUILD_TOOLS,
        buildPackageJsonSpec,
        FIRST_RUN}                 from './createPackageJson.mjs';
import {buildServerScriptContent}  from './createServerScript.mjs';

const
    // Exact SHA-256 digests (normalized LF, trimmed) of every historical create-app resources/MicroLoader.mjs revision.
    knownLegacyLoaderHashes = new Map([
        ['b57b95a82ec403db04dbbd196083efc71a7b742df196c1319bd5dd5ec2d9058f', 'legacy fetch loader'],
        ['ba45d5f3a641c1dc03a39a6d140ee394eb5af3e5f7e8cbcf14df3dd94aacf714', 'legacy theme-catalog loader']
    ]),

    // Exact letter-for-letter npm script values written by earlier create-app releases (v3.1.0 through v14.0.0).
    // Only a script matching one of these exact lines upgrades to today's command; any owner-edited line stays untouched.
    knownLegacyScripts = new Map([
        ['add-config', new Set([
            'node ./node_modules/neo.mjs/buildScripts/addConfig.mjs'
        ])],
        ['add-reactive-tags', new Set([
            'node ./node_modules/neo.mjs/buildScripts/addReactiveTags.mjs'
        ])],
        ['build-all', new Set([
            'node ./node_modules/neo.mjs/buildScripts/build/all.mjs -n',
            'node ./node_modules/neo.mjs/buildScripts/buildAll.mjs -n'
        ])],
        ['build-all-questions', new Set([
            'node ./node_modules/neo.mjs/buildScripts/build/all.mjs',
            'node ./node_modules/neo.mjs/buildScripts/buildAll.mjs',
            'node ./buildScripts/buildAll.mjs'
        ])],
        ['build-dist-esm', new Set([
            'node ./node_modules/neo.mjs/buildScripts/build/esmodules.mjs',
            'node ./node_modules/neo.mjs/buildScripts/buildESModules.mjs'
        ])],
        ['build-highlightjs', new Set([
            'node ./node_modules/neo.mjs/buildScripts/build/highlightJs.mjs',
            'node ./node_modules/neo.mjs/buildScripts/buildHighlightJs.mjs'
        ])],
        ['build-themes', new Set([
            'node ./node_modules/neo.mjs/buildScripts/buildThemes.mjs'
        ])],
        ['build-threads', new Set([
            'node ./node_modules/neo.mjs/buildScripts/webpack/buildThreads.mjs'
        ])],
        ['bundle-mermaid', new Set([
            'node ./node_modules/neo.mjs/buildScripts/build/mermaid.mjs'
        ])],
        ['bundle-monaco', new Set([
            'node ./node_modules/neo.mjs/buildScripts/build/monaco.mjs'
        ])],
        ['bundle-parse5', new Set([
            'node ./node_modules/neo.mjs/buildScripts/bundleParse5.mjs'
        ])],
        ['check-reactive-tags', new Set([
            'node ./node_modules/neo.mjs/buildScripts/checkReactiveTags.mjs'
        ])],
        ['create-app', new Set([
            'node ./node_modules/neo.mjs/buildScripts/createApp.mjs'
        ])],
        ['create-app-minimal', new Set([
            'node ./node_modules/neo.mjs/buildScripts/createAppMinimal.mjs',
            'node ./node_modules/neo.mjs/createAppMinimal.mjs'
        ])],
        ['create-class', new Set([
            'node ./node_modules/neo.mjs/buildScripts/createClass.mjs'
        ])],
        ['create-component', new Set([
            'node ./node_modules/neo.mjs/buildScripts/createComponent.mjs'
        ])],
        ['generate-docs-json', new Set([
            'node ./node_modules/neo.mjs/buildScripts/docs/generateDocsJson.mjs',
            'node ./node_modules/neo.mjs/buildScripts/docs/jsdocx.mjs'
        ])],
        ['postinstall', new Set([
            'cd node_modules/neo.mjs && npm i && npm run bundle-parse5 && npm run bundle-marked',
            'cd node_modules/neo.mjs && npm i'
        ])],
        ['server-start', new Set([
            'webpack serve -c ./node_modules/neo.mjs/buildScripts/webpack/webpack.server.config.mjs --open',
            'webpack serve -c ./buildScripts/webpack/webpack.server.config.mjs --open',
            'webpack serve -c ./buildScripts/webpack.server.config.mjs'
        ])],
        ['watch-themes', new Set([
            'node ./node_modules/neo.mjs/buildScripts/watchThemes.mjs',
            'node ./buildScripts/watchThemes.mjs'
        ])]
    ]),

    isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value),

    normalizeLoaderText = text => text.replaceAll('\r\n', '\n').trim(),

    sha256 = text => createHash('sha256').update(text).digest('hex'),

    sortKeys = obj => Object.fromEntries(
        Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))
    ),

    keptReasonFor = status => {
        if (status === 'kept-newer') return 'kept, newer than ours';
        if (status === 'kept-local-script') return 'kept, local edits preserved';
        return 'kept, your own source'
    },

    formatValue = value => {
        if (value === undefined) {
            return '(missing)'
        }

        return typeof value === 'string' ? value : JSON.stringify(value)
    },

    stringifyJsonPreservingStyle = (before, data, fallbackEol = '\n') => {
        const
            indent = before.match(/^[ \t]+(?=")/m)?.[0] ?? 4,
            eol    = before.includes('\r\n') ? '\r\n' : (before.includes('\n') ? '\n' : fallbackEol);

        return JSON.stringify(data, null, indent).replaceAll('\n', eol) + eol
    },

    /**
     * @summary Recursively merges Neo-managed override entries into an existing `overrides` object without clobbering
     * user-added sibling/nested keys or downgrading newer/custom ranges.
     * @param {Object}   currentObj
     * @param {Object}   targetObj
     * @param {String}   prefix
     * @param {Object[]} changes
     * @param {Object[]} kept
     * @returns {{next: Object, changed: Boolean}}
     */
    mergeManagedOverrides = (currentObj, targetObj, prefix, changes, kept) => {
        const next = {...currentObj};
        let changed = false;

        for (const key of Object.keys(targetObj).sort((a, b) => a.localeCompare(b))) {
            const
                targetVal = targetObj[key],
                entryPath = `${prefix}.${key}`,
                hasKey    = Object.hasOwn(currentObj, key),
                current   = hasKey ? currentObj[key] : undefined;

            if (isPlainObject(targetVal)) {
                if (isPlainObject(current) || current === undefined) {
                    const sub = mergeManagedOverrides(current ?? {}, targetVal, entryPath, changes, kept);

                    if (sub.changed) {
                        next[key] = sub.next;
                        changed   = true;
                    }
                } else {
                    kept.push({path: entryPath, value: current, status: 'kept-custom', reason: keptReasonFor('kept-custom')});
                }
            } else {
                const status = classifyVersionRange(current, targetVal);

                if (status === 'upgrade') {
                    next[key] = targetVal;
                    changed   = true;
                    changes.push({path: entryPath, before: current, after: targetVal});
                } else if (status !== 'up-to-date') {
                    kept.push({path: entryPath, value: current, status, reason: keptReasonFor(status)});
                }
            }
        }

        return {next, changed}
    },

    /**
     * @summary Infers the lower-cased app folder name under `apps/` that a newly generated `buildScripts/server.mjs`
     * should open for an existing workspace.
     * @param {String} workspace
     * @param {Object} pkg
     * @param {Object} fs
     * @param {Object} path
     * @returns {String}
     */
    inferServerAppName = (workspace, pkg, fs, path) => {
        const
            pkgSlug = typeof pkg.name === 'string' && pkg.name.trim() ? pkg.name.trim().toLowerCase() : null,
            appsDir = path.join(workspace, 'apps');

        if (fs.existsSync(appsDir)) {
            const subdirs = fs.readdirSync(appsDir)
                .filter(entry => !entry.startsWith('.') && fs.statSync(path.join(appsDir, entry)).isDirectory())
                .sort((a, b) => a.localeCompare(b));

            const appDirs = subdirs.filter(entry =>
                fs.existsSync(path.join(appsDir, entry, 'neo-config.json')) ||
                fs.existsSync(path.join(appsDir, entry, 'index.html'))
            );

            const candidates = appDirs.length > 0 ? appDirs : subdirs;

            if (candidates.length > 0) {
                if (pkgSlug) {
                    const matched = candidates.find(entry => entry.toLowerCase() === pkgSlug);
                    if (matched) return matched
                }

                const nonDocs = candidates.find(entry => entry.toLowerCase() !== 'docs');
                return nonDocs || candidates[0]
            }
        }

        const myAppsPath = path.join(workspace, 'buildScripts/myApps.json');

        if (fs.existsSync(myAppsPath)) {
            try {
                const myApps = JSON.parse(fs.readFileSync(myAppsPath, 'utf-8'));

                if (Array.isArray(myApps?.apps)) {
                    const entries = myApps.apps
                        .filter(entry => typeof entry === 'string' && entry.trim().length > 0 && entry.toLowerCase() !== 'docs');

                    if (entries.length > 0) {
                        if (pkgSlug) {
                            const matched = entries.find(entry => entry.toLowerCase() === pkgSlug);
                            if (matched) return matched.toLowerCase()
                        }

                        return entries[0].toLowerCase()
                    }
                }
            } catch {
                // Ignore unparseable myApps.json and fall back to package name
            }
        }

        return pkgSlug || 'app'
    };

/**
 * @summary Detects whether an existing workspace has opted into the coding-agent layer via `neo-agent-skills` or the
 * workspace `prepare` materialization script.
 * @param {Object} packageJson
 * @returns {Boolean}
 */
export function hasAgentLayer(packageJson) {
    return Boolean(
        packageJson?.devDependencies?.['neo-agent-skills'] ||
        packageJson?.dependencies?.['neo-agent-skills'] ||
        (typeof packageJson?.scripts?.prepare === 'string' && packageJson.scripts.prepare.includes('neo-agent-skills-materialize'))
    )
}

/**
 * @summary Classifies an existing workspace `src/MicroLoader.mjs` as already canonical, a known historical generated
 * loader (matched by exact normalized SHA-256 digest), or a locally customized file that must be preserved.
 * @param {String} existingText
 * @param {String} canonicalText
 * @returns {{status: 'up-to-date'|'upgrade'|'skipped-local-edits', variant?: String}}
 */
export function classifyMicroLoader(existingText, canonicalText) {
    const
        normalized          = normalizeLoaderText(existingText),
        normalizedCanonical = normalizeLoaderText(canonicalText);

    if (normalized === normalizedCanonical) {
        return {status: 'up-to-date'}
    }

    const digestVariant = knownLegacyLoaderHashes.get(sha256(normalized));

    if (digestVariant) {
        return {status: 'upgrade', variant: digestVariant}
    }

    return {status: 'skipped-local-edits'}
}

/**
 * @summary Computes a deterministic, side-effect-free upgrade plan for an existing Neo.mjs workspace by comparing its
 * `package.json`, workspace helper scripts (`buildScripts/`), and `src/MicroLoader.mjs` against the canonical workspace
 * specification without ever downgrading newer ranges or overwriting custom sources/scripts.
 * @param {String} workspace
 * @param {Object} fs
 * @param {Object} os
 * @param {Object} path
 * @param {String} tasksDir
 * @returns {Object}
 */
export function planUpgrade(workspace, fs, os, path, tasksDir) {
    const packageJsonPath = path.join(workspace, 'package.json');

    if (!fs.existsSync(packageJsonPath)) {
        throw new Error(`neo-app --upgrade: ${workspace} has no package.json; name an existing workspace with -w.`)
    }

    const beforePackageText = fs.readFileSync(packageJsonPath, 'utf-8');
    let pkg;

    try {
        pkg = JSON.parse(beforePackageText);
    } catch {
        throw new Error(`neo-app --upgrade: ${packageJsonPath} is not valid JSON.`)
    }

    if (!isPlainObject(pkg)) {
        throw new Error(`neo-app --upgrade: ${packageJsonPath} must contain a JSON object.`)
    }

    const
        hasDepNeo    = typeof pkg.dependencies?.['neo.mjs'] === 'string' && pkg.dependencies['neo.mjs'].trim().length > 0,
        hasDevDepNeo = typeof pkg.devDependencies?.['neo.mjs'] === 'string' && pkg.devDependencies['neo.mjs'].trim().length > 0;

    if (!hasDepNeo && !hasDevDepNeo) {
        throw new Error(`neo-app --upgrade: ${workspace} does not appear to be a Neo.mjs workspace (package.json has no neo.mjs dependency).`)
    }

    const
        agent          = hasAgentLayer(pkg),
        spec           = buildPackageJsonSpec(pkg.name || 'workspace', agent),
        nextPkg        = structuredClone(pkg),
        packageChanges = [],
        packageKept    = [];

    // 1. Engine package version (never downgrade newer or custom specifiers)
    const
        neoOwner  = hasDepNeo ? 'dependencies' : 'devDependencies',
        neoBefore = pkg[neoOwner]['neo.mjs'],
        neoTarget = spec.dependencies['neo.mjs'],
        neoStatus = classifyVersionRange(neoBefore, neoTarget);

    if (neoStatus === 'upgrade') {
        nextPkg[neoOwner]['neo.mjs'] = neoTarget;
        packageChanges.push({path: `${neoOwner}.neo.mjs`, before: neoBefore, after: neoTarget});
    } else if (neoStatus !== 'up-to-date') {
        packageKept.push({path: `${neoOwner}.neo.mjs`, value: neoBefore, status: neoStatus, reason: keptReasonFor(neoStatus)});
    }

    // 2. Managed devDependencies (first-run packages, opt-in agent skills, and already-installed build tools)
    const
        currentDeps    = isPlainObject(pkg.dependencies) ? pkg.dependencies : {},
        currentDevDeps = isPlainObject(pkg.devDependencies) ? pkg.devDependencies : {},
        devDepChanges  = [],
        devDepKept     = [];

    let addedDevDep = false;

    const ensureDevDeps = () => {
        if (!isPlainObject(nextPkg.devDependencies)) {
            nextPkg.devDependencies = {};
        }
        return nextPkg.devDependencies
    };

    const managedDevDepNames = new Set([...FIRST_RUN]);

    for (const name of Object.keys(spec.neo.buildTools)) {
        if (Object.hasOwn(currentDevDeps, name)) {
            managedDevDepNames.add(name);
        }
    }

    if (agent) {
        const
            skillsInDepsOnly = Object.hasOwn(currentDeps, 'neo-agent-skills') && !Object.hasOwn(currentDevDeps, 'neo-agent-skills'),
            skillsOwner      = skillsInDepsOnly ? 'dependencies' : 'devDependencies',
            skillsBefore     = skillsInDepsOnly ? currentDeps['neo-agent-skills'] : currentDevDeps['neo-agent-skills'],
            skillsTarget     = spec.devDependencies['neo-agent-skills'],
            skillsStatus     = classifyVersionRange(skillsBefore, skillsTarget);

        if (skillsStatus === 'upgrade') {
            if (skillsOwner === 'dependencies') {
                nextPkg.dependencies['neo-agent-skills'] = skillsTarget;
                packageChanges.push({path: 'dependencies.neo-agent-skills', before: skillsBefore, after: skillsTarget});
            } else {
                const targetDevDeps = ensureDevDeps();
                if (!Object.hasOwn(currentDevDeps, 'neo-agent-skills')) {
                    addedDevDep = true;
                }
                targetDevDeps['neo-agent-skills'] = skillsTarget;
                devDepChanges.push({path: 'devDependencies.neo-agent-skills', before: skillsBefore, after: skillsTarget});
            }
        } else if (skillsStatus !== 'up-to-date') {
            const keptEntry = {path: `${skillsOwner}.neo-agent-skills`, value: skillsBefore, status: skillsStatus, reason: keptReasonFor(skillsStatus)};
            if (skillsOwner === 'dependencies') {
                packageKept.push(keptEntry);
            } else {
                devDepKept.push(keptEntry);
            }
        }
    }

    for (const name of [...managedDevDepNames].sort((a, b) => a.localeCompare(b))) {
        const
            target   = FIRST_RUN.has(name) ? spec.devDependencies[name] : spec.neo.buildTools[name],
            inDevDep = Object.hasOwn(currentDevDeps, name),
            inDep    = Object.hasOwn(currentDeps, name);

        if (inDevDep) {
            const status = classifyVersionRange(currentDevDeps[name], target);

            if (status === 'upgrade') {
                ensureDevDeps()[name] = target;
                devDepChanges.push({path: `devDependencies.${name}`, before: currentDevDeps[name], after: target});
            } else if (status !== 'up-to-date') {
                devDepKept.push({path: `devDependencies.${name}`, value: currentDevDeps[name], status, reason: keptReasonFor(status)});
            }
        } else if (FIRST_RUN.has(name) && !inDep) {
            ensureDevDeps()[name] = target;
            addedDevDep = true;
            devDepChanges.push({path: `devDependencies.${name}`, before: undefined, after: target});
        }
    }

    if (addedDevDep && isPlainObject(nextPkg.devDependencies)) {
        nextPkg.devDependencies = sortKeys(nextPkg.devDependencies);
    }

    devDepChanges.sort((a, b) => a.path.localeCompare(b.path));
    devDepKept.sort((a, b) => a.path.localeCompare(b.path));
    packageChanges.push(...devDepChanges);
    packageKept.push(...devDepKept);

    // 3. Deferred build tools under neo.buildTools
    const
        hadBuildToolsBlock = isPlainObject(pkg.neo?.buildTools),
        currentBuildTools  = hadBuildToolsBlock ? pkg.neo.buildTools : {};

    let addedBuildTool = false;

    for (const name of Object.keys(spec.neo.buildTools).sort((a, b) => a.localeCompare(b))) {
        const
            hasKey  = Object.hasOwn(currentBuildTools, name),
            current = hasKey ? currentBuildTools[name] : undefined,
            target  = spec.neo.buildTools[name],
            status  = classifyVersionRange(current, target);

        if (status === 'upgrade') {
            if (!isPlainObject(nextPkg.neo)) {
                nextPkg.neo = {};
            }
            if (!isPlainObject(nextPkg.neo.buildTools)) {
                nextPkg.neo.buildTools = {};
            }
            if (!hasKey) {
                addedBuildTool = true;
            }
            nextPkg.neo.buildTools[name] = target;
            packageChanges.push({path: `neo.buildTools.${name}`, before: current, after: target});
        } else if (status !== 'up-to-date') {
            packageKept.push({path: `neo.buildTools.${name}`, value: current, status, reason: keptReasonFor(status)});
        }
    }

    if (addedBuildTool && isPlainObject(nextPkg.neo?.buildTools)) {
        nextPkg.neo.buildTools = sortKeys(nextPkg.neo.buildTools);
    }

    // 4. Managed npm overrides (deep-merged to preserve user-added keys and never downgrade)
    const
        currentOverrides = isPlainObject(pkg.overrides) ? pkg.overrides : {},
        overrideChanges  = [],
        overrideKept     = [],
        mergedOverrides  = mergeManagedOverrides(currentOverrides, spec.overrides, 'overrides', overrideChanges, overrideKept);

    if (mergedOverrides.changed) {
        nextPkg.overrides = mergedOverrides.next;
        packageChanges.push(...overrideChanges);
    }
    packageKept.push(...overrideKept);

    // 5. Known historical generated npm scripts (exact letter-for-letter match upgrades; owner edits stay untouched)
    const
        currentScripts = isPlainObject(pkg.scripts) ? pkg.scripts : {},
        scriptChanges  = [],
        scriptKept     = [];

    let addedScript = false;

    const ensureScripts = () => {
        if (!isPlainObject(nextPkg.scripts)) {
            nextPkg.scripts = {};
        }
        return nextPkg.scripts
    };

    for (const key of Object.keys(spec.scripts).sort((a, b) => a.localeCompare(b))) {
        if (!Object.hasOwn(currentScripts, key)) {
            continue
        }

        const
            current = currentScripts[key],
            target  = spec.scripts[key];

        if (current === target) {
            continue
        }

        if (typeof current === 'string' && knownLegacyScripts.get(key)?.has(current)) {
            ensureScripts()[key] = target;
            scriptChanges.push({path: `scripts.${key}`, before: current, after: target});
        } else {
            scriptKept.push({
                path  : `scripts.${key}`,
                value : current,
                status: 'kept-local-script',
                reason: keptReasonFor('kept-local-script')
            });
        }
    }

    const nextScriptsView = isPlainObject(nextPkg.scripts) ? nextPkg.scripts : {};

    // Ensure companion scripts required by upgraded commands or newly introduced deferred buildTools exist
    const referencesAddBuildTools = Object.values(nextScriptsView).some(
        cmd => typeof cmd === 'string' && cmd.includes(ADD_BUILD_TOOLS)
    );

    if (!Object.hasOwn(nextScriptsView, 'add-build-tools') && (referencesAddBuildTools || !hadBuildToolsBlock)) {
        ensureScripts()['add-build-tools'] = ADD_BUILD_TOOLS;
        addedScript = true;
        scriptChanges.push({path: 'scripts.add-build-tools', before: undefined, after: ADD_BUILD_TOOLS});
    }

    if (nextPkg.scripts?.postinstall === spec.scripts.postinstall) {
        for (const requiredScript of ['bundle-parse5', 'bundle-marked']) {
            if (!Object.hasOwn(nextPkg.scripts, requiredScript)) {
                ensureScripts()[requiredScript] = spec.scripts[requiredScript];
                addedScript = true;
                scriptChanges.push({path: `scripts.${requiredScript}`, before: undefined, after: spec.scripts[requiredScript]});
            }
        }
    }

    if (addedScript && isPlainObject(nextPkg.scripts)) {
        nextPkg.scripts = sortKeys(nextPkg.scripts);
    }

    scriptChanges.sort((a, b) => a.path.localeCompare(b.path));
    scriptKept.sort((a, b) => a.path.localeCompare(b.path));
    packageChanges.push(...scriptChanges);
    packageKept.push(...scriptKept);

    const nextPackageText = packageChanges.length > 0
        ? stringifyJsonPreservingStyle(beforePackageText, nextPkg, os.EOL)
        : null;

    // 6. Companion workspace helper scripts referenced by canonical package.json scripts (created only when absent)
    const
        helperFiles  = [],
        finalScripts = isPlainObject(nextPkg.scripts) ? nextPkg.scripts : {};

    const serverScriptPath = path.join(workspace, 'buildScripts/server.mjs');

    if (finalScripts['server-start'] === spec.scripts['server-start'] && !fs.existsSync(serverScriptPath)) {
        const appName = inferServerAppName(workspace, nextPkg, fs, path);

        helperFiles.push({
            relPath    : 'buildScripts/server.mjs',
            path       : serverScriptPath,
            dir        : path.dirname(serverScriptPath),
            description: `generated server script (apps/${encodeURIComponent(appName.toLowerCase())}/)`,
            content    : buildServerScriptContent(appName, os.EOL)
        });
    }

    const
        addBuildToolsPath       = path.join(workspace, 'buildScripts/addBuildTools.mjs'),
        needsAddBuildToolsFile  = Object.values(finalScripts).some(
            cmd => typeof cmd === 'string' && cmd.includes(ADD_BUILD_TOOLS)
        );

    if (needsAddBuildToolsFile && !fs.existsSync(addBuildToolsPath)) {
        helperFiles.push({
            relPath    : 'buildScripts/addBuildTools.mjs',
            path       : addBuildToolsPath,
            dir        : path.dirname(addBuildToolsPath),
            description: 'canonical resources/addBuildTools.mjs',
            content    : fs.readFileSync(path.join(tasksDir, '../resources/addBuildTools.mjs'), 'utf-8')
        });
    }

    const copyExamplesPath = path.join(workspace, 'buildScripts/copyExamples.mjs');

    if (finalScripts['copy-examples'] === spec.scripts['copy-examples'] && !fs.existsSync(copyExamplesPath)) {
        helperFiles.push({
            relPath    : 'buildScripts/copyExamples.mjs',
            path       : copyExamplesPath,
            dir        : path.dirname(copyExamplesPath),
            description: 'canonical resources/copyExamples.mjs',
            content    : fs.readFileSync(path.join(tasksDir, '../resources/copyExamples.mjs'), 'utf-8')
        });
    }

    // 7. Optional src/MicroLoader.mjs parity check
    const
        loaderPath          = path.join(workspace, 'src/MicroLoader.mjs'),
        canonicalLoaderPath = path.join(tasksDir, '../resources/MicroLoader.mjs');

    let microLoader = {
        path       : loaderPath,
        status     : 'absent',
        variant    : null,
        nextContent: null
    };

    if (fs.existsSync(loaderPath)) {
        const
            existingLoader  = fs.readFileSync(loaderPath, 'utf-8'),
            canonicalLoader = fs.readFileSync(canonicalLoaderPath, 'utf-8'),
            classification  = classifyMicroLoader(existingLoader, canonicalLoader);

        microLoader = {
            path       : loaderPath,
            status     : classification.status,
            variant    : classification.variant ?? null,
            nextContent: classification.status === 'upgrade' ? canonicalLoader : null
        };
    }

    const hasChanges = packageChanges.length > 0 || helperFiles.length > 0 || microLoader.status === 'upgrade';

    return {
        workspace,
        agent,
        packageJsonPath,
        packageChanges,
        packageKept,
        nextPackageText,
        helperFiles,
        microLoader,
        hasChanges
    }
}

/**
 * @summary Formats a computed workspace upgrade plan into deterministic, human-readable lines.
 * @param {Object}  plan
 * @param {Object}  [options={}]
 * @param {Boolean} [options.dryRun=false]
 * @param {String}  [options.workspace]
 * @returns {String}
 */
export function formatPlan(plan, {dryRun = false, workspace} = {}) {
    const
        label    = workspace || plan.workspace,
        keptList = plan.packageKept ?? [],
        helpers  = plan.helperFiles ?? [],
        lines    = [];

    if (!plan.hasChanges) {
        if (keptList.length > 0 || plan.microLoader.status === 'skipped-local-edits') {
            lines.push(`Workspace upgrade plan${dryRun ? ' (dry-run)' : ''} for ${label}:`);

            if (keptList.length > 0) {
                lines.push('  package.json:');
                for (const item of keptList) {
                    lines.push(`    ${item.path}: ${formatValue(item.value)} (${item.reason})`);
                }
            }

            if (plan.microLoader.status === 'skipped-local-edits') {
                lines.push('  src/MicroLoader.mjs:');
                lines.push('    skipped (local edits preserved)');
            }

            lines.push('');
        }

        lines.push(`Workspace ${label} is already up to date — no changes needed.`);
        return lines.join('\n')
    }

    lines.push(`Workspace upgrade plan${dryRun ? ' (dry-run)' : ''} for ${label}:`);

    if (plan.packageChanges.length > 0 || keptList.length > 0) {
        lines.push('  package.json:');
        for (const change of plan.packageChanges) {
            lines.push(`    ${change.path}: ${formatValue(change.before)} → ${formatValue(change.after)}`);
        }
        for (const item of keptList) {
            lines.push(`    ${item.path}: ${formatValue(item.value)} (${item.reason})`);
        }
    }

    for (const file of helpers) {
        lines.push(`  ${file.relPath}:`);
        lines.push(`    (missing) → ${file.description}`);
    }

    if (plan.microLoader.status === 'upgrade') {
        lines.push('  src/MicroLoader.mjs:');
        lines.push(`    ${plan.microLoader.variant} → canonical resources/MicroLoader.mjs`);
    } else if (plan.microLoader.status === 'skipped-local-edits') {
        lines.push('  src/MicroLoader.mjs:');
        lines.push('    skipped (local edits preserved)');
    }

    if (dryRun) {
        lines.push('');
        lines.push('Dry run: no files were modified and npm install was not run.');
    }

    return lines.join('\n')
}

/**
 * @summary Applies a computed workspace upgrade plan to disk, writing only files with pending updates.
 * @param {Object} plan
 * @param {Object} fs
 * @returns {String[]} Workspace-relative file paths written
 */
export function applyPlan(plan, fs) {
    const written = [];

    if (plan.nextPackageText !== null) {
        fs.writeFileSync(plan.packageJsonPath, plan.nextPackageText);
        written.push('package.json');
    }

    for (const file of plan.helperFiles ?? []) {
        fs.mkdirSync(file.dir, {recursive: true});
        fs.writeFileSync(file.path, file.content);
        written.push(file.relPath);
    }

    if (plan.microLoader.status === 'upgrade' && plan.microLoader.nextContent !== null) {
        fs.writeFileSync(plan.microLoader.path, plan.microLoader.nextContent);
        written.push('src/MicroLoader.mjs');
    }

    return written
}

export default {
    applyPlan,
    classifyMicroLoader,
    formatPlan,
    hasAgentLayer,
    planUpgrade
};
