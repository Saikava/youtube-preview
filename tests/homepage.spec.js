/**
 * Homepage structure tests using deterministic DOM fixtures.
 * These avoid live YouTube homepage variance while validating real content.js behavior.
 */
const { test, chromium } = require('@playwright/test');
const { expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const contentScriptPath = path.resolve(__dirname, '../content.js');
const contentCssPath = path.resolve(__dirname, '../content.css');

const contentScript = fs.readFileSync(contentScriptPath, 'utf8');
const contentCss = fs.readFileSync(contentCssPath, 'utf8');

const homepageFixture = `
<!doctype html>
<html>
<head>
  <style>
    body { margin: 0; padding: 20px; font-family: Arial, sans-serif; }
    ytd-rich-item-renderer, yt-lockup-view-model {
      display: block;
      width: 560px;
      margin-bottom: 20px;
      border: 1px solid #ddd;
      padding: 12px;
      background: #fff;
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
  <ytd-rich-item-renderer id="rich-card">
    <a id="thumbnail">
      <img src="https://example.com/rich-thumb.jpg" />
    </a>
    <a id="video-title" title="Rich Fixture Title">Rich Fixture Title</a>
    <div id="avatar">
      <img src="https://example.com/rich-avatar.jpg" />
    </div>
    <div id="channel-name">
      <a href="/@rich-channel">Rich Fixture Channel</a>
    </div>
    <div id="metadata-line">
      <span>120K views</span>
      <span>3 days ago</span>
    </div>
  </ytd-rich-item-renderer>

  <yt-lockup-view-model id="lockup-card">
    <yt-thumbnail-view-model>
      <img src="https://example.com/lockup-thumb.jpg" />
    </yt-thumbnail-view-model>
    <div class="yt-lockup-metadata-view-model__title">
      <a><span>Lockup Fixture Title</span></a>
    </div>
    <yt-lockup-metadata-view-model>
      <img src="https://example.com/lockup-avatar.jpg" />
    </yt-lockup-metadata-view-model>
    <yt-content-metadata-view-model>
      <a href="/@lockup-channel">Lockup Fixture Channel</a>
      <span class="inline-metadata-item">1.2M views</span>
      <span class="inline-metadata-item">2 weeks ago</span>
    </yt-content-metadata-view-model>
  </yt-lockup-view-model>

  <yt-lockup-view-model id="lockup-fallback-card">
    <yt-thumbnail-view-model>
      <img src="https://example.com/lockup-fallback-thumb.jpg" />
    </yt-thumbnail-view-model>
    <div class="yt-lockup-metadata-view-model__title">
      <a><span>Lockup Fallback Title</span></a>
    </div>
    <yt-lockup-metadata-view-model>
      <img src="https://example.com/lockup-fallback-avatar.jpg" />
    </yt-lockup-metadata-view-model>
    <yt-content-metadata-view-model id="fallback-metadata">
      <div class="yt-content-metadata-view-model__metadata-row" id="fallback-channel-row">
        <span class="yt-content-metadata-view-model__metadata-text">Fallback Channel Name</span>
      </div>
      <div class="yt-content-metadata-view-model__metadata-row" id="fallback-stats-row">
        <span class="yt-content-metadata-view-model__metadata-text">999K views</span>
        <span class="yt-content-metadata-view-model__delimiter">•</span>
        <span class="yt-content-metadata-view-model__metadata-text">8 days ago</span>
      </div>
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

        // Deterministic card selection for injectPreview.
        Math.random = () => 0;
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

test.describe('Homepage Fixture Tests', () => {
    let browser;
    let context;
    let page;

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        page = await context.newPage();
        await page.setContent(homepageFixture);
        await installRuntimeMock(page);
        await injectRealContentScript(page);
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('content.js should include yt-lockup-view-model in selectors', async () => {
        expect(contentScript).toContain('yt-lockup-view-model');
    });

    test('content.js should not target unsupported search-result card containers', async () => {
        expect(contentScript).not.toContain('ytd-video-renderer');
        expect(contentScript).not.toContain('ytd-compact-video-renderer');
    });

    test('should find homepage card types in fixture', async () => {
        const cardCount = await page.locator('ytd-rich-item-renderer, yt-lockup-view-model').count();
        expect(cardCount).toBe(3);
    });

    test('should inject preview and update title on selected card', async () => {
        const response = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'FIXTURE_INJECTED_TITLE',
                    channelName: 'Fixture Injected Channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { result = r; });
            return result;
        });

        expect(response).toEqual({ success: true });

        const injectedTitle = await page.locator('.yt-preview-injected #video-title').first().textContent();
        expect(injectedTitle).toContain('FIXTURE_INJECTED_TITLE');
    });

    test('should inject preview metadata into card metadata line', async () => {
        const response = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: '',
                    channelName: '',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: '7.7M views • 1 year ago'
                }
            }, {}, (r) => { result = r; });
            return result;
        });

        expect(response).toEqual({ success: true });

        const metadataParts = await page.evaluate(() => {
            const spans = document.querySelectorAll('#rich-card #metadata-line span');
            return Array.from(spans).map((span) => (span.textContent || '').trim());
        });

        expect(metadataParts).toEqual(['7.7M views', '1 year ago']);
    });

    test('should inject channel avatar into yt-lockup metadata avatar image', async () => {
        await page.evaluate(() => {
            document.querySelector('#rich-card').style.display = 'none';
            document.querySelector('#lockup-fallback-card').style.display = 'none';
        });

        const response = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: '',
                    channelName: '',
                    thumbnail: '',
                    channelAvatar: 'https://example.com/injected-lockup-avatar.jpg',
                    metadata: ''
                }
            }, {}, (r) => { result = r; });
            return result;
        });

        expect(response).toEqual({ success: true });

        const lockupAvatarSrc = await page.evaluate(() => {
            const avatar = document.querySelector('#lockup-card yt-lockup-metadata-view-model img');
            return avatar?.getAttribute('src') || '';
        });

        expect(lockupAvatarSrc).toBe('https://example.com/injected-lockup-avatar.jpg');
    });

    test('should preserve metadata delimiter node when injecting fallback metadata layout', async () => {
        await page.evaluate(() => {
            document.querySelector('#rich-card').style.display = 'none';
            document.querySelector('#lockup-card').style.display = 'none';
        });

        const response = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: '',
                    channelName: '',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: '7.7M views • 1 year ago'
                }
            }, {}, (r) => { result = r; });
            return result;
        });

        expect(response).toEqual({ success: true });

        const fallbackState = await page.evaluate(() => {
            const channel = document.querySelector('#fallback-channel-row .yt-content-metadata-view-model__metadata-text');
            const stats = document.querySelectorAll('#fallback-stats-row .yt-content-metadata-view-model__metadata-text');
            const delimiter = document.querySelector('#fallback-stats-row .yt-content-metadata-view-model__delimiter');
            return {
                channel: (channel?.textContent || '').trim(),
                stats: Array.from(stats).map((span) => (span.textContent || '').trim()),
                delimiter: (delimiter?.textContent || '').trim()
            };
        });

        expect(fallbackState.channel).toBe('Fallback Channel Name');
        expect(fallbackState.stats).toEqual(['7.7M views', '1 year ago']);
        expect(fallbackState.delimiter).toBe('•');
    });

    test('should inject channel name into lockup fallback channel row', async () => {
        await page.evaluate(() => {
            document.querySelector('#rich-card').style.display = 'none';
            document.querySelector('#lockup-card').style.display = 'none';
        });

        const response = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: '',
                    channelName: 'Injected Fallback Channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { result = r; });
            return result;
        });

        expect(response).toEqual({ success: true });

        const injectedChannel = await page.evaluate(() => {
            const channel = document.querySelector('#fallback-channel-row .yt-content-metadata-view-model__metadata-text');
            return (channel?.textContent || '').trim();
        });

        expect(injectedChannel).toBe('Injected Fallback Channel');
    });

    test('should fully restore first injected fallback card when second injection happens', async () => {
        await page.evaluate(() => {
            document.querySelector('#rich-card').style.display = 'none';
            document.querySelector('#lockup-card').style.display = 'none';
        });

        const originalFallbackHtml = await page.evaluate(() => {
            return document.querySelector('#lockup-fallback-card').innerHTML;
        });

        const firstInject = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'First fallback title',
                    channelName: 'First fallback channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: '7.7M views • 1 year ago'
                }
            }, {}, (r) => { result = r; });
            return result;
        });
        expect(firstInject).toEqual({ success: true });

        await page.evaluate(() => {
            document.querySelector('#rich-card').style.display = 'block';
        });

        const secondInject = await page.evaluate(() => {
            let result = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'Second inject title',
                    channelName: 'Second inject channel',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: '1M views • 2 days ago'
                }
            }, {}, (r) => { result = r; });
            return result;
        });
        expect(secondInject).toEqual({ success: true });

        const restoredFallbackHtml = await page.evaluate(() => {
            return document.querySelector('#lockup-fallback-card').innerHTML;
        });

        expect(restoredFallbackHtml).toBe(originalFallbackHtml);
    });

    test('should extract data from yt-lockup-view-model card on click', async () => {
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        await page.locator('#lockup-card').click({ force: true });

        const sentMessage = await page.evaluate(() => window._lastSentMessage);

        expect(sentMessage).toBeDefined();
        expect(sentMessage.action).toBe('videoSelected');
        expect(sentMessage.data.title).toBe('Lockup Fixture Title');
        expect(sentMessage.data.channelName).toBe('Lockup Fixture Channel');
        expect(sentMessage.data.channelAvatar).toContain('lockup-avatar.jpg');
    });

    test('should extract views and time ago from yt-content metadata on lockup cards', async () => {
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        await page.locator('#lockup-card').click({ force: true });

        const sentMessage = await page.evaluate(() => window._lastSentMessage);

        expect(sentMessage).toBeDefined();
        expect(sentMessage.action).toBe('videoSelected');
        expect(sentMessage.data.metadata).toBe('1.2M views • 2 weeks ago');
    });

    test('should highlight cards on hover during selection mode', async () => {
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        const lockupCard = page.locator('#lockup-card');
        await lockupCard.hover();

        const hasHighlight = await lockupCard.evaluate((el) => el.classList.contains('yt-preview-highlight'));
        expect(hasHighlight).toBe(true);
    });
});
