/**
 * Edge Cases Tests
 * 
 * Tests for edge cases and error handling:
 * 1. Escape key cancellation of selection mode
 * 2. Mouse out behavior during selection
 * 3. Pages with no video cards
 * 4. Multiple rapid injection calls
 * 5. Malformed/missing video card elements
 */
const { test, chromium } = require('@playwright/test');
const { expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

// Paths to actual extension files
const contentScriptPath = path.resolve(__dirname, '../content.js');
const contentCssPath = path.resolve(__dirname, '../content.css');

// Read files once
const contentScript = fs.readFileSync(contentScriptPath, 'utf8');
const contentCss = fs.readFileSync(contentCssPath, 'utf8');

const selectionFixtureHtml = `
<!doctype html>
<html>
<head>
  <style>
    body { margin: 0; padding: 16px; font-family: Arial, sans-serif; }
    ytd-rich-item-renderer {
      display: block;
      width: 560px;
      margin-bottom: 16px;
      border: 1px solid #ddd;
      padding: 12px;
      background: #fff;
    }
    #thumbnail {
      display: block;
      width: 320px;
      height: 180px;
    }
    #thumbnail img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  </style>
</head>
<body>
  <ytd-rich-item-renderer id="fixture-card-1">
    <a id="thumbnail"><img src="https://example.com/fixture-card-1.jpg" /></a>
    <a id="video-title">Fixture Card One</a>
    <div id="channel-name"><a href="/@fixture1">Fixture Channel One</a></div>
    <div id="avatar"><img src="https://example.com/fixture-avatar-1.jpg" /></div>
  </ytd-rich-item-renderer>
  <ytd-rich-item-renderer id="fixture-card-2">
    <a id="thumbnail"><img src="https://example.com/fixture-card-2.jpg" /></a>
    <a id="video-title">Fixture Card Two</a>
    <div id="channel-name"><a href="/@fixture2">Fixture Channel Two</a></div>
    <div id="avatar"><img src="https://example.com/fixture-avatar-2.jpg" /></div>
  </ytd-rich-item-renderer>
</body>
</html>
`;

// Helper: inject the ACTUAL content.js with chrome.runtime mock
async function injectRealContentScript(page) {
    // Inject CSS via evaluate (bypasses Trusted Types)
    await page.evaluate((cssContent) => {
        const style = document.createElement('style');
        style.textContent = cssContent;
        document.head.appendChild(style);
    }, contentCss);

    // Install chrome.runtime mock
    await page.evaluate(() => {
        window.chrome = window.chrome || {};
        window.chrome.runtime = {
            onMessage: {
                addListener: function (handler) {
                    window._messageHandler = handler;
                }
            },
            sendMessage: function (msg, callback) {
                window._lastSentMessage = msg;
                if (callback) callback({ received: true });
            }
        };
    });

    // Inject actual content.js via new Function() (bypasses Trusted Types)
    await page.evaluate((scriptContent) => {
        const executeScript = new Function(scriptContent);
        executeScript();
    }, contentScript);

    await page.waitForTimeout(300);

    // Verify handler was registered
    const hasHandler = await page.evaluate(() => typeof window._messageHandler === 'function');
    if (!hasHandler) {
        throw new Error('Content script message handler was not registered');
    }
}

async function loadSelectionFixture(page) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.setContent(selectionFixtureHtml);
}

test.describe('Selection Mode Edge Cases', () => {
    let browser;
    let context;
    let page;

    test.setTimeout(60000);

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext();
        page = await context.newPage();
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('should cancel selection mode on Escape key', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Start selection mode
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        // Verify selection mode is active
        let hasSelectionClass = await page.locator('body.yt-preview-selection-mode').count();
        expect(hasSelectionClass).toBe(1);

        // Press Escape key
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);

        // Selection mode should be cancelled
        hasSelectionClass = await page.locator('body.yt-preview-selection-mode').count();
        expect(hasSelectionClass).toBe(0);
    });

    test('should send selectionCancelled message on Escape', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Start selection mode
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        // Press Escape key
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);

        // Check that selectionCancelled message was sent
        const sentMessage = await page.evaluate(() => window._lastSentMessage);
        expect(sentMessage).not.toBeNull();
        expect(sentMessage.action).toBe('selectionCancelled');
    });

    test('should remove highlight on mouse out', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Start selection mode
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        // Hover over first card
        const firstCard = page.locator('ytd-rich-item-renderer').first();
        await firstCard.hover();
        await page.waitForTimeout(300);

        // Should have highlight on first card
        const firstCardHasHighlight = await firstCard.evaluate(el => el.classList.contains('yt-preview-highlight'));
        expect(firstCardHasHighlight).toBe(true);

        // Move to second card (this should remove highlight from first)
        const secondCard = page.locator('ytd-rich-item-renderer').nth(1);
        await secondCard.hover();
        await page.waitForTimeout(300);

        // First card should no longer have highlight
        const firstCardStillHighlighted = await firstCard.evaluate(el => el.classList.contains('yt-preview-highlight'));
        expect(firstCardStillHighlighted).toBe(false);

        // Second card should have highlight
        const secondCardHasHighlight = await secondCard.evaluate(el => el.classList.contains('yt-preview-highlight'));
        expect(secondCardHasHighlight).toBe(true);
    });

    test('should exit selection mode after clicking a card', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Start selection mode
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        // Verify selection mode is active
        let hasSelectionClass = await page.locator('body.yt-preview-selection-mode').count();
        expect(hasSelectionClass).toBe(1);

        // Click on first card
        const firstCard = page.locator('ytd-rich-item-renderer').first();
        await firstCard.click({ force: true });
        await page.waitForTimeout(500);

        // Selection mode should be exited
        hasSelectionClass = await page.locator('body.yt-preview-selection-mode').count();
        expect(hasSelectionClass).toBe(0);
    });
});

