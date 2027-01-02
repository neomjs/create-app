import fs from 'fs-extra';
import path from 'node:path';

/**
 * @summary Installs the Neural-Link-ready multi-view workspace, the state provider, the items store and the prompt
 * cookbook in a new workspace.
 * @param {String} appName The application's Neo namespace.
 * @param {String} workspace The generated workspace directory.
 * @param {String} appPath The application's directory inside the workspace.
 */
export default function createAgentApp(appName, workspace, appPath) {
    const slug  = appName.toLowerCase();
    const files = [
        ['Viewport.mjs', path.join(appPath, 'view/Viewport.mjs')],
        ['ViewportController.mjs', path.join(appPath, 'view/ViewportController.mjs')],
        ['ViewportStateProvider.mjs', path.join(appPath, 'view/ViewportStateProvider.mjs')],
        ['ItemsStore.mjs', path.join(appPath, 'store/ItemsStore.mjs')],
        ['Viewport.css', path.join(workspace, 'resources/css/src/apps', slug, 'Viewport.css')],
        ['index.html', path.join(appPath, 'index.html')],
        ['AGENT_PROMPTS.md', path.join(workspace, 'AGENT_PROMPTS.md')],
        ['README.md', path.join(workspace, 'README.md')]
    ];

    for (const [source, destination] of files) {
        if (!fs.existsSync(destination)) {
            const template = fs.readFileSync(new URL('../../resources/templates/agent-app/' + source, import.meta.url), 'utf8');
            fs.outputFileSync(destination, template.replaceAll('__APP_NAME__', appName).replaceAll('__APP_PATH__', slug));
        }
    }
}
