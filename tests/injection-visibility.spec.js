/**
 * Deterministic visibility tests for injectPreview card selection.
 */
const { test, expect, chromium } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const contentScriptPath = path.resolve(__dirname, '../content.js');
const contentCssPath = path.resolve(__dirname, '../content.css');

const contentScript = fs.readFileSync(contentScriptPath, 'utf8');
const contentCss = fs.readFileSync(contentCssPath, 'utf8');

async function injectRealContentScript(page) {
    await page.evaluate((cssContent) => {
        const style = document.createElement('style');
        style.textContent = cssContent;
        document.head.appendChild(style);
    }, contentCss);

    await page.evaluate(() => {
        window.chrome = window.chrome || {};
        window.chrome.runtime = {
            onMessage: {
                addListener(handler) {
                    window._messageHandler = handler;
                }
            },
            sendMessage(message, callback) {
                window._lastSentMessage = message;
                if (callback) callback({ received: true });
            }
        };

        Math.random = () => 0;
    });

    await page.evaluate((scriptContent) => {
        const executeScript = new Function(scriptContent);
        executeScript();
    }, contentScript);
}

test.describe('Injection Visibility Behavior', () => {
    let browser;
    let context;
    let page;

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        page = await context.newPage();
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('should ignore hidden card and inject into visible card', async () => {
        await page.setContent(`
            <main style="padding: 16px;">
                <ytd-rich-item-renderer id="hidden-card" style="display:none; width:560px; height:240px; margin-bottom: 12px;">
                    <a id="thumbnail"><img src="https://example.com/hidden.jpg" /></a>
                    <a id="video-title">Hidden Title</a>
                    <div id="channel-name"><a>Hidden Channel</a></div>
                </ytd-rich-item-renderer>

                <ytd-rich-item-renderer id="visible-card" style="display:block; width:560px; height:240px; margin-bottom: 12px;">
                    <a id="thumbnail"><img src="https://example.com/visible.jpg" /></a>
                    <a id="video-title">Visible Title</a>
                    <div id="channel-name"><a>Visible Channel</a></div>
                </ytd-rich-item-renderer>
            </main>
        `);

        await injectRealContentScript(page);

        const response = await page.evaluate(() => {
            let resp = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'VISIBLE_ONLY_INJECT',
                    channelName: 'Injected Channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { resp = r; });
            return resp;
        });

        expect(response).toEqual({ success: true });

        const injectedId = await page.evaluate(() => {
            const injected = document.querySelector('.yt-preview-injected');
            return injected ? injected.id : null;
        });

        expect(injectedId).toBe('visible-card');
    });

    test('should return error when cards exist but none are visible', async () => {
        await page.setContent(`
            <main style="padding: 16px;">
                <ytd-rich-item-renderer id="offscreen-a" style="display:block; width:560px; height:240px; margin-top: 1800px;">
                    <a id="thumbnail"><img src="https://example.com/offscreen-a.jpg" /></a>
                    <a id="video-title">Offscreen A</a>
                    <div id="channel-name"><a>Offscreen Channel A</a></div>
                </ytd-rich-item-renderer>

                <ytd-rich-item-renderer id="offscreen-b" style="display:block; width:560px; height:240px; margin-top: 1800px;">
                    <a id="thumbnail"><img src="https://example.com/offscreen-b.jpg" /></a>
                    <a id="video-title">Offscreen B</a>
                    <div id="channel-name"><a>Offscreen Channel B</a></div>
                </ytd-rich-item-renderer>
            </main>
        `);

        await injectRealContentScript(page);

        const response = await page.evaluate(() => {
            let resp = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'SHOULD_NOT_INJECT',
                    channelName: 'Injected Channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { resp = r; });
            return resp;
        });

        expect(response.success).toBe(false);
        expect(response.error).toContain('No fully visible video cards found');
    });

    test('should reject unsupported search-result card containers', async () => {
        await page.setContent(`
            <main style="padding: 16px;">
                <ytd-video-renderer id="search-card" style="display:block; width:560px; height:240px;">
                    <a id="thumbnail"><img src="https://example.com/search.jpg" /></a>
                    <a id="video-title">Search Card</a>
                    <div id="channel-name"><a>Search Channel</a></div>
                </ytd-video-renderer>
            </main>
        `);

        await injectRealContentScript(page);

        const response = await page.evaluate(() => {
            let resp = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'SHOULD_NOT_INJECT',
                    channelName: 'Injected Channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { resp = r; });
            return resp;
        });

        expect(response.success).toBe(false);
        expect(response.error).toContain('No supported video cards found');
    });
});
