/**
 * @summary Opens the installed engine's Docs app from the workspace: its page, its config and a two-line entry.
 *
 * The workspace keeps no copy of the app, so an engine update brings the new Docs along. The imported path is a
 * contract of the engine (its ADR 0049). A file that is already there stays as it is.
 */
export default {
    /**
     * @param {Object} fs
     * @param {Object} path
     * @param {String} workspace
     */
    init(fs, path, workspace) {
        const
            docsPath   = path.join(workspace, 'docs'),
            engineDocs = path.join(workspace, 'node_modules/neo.mjs/docs'),
            read       = file => fs.readFileSync(path.join(engineDocs, file), 'utf8'),
            files      = {
                'app.mjs': [
                    "import Viewport from '../node_modules/neo.mjs/docs/app/view/Viewport.mjs';",
                    '',
                    "export const onStart = () => Neo.app({mainView: Viewport, name: 'Docs'});",
                    ''
                ].join('\n'),
                'index.html'     : read('index.html'),
                'neo-config.json': JSON.stringify({
                    ...JSON.parse(read('neo-config.json')),
                    appPath       : '../../docs/app.mjs',
                    mainPath      : '../node_modules/neo.mjs/src/Main.mjs',
                    workerBasePath: '../node_modules/neo.mjs/src/worker/'
                }, null, 4)
            };

        fs.mkdirpSync(docsPath);

        for (const [file, content] of Object.entries(files)) {
            const target = path.join(docsPath, file);

            fs.existsSync(target) || fs.writeFileSync(target, content)
        }
    }
};
