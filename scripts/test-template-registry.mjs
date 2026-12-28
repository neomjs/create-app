#!/usr/bin/env node
/**
 * @summary Contract checks for the declarative template registry and `--list-templates`: lookup, unknown template
 * rejection, default-flag merging, and CLI listing output in non-TTY and TTY shells.
 */

import assert          from 'node:assert/strict';
import {spawnSync}     from 'node:child_process';
import fs              from 'node:fs';
import os              from 'node:os';
import path            from 'node:path';
import {fileURLToPath} from 'node:url';
import {applyTemplateDefaults,
        getTemplate,
        listTemplates,
        TEMPLATES}     from '../tasks/templates/registry.mjs';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-template-registry-'));

try {
    // ── Registry shape and valid lookup ──────────────────────────────────────────────────────────
    {
        assert.ok(Object.isFrozen(TEMPLATES), 'TEMPLATES is frozen');
        assert.ok(Object.isFrozen(TEMPLATES.portfolio), 'portfolio descriptor is frozen');

        const template = getTemplate('portfolio');

        assert.equal(template.name, 'portfolio');
        assert.equal(typeof template.summary, 'string');
        assert.equal(typeof template.generate, 'function');
        assert.deepEqual(listTemplates().map(t => t.name), ['portfolio'], 'portfolio is registered first');
    }

    // ── Unknown template rejection lists valid names ─────────────────────────────────────────────
    {
        assert.throws(() => getTemplate('not-a-template'), /Unknown template "not-a-template".*portfolio/);
    }

    // ── Default-flag merging keeps explicit values ───────────────────────────────────────────────
    {
        const merged = applyTemplateDefaults('portfolio', {appName: 'StudioPortfolio'});

        assert.equal(merged.appName, 'StudioPortfolio', 'explicit appName is kept');
        assert.equal(merged.workspace, 'portfolio', 'missing workspace gets the template default');
        assert.equal(merged.useSharedWorkers, 'no', 'missing useSharedWorkers gets the template default');
        assert.equal(merged.themes, 'neo-theme-neo-light', 'missing themes gets the template default');

        const descriptor = getTemplate('portfolio');
        assert.equal(applyTemplateDefaults(descriptor, {}).appName, 'Portfolio', 'descriptor input works too');
    }

    // ── --list-templates prints registered templates and exits 0 without prompting ───────────────
    {
        const result = spawnSync(process.execPath, [generator, '--list-templates'], {
            cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 5000
        });

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /portfolio:/);
        assert.match(result.stdout, /defaults: .*--workspace portfolio/);
        assert.deepEqual(fs.readdirSync(root), [], '--list-templates writes nothing');

        const json = spawnSync(process.execPath, [generator, '--list-templates', '--json'], {
            cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 5000
        });

        assert.equal(json.status, 0, json.stderr);

        const parsed = JSON.parse(json.stdout);
        assert.equal(parsed[0].name, 'portfolio');
        assert.equal(parsed[0].defaults.workspace, 'portfolio');
    }

    // ── --list-templates exits 0 in a TTY shell too ──────────────────────────────────────────────
    if (process.platform !== 'win32') {
        const script = spawnSync('script', ['-qec', `${process.execPath} ${generator} --list-templates`, '/dev/null'], {
            cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 5000
        });

        if (!script.error) {
            assert.equal(script.status, 0, script.stderr);
            assert.match(script.stdout, /portfolio:/);
        }
    }

    // ── Unknown template is rejected by the CLI with valid names ─────────────────────────────────
    {
        const rejected = spawnSync(process.execPath, [generator, '--template', 'not-a-template'], {
            cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 5000
        });

        assert.notEqual(rejected.status, 0, 'unknown template exits non-zero');
        assert.match(rejected.stderr, /portfolio/, 'rejection lists valid template names');
    }
} finally {
    fs.rmSync(root, {force: true, recursive: true});
}

console.log('template-registry: contract arms green.');