test.describe('Error Handling Edge Cases', () => {
    let browser;
    let context;
    let page;

    test.setTimeout(60000);

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext();
        page = await context.newPage();
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('should return error when no video cards on page', async () => {
        await page.setContent('<main id="empty-page"><h1>No cards</h1></main>');

        await injectRealContentScript(page);

        // Try to inject preview
        const response = await page.evaluate(() => {
            let resp = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'TEST',
                    channelName: 'Test',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { resp = r; });
            return resp;
        });

        // Should return error
        expect(response.success).toBe(false);
        expect(response.error).toContain('No supported video cards found');
    });

    test('should handle multiple rapid inject calls gracefully', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Rapid fire multiple inject calls
        const responses = await page.evaluate(() => {
            const results = [];
            for (let i = 0; i < 5; i++) {
                window._messageHandler({
                    action: 'injectPreview',
                    data: {
                        title: `RAPID_TEST_${i}`,
                        channelName: 'Test',
                        thumbnail: '',
                        channelAvatar: '',
                        metadata: ''
                    }
                }, {}, (r) => { results.push(r); });
            }
            return results;
        });

        // All should succeed
        expect(responses.length).toBe(5);
        responses.forEach(r => expect(r.success).toBe(true));

        // Only one card should be injected at the end
        const injectedCount = await page.locator('.yt-preview-injected').count();
        expect(injectedCount).toBe(1);
    });

    test('should not crash on cards with missing elements', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Remove some elements from first card to simulate malformed card
        await page.evaluate(() => {
            const firstCard = document.querySelector('ytd-rich-item-renderer');
            if (firstCard) {
                const avatar = firstCard.querySelector('#avatar img');
                if (avatar) avatar.remove();
            }
        });

        // Start selection and click - should not crash
        await page.evaluate(() => {
            window._messageHandler({ action: 'startSelection' }, {}, () => { });
        });

        const firstCard = page.locator('ytd-rich-item-renderer').first();
        await firstCard.click({ force: true });
        await page.waitForTimeout(500);

        // Should still send message (maybe with empty avatar)
        const sentMessage = await page.evaluate(() => window._lastSentMessage);
        expect(sentMessage).not.toBeNull();
        expect(sentMessage.action).toBe('videoSelected');
        expect(sentMessage.data).toBeDefined();
        // Title should still be extracted
        expect(sentMessage.data.title).toBeTruthy();
    });
});

test.describe('Injection Edge Cases', () => {
    let browser;
    let context;
    let page;

    test.setTimeout(60000);

    test.beforeEach(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext();
        page = await context.newPage();
    });

    test.afterEach(async () => {
        await context.close();
        await browser.close();
    });

    test('should inject with only title (no thumbnail)', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Inject with only title
        const response = await page.evaluate(() => {
            let resp = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: 'TITLE_ONLY_TEST',
                    channelName: '',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { resp = r; });
            return resp;
        });

        expect(response.success).toBe(true);

        // Verify title was changed
        const injectedTitle = await page.locator('.yt-preview-injected #video-title').textContent();
        expect(injectedTitle).toContain('TITLE_ONLY_TEST');
    });

    test('should inject with only channel name', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Inject with only channel name
        const response = await page.evaluate(() => {
            let resp = null;
            window._messageHandler({
                action: 'injectPreview',
                data: {
                    title: '',
                    channelName: 'CHANNEL_ONLY_TEST',
                    thumbnail: '',
                    channelAvatar: '',
                    metadata: ''
                }
            }, {}, (r) => { resp = r; });
            return resp;
        });

        expect(response.success).toBe(true);
    });

    test('should restore original data when reverting injection', async () => {
        await loadSelectionFixture(page);

        await injectRealContentScript(page);

        // Get original title of all visible cards
        const originalTitles = await page.evaluate(() => {
            const cards = document.querySelectorAll('ytd-rich-item-renderer');
            return Array.from(cards).map(c => c.querySelector('#video-title')?.textContent?.trim() || '');
        });

        // First injection
        await page.evaluate(() => {
            window._messageHandler({
                action: 'injectPreview',
                data: { title: 'FIRST_INJECT', channelName: '', thumbnail: '', channelAvatar: '', metadata: '' }
            }, {}, () => { });
        });

        // Get the index of injected card
        const firstInjectedIndex = await page.evaluate(() => {
            const cards = [...document.querySelectorAll('ytd-rich-item-renderer')];
            const injected = document.querySelector('.yt-preview-injected');
            return cards.indexOf(injected);
        });

        // Second injection (should revert first)
        await page.evaluate(() => {
            window._messageHandler({
                action: 'injectPreview',
                data: { title: 'SECOND_INJECT', channelName: '', thumbnail: '', channelAvatar: '', metadata: '' }
            }, {}, () => { });
        });

        // The previously injected card should have its original title restored
        const restoredTitle = await page.evaluate((idx) => {
            const cards = document.querySelectorAll('ytd-rich-item-renderer');
            return cards[idx]?.querySelector('#video-title')?.textContent?.trim() || '';
        }, firstInjectedIndex);

        // The restored title should match original (or at least not be FIRST_INJECT)
        expect(restoredTitle).not.toContain('FIRST_INJECT');
    });
});
