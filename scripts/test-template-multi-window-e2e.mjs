#!/usr/bin/env node
/**
 * @summary Live Chromium E2E verification for `--template multi-window`: modern `neo-theme-neo-light` /
 * `neo-theme-neo-dark` themes, selected row highlight, 4-row Notes textarea height, cross-window SharedWorker
 * `StateProvider` + `Neo.plugin.Popout` two-way sync, narrow popup reachability, popup-blocked fallback,
 * 10-add scrolling at 1280×720 & 1366×657, phone 390×844 reachability, and optional screenshot capture.
 */

import assert              from 'node:assert/strict';
import {spawn, spawnSync}  from 'node:child_process';
import fs                  from 'node:fs';
import {createRequire}     from 'node:module';
import net                 from 'node:net';
import os                  from 'node:os';
import path                from 'node:path';
import {fileURLToPath}     from 'node:url';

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
    appSlug           = (flagValue('--app-slug') || 'multiwindow').toLowerCase(),
    buildAll          = hasFlag('--build-all'),
    tempRoot          = existingWorkspace ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'neo-app-mw-e2e-')),
    workspace         = existingWorkspace ? path.resolve(existingWorkspace) : path.join(tempRoot, 'multi-window');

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

/** @summary Waits until the multi-window workspace renders its seed rows and initial selection. */
async function waitForAppReady(page, expectedTheme) {
    await page.waitForSelector('.mw-viewport');
    await page.waitForFunction(() => document.querySelectorAll('.mw-item-list .neo-list-item').length >= 5);
    await page.waitForFunction(() => {
        const titleInput = document.querySelector('.mw-panel input.neo-textfield-input');
        const firstRow   = document.querySelector('.mw-item-list .neo-list-item');
        return Boolean(titleInput?.value) && (firstRow?.classList.contains('neo-selected') || firstRow?.getAttribute('aria-selected') === 'true')
    });

    if (expectedTheme) {
        await page.waitForFunction(theme => document.body.classList.contains(theme), expectedTheme)
    }

    // Give theme stylesheets one animation frame to settle computed geometry
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

/** @summary Asserts row 1 is visibly highlighted and Notes textarea renders ~4 lines. */
async function assertVisualInvariants(page, expectedTheme, label) {
    const metrics = await page.evaluate(() => {
        const items    = [...document.querySelectorAll('.mw-item-list .neo-list-item')];
        const first    = items[0];
        const second   = items[1];
        const firstCs  = getComputedStyle(first);
        const secondCs = getComputedStyle(second);
        const textarea = document.querySelector('.mw-panel textarea.neo-textfield-input');
        const taRect   = textarea.getBoundingClientRect();
        const taCs     = getComputedStyle(textarea);
        const lineH    = parseFloat(taCs.lineHeight) || (parseFloat(taCs.fontSize) * 1.5);
        const btn      = document.querySelector('.mw-detach-btn');
        const btnCs    = getComputedStyle(btn);

        return {
            bodyClasses     : [...document.body.classList],
            firstSelected   : first.classList.contains('neo-selected') && first.getAttribute('aria-selected') === 'true',
            firstBg         : firstCs.backgroundColor,
            secondBg        : secondCs.backgroundColor,
            firstBorder     : firstCs.borderTopColor,
            secondBorder    : secondCs.borderTopColor,
            textareaHeight  : taRect.height,
            textareaRows    : textarea.getAttribute('rows'),
            textareaLineH   : lineH,
            btnTextTransform: btnCs.textTransform,
            btnBorderRadius : btnCs.borderRadius
        }
    });

    assert.ok(metrics.bodyClasses.includes(expectedTheme),
        `${label}: expected body theme ${expectedTheme}, got [${metrics.bodyClasses.join(', ')}]`);
    assert.ok(!metrics.bodyClasses.includes('neo-theme-light'),
        `${label}: must not fall back to classic neo-theme-light`);
    assert.ok(metrics.firstSelected, `${label}: initial row 1 is selected (.neo-selected & aria-selected="true")`);
    assert.notEqual(metrics.firstBg, metrics.secondBg,
        `${label}: selected row background (${metrics.firstBg}) differs from unselected row (${metrics.secondBg})`);
    assert.notEqual(metrics.firstBorder, metrics.secondBorder,
        `${label}: selected row border (${metrics.firstBorder}) differs from unselected row (${metrics.secondBorder})`);
    assert.equal(metrics.textareaRows, '4', `${label}: Notes textarea declares rows="4"`);
    assert.ok(metrics.textareaHeight >= 90,
        `${label}: Notes textarea height (${metrics.textareaHeight.toFixed(1)}px) renders ~4 rows (>= 90px)`);
    assert.ok(metrics.textareaHeight / metrics.textareaLineH >= 3.5,
        `${label}: Notes height/lineHeight (${(metrics.textareaHeight / metrics.textareaLineH).toFixed(2)}) >= 3.5 rows`);
    assert.notEqual(metrics.btnTextTransform, 'uppercase',
        `${label}: modern Neo theme buttons are not classic uppercase`);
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

let server, browser;

try {
    if (!existingWorkspace) {
        console.log(`Scaffolding fresh multi-window workspace in ${workspace}…`);
        const scaffold = spawnSync(process.execPath, [
            generator, '--template', 'multi-window', '-w', workspace, '-s', 'false', '--no-agent'
        ], {cwd: tempRoot, encoding: 'utf8', stdio: 'inherit'});

        assert.equal(scaffold.status, 0, 'CLI scaffold succeeded');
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

    const appUrl = `${server.baseUrl}/apps/${appSlug}/`;

    // ── 1. Desktop 1280×800 Dark Theme + Screenshot ──────────────────────────────────────────────
    {
        const context = await browser.newContext({colorScheme: 'dark', viewport: {width: 1280, height: 800}});
        const page    = await context.newPage();
        const errors  = trackErrors(page, 'desktop-dark');

        await page.goto(appUrl);
        await waitForAppReady(page, 'neo-theme-neo-dark');
        await assertVisualInvariants(page, 'neo-theme-neo-dark', 'desktop-dark');

        if (screenshotDir) {
            await page.screenshot({path: path.join(screenshotDir, 'multi-window-dark.png')})
        }

        // Verify live StateProvider sync while docked
        await page.locator('.mw-item-list .neo-list-item').nth(1).click();
        await page.waitForFunction(() => document.querySelector('.mw-panel input.neo-textfield-input')?.value === 'Review onboarding email copy');
        assert.equal(await page.locator('.mw-quick-edit input').inputValue(), 'Review onboarding email copy');

        // Edit in inspector -> updates list + main quick-edit live
        const inspectorTitle = page.locator('.mw-panel input.neo-textfield-input').first();
        await inspectorTitle.fill('Polish welcome email copy');
        await page.waitForFunction(() => document.querySelector('.mw-quick-edit input')?.value === 'Polish welcome email copy');
        assert.match(await page.locator('.mw-item-list .neo-list-item').nth(1).textContent(), /Polish welcome email copy/);

        // ── 2. Multi-Window Popout + Bidirectional Sync + Narrow Popup + Re-attach ───────────────
        const [popup] = await Promise.all([
            context.waitForEvent('page'),
            page.locator('.mw-detach-btn').click()
        ]);
        const popupErrors = trackErrors(popup, 'popup');

        await popup.waitForSelector('.mw-panel-detached');
        await popup.waitForFunction(() => document.body.classList.contains('neo-theme-neo-dark'));
        await popup.waitForFunction(() => document.querySelector('.mw-panel-badge')?.textContent?.trim() === 'In its own window');
        await page.waitForFunction(() => document.querySelector('.mw-detach-btn')?.textContent?.trim() === 'Re-attach');
        assert.ok(await page.locator('.mw-detached-placeholder').isVisible(), 'placeholder visible while detached');
        assert.ok(!(await page.locator('.mw-popout-host').isVisible()), 'popout host hidden while detached');

        // Edit in Window 2 -> Window 1 updates immediately
        const popupTitle = popup.locator('.mw-panel-detached input.neo-textfield-input').first();
        await popupTitle.fill('Synced from second window');
        await page.waitForFunction(() => document.querySelector('.mw-quick-edit input')?.value === 'Synced from second window');
        assert.match(await page.locator('.mw-item-list .neo-list-item').nth(1).textContent(), /Synced from second window/);

        // Edit in Window 1 -> Window 2 updates immediately
        const quickEdit = page.locator('.mw-quick-edit input');
        await quickEdit.fill('Synced back from main window');
        await popup.waitForFunction(() => document.querySelector('.mw-panel-detached input.neo-textfield-input')?.value === 'Synced back from main window');

        // Cycle Status in Window 1 -> Window 2 status select & meta line update immediately
        await page.locator('.mw-pane-actions button', {hasText: 'Cycle Status'}).click();
        await popup.waitForFunction(() => document.querySelector('.mw-panel-meta')?.textContent?.includes('Ready'));

        // Narrow popup check (RA-2): Re-attach button never clipped and all fields reachable via scroll
        await popup.setViewportSize({width: 360, height: 480});
        await popup.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

        const popupLayout = await popup.evaluate(() => {
            const btn   = document.querySelector('.mw-reattach-btn');
            const rect  = btn.getBoundingClientRect();
            const panel = document.querySelector('.mw-panel-detached');
            const foot  = document.querySelector('.mw-panel-footer');

            foot.scrollIntoView({block: 'end'});
            const footRect = foot.getBoundingClientRect();

            return {
                btnLeft     : rect.left,
                btnRight    : rect.right,
                btnWidth    : rect.width,
                panelScrollH: panel.scrollHeight,
                panelClientH: panel.clientHeight,
                footBottom  : footRect.bottom,
                overflowX   : panel.scrollWidth - panel.clientWidth
            }
        });

        assert.ok(popupLayout.btnLeft >= 0 && popupLayout.btnRight <= 360 && popupLayout.btnWidth > 40,
            `narrow popup (360×480): Re-attach button stays inside viewport (${JSON.stringify(popupLayout)})`);
        assert.ok(popupLayout.overflowX <= 2, `narrow popup has no horizontal overflow (${popupLayout.overflowX}px)`);
        assert.ok(popupLayout.footBottom <= 482, `narrow popup footer scrolls cleanly into view (${popupLayout.footBottom}px)`);

        // Re-attach via Window 2 button
        const popupClosed = new Promise(resolve => popup.once('close', resolve));
        await popup.locator('.mw-reattach-btn').scrollIntoViewIfNeeded();
        await popup.locator('.mw-reattach-btn').click();
        await popupClosed;

        await page.waitForFunction(() => document.querySelector('.mw-detach-btn')?.textContent?.trim() === 'Open in New Window');
        await page.waitForFunction(() => document.querySelector('.mw-panel-badge')?.textContent?.trim() === 'In the main window');
        assert.equal(await page.locator('.mw-panel input.neo-textfield-input').first().inputValue(), 'Synced back from main window',
            'edits preserved after re-attach');

        // Popup-blocked fallback check
        await page.evaluate(() => {window.open = () => null});
        await page.locator('.mw-detach-btn').click();
        await page.waitForFunction(() => document.querySelector('.mw-status-banner')?.classList.contains('mw-status-warning'));
        assert.equal((await page.locator('.mw-detach-btn').textContent()).trim(), 'Open in New Window',
            'button stays Open in New Window when popup is blocked');

        assert.deepEqual(errors, [], 'zero desktop-dark errors');
        assert.deepEqual(popupErrors, [], 'zero popup errors');
        await context.close()
    }

    // ── 3. Desktop 1280×720 & 1366×657 Scrolling + 10-Add Test (RA-2) ────────────────────────────
    {
        const context = await browser.newContext({colorScheme: 'dark', viewport: {width: 1366, height: 657}});
        const page    = await context.newPage();
        const errors  = trackErrors(page, 'scroll-test');

        await page.goto(appUrl);
        await waitForAppReady(page, 'neo-theme-neo-dark');

        // At 1366×657, row 5 must be reachable via real scrolling
        const row5 = page.locator('.mw-item-list .neo-list-item').nth(4);
        await row5.scrollIntoViewIfNeeded();
        const row5Box = await row5.boundingBox();
        assert.ok(row5Box && row5Box.y >= 0 && row5Box.y + row5Box.height <= 658,
            `1366×657: row 5 scrolls cleanly into viewport (${JSON.stringify(row5Box)})`);

        // Switch to 1280×720 and add 10 items (5 -> 15 rows), then scroll to and read the last row
        await page.setViewportSize({width: 1280, height: 720});
        const addButton = page.locator('.mw-pane-actions button', {hasText: 'Add Task'});

        for (let i = 0; i < 10; i++) {
            await addButton.scrollIntoViewIfNeeded();
            await addButton.click()
        }

        await page.waitForFunction(() => document.querySelectorAll('.mw-item-list .neo-list-item').length === 15);
        await page.waitForFunction(() => document.querySelector('.mw-store-summary')?.textContent?.trim() === '15 tasks');

        const scrollInfo = await page.evaluate(() => {
            const vp = document.querySelector('.mw-viewport');
            return {clientHeight: vp.clientHeight, scrollHeight: vp.scrollHeight}
        });
        assert.ok(scrollInfo.scrollHeight > scrollInfo.clientHeight,
            `1280×720 with 15 rows: viewport actually overflows and scrolls (${JSON.stringify(scrollInfo)})`);

        const lastRow = page.locator('.mw-item-list .neo-list-item').nth(14);
        await lastRow.scrollIntoViewIfNeeded();
        const lastBox  = await lastRow.boundingBox();
        const lastText = await lastRow.textContent();

        assert.ok(lastBox && lastBox.y >= 0 && lastBox.y + lastBox.height <= 721,
            `1280×720: 15th row scrolls cleanly into visible viewport (${JSON.stringify(lastBox)})`);
        assert.match(lastText, /Follow-up task 15/, `15th row text readable: "${lastText}"`);

        await lastRow.click();
        await page.waitForFunction(() => document.querySelector('.mw-panel input.neo-textfield-input')?.value === 'Follow-up task 15');

        assert.deepEqual(errors, [], 'zero scroll-test errors');
        await context.close()
    }

    // ── 4. Desktop 1280×800 Modern Light Theme + Screenshot (RA-3) ───────────────────────────────
    {
        const context = await browser.newContext({colorScheme: 'light', viewport: {width: 1280, height: 800}});
        const page    = await context.newPage();
        const errors  = trackErrors(page, 'desktop-light');

        await page.goto(appUrl);
        await waitForAppReady(page, 'neo-theme-neo-light');
        await assertVisualInvariants(page, 'neo-theme-neo-light', 'desktop-light');

        if (screenshotDir) {
            await page.screenshot({path: path.join(screenshotDir, 'multi-window-light.png')})
        }

        assert.deepEqual(errors, [], 'zero desktop-light errors');
        await context.close()
    }

    // ── 5. Phone 390×844 Responsive Layout & Reachability of ALL Controls + Screenshot (RA-2/3) ──
    {
        const context = await browser.newContext({colorScheme: 'dark', viewport: {width: 390, height: 844}});
        const page    = await context.newPage();
        const errors  = trackErrors(page, 'phone');

        await page.goto(appUrl);
        await waitForAppReady(page, 'neo-theme-neo-dark');

        if (screenshotDir) {
            await page.screenshot({path: path.join(screenshotDir, 'multi-window-phone.png')})
        }

        const phoneCheck = await page.evaluate(() => {
            const vp        = document.querySelector('.mw-viewport');
            const overflowX = vp.scrollWidth - vp.clientWidth;
            const controls  = [...document.querySelectorAll('.mw-viewport button, .mw-viewport input, .mw-viewport select, .mw-viewport textarea, .mw-item-list .neo-list-item')]
                .filter(el => !el.closest('.neo-is-hidden, [hidden]') && getComputedStyle(el).display !== 'none');

            const unreachable = [];

            for (const el of controls) {
                el.scrollIntoView({block: 'center', inline: 'nearest'});
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0 || r.left < -1 || r.right > 391 || r.top < -1 || r.bottom > 845) {
                    unreachable.push({
                        tag   : el.tagName,
                        cls   : el.className,
                        text  : el.textContent?.trim().slice(0, 30),
                        bounds: {top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), left: Math.round(r.left)}
                    })
                }
            }

            vp.scrollTop = 0;

            return {
                controlCount: controls.length,
                overflowX,
                scrollHeight: vp.scrollHeight,
                clientHeight: vp.clientHeight,
                unreachable
            }
        });

        assert.ok(phoneCheck.overflowX <= 2, `phone 390×844 has no horizontal overflow (${phoneCheck.overflowX}px)`);
        assert.ok(phoneCheck.scrollHeight > phoneCheck.clientHeight, 'phone 390×844 scrolls vertically');
        assert.ok(phoneCheck.controlCount >= 14, `phone checks all interactive controls (${phoneCheck.controlCount})`);
        assert.deepEqual(phoneCheck.unreachable, [], `every control is reachable on 390×844 phone`);

        assert.deepEqual(errors, [], 'zero phone errors');
        await context.close()
    }

    // ── 6. Optional built dist/production & dist/esm smoke verification ──────────────────────────
    if (buildAll) {
        for (const distEnv of ['dist/production', 'dist/esm']) {
            const context = await browser.newContext({colorScheme: 'dark', viewport: {width: 1280, height: 800}});
            const page    = await context.newPage();
            const errors  = trackErrors(page, distEnv);

            await page.goto(`${server.baseUrl}/${distEnv}/apps/${appSlug}/`);
            await waitForAppReady(page, 'neo-theme-neo-dark');
            await assertVisualInvariants(page, 'neo-theme-neo-dark', distEnv);

            // Detach + edit + re-attach in built environment
            const [popup] = await Promise.all([
                context.waitForEvent('page'),
                page.locator('.mw-detach-btn').click()
            ]);
            const popupErrors = trackErrors(popup, `${distEnv}-popup`);

            await popup.waitForSelector('.mw-panel-detached');
            await popup.waitForFunction(() => document.querySelector('.mw-panel-badge')?.textContent?.trim() === 'In its own window');
            await popup.locator('.mw-panel-detached input.neo-textfield-input').first().fill(`Verified in ${distEnv}`);
            await page.waitForFunction(expected => document.querySelector('.mw-quick-edit input')?.value === expected, `Verified in ${distEnv}`);

            const closed = new Promise(resolve => popup.once('close', resolve));
            await popup.locator('.mw-reattach-btn').click();
            await closed;
            await page.waitForFunction(() => document.querySelector('.mw-detach-btn')?.textContent?.trim() === 'Open in New Window');

            assert.deepEqual(errors, [], `zero ${distEnv} errors`);
            assert.deepEqual(popupErrors, [], `zero ${distEnv}-popup errors`);
            await context.close();
            console.log(`  ${distEnv}: multi-window popout + live sync green.`)
        }
    }

    console.log('template-multi-window-e2e: all Chromium multi-window, scroll, theme & responsive arms green.');
} finally {
    await browser?.close();
    await server?.stop();
    if (tempRoot) {
        fs.rmSync(tempRoot, {force: true, recursive: true})
    }
}
