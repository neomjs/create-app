import {createHash}              from 'node:crypto';
import {shouldUpgradeSkillsRange}  from './createAgentLayer.mjs';
import {buildPackageJsonSpec,
        FIRST_RUN}                 from './createPackageJson.mjs';

const
    // Exact SHA-256 digests (normalized LF, trimmed) of historical create-app MicroLoader.mjs revisions.
    knownLegacyLoaderHashes = new Map([
        ['b57b95a82ec403db04dbbd196083efc71a7b742df196c1319bd5dd5ec2d9058f', 'legacy fetch loader'],
        ['ba45d5f3a641c1dc03a39a6d140ee394eb5af3e5f7e8cbcf14df3dd94aacf714', 'legacy theme-catalog loader']
    ]),

    // Whitespace-insensitive matchers for the 4-line legacy generated loaders (fetch or deprecated import assertions).
    legacyFetchLoaderRe  = /^fetch\(\s*['"]\.\/neo-config\.json['"]\s*\)\.then\(\s*r\s*=>\s*r\.json\(\)\s*\)\.then\(\s*d\s*=>\s*\{\s*(?:self|globalThis)\.Neo\s*=\s*\{\s*config\s*:\s*\{\s*\.\.\.d\s*\}\s*\};?\s*import\(\s*d\.mainPath\s*\);?\s*\}\s*\);?$/,
    legacyImportLoaderRe = /^import\(\s*(?:['"]\.\/neo-config\.json['"]\s*,\s*\{\s*(?:assert|with)\s*:\s*\{\s*type\s*:\s*['"]json['"]\s*\}\s*\}|new URL\(\s*['"]\.\/neo-config\.json['"]\s*,\s*document\.baseURI\s*\)\.href\s*,\s*\{\s*assert\s*:\s*\{\s*type\s*:\s*['"]json['"]\s*\}\s*\})\s*\)\.then\(\s*\(\s*\{\s*default\s*:\s*d\s*\}\s*\)\s*=>\s*\{\s*(?:self|globalThis)\.Neo\s*=\s*\{\s*config\s*:\s*\{\s*\.\.\.d\s*\}\s*\};?\s*import\(\s*d\.mainPath\s*\);?\s*\}\s*\);?$/,

    isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value),

    normalizeLoaderText = text => text.replaceAll('\r\n', '\n').trim(),

    sha256 = text => createHash('sha256').update(text).digest('hex'),

    sortKeys = obj => Object.fromEntries(
        Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))
    ),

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
     * user-added sibling or nested keys.
     * @param {Object}   currentObj
     * @param {Object}   targetObj
     * @param {String}   prefix
     * @param {Object[]} changes
     * @returns {{next: Object, changed: Boolean}}
     */
    mergeManagedOverrides = (currentObj, targetObj, prefix, changes) => {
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
                    const sub = mergeManagedOverrides(current ?? {}, targetVal, entryPath, changes);

                    if (sub.changed) {
                        next[key] = sub.next;
                        changed   = true;
                    }
                } else {
                    next[key] = structuredClone(targetVal);
                    changed   = true;
                    changes.push({path: entryPath, before: current, after: targetVal});
                }
            } else if (current !== targetVal) {
                next[key] = targetVal;
                changed   = true;
                changes.push({path: entryPath, before: current, after: targetVal});
            }
        }

        return {next, changed}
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
 * @summary Classifies an existing workspace `src/MicroLoader.mjs` as already canonical, a known older generated loader
 * that can be safely upgraded, or a locally customized file that must be preserved.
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

    if (legacyFetchLoaderRe.test(normalized)) {
        return {status: 'upgrade', variant: 'legacy fetch loader'}
    }

    if (legacyImportLoaderRe.test(normalized)) {
        return {status: 'upgrade', variant: 'legacy import loader'}
    }

    return {status: 'skipped-local-edits'}
}

