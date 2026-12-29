#!/usr/bin/env node
/**
 * @summary Contract checks for `--deploy`: each target writes its complete deploy config targeting
 * `dist/production`, works both for a new workspace and standalone against an existing one, validates as
 * YAML/JSON/nginx config, and keeps existing deploy files instead of overwriting them.
 */

import assert                    from 'node:assert/strict';
import {spawnSync}               from 'node:child_process';
import fs                        from 'node:fs';
import os                        from 'node:os';
import path                      from 'node:path';
import {fileURLToPath}           from 'node:url';
import createDeployConfig        from '../tasks/createDeployConfig.mjs';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    root      = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-deploy-')),
    bin       = path.join(root, 'bin'),
    exists    = (...parts) => fs.existsSync(path.join(root, ...parts)),
    read      = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf-8'),
    write     = (file, content) => {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, content)
    },
    scaffold  = (workspace, ...options) => spawnSync(process.execPath, [
        generator, '-w', workspace, '-n', 'MyApp', '-t', 'neo-theme-neo-light', '-u', 'no', '-s', 'false', '--no-agent', '--skip-install', ...options
    ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}}),
    deployExisting = (workspace, target) => spawnSync(process.execPath, [
        generator, '-w', workspace, '--deploy', target
    ], {cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}}),
    // Minimal YAML shape check: no tabs, consistent indentation, mapping or sequence lines only
    assertYaml = (text, label) => {
        assert.doesNotMatch(text, /\t/, `${label}: YAML holds no tabs`);

        for (const line of text.split('\n')) {
            if (!line.trim() || /^\s*#/.test(line)) continue;
            assert.match(line, /^\s*(?:-\s|[A-Za-z0-9_'"./$-][^:]*:(?:\s|$))/, `${label}: YAML line parses: ${line}`)
        }
    },
    // Minimal nginx shape check: balanced braces and a server block
    assertNginx = (text, label) => {
        let depth = 0;
        for (const char of text) {
            depth += char === '{' ? 1 : char === '}' ? -1 : 0;
            assert.ok(depth >= 0, `${label}: no stray closing brace`)
        }
        assert.equal(depth, 0, `${label}: braces balance`);
        assert.match(text, /^\s*server\s*\{/m, `${label}: has a server block`);
        assert.match(text, /listen\s+80;/, `${label}: listens on 80`)
    };

write(path.join(bin, 'npm'), '#!/bin/sh\nexit 0\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);

try {
    // ── github-pages: workflow builds dist/production and deploys with actions/deploy-pages ─────────────────────
    {
        const result = scaffold('gh', '--deploy', 'github-pages');

        assert.equal(result.status, 0, result.stderr);
        assert.ok(exists('gh', '.github/workflows/deploy-pages.yml'), 'deploy-pages.yml is written');

        const yaml = read('gh', '.github/workflows/deploy-pages.yml');

        assertYaml(yaml, 'deploy-pages.yml');
        assert.match(yaml, /^\s*-\s*run:\s*npm ci$/m, 'installs locked deps');
        assert.match(yaml, /run:\s*npm run build-all/, 'runs the production build');
        assert.match(yaml, /upload-pages-artifact@v4/, 'uploads the Pages artifact');
        assert.match(yaml, /path:\s*dist\/production/, 'publishes dist/production');
        assert.match(yaml, /actions\/deploy-pages@v4/, 'deploys with official actions/deploy-pages');
        assert.match(yaml, /^name:\s*Deploy to GitHub Pages$/m, 'has a workflow name')
    }

    // ── cloudflare-pages: wrangler.jsonc points assets.directory at dist/production, _headers serves .mjs ────────
    {
        const result = scaffold('cf', '--deploy', 'cloudflare-pages');

        assert.equal(result.status, 0, result.stderr);
        assert.ok(exists('cf', 'wrangler.jsonc'), 'wrangler.jsonc is written');
        assert.ok(exists('cf', '_headers'), '_headers is written');

        const config = JSON.parse(read('cf', 'wrangler.jsonc'));
        assert.equal(config.assets.directory, './dist/production', 'assets.directory points at dist/production');
        assert.equal(config.name, 'cf', 'name derives from the workspace folder');

        const headers = read('cf', '_headers');
        assert.match(headers, /\/\*\.mjs\b/, 'serves .mjs files');
        assert.match(headers, /Content-Type:\s*application\/javascript/, 'with a JavaScript MIME type');
        assert.match(headers, /Cache-Control:/, 'and caching headers');
        assert.match(headers, /\/chunks\/\*[\s\S]*immutable/, 'hashes chunks as immutable')
    }

    // ── docker-nginx: multi-stage build and nginx config with gzip, .mjs MIME and SPA fallback ──────────────────
    {
        const result = scaffold('dk', '--deploy', 'docker-nginx');

        assert.equal(result.status, 0, result.stderr);
        assert.ok(exists('dk', 'Dockerfile'), 'Dockerfile is written');
        assert.ok(exists('dk', 'nginx.conf'), 'nginx.conf is written');

        const dockerfile = read('dk', 'Dockerfile');
        assert.match(dockerfile, /^FROM node:\d+-alpine AS build$/m, 'has a Node build stage');
        assert.match(dockerfile, /RUN npm ci && npm run build-all/, 'builds the production bundle in the build stage');
        assert.match(dockerfile, /^FROM nginx:alpine$/m, 'serves from nginx:alpine');
        assert.match(dockerfile, /COPY --from=build \/app\/dist\/production \/usr\/share\/nginx\/html/, 'copies dist/production into nginx');

        const nginx = read('dk', 'nginx.conf');
        assertNginx(nginx, 'nginx.conf');
        assert.match(nginx, /gzip on;/, 'enables gzip');
        assert.match(nginx, /\\\.mjs\$[\s\S]*application\/javascript/, 'maps .mjs to application/javascript');
        assert.match(nginx, /try_files \$uri \$uri\/ \/index\.html;/, 'falls back to index.html')
    }

    // ── Standalone against an existing workspace (-w <dir>): adds only deploy files and exits ────────────────────
    {
        const workspace = path.join(root, 'existing');

        write(path.join(workspace, 'package.json'), JSON.stringify({name: 'existing', scripts: {}}));
        write(path.join(workspace, 'apps/demo/app.mjs'), '// app\n');

        const result = spawnSync(process.execPath, [generator, '-w', workspace, '--deploy', 'cloudflare-pages'], {
            cwd: root, encoding: 'utf-8', env: {...process.env, PATH: bin + path.delimiter + process.env.PATH}
        });

        assert.equal(result.status, 0, result.stderr);
        assert.ok(exists('existing', 'wrangler.jsonc'), 'writes wrangler.jsonc');
        assert.ok(exists('existing', '_headers'), 'writes _headers');
        assert.equal(read('existing', 'apps/demo/app.mjs'), '// app\n', 'touches nothing else');
        assert.deepEqual(JSON.parse(read('existing', 'package.json')).scripts, {}, 'leaves package.json alone');
        assert.match(result.stdout, /Added cloudflare-pages deploy config/, 'reports what it added');
        assert.equal(JSON.parse(read('existing', 'wrangler.jsonc')).name, 'existing', 'name derives from the workspace folder')
    }

    // ── Existing deploy files are kept, never silently clobbered ─────────────────────────────────────────────────
    {
        const edited = 'name: My custom workflow\n';

        write(path.join(root, 'gh', '.github/workflows/deploy-pages.yml'), edited);

        const result = deployExisting('gh', 'github-pages');

        assert.equal(result.status, 0, result.stderr);
        assert.equal(read('gh', '.github/workflows/deploy-pages.yml'), edited, 'an existing workflow is kept');
        assert.match(result.stdout, /Kept existing deploy config: \.github\/workflows\/deploy-pages\.yml/, 'prints a clear notice');

        write(path.join(root, 'dk', 'Dockerfile'), 'FROM scratch\n');

        const dockerRepeat = deployExisting('dk', 'docker-nginx');

        assert.equal(dockerRepeat.status, 0, dockerRepeat.stderr);
        assert.equal(read('dk', 'Dockerfile'), 'FROM scratch\n', 'an existing Dockerfile is kept');
        assert.match(dockerRepeat.stdout, /Kept existing deploy config: Dockerfile\n?/);

        write(path.join(root, 'cf', '_headers'), '/*\n  X-Custom: yes\n');

        const cfRepeat = deployExisting('cf', 'cloudflare-pages');

        assert.equal(cfRepeat.status, 0, cfRepeat.stderr);
        assert.equal(read('cf', '_headers'), '/*\n  X-Custom: yes\n', 'an existing _headers is kept');
        assert.ok(exists('cf', 'wrangler.jsonc'), 'and the missing sibling is still written')
    }

    // ── Unit: unknown target throws and writes nothing ───────────────────────────────────────────────────────────
    {
        const workspace = path.join(root, 'unknown');

        fs.mkdirSync(workspace, {recursive: true});
        assert.throws(() => createDeployConfig.init(workspace, 'vercel', fs, os, path), /Unknown deploy target/);
        assert.deepEqual(fs.readdirSync(workspace), [], 'writes no file for an unknown target');

        // The CLI rejects an unknown choice before writing
        const result = scaffold('unknowncli', '--deploy', 'vercel');
        assert.notEqual(result.status, 0, 'CLI rejects an unknown deploy target');
        assert.equal(exists('unknowncli'), false, 'and writes no workspace')
    }

    // ── Omitted --deploy emits no deploy files ───────────────────────────────────────────────────────────────────
    {
        const result = scaffold('plain');

        assert.equal(result.status, 0, result.stderr);
        for (const file of ['.github/workflows/deploy-pages.yml', 'wrangler.jsonc', '_headers', 'Dockerfile', 'nginx.conf']) {
            assert.equal(exists('plain', file), false, `without --deploy there is no ${file}`)
        }
    }
} finally {
    fs.rmSync(root, {recursive: true, force: true})
}

console.log('neo-app --deploy contract: ok');
