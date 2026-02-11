/**
 * Deterministic sidepanel behavior tests.
 * These use a local DOM + mocked chrome APIs (no live YouTube dependency).
 */
const { test, chromium } = require('@playwright/test');
const { expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const sidepanelScriptPath = path.resolve(__dirname, '../sidepanel.js');
const sidepanelScript = fs.readFileSync(sidepanelScriptPath, 'utf8');

const sidepanelFixtureHtml = `
<!doctype html>
<html>
<body>
  <div id="thumbnailDropZone"><input id="thumbnailInput" type="file" /><img id="thumbnailPreview" /><div id="thumbnailPlaceholder"></div></div>
  <div id="avatarDropZone"><input id="avatarInput" type="file" /><img id="avatarPreview" /><div id="avatarPlaceholder"></div></div>
  <input id="videoTitle" />
  <input id="channelName" />
  <input id="videoMetadata" />
  <button id="selectFromPage">Select from Page</button>
  <button id="injectPreview">Inject Preview</button>
  <button id="clearData">Clear</button>
</body>
</html>
`;

async function installSidepanelMocks(page) {
    await page.evaluate(() => {
        window.__storageData = {};
        window.__queryTabs = [{ id: 1, url: 'https://www.youtube.com/watch?v=fixture' }];
        window.__sendMessageBehavior = 'success';
        window.__sentMessages = [];
        window.__runtimeListeners = [];
        window.__executedScripts = [];
        window.__insertedCss = [];

        window.chrome = {
            storage: {
                local: {
                    async get(key) {
                        return { [key]: window.__storageData[key] };
                    },
                    async set(data) {
                        window.__storageData = { ...window.__storageData, ...data };
                    }
                }
            },
            tabs: {
                query(queryInfo, callback) {
                    if (typeof callback === 'function') {
                        callback(window.__queryTabs);
                        return;
                    }
                    return Promise.resolve(window.__queryTabs);
                },
                sendMessage(tabId, message, callback) {
                    window.__sentMessages.push({ tabId, message });
                    if (window.__sendMessageBehavior === 'no_content_script') {
                        window.chrome.runtime.lastError = { message: 'Could not establish connection.' };
                        callback(undefined);
                        window.chrome.runtime.lastError = null;
                        return;
                    }
                    window.chrome.runtime.lastError = null;
                    callback({ success: true });
                }
            },
            scripting: {
                async executeScript(details) {
                    window.__executedScripts.push(details);
                },
                async insertCSS(details) {
                    window.__insertedCss.push(details);
                }
            },
            runtime: {
                lastError: null,
                onMessage: {
                    addListener(handler) {
                        window.__runtimeListeners.push(handler);
                    },
                    removeListener(handler) {
                        window.__runtimeListeners = window.__runtimeListeners.filter((fn) => fn !== handler);
                    }
                }
            }
        };
    });
}

async function injectSidepanelScript(page) {
    await page.evaluate((scriptContent) => {
        const executeScript = new Function(scriptContent);
        executeScript();
        document.dispatchEvent(new Event('DOMContentLoaded'));
    }, sidepanelScript);
    await page.waitForTimeout(25);
}

test.describe('Sidepanel Deterministic Behavior', () => {
    let browser;
    let context;
    let page;

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext();
        page = await context.newPage();
        await page.setContent(sidepanelFixtureHtml);
        await installSidepanelMocks(page);
        await injectSidepanelScript(page);
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('should reject deceptive non-YouTube URL for Select from Page', async () => {
        await page.evaluate(() => {
            window.__queryTabs = [{ id: 42, url: 'https://youtube.com.evil.example/watch?v=fake' }];
        });

        await page.locator('#selectFromPage').click();

        await expect(page.locator('.status-message')).toHaveText('Please navigate to YouTube first');

        const state = await page.evaluate(() => ({
            sentMessageCount: window.__sentMessages.length,
            runtimeListenerCount: window.__runtimeListeners.length
        }));
        expect(state.sentMessageCount).toBe(0);
        expect(state.runtimeListenerCount).toBe(0);
    });

    test('should reject deceptive non-YouTube URL for Inject Preview', async () => {
        await page.locator('#videoTitle').fill('Fixture Title');
        await page.evaluate(() => {
            window.__queryTabs = [{ id: 43, url: 'https://notyoutube.com/?redirect=youtube.com' }];
        });

        await page.locator('#injectPreview').click();

        await expect(page.locator('.status-message')).toHaveText('Please navigate to YouTube first');

        const sentMessageCount = await page.evaluate(() => window.__sentMessages.length);
        expect(sentMessageCount).toBe(0);
    });

    test('should keep only one active runtime selection listener across repeated starts', async () => {
        await page.evaluate(() => {
            window.__queryTabs = [{ id: 55, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }];
        });

        await page.locator('#selectFromPage').click();
        await page.locator('#selectFromPage').click();

        const runtimeListenerCount = await page.evaluate(() => window.__runtimeListeners.length);
        expect(runtimeListenerCount).toBe(1);
    });

    test('should allow valid YouTube subdomains', async () => {
        await page.locator('#videoTitle').fill('Fixture Title');
        await page.evaluate(() => {
            window.__queryTabs = [{ id: 77, url: 'https://m.youtube.com/watch?v=abc123' }];
        });

        await page.locator('#injectPreview').click();

        const state = await page.evaluate(() => ({
            sentMessageCount: window.__sentMessages.length,
            firstAction: window.__sentMessages[0]?.message?.action
        }));

        expect(state.sentMessageCount).toBe(1);
        expect(state.firstAction).toBe('injectPreview');
    });
});
