import {toWorkspaceSlug} from './createAgentLayer.mjs';

/**
 * @summary Production deployment scaffolds for a workspace, each serving the `dist/production` build.
 *
 * A workspace that has one of the target's files already keeps it: deployment files belong to the project after
 * generation, so a repeated run reports them instead of overwriting them.
 * @member {Object}
 */
const TARGETS = {
    'github-pages': {
        files: [
            ['github-pages/deploy-pages.yml', '.github/workflows/deploy-pages.yml']
        ]
    },
    'cloudflare-pages': {
        files: [
            ['cloudflare-pages/wrangler.jsonc', 'wrangler.jsonc'],
            ['cloudflare-pages/_headers', '_headers']
        ]
    },
    'docker-nginx': {
        files: [
            ['docker-nginx/Dockerfile', 'Dockerfile'],
            ['docker-nginx/nginx.conf', 'nginx.conf']
        ]
    }
};

export default {
    /** @member {String[]} */
    targets: Object.keys(TARGETS),

    /**
     * @summary Writes the selected target's files, keeping any that already exist.
     * @param {String} workspace The workspace directory.
     * @param {String} target    One of `github-pages`, `cloudflare-pages` or `docker-nginx`.
     * @param {Object} fs
     * @param {Object} os
     * @param {Object} path
     * @param {Object} [options={}]
     * @param {String} [options.name] The workspace name for generated config identifiers; the folder name when omitted.
     * @returns {{written: String[], skipped: String[]}} Workspace-relative paths of the files written and kept.
     */
    init(workspace, target, fs, os, path, {name} = {}) {
        const config = TARGETS[target];

        if (!config) {
            throw new Error(`Unknown deploy target: ${target}. Choose one of: ${Object.keys(TARGETS).join(', ')}.`);
        }

        const
            slug   = toWorkspaceSlug(name || path.basename(workspace)),
            result = {written: [], skipped: []};

        for (const [source, destination] of config.files) {
            const file = path.join(workspace, destination);

            if (fs.existsSync(file)) {
                result.skipped.push(destination);
                continue;
            }

            const template = fs.readFileSync(new URL('../resources/deploy/' + source, import.meta.url), 'utf8');

            fs.mkdirSync(path.dirname(file), {recursive: true});
            fs.writeFileSync(file, template.replaceAll('__WORKSPACE_SLUG__', slug).replace(/\r?\n/g, os.EOL));
            result.written.push(destination);
        }

        return result
    }
};
