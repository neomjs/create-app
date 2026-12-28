import {ADD_BUILD_TOOLS} from './createPackageJson.mjs';

/**
 * @summary Writes the opt-in Playwright smoke test scaffold: a config that starts the workspace's own server, a
 * starter spec that checks the app's root viewport renders without page or console errors, and the `test` script.
 *
 * The config resolves a free port (or takes `PLAYWRIGHT_PORT`) and pins it into the environment, because Playwright
 * re-imports the config in the webServer and in each worker. The `test` script runs `addBuildTools.mjs` first:
 * `@playwright/test` waits in `neo.buildTools`, so a fresh workspace installs it on the first test run.
 */
export default {
    /**
     * @param {String} appName Its lower-cased form names the folder under `apps/` the server opens
     * @param {String} folder  The workspace
     * @param {Object} fs
     * @param {Object} os
     * @param {Object} path
     */
    init(appName, folder, fs, os, path) {
        const
            slug        = encodeURIComponent(appName.toLowerCase()),
            configFile  = path.join(folder, 'playwright.config.mjs'),
            specFile    = path.join(folder, 'test/playwright/smoke.spec.mjs'),
            packageFile = path.join(folder, 'package.json');

        if (!fs.existsSync(configFile)) {
            const configContent = [
                "import {defineConfig, devices} from '@playwright/test';",
                "import {execFileSync}        from 'node:child_process';",
                "import path                  from 'node:path';",
                "import {fileURLToPath}       from 'node:url';",
                "",
                "const __dirname = path.dirname(fileURLToPath(import.meta.url));",
                "",
                "/**",
                " * @summary A free port from the OS, or PLAYWRIGHT_PORT when set. Playwright re-imports this config in the",
                " * webServer and in each worker, so the first probe is pinned back into the environment for both.",
                " * @returns {Number}",
                " */",
                "function resolvePort() {",
                "    const pinned = Number(process.env.PLAYWRIGHT_PORT);",
                "",
                "    if (Number.isInteger(pinned) && pinned > 0) {",
                "        return pinned",
                "    }",
                "",
                "    const probed = execFileSync(process.execPath, ['-e',",
                "        \"const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;process.stdout.write(String(p),()=>process.exit(0))})\"",
                "    ], {encoding: 'utf8', env: {...process.env, NODE_OPTIONS: ''}});",
                "",
                "    return Number(probed.trim().split('\\n').pop())",
                "}",
                "",
                "const PORT = resolvePort();",
                "",
                "process.env.PLAYWRIGHT_PORT = String(PORT);",
                "",
                "const baseURL = `http://127.0.0.1:${PORT}`;",
                "",
                "export default defineConfig({",
                "    testDir      : path.join(__dirname, 'test/playwright'),",
                "    testMatch    : /.*\\.spec\\.mjs/,",
                "    outputDir    : path.join(__dirname, 'test/playwright/test-results'),",
                "    fullyParallel: false,",
                "    forbidOnly   : !!process.env.CI,",
                "    retries      : process.env.CI ? 2 : 0,",
                "    workers      : 1,",
                "    reporter     : 'list',",
                "",
                "    use: {",
                "        baseURL,",
                "        trace  : 'on-first-retry'",
                "    },",
                "",
                "    projects: [{",
                "        name: 'chromium',",
                "        use : {...devices['Desktop Chrome']}",
                "    }],",
                "",
                "    webServer: {",
                "        command            : `node ./buildScripts/server.mjs --no-open --port ${PORT}`,",
                "        url                : `${baseURL}/apps/" + slug + "/`,",
                "        reuseExistingServer: false,",
                "        timeout            : 120000",
                "    }",
                "});",
                ""
            ].join(os.EOL);

            fs.writeFileSync(configFile, configContent);
        }

        if (!fs.existsSync(specFile)) {
            const specContent = [
                "import {expect, test} from '@playwright/test';",
                "",
                "test('the app renders its root Neo viewport without errors', async ({page}) => {",
                "    const pageErrors    = [],",
                "          consoleErrors = [];",
                "",
                "    page.on('pageerror', error => pageErrors.push(error.message));",
                "    page.on('console', message => {",
                "        message.type() === 'error' && consoleErrors.push(message.text())",
                "    });",
                "",
                "    await page.goto('/apps/" + slug + "/');",
                "",
                "    await expect(page.locator('.neo-viewport').first()).toBeVisible();",
                "",
                "    expect(pageErrors, 'uncaught page errors').toEqual([]);",
                "    expect(consoleErrors, 'console errors').toEqual([])",
                "});",
                ""
            ].join(os.EOL);

            fs.mkdirSync(path.dirname(specFile), {recursive: true});
            fs.writeFileSync(specFile, specContent);
        }

        if (fs.existsSync(packageFile)) {
            const packageJson = JSON.parse(fs.readFileSync(packageFile, 'utf-8'));

            packageJson.scripts ??= {};

            if (!packageJson.scripts.test) {
                packageJson.scripts.test = `${ADD_BUILD_TOOLS} && npx playwright test`;
                packageJson.scripts = Object.fromEntries(
                    Object.entries(packageJson.scripts).sort(([a], [b]) => a.localeCompare(b))
                );
                fs.writeFileSync(packageFile, JSON.stringify(packageJson, null, 4) + os.EOL);
            }
        }
    }
};
