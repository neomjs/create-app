#!/usr/bin/env node
/**
 * @summary Live Chromium E2E verification for `--template grid-workbench`:
 * desktop dark/light theme startup (`neo-theme-neo-dark` / `neo-theme-neo-light`),
 * decimal unit-price editing (`12.50` leaving via cell click -> `$12.50` & `$925.00`, `1.5` via Enter -> `$1.50`),
 * unbounded quantity editing (`900` without clamping), `StoreHistory` Undo/Redo,
 * unified `onFilterChange` search/category/status filtering, empty-search state + Clear Filters reset,
 * and optional `dist/production` verification + screenshot capture.
 */

import assert             from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import fs                 from 'node:fs';
import {createRequire}    from 'node:module';
import net                from 'node:net';
import os                 from 'node:os';
import path               from 'node:path';
import {fileURLToPath}    from 'node:url';

const
    generator = fileURLToPath(new URL('../tasks/neo-app.mjs', import.meta.url)),
    args      = process.argv.slice(2),
    flagValue = name => {
        const index = args.indexOf(name);
        return index > -1 ? args[index + 1] : null
    },
    hasFlag   = name => args.includes(name);

const
    existingWorkspace = flagValue('--workspace'),
    screenshotDir     = flagValue('--screenshots'),
    appSlug           = (flagValue('--app-slug') || 'gridworkbench').toLowerCase(),
    buildAll          = hasFlag('--build-all'),
    tempRoot          = existingWorkspace ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-gw-e2e-')),
    workspace         = existingWorkspace ? path.resolve(existingWorkspace) : path.join(tempRoot, 'grid-workbench');

/** @summary Finds an unused local TCP port for the workspace file server. */
function findFreePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();

        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const {port} = server.address();
            server.close(() => resolve(port))
        })
    })
}

/** @summary Waits until the local HTTP server answers 200 on the given URL. */
async function waitForServer(url, timeoutMs=30000) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        try {
            const response = await fetch(url);
            if (response.ok) return
        } catch {
            // server still starting
        }
        await new Promise(resolve => setTimeout(resolve, 150))
    }

    throw new Error(`Timed out waiting for ${url}`)
}

/** @summary Starts the generated workspace's own static file server on a free loopback port. */
async function startServer(dir) {
    const port  = await findFreePort();
    const child = spawn(process.execPath, ['./buildScripts/server.mjs', '--no-open', '--port', String(port)], {
        cwd  : dir,
        stdio: ['ignore', 'pipe', 'pipe']
    });

    let stderr = '';
    child.stderr.on('data', chunk => {stderr += chunk});

    const baseUrl = `http://127.0.0.1:${port}`;
    await waitForServer(`${baseUrl}/apps/${appSlug}/`).catch(error => {
        child.kill('SIGTERM');
        throw new Error(`${error.message}\n${stderr}`)
    });

    return {
        baseUrl,
        stop: () => new Promise(resolve => {
            if (child.exitCode !== null) return resolve();
            child.once('exit', resolve);
            child.kill('SIGTERM');
            setTimeout(() => child.kill('SIGKILL'), 2000).unref()
        })
    }
}

/** @summary Loads Playwright's `chromium` launcher from the generated workspace or ambient Node resolution. */
async function loadChromium(workspaceDir) {
    const candidates = [
        () => createRequire(path.join(workspaceDir, 'package.json'))('@playwright/test'),
        () => createRequire(path.join(workspaceDir, 'package.json'))('playwright'),
        () => import('playwright'),
        () => import('@playwright/test')
    ];

    for (const loader of candidates) {
        try {
            const mod = await loader();
            if (mod?.chromium) return mod.chromium
        } catch {
            // try next candidate
        }
    }

    throw new Error('Could not resolve Playwright (@playwright/test or playwright). Run with --build-all or install Playwright.')
}

/** @summary Attaches console and uncaught error collectors to a Playwright page. */
function trackErrors(page, label) {
    const errors = [];

    page.on('pageerror', error => errors.push(`${label} pageerror: ${error.message}`));
    page.on('console', msg => {
        if (msg.type() === 'error') {
            errors.push(`${label} console.error: ${msg.text()}`)
        }
    });

    return errors
}

