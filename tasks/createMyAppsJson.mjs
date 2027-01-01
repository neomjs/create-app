const
    defaultAppsJson = () => ({
        mainInput : './src/Main.mjs',
        mainOutput: 'main.js',

        workers: {
            app: {
                input : './src/worker/App.mjs',
                output: 'appworker.js'
            },
            canvas: {
                input : './src/worker/Canvas.mjs',
                output: 'canvasworker.js'
            },
            data: {
                input : './src/worker/Data.mjs',
                output: 'dataworker.js'
            },
            service: {
                input : './src/ServiceWorker.mjs',
                output: 'serviceworker.js'
            },
            task: {
                input : './src/worker/Task.mjs',
                output: 'taskworker.js'
            },
            vdom: {
                input : './src/worker/VDom.mjs',
                output: 'vdomworker.js'
            }
        },
        apps: [
            'Docs'
        ]
    }),
    appNameFromFolder = (folder, fs, path) => {
        const appFile = path.join(folder, 'app.mjs');

        if (fs.existsSync(appFile)) {
            const match = fs.readFileSync(appFile, 'utf8').match(/\bname\s*:\s*['"]([^'"]+)['"]/);

            if (match) {
                return match[1]
            }
        }

        const base = path.basename(folder);

        return base.charAt(0).toUpperCase() + base.slice(1)
    },
    discoverApps = (folder, fs, path) => {
        const appsDir = path.join(folder, 'apps');

        if (!fs.existsSync(appsDir)) {
            return []
        }

        return fs.readdirSync(appsDir, {withFileTypes: true})
            .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
            .map(entry => ({
                slug: entry.name.toLowerCase(),
                name: appNameFromFolder(path.join(appsDir, entry.name), fs, path)
            }))
    },
    backupPathFor = (file, fs) => {
        let candidate = `${file}.bak`,
            index     = 1;

        while (fs.existsSync(candidate)) {
            candidate = `${file}.bak.${index++}`
        }

        return candidate
    };

export default {
    init(appName, folder, fs, os, path) {
        const filePath = path.join(folder, 'buildScripts/myApps.json');

        let appsJson;

        if (fs.existsSync(filePath)) {
            appsJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } else {
            fs.mkdirSync(path.join(folder, 'buildScripts'), {recursive: true});

            appsJson = defaultAppsJson();
        }

        if (!appsJson.apps.includes(appName)) {
            appsJson.apps.push(appName);
            appsJson.apps.sort();
        }

        fs.writeFileSync(
            filePath,
            JSON.stringify(appsJson, null, 4) + os.EOL
        );
    },

    /**
     * @summary Restores or extends `buildScripts/myApps.json` from the app folders already in `folder`, without
     * scaffolding anything. A missing file starts from the default template; a custom `myApps.json` keeps its keys and
     * custom entries, gaining an entry for each `apps/<name>/` folder it does not list yet. An unreadable file is
     * moved aside to a backup before the list is rebuilt, so no user content is discarded.
     * @param {String} folder The workspace
     * @param {Object} fs
     * @param {Object} os
     * @param {Object} path
     * @returns {{added: String[], apps: String[], backup: String|null, changed: Boolean}}
     */
    sync(folder, fs, os, path) {
        const
            filePath   = path.join(folder, 'buildScripts/myApps.json'),
            discovered = discoverApps(folder, fs, path),
            existed    = fs.existsSync(filePath);
        let
            appsJson,
            backup = null;

        if (existed) {
            try {
                appsJson = JSON.parse(fs.readFileSync(filePath, 'utf8'))
            } catch {
                appsJson = null
            }

            if (!appsJson || !Array.isArray(appsJson.apps)) {
                backup = backupPathFor(filePath, fs);
                fs.renameSync(filePath, backup);
                appsJson = null
            }
        }

        const
            result = appsJson ?? defaultAppsJson(),
            slugs  = new Set(result.apps.map(name => String(name).toLowerCase())),
            added  = [];

        for (const {slug, name} of discovered) {
            if (!slugs.has(slug)) {
                result.apps.push(name);
                added.push(name);
                slugs.add(slug)
            }
        }

        if (added.length) {
            result.apps.sort()
        }

        const changed = !existed || backup !== null || added.length > 0;

        if (changed) {
            fs.mkdirSync(path.join(folder, 'buildScripts'), {recursive: true});
            fs.writeFileSync(filePath, JSON.stringify(result, null, 4) + os.EOL)
        }

        return {
            added,
            apps   : result.apps,
            backup : backup ? path.relative(folder, backup) : null,
            changed
        }
    }
};
