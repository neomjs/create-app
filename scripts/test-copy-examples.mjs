#!/usr/bin/env node
/**
 * @summary Contract checks for `npm run copy-examples`: at every folder depth, a copied config's entry, worker base
 * path and engine imports resolve inside the workspace, and the datasets the examples read sit under its
 * resources/ — against the real copier and a throwaway workspace holding a stub engine package.
 */

import assert          from 'node:assert/strict';
import {execFileSync}  from 'node:child_process';
import fs              from 'node:fs';
import os              from 'node:os';
import path            from 'node:path';
import {fileURLToPath} from 'node:url';

const
    copier    = fileURLToPath(new URL('../resources/copyExamples.mjs', import.meta.url)),
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-copy-examples-')),
    engine    = path.join(workspace, 'node_modules', 'neo.mjs'),
    workerDir = path.join(engine, 'src', 'worker'),
    // depth 1 (examples/tableFiltering), depth 2 (most of the engine's examples) and depth 3
    examples  = ['tableFiltering', 'button/base', 'grid/bigData/fixed'],
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    };

try {
    examples.forEach(dir => {
        const folder = path.join(engine, 'examples', dir);

        write(path.join(folder, 'neo-config.json'), JSON.stringify({appPath: `examples/${dir}/app.mjs`}));
        write(path.join(folder, 'app.mjs'), `import Neo from '${'../'.repeat(dir.split('/').length + 1)}src/Neo.mjs';\n`)
    });

    write(path.join(engine, 'resources', 'examples', 'data', 'countries.json'), '[]');

    execFileSync(process.execPath, [copier], {cwd: workspace, stdio: 'pipe'});

    examples.forEach(dir => {
        const folder = path.join(workspace, 'examples', dir),
              config = JSON.parse(fs.readFileSync(path.join(folder, 'neo-config.json'), 'utf-8')),
              from   = fs.readFileSync(path.join(folder, 'app.mjs'), 'utf-8').match(/from '([^']+)'/)[1];

        // App.importApp() loads `../../${appPath}` relative to node_modules/neo.mjs/src/worker/
        assert.equal(path.resolve(workerDir, '../..', config.appPath), path.join(folder, 'app.mjs'), `${dir}: appPath`);
        assert.equal(path.resolve(folder, config.workerBasePath), workerDir, `${dir}: workerBasePath`);
        assert.equal(path.resolve(folder, from), path.join(engine, 'src', 'Neo.mjs'), `${dir}: engine import`)
    });

    assert.ok(fs.existsSync(path.join(workspace, 'resources', 'examples', 'data', 'countries.json')), 'shared datasets');

    console.log(`copy-examples: ${examples.length} depths resolve their entry, workers and imports; datasets copied`)
} finally {
    fs.rmSync(workspace, {force: true, recursive: true})
}
