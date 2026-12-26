import {AI_CLIENT_ENVIRONMENT} from './createAgentLayer.mjs';

export default {
    /**
     * @summary Writes the app's boot settings. With the development client, each agent change lights up its component.
     * @param {String}   appName
     * @param {String}   folder
     * @param {Object}   fs
     * @param {String[]} mainThreadAddons
     * @param {Object}   os
     * @param {Object}   path
     * @param {String[]} themes
     * @param {String}   useSharedWorkers
     * @param {String}   useServiceWorker
     * @param {Boolean}  [agent=true] Let the app connect to the Neural Link in development, so a coding agent can verify it live
     */
    init(appName, folder, fs, mainThreadAddons, os, path, themes, useSharedWorkers, useServiceWorker, agent = true) {
        let neoConfig = {
            appPath       : `../../apps/${appName.toLowerCase()}/app.mjs`,
            basePath      : '../../',
            environment   : 'development',
            mainPath      : '../node_modules/neo.mjs/src/Main.mjs',
            workerBasePath: '../../node_modules/neo.mjs/src/worker/'
        };

        if (!(
            mainThreadAddons.includes('DragDrop')   &&
            mainThreadAddons.includes('Navigator')  &&
            mainThreadAddons.includes('Stylesheet') &&
            mainThreadAddons.length === 3)
        ) {
            neoConfig.mainThreadAddons = mainThreadAddons;
        }

        if (!themes.includes('all')) { // default value
            if (themes.includes('none')) {
                neoConfig.themes = [];
            } else {
                neoConfig.themes = themes;
            }
        }

        if (useSharedWorkers !== 'no') {
            neoConfig.useSharedWorkers = true;
        }

        if (useServiceWorker !== 'no') {
            neoConfig.useServiceWorker = true;
        }

        if (agent) {
            neoConfig.agentLights = true;
            neoConfig.useAiClient = AI_CLIENT_ENVIRONMENT;
        }

        let configs = Object.entries(neoConfig).sort((a, b) => a[0].localeCompare(b[0]));
        neoConfig = {};

        configs.forEach(([key, value]) => {
            neoConfig[key] = value;
        });

        fs.writeFileSync(path.join(folder, 'neo-config.json'), JSON.stringify(neoConfig, null, 4));
    }
};
