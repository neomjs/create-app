import fs   from 'fs-extra';
import path from 'node:path';

/**
 * @summary Installs the 50,000-row Turbo Grid Workbench starter (model, Turbo store with `StoreHistory`, buffered
 * editable grid, viewport, controller, stylesheet, entry HTML, and README) in a new workspace.
 * @param {String} appName   The application's Neo namespace.
 * @param {String} workspace The generated workspace directory.
 * @param {String} appPath   The application's directory inside the workspace.
 */
export default function createGridWorkbench(appName, workspace, appPath) {
    const slug          = appName.toLowerCase();
    const workspaceName = path.basename(workspace);
    const files         = [
        ['app.html',               path.join(appPath, 'index.html')],
        ['MainModel.mjs',          path.join(appPath, 'model/MainModel.mjs')],
        ['MainStore.mjs',          path.join(appPath, 'store/MainStore.mjs')],
        ['GridContainer.mjs',      path.join(appPath, 'view/GridContainer.mjs')],
        ['Viewport.mjs',           path.join(appPath, 'view/Viewport.mjs')],
        ['ViewportController.mjs', path.join(appPath, 'view/ViewportController.mjs')],
        ['Viewport.css',           path.join(workspace, 'resources/css/src/apps', slug, 'Viewport.css')],
        ['README.md',              path.join(workspace, 'README.md')],
        ['index.html',             path.join(workspace, 'index.html')]
    ];

    for (const [source, destination] of files) {
        if (!fs.existsSync(destination)) {
            const template = fs.readFileSync(new URL('../../resources/templates/grid-workbench/' + source, import.meta.url), 'utf8');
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
