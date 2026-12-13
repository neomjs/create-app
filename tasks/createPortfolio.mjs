import fs from 'fs-extra';
import path from 'node:path';

/**
 * @summary Installs the portfolio view, editable profile and Pages publishing files in a new workspace.
 * @param {String} appName The application's Neo namespace.
 * @param {String} workspace The generated workspace directory.
 * @param {String} appPath The application's directory inside the workspace.
 */
export default function createPortfolio(appName, workspace, appPath) {
    const slug = appName.toLowerCase();
    const files = [
        ['app.html', path.join(appPath, 'index.html')],
        ['Viewport.mjs', path.join(appPath, 'view/Viewport.mjs')],
        ['profile.mjs', path.join(appPath, 'profile.mjs')],
        ['Viewport.css', path.join(workspace, 'resources/css/src/apps', slug, 'Viewport.css')],
        ['README.md', path.join(workspace, 'README.md')],
        ['index.html', path.join(workspace, 'index.html')],
        ['pages.yml', path.join(workspace, '.github/workflows/pages.yml')]
    ];

    for (const [source, destination] of files) {
        if (!fs.existsSync(destination)) {
            const template = fs.readFileSync(new URL('../resources/portfolio/' + source, import.meta.url), 'utf8');
            fs.outputFileSync(destination, template.replaceAll('__APP_NAME__', appName).replaceAll('__APP_PATH__', slug));
        }
    }
}
