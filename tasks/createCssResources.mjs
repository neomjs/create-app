export default {
    /**
     * @summary Creates the app's `resources/css/src/apps/<app>` folder. Its theme folders wait for the engine's theme
     * build, which names them: {@link #initThemes}.
     * @param {String} appName
     * @param {String} workspace
     * @param {Object} fs
     * @param {Object} os
     * @param {Object} path
     */
    init(appName, workspace, fs, os, path) {
        fs.mkdirpSync(path.join(workspace, 'resources/css/src/apps', appName.toLowerCase()))
    },

    /**
     * @summary Creates `apps/<app>` in each folder the selected themes map to, so a sheet placed there is built. The
     * engine's theme build writes the map, and nothing is seeded: plain CSS has no `@import` chain to start.
     * @param {String}   appName
     * @param {String}   workspace
     * @param {String[]} themes The app's theme classes; `none`, which the map lacks, adds no folder
     * @param {Object}   mapped The `themes` of the workspace's `resources/theme-map.json`: each theme class's folders
     * @param {Object}   fs
     * @param {Object}   path
     */
    initThemes(appName, workspace, themes, mapped, fs, path) {
        new Set(themes.flatMap(theme => mapped[theme] ?? [])).forEach(folder => {
            fs.mkdirpSync(path.join(workspace, 'resources/css', folder, 'apps', appName.toLowerCase()))
        })
    }
};
