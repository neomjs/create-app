import fs   from 'fs-extra';
import path from 'node:path';

/**
 * @summary Installs the Kanban board starter: the board view, its controller, state provider, card model and store,
 * a stylesheet and the workspace entry files.
 * @param {String} appName The application's Neo namespace.
 * @param {String} workspace The generated workspace directory.
 * @param {String} appPath The application's directory inside the workspace.
 */
export default function createBoard(appName, workspace, appPath) {
    const slug = appName.toLowerCase();
    const files = [
        ['app.html',                   path.join(appPath, 'index.html')],
        ['Viewport.mjs',               path.join(appPath, 'view/Viewport.mjs')],
        ['ViewportController.mjs',     path.join(appPath, 'view/ViewportController.mjs')],
        ['ViewportStateProvider.mjs',  path.join(appPath, 'view/ViewportStateProvider.mjs')],
        ['BoardContainer.mjs',         path.join(appPath, 'view/BoardContainer.mjs')],
        ['TaskModel.mjs',              path.join(appPath, 'model/TaskModel.mjs')],
        ['TaskStore.mjs',              path.join(appPath, 'store/TaskStore.mjs')],
        ['Viewport.css',               path.join(workspace, 'resources/css/src/apps', slug, 'Viewport.css')],
        ['README.md',                  path.join(workspace, 'README.md')],
        ['index.html',                 path.join(workspace, 'index.html')]
    ];

    for (const [source, destination] of files) {
        if (!fs.existsSync(destination)) {
            const template = fs.readFileSync(new URL('../../resources/templates/board/' + source, import.meta.url), 'utf8');
            fs.outputFileSync(destination, template.replaceAll('__APP_NAME__', appName).replaceAll('__APP_PATH__', slug));
        }
    }
}