/**
 * @summary Computes a deterministic, side-effect-free upgrade plan for an existing Neo.mjs workspace by comparing its
 * `package.json` and `src/MicroLoader.mjs` against the canonical workspace specification.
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
        packageChanges = [];

    // 1. Engine package version
    const
        neoOwner  = hasDepNeo ? 'dependencies' : 'devDependencies',
        neoBefore = pkg[neoOwner]['neo.mjs'],
        neoTarget = spec.dependencies['neo.mjs'];

    if (neoBefore !== neoTarget) {
        nextPkg[neoOwner]['neo.mjs'] = neoTarget;
        packageChanges.push({path: `${neoOwner}.neo.mjs`, before: neoBefore, after: neoTarget});
    }

    // 2. Managed devDependencies (first-run packages, opt-in agent skills, and already-installed build tools)
    const
        currentDeps    = isPlainObject(pkg.dependencies) ? pkg.dependencies : {},
        currentDevDeps = isPlainObject(pkg.devDependencies) ? pkg.devDependencies : {},
        devDepChanges  = [];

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
            skillsTarget     = spec.devDependencies['neo-agent-skills'];

        if (shouldUpgradeSkillsRange(skillsBefore, skillsTarget)) {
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
        }
    }

    for (const name of [...managedDevDepNames].sort((a, b) => a.localeCompare(b))) {
        const
            target   = FIRST_RUN.has(name) ? spec.devDependencies[name] : spec.neo.buildTools[name],
            inDevDep = Object.hasOwn(currentDevDeps, name),
            inDep    = Object.hasOwn(currentDeps, name);

        if (inDevDep) {
            if (currentDevDeps[name] !== target) {
                ensureDevDeps()[name] = target;
                devDepChanges.push({path: `devDependencies.${name}`, before: currentDevDeps[name], after: target});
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
    packageChanges.push(...devDepChanges);

    // 3. Deferred build tools under neo.buildTools
    const currentBuildTools = isPlainObject(pkg.neo?.buildTools) ? pkg.neo.buildTools : {};
    let addedBuildTool = false;

    for (const name of Object.keys(spec.neo.buildTools).sort((a, b) => a.localeCompare(b))) {
        const
            hasKey  = Object.hasOwn(currentBuildTools, name),
            current = hasKey ? currentBuildTools[name] : undefined,
            target  = spec.neo.buildTools[name];

        if (current !== target) {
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
        }
    }

    if (addedBuildTool && isPlainObject(nextPkg.neo?.buildTools)) {
        nextPkg.neo.buildTools = sortKeys(nextPkg.neo.buildTools);
    }

    // 4. Managed npm overrides (deep-merged to preserve user-added keys)
    const
        currentOverrides = isPlainObject(pkg.overrides) ? pkg.overrides : {},
        overrideChanges  = [],
        mergedOverrides  = mergeManagedOverrides(currentOverrides, spec.overrides, 'overrides', overrideChanges);

    if (mergedOverrides.changed) {
        nextPkg.overrides = mergedOverrides.next;
        packageChanges.push(...overrideChanges);
    }

    const nextPackageText = packageChanges.length > 0
        ? stringifyJsonPreservingStyle(beforePackageText, nextPkg, os.EOL)
        : null;

    // 5. Optional src/MicroLoader.mjs parity check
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

    const hasChanges = packageChanges.length > 0 || microLoader.status === 'upgrade';

    return {
        workspace,
        agent,
        packageJsonPath,
        packageChanges,
        nextPackageText,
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
        label = workspace || plan.workspace,
        lines = [];

    if (!plan.hasChanges) {
        if (plan.microLoader.status === 'skipped-local-edits') {
            lines.push(`Workspace upgrade plan${dryRun ? ' (dry-run)' : ''} for ${label}:`);
            lines.push('  src/MicroLoader.mjs:');
            lines.push('    skipped (local edits preserved)');
            lines.push('');
        }

        lines.push(`Workspace ${label} is already up to date — no changes needed.`);
        return lines.join('\n')
    }

    lines.push(`Workspace upgrade plan${dryRun ? ' (dry-run)' : ''} for ${label}:`);

    if (plan.packageChanges.length > 0) {
        lines.push('  package.json:');
        for (const change of plan.packageChanges) {
            lines.push(`    ${change.path}: ${formatValue(change.before)} → ${formatValue(change.after)}`);
        }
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