/** @summary Waits until the 50,000-row Grid Workbench renders its rows and expected desktop theme. */
async function waitForAppReady(page, expectedTheme) {
    await page.waitForSelector('.gw-viewport');
    await page.waitForFunction(() => document.querySelectorAll('.gw-grid .neo-grid-row').length > 0);
    await page.waitForFunction(() =>
        [...document.querySelectorAll('.gw-metric-value')].some(el => el.textContent?.includes('50,000 / 50,000'))
    );

    if (expectedTheme) {
        await page.waitForFunction(theme => document.body.classList.contains(theme), expectedTheme)
    }

    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

/** @summary Returns a locator for a cell inside the visible row matching `recordId` (`data-field`). */
function cellLocator(page, recordId, dataField) {
    return page.locator(`.gw-grid .neo-grid-row[data-record-id="${recordId}"] .neo-grid-cell[data-field="${dataField}"]`)
}

/** @summary Looks up the DOM `data-record-id` attribute for the visible row displaying `orderId`. */
async function getRecordIdForOrder(page, orderId) {
    const recordId = await page.evaluate(target => {
        const orderCell = [...document.querySelectorAll('.gw-grid .neo-grid-cell[data-field="orderId"]')]
            .find(el => el.textContent?.trim() === target);
        return orderCell?.closest('.neo-grid-row')?.getAttribute('data-record-id') || null
    }, orderId);

    assert.ok(recordId, `located visible row data-record-id for ${orderId}`);
    return recordId
}

/** @summary Runs the full inline editing, filtering, empty-state, and theme behavioral flow against a loaded workbench page. */
async function verifyWorkbenchInteractions(page, label, {captureEmptyPath=null}={}) {
    const ord3Id    = await getRecordIdForOrder(page, 'ORD-000003');
    const ord1Id    = await getRecordIdForOrder(page, 'ORD-000001');
    const priceCell = cellLocator(page, ord3Id, 'unitPrice');
    const totalCell = cellLocator(page, ord3Id, 'lineTotal');
    const qtyCell   = cellLocator(page, ord3Id, 'quantity');
    const otherCell = cellLocator(page, ord1Id, 'account');

    assert.equal((await qtyCell.textContent())?.trim(), '74', `${label}: ORD-000003 starts with quantity 74`);
    assert.equal((await priceCell.textContent())?.trim(), '$185.00', `${label}: ORD-000003 starts with $185.00`);
    assert.equal((await totalCell.textContent())?.trim(), '$13,690.00', `${label}: ORD-000003 starts with $13,690.00`);

    // ── Decimal currency edit: Type 12.50 into unitPrice of ORD-000003 and leave by CLICKING another cell ──
    await priceCell.dblclick();
    const priceInput = priceCell.locator('input');
    await priceInput.waitFor({state: 'visible'});
    await priceInput.fill('12.50');
    await otherCell.click();

    await page.waitForFunction(
        id => document.querySelector(`.gw-grid .neo-grid-row[data-record-id="${id}"] .neo-grid-cell[data-field="unitPrice"]`)?.textContent?.trim() === '$12.50',
        ord3Id
    );

    assert.equal((await priceCell.textContent())?.trim(), '$12.50', `${label}: 12.50 saved on click-out without truncation`);
    assert.equal((await totalCell.textContent())?.trim(), '$925.00', `${label}: line total recalculates to $925.00 (74 × $12.50)`);

    // Undo restores $185.00 / $13,690.00 and Redo re-applies $12.50 / $925.00
    await page.locator('.gw-undo-btn').click();
    await page.waitForFunction(
        id => document.querySelector(`.gw-grid .neo-grid-row[data-record-id="${id}"] .neo-grid-cell[data-field="unitPrice"]`)?.textContent?.trim() === '$185.00',
        ord3Id
    );
    assert.equal((await totalCell.textContent())?.trim(), '$13,690.00', `${label}: Undo restores $13,690.00`);

    await page.locator('.gw-redo-btn').click();
    await page.waitForFunction(
        id => document.querySelector(`.gw-grid .neo-grid-row[data-record-id="${id}"] .neo-grid-cell[data-field="unitPrice"]`)?.textContent?.trim() === '$12.50',
        ord3Id
    );
    assert.equal((await totalCell.textContent())?.trim(), '$925.00', `${label}: Redo restores $925.00`);

    // ── Decimal Enter edit: Type 1.5 with Enter -> no step-size violation, saved as $1.50 ($111.00 total) ──
    await priceCell.dblclick();
    await priceInput.waitFor({state: 'visible'});
    await priceInput.fill('1.5');
    await priceInput.press('Enter');

    await page.waitForFunction(
        id => document.querySelector(`.gw-grid .neo-grid-row[data-record-id="${id}"] .neo-grid-cell[data-field="unitPrice"]`)?.textContent?.trim() === '$1.50',
        ord3Id
    );
    assert.equal((await totalCell.textContent())?.trim(), '$111.00', `${label}: 1.5 via Enter recalculates to $111.00`);

    // ── Unbounded quantity: Edit quantity to 900 -> stored as 900 without silent clamping ─────────
    await qtyCell.dblclick();
    const qtyInput = qtyCell.locator('input');
    await qtyInput.waitFor({state: 'visible'});
    await qtyInput.fill('900');
    await otherCell.click();

    await page.waitForFunction(
        id => document.querySelector(`.gw-grid .neo-grid-row[data-record-id="${id}"] .neo-grid-cell[data-field="quantity"]`)?.textContent?.trim() === '900',
        ord3Id
    );
    assert.equal((await qtyCell.textContent())?.trim(), '900', `${label}: quantity 900 stored unclamped`);
    assert.equal((await totalCell.textContent())?.trim(), '$1,350.00', `${label}: line total recalculates to $1,350.00 (900 × $1.50)`);

    // ── Unified filter flow: onFilterChange search -> empty state -> Clear Filters ───────────────
    const searchInput = page.locator('.gw-search-field input');
    await searchInput.fill('no-such-order-xyz');

    await page.waitForSelector('.gw-empty-state');
    await page.waitForFunction(() =>
        [...document.querySelectorAll('.gw-metric-value')].some(el => el.textContent?.includes('0 / 50,000'))
    );

    const emptyText = (await page.locator('.gw-empty-state').textContent())?.trim() || '';
    assert.match(emptyText, /No orders match the current filters\./, `${label}: empty-search overlay displays clear message`);

    if (captureEmptyPath) {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await page.screenshot({path: captureEmptyPath})
    }

    // Clicking Clear filters inside the empty-state card restores all 50,000 rows cleanly
    await page.locator('.gw-empty-clear-btn').click();
    await page.waitForFunction(() => !document.querySelector('.gw-empty-state'));
    await page.waitForFunction(() =>
        [...document.querySelectorAll('.gw-metric-value')].some(el => el.textContent?.includes('50,000 / 50,000'))
    );
    assert.equal(await searchInput.inputValue(), '', `${label}: Clear filters empties search input`);

    // Category + Status select filtering via onFilterChange + toolbar Clear filters
    const categorySelect = page.locator('.gw-select-field select').nth(0);
    const statusSelect   = page.locator('.gw-select-field select').nth(1);

    await categorySelect.selectOption({label: 'Optics'});
    await statusSelect.selectOption({label: 'Review'});

    await page.waitForFunction(() => {
        const visibleRows = [...document.querySelectorAll('.gw-grid .neo-grid-row')]
            .filter(row => getComputedStyle(row).display !== 'none');
        const categories  = visibleRows
            .map(row => row.querySelector('.neo-grid-cell[data-field="category"]')?.textContent?.trim())
            .filter(Boolean);
        const statuses    = visibleRows
            .map(row => row.querySelector('.neo-grid-cell[data-field="status"]')?.textContent?.trim())
            .filter(Boolean);

        return categories.length === 1 && statuses.length === 1 &&
            categories.every(v => v === 'Optics') && statuses.every(v => v === 'Review')
    });

    await page.locator('.gw-clear-btn').click();
    await page.waitForFunction(() =>
        [...document.querySelectorAll('.gw-metric-value')].some(el => el.textContent?.includes('50,000 / 50,000'))
    )
}

let server, browser;

try {
    if (!existingWorkspace) {
        console.log(`Scaffolding fresh grid-workbench workspace in ${workspace}…`);
        const scaffold = spawnSync(process.execPath, [
            generator, '--template', 'grid-workbench', '-w', 'grid-workbench', '-s', 'false', '--no-agent'
        ], {cwd: tempRoot, encoding: 'utf8', stdio: 'pipe'});

        if (scaffold.stdout) process.stdout.write(scaffold.stdout);
        if (scaffold.stderr) process.stderr.write(scaffold.stderr);
        assert.equal(scaffold.status, 0, 'CLI scaffold succeeded');
        assert.match(scaffold.stdout, /Next steps:/, '-s false prints Next steps');
        assert.match(scaffold.stdout, /cd grid-workbench/, '-s false prints cd grid-workbench');
        assert.match(scaffold.stdout, /npm run server-start/, '-s false prints npm run server-start')
    }

    if (buildAll) {
        console.log('Running npm run build-all in generated workspace…');
        const built = spawnSync('npm', ['run', 'build-all'], {cwd: workspace, encoding: 'utf8', stdio: 'inherit'});
        assert.equal(built.status, 0, 'npm run build-all succeeded')
    } else if (!fs.existsSync(path.join(workspace, 'node_modules/@playwright/test'))) {
        const added = spawnSync('npm', ['run', 'add-build-tools'], {cwd: workspace, encoding: 'utf8', stdio: 'inherit'});
        assert.equal(added.status, 0, 'npm run add-build-tools succeeded')
    }

    if (screenshotDir) {
        fs.mkdirSync(screenshotDir, {recursive: true})
    }

    const chromium = await loadChromium(workspace);

    server  = await startServer(workspace);
    browser = await chromium.launch({headless: true});

    const devUrl = `${server.baseUrl}/apps/${appSlug}/`;

    // ── 1. Desktop Dark Theme + Full Editing / Filtering / Empty-State Interactions + Screenshots ──
    {
        const context = await browser.newContext({colorScheme: 'dark', viewport: {width: 1280, height: 800}});
        const page    = await context.newPage();
        const errors  = trackErrors(page, 'dev-dark');

        await page.goto(devUrl);
        await waitForAppReady(page, 'neo-theme-neo-dark');

        const themeButtonText = (await page.locator('.gw-theme-btn').textContent())?.trim();
        assert.equal(themeButtonText, 'Light theme', 'dark desktop shows Light theme toggle label');

        if (screenshotDir) {
            await page.screenshot({path: path.join(screenshotDir, 'grid-workbench-dark.png')})
        }

        await verifyWorkbenchInteractions(page, 'dev-dark', {
            captureEmptyPath: screenshotDir ? path.join(screenshotDir, 'grid-workbench-empty-search.png') : null
        });

        // Toggle dark -> light and back
        await page.locator('.gw-theme-btn').click();
        await page.waitForFunction(() => document.body.classList.contains('neo-theme-neo-light'));
        assert.equal((await page.locator('.gw-theme-btn').textContent())?.trim(), 'Dark theme');

        assert.deepEqual(errors, [], 'zero dev-dark errors');
        await context.close();
        console.log('  dev (dark desktop): cents/unclamped qty, unified filtering, empty state + dark theme green.')
    }

    // ── 2. Desktop Light Theme + Light Screenshot ────────────────────────────────────────────────
    {
        const context = await browser.newContext({colorScheme: 'light', viewport: {width: 1280, height: 800}});
        const page    = await context.newPage();
        const errors  = trackErrors(page, 'dev-light');

        await page.goto(devUrl);
        await waitForAppReady(page, 'neo-theme-neo-light');

        const bodyClasses = await page.evaluate(() => [...document.body.classList]);
        assert.ok(bodyClasses.includes('neo-theme-neo-light'), 'light desktop boots neo-theme-neo-light');
        assert.ok(!bodyClasses.includes('neo-theme-neo-dark'), 'light desktop does not carry neo-theme-neo-dark');
        assert.equal((await page.locator('.gw-theme-btn').textContent())?.trim(), 'Dark theme',
            'light desktop shows Dark theme toggle label');

        if (screenshotDir) {
            await page.screenshot({path: path.join(screenshotDir, 'grid-workbench-light.png')})
        }

        assert.deepEqual(errors, [], 'zero dev-light errors');
        await context.close();
        console.log('  dev (light desktop): light theme startup green.')
    }

    // ── 3. Built dist/production verification (when --build-all) ─────────────────────────────────
    if (buildAll) {
        const prodUrl = `${server.baseUrl}/dist/production/apps/${appSlug}/`;

        // Dark desktop in dist/production + full interactions
        {
            const context = await browser.newContext({colorScheme: 'dark', viewport: {width: 1280, height: 800}});
            const page    = await context.newPage();
            const errors  = trackErrors(page, 'dist-production-dark');

            await page.goto(prodUrl);
            await waitForAppReady(page, 'neo-theme-neo-dark');
            await verifyWorkbenchInteractions(page, 'dist/production');

            assert.deepEqual(errors, [], 'zero dist/production dark errors');
            await context.close()
        }

        // Light desktop in dist/production
        {
            const context = await browser.newContext({colorScheme: 'light', viewport: {width: 1280, height: 800}});
            const page    = await context.newPage();
            const errors  = trackErrors(page, 'dist-production-light');

            await page.goto(prodUrl);
            await waitForAppReady(page, 'neo-theme-neo-light');
            assert.equal((await page.locator('.gw-theme-btn').textContent())?.trim(), 'Dark theme');

            assert.deepEqual(errors, [], 'zero dist/production light errors');
            await context.close()
        }

        console.log('  dist/production (dark & light): editing, filtering, empty state + themes green.')
    }

    console.log('template-grid-workbench-e2e: all Chromium checks green.')
} finally {
    await browser?.close();
    await server?.stop();
    if (tempRoot) {
        fs.rmSync(tempRoot, {force: true, recursive: true})
    }
}
