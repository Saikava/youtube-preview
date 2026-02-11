/**
 * Deterministic subscription-like card extraction tests.
 * Verifies channel info extraction across multiple supported card types.
 */
const { test, expect, chromium } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const contentScriptPath = path.resolve(__dirname, '../content.js');
const contentCssPath = path.resolve(__dirname, '../content.css');

const contentScript = fs.readFileSync(contentScriptPath, 'utf8');
const contentCss = fs.readFileSync(contentCssPath, 'utf8');

const subscriptionsFixture = `
<!doctype html>
<html>
<head>
  <style>
    body { margin: 0; padding: 20px; font-family: Arial, sans-serif; }
    ytd-shelf-renderer {
      display: block;
      padding: 12px;
      border: 1px solid #ddd;
      background: #fff;
    }
    ytd-rich-item-renderer, yt-lockup-view-model {
      display: block;
      width: 560px;
      margin: 16px 0;
      border: 1px solid #ccc;
      padding: 12px;
    }
    #thumbnail, ytd-thumbnail, yt-thumbnail-view-model {
      display: block;
      width: 320px;
      height: 180px;
    }
    #thumbnail img, ytd-thumbnail img, yt-thumbnail-view-model img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  </style>
</head>
<body>
  <ytd-shelf-renderer id="subscription-shelf">
    <div id="channel-info">
      <img src="https://yt3.ggpht.com/shelf-avatar=s88-c-k-c0x00ffffff-no-rj" />
    </div>

    <ytd-rich-item-renderer id="sub-video-card">
      <a id="thumbnail"><img src="https://example.com/sub-video-thumb.jpg" /></a>
      <a id="video-title">Sub Video Card Title</a>
      <div id="channel-name">
        <a href="/@sub-video-channel">Sub Video Channel</a>
      </div>
    </ytd-rich-item-renderer>
  </ytd-shelf-renderer>

  <ytd-rich-item-renderer id="sub-rich-card">
    <a id="thumbnail"><img src="https://example.com/sub-rich-thumb.jpg" /></a>
    <a id="video-title">Sub Rich Card Title</a>
    <div id="avatar"><img src="https://yt3.ggpht.com/rich-avatar=s88-c-k-c0x00ffffff-no-rj" /></div>
    <div id="channel-name">
      <a href="/@sub-rich-channel">Sub Rich Channel</a>
    </div>
  </ytd-rich-item-renderer>

  <yt-lockup-view-model id="sub-lockup-card">
    <yt-thumbnail-view-model>
      <img src="https://example.com/sub-lockup-thumb.jpg" />
    </yt-thumbnail-view-model>
    <div class="yt-lockup-metadata-view-model__title">
      <a><span>Sub Lockup Card Title</span></a>
    </div>
    <yt-lockup-metadata-view-model>
      <img src="https://yt3.ggpht.com/lockup-avatar=s88-c-k-c0x00ffffff-no-rj" />
    </yt-lockup-metadata-view-model>
    <yt-content-metadata-view-model>
      <a href="/@sub-lockup-channel">Sub Lockup Channel</a>
    </yt-content-metadata-view-model>
  </yt-lockup-view-model>
</body>
</html>
`;

async function installRuntimeMock(page) {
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
    });
}

async function injectRealContentScript(page) {
    await page.evaluate((cssContent) => {
        const style = document.createElement('style');
        style.textContent = cssContent;
        document.head.appendChild(style);
    }, contentCss);

    await page.evaluate((scriptContent) => {
        const executeScript = new Function(scriptContent);
        executeScript();
    }, contentScript);
}

test.describe('Subscriptions Channel Extraction Fixture', () => {
    let browser;
    let context;
    let page;

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        page = await context.newPage();
        await page.setContent(subscriptionsFixture);
        await installRuntimeMock(page);
        await injectRealContentScript(page);
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('should extract channel info from each card type', async () => {
        const cards = page.locator('ytd-rich-item-renderer, yt-lockup-view-model');
        const cardCount = await cards.count();
        expect(cardCount).toBe(3);

        for (let i = 0; i < cardCount; i += 1) {
            await page.evaluate(() => {
                window._lastSentMessage = null;
                window._messageHandler({ action: 'startSelection' }, {}, () => { });
            });

            await cards.nth(i).click({ force: true });

            const sentMessage = await page.evaluate(() => window._lastSentMessage);
            expect(sentMessage).toBeDefined();
            expect(sentMessage.action).toBe('videoSelected');
            expect(sentMessage.data.title).toBeTruthy();
            expect(sentMessage.data.channelName).toBeTruthy();
            expect(sentMessage.data.channelAvatar).toContain('yt3.ggpht.com');
        }
    });

    test('should use parent shelf avatar fallback for subscription video card', async () => {
        await page.evaluate(() => {
            window._lastSentMessage = null;
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        await page.locator('#sub-video-card').click({ force: true });

        const sentMessage = await page.evaluate(() => window._lastSentMessage);
        expect(sentMessage.data.channelName).toBe('Sub Video Channel');
        expect(sentMessage.data.channelAvatar).toContain('shelf-avatar');
    });
});
