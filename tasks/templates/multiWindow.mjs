import fs   from 'fs-extra';
import path from 'node:path';

/**
 * @summary Installs the SharedWorker multi-window workspace, shared live store, detachable inspector panel,
 * and child app entry files in a new workspace.
 * @param {String} appName   The application's Neo namespace.
 * @param {String} workspace The generated workspace directory.
 * @param {String} appPath   The application's directory inside the workspace.
 */
export default function createMultiWindow(appName, workspace, appPath) {
    const slug          = appName.toLowerCase();
    const workspaceName = path.basename(workspace);
    const files         = [
        ['app.html',               path.join(appPath, 'index.html')],
        ['SharedStore.mjs',        path.join(appPath, 'store/SharedStore.mjs')],
        ['ItemList.mjs',           path.join(appPath, 'view/ItemList.mjs')],
        ['DetachablePanel.mjs',    path.join(appPath, 'view/DetachablePanel.mjs')],
        ['Viewport.mjs',           path.join(appPath, 'view/Viewport.mjs')],
        ['ViewportController.mjs', path.join(appPath, 'view/ViewportController.mjs')],
        ['child-index.html',       path.join(appPath, 'childapps/detail/index.html')],
        ['child-app.mjs',          path.join(appPath, 'childapps/detail/app.mjs')],
        ['child-neo-config.json',  path.join(appPath, 'childapps/detail/neo-config.json')],
        ['ChildViewport.mjs',      path.join(appPath, 'childapps/detail/view/Viewport.mjs')],
        ['Viewport.css',           path.join(workspace, 'resources/css/src/apps', slug, 'Viewport.css')],
        ['DetachablePanel.css',    path.join(workspace, 'resources/css/src/apps', slug, 'DetachablePanel.css')],
        ['README.md',              path.join(workspace, 'README.md')],
        ['index.html',             path.join(workspace, 'index.html')]
    ];

    for (const [source, destination] of files) {
        if (!fs.existsSync(destination)) {
            const template = fs.readFileSync(new URL('../../resources/templates/multi-window/' + source, import.meta.url), 'utf8');
            fs.outputFileSync(
                destination,
                template
                    .replaceAll('__APP_NAME__', appName)
                    .replaceAll('__APP_PATH__', slug)
                    .replaceAll('__WORKSPACE__', workspaceName)
            );
        }
    }
}
