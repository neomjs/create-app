import createAgentApp    from './agentApp.mjs';
import createGridWorkbench from './gridWorkbench.mjs';
import createMultiWindow   from './multiWindow.mjs';
import createPortfolio     from '../createPortfolio.mjs';

/**
 * @summary Declarative starter registry: every template's defaults and generator in one place, so `tasks/neo-app.mjs`
 * dispatches generically and new starters land without touching its control flow.
 */
export const TEMPLATES = Object.freeze({
    portfolio: Object.freeze({
        name    : 'portfolio',
        summary : 'Portfolio starter with an editable profile, project list and GitHub Pages publishing.',
        defaults: Object.freeze({
            workspace       : 'portfolio',
            appName         : 'Portfolio',
            useSharedWorkers: 'no',
            themes          : 'neo-theme-neo-light'
        }),
        generate: createPortfolio
    }),
    'multi-window': Object.freeze({
        name    : 'multi-window',
        summary : 'SharedWorker multi-window workspace with one live store and a detachable inspector panel.',
        defaults: Object.freeze({
            workspace       : 'multi-window',
            appName         : 'MultiWindow',
            useSharedWorkers: 'yes',
            themes          : 'neo-theme-neo-light,neo-theme-neo-dark'
        }),
        generate: createMultiWindow
    }),
    'grid-workbench': Object.freeze({
        name    : 'grid-workbench',
        summary : '50,000-row Turbo-mode Grid with live search/filters, inline cell editing, and StoreHistory Undo/Redo.',
        defaults: Object.freeze({
            workspace       : 'grid-workbench',
            appName         : 'GridWorkbench',
            useSharedWorkers: 'no',
            themes          : 'neo-theme-neo-light,neo-theme-neo-dark'
        }),
        generate: createGridWorkbench
    }),
    'agent-app': Object.freeze({
        name          : 'agent-app',
        summary       : 'Neural Link live workspace: a multi-view state provider, data store and prompt cookbook.',
        requiresAgent : true,
        defaults      : Object.freeze({
            workspace       : 'agent-app',
            appName         : 'AgentApp',
            useSharedWorkers: 'no',
            themes          : 'all'
        }),
        generate: createAgentApp
    })
});

/**
 * @returns {Object[]} All registered template descriptors.
 */
export function listTemplates() {
    return Object.values(TEMPLATES);
}

/**
 * @param {String} name Template name.
 * @returns {Object} The template descriptor.
 */
export function getTemplate(name) {
    const template = TEMPLATES[name];

    if (!template) {
        const valid = listTemplates().map(template => template.name).join(', ');
        throw new Error(`Unknown template "${name}". Valid templates: ${valid}`);
    }

    return template;
}

/**
 * Fills in a template's defaults for any option the caller did not supply.
 * @param {String|Object} template Template name or descriptor.
 * @param {Object} programOpts Parsed CLI options; mutated and returned.
 * @returns {Object} The merged options.
 */
export function applyTemplateDefaults(template, programOpts) {
    const descriptor = typeof template === 'string' ? getTemplate(template) : template;

    for (const [key, value] of Object.entries(descriptor.defaults)) {
        programOpts[key] ??= value;
    }

    return programOpts;
}
