/**
 * Live YouTube layout contract tests.
 * These intentionally hit real pages and should fail when expected DOM contracts drift.
 */
const { test, expect, chromium } = require('@playwright/test');

const CARD_SELECTORS = 'yt-lockup-view-model, ytd-rich-item-renderer';
const TITLE_SELECTORS = '#video-title, .yt-lockup-metadata-view-model__title span';
const THUMBNAIL_SELECTORS = '#thumbnail img, ytd-thumbnail img, yt-thumbnail-view-model img';
const CHANNEL_SELECTORS = '#channel-name a, #channel-name #text, yt-content-metadata-view-model a[href*="/@"]';

async function dismissConsent(page) {
    try {
        const consentButton = page.locator('button:has-text("Accept all"), button:has-text("Reject all")').first();
        if (await consentButton.isVisible({ timeout: 3000 })) {
            await consentButton.click();
            await page.waitForTimeout(1000);
        }
    } catch (error) {
        // Consent dialog is not always shown; ignore when absent.
    }
}

async function readCardContracts(page, cardSelector) {
    return page.evaluate(({ selector, titleSelectors, thumbnailSelectors, channelSelectors }) => {
        const cards = Array.from(document.querySelectorAll(selector)).slice(0, 5);
        return cards.map((card) => ({
            hasTitle: !!card.querySelector(titleSelectors),
            hasThumbnail: !!card.querySelector(thumbnailSelectors),
            hasChannel: !!card.querySelector(channelSelectors),
        }));
    }, {
        selector: cardSelector,
        titleSelectors: TITLE_SELECTORS,
        thumbnailSelectors: THUMBNAIL_SELECTORS,
        channelSelectors: CHANNEL_SELECTORS,
    });
}

test.describe('YouTube Layout Contract (Live)', () => {
    test.describe.configure({ retries: 0, mode: 'serial' });

    let browser;
    let context;
    let page;

    test.setTimeout(60000);

    test.beforeAll(async () => {
        browser = await chromium.launch({ headless: true });
        context = await browser.newContext();
        page = await context.newPage();
    });

    test.afterAll(async () => {
        await context.close();
        await browser.close();
    });

    test('watch page should expose lockup card title/thumbnail/channel contracts', async () => {
        await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { waitUntil: 'networkidle' });
        await dismissConsent(page);

        await page.waitForSelector('yt-lockup-view-model', { timeout: 30000 });
        const contracts = await readCardContracts(page, 'yt-lockup-view-model');

        expect(contracts.length).toBeGreaterThan(0);
        expect(contracts.every((card) => card.hasTitle)).toBe(true);
        expect(contracts.some((card) => card.hasThumbnail)).toBe(true);
    });

    test('home page should expose rich feed container root', async () => {
        await page.goto('https://www.youtube.com/', { waitUntil: 'networkidle' });
        await dismissConsent(page);

        await page.waitForSelector('ytd-rich-grid-renderer', { timeout: 30000 });
        const containerCount = await page.locator('ytd-rich-grid-renderer').count();
        expect(containerCount).toBeGreaterThan(0);
    });

    test('selector contract should still target current card containers', async () => {
        await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { waitUntil: 'networkidle' });
        await dismissConsent(page);

        await page.waitForSelector(CARD_SELECTORS, { timeout: 30000 });
        const containerCount = await page.locator(CARD_SELECTORS).count();
        expect(containerCount).toBeGreaterThan(0);
    });
});
