/**
 * Side Panel Tests
 * Tests for the side panel that replaced the popup
 */
const { test } = require('./fixtures');
const { expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Side Panel Configuration', () => {

    test('manifest.json should have sidePanel permission and configuration', async () => {
        const manifestPath = path.resolve(__dirname, '..', 'manifest.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

        // Check sidePanel permission exists
        expect(manifest.permissions).toContain('sidePanel');

        // Check side_panel configuration exists
        expect(manifest.side_panel).toBeDefined();
        expect(manifest.side_panel.default_path).toBe('sidepanel.html');
    });

    test('background.js service worker should exist', async () => {
        const backgroundPath = path.resolve(__dirname, '..', 'background.js');
        expect(fs.existsSync(backgroundPath)).toBe(true);
    });

    test('sidepanel.html should exist', async () => {
        const sidepanelPath = path.resolve(__dirname, '..', 'sidepanel.html');
        expect(fs.existsSync(sidepanelPath)).toBe(true);
    });

});

test.describe('Side Panel UI', () => {

    test('should display all form elements in side panel', async ({ context, extensionId }) => {
        // Open the side panel HTML directly for testing
        const sidePanelPage = await context.newPage();
        await sidePanelPage.goto(`chrome-extension://${extensionId}/sidepanel.html`);
        await sidePanelPage.waitForLoadState('domcontentloaded');

        // Check header
        await expect(sidePanelPage.locator('h1')).toHaveText('YouTube Preview');

        // Check thumbnail upload area
        await expect(sidePanelPage.locator('#thumbnailDropZone')).toBeVisible();
        await expect(sidePanelPage.locator('#thumbnailPlaceholder')).toBeVisible();

        // Check title input
        const titleInput = sidePanelPage.locator('#videoTitle');
        await expect(titleInput).toBeVisible();
        await expect(titleInput).toHaveAttribute('placeholder', 'Enter video title...');

        // Check channel section
        await expect(sidePanelPage.locator('#avatarDropZone')).toBeVisible();
        await expect(sidePanelPage.locator('#channelName')).toBeVisible();

        // Check metadata field (read-only)
        const metadataInput = sidePanelPage.locator('#videoMetadata');
        await expect(metadataInput).toBeVisible();
        await expect(metadataInput).toHaveAttribute('readonly', '');

        // Check action buttons
        await expect(sidePanelPage.locator('#selectFromPage')).toBeVisible();
        await expect(sidePanelPage.locator('#injectPreview')).toBeVisible();
        await expect(sidePanelPage.locator('#clearData')).toBeVisible();

        await sidePanelPage.close();
    });

    test('should allow typing in title field', async ({ context, extensionId }) => {
        const sidePanelPage = await context.newPage();
        await sidePanelPage.goto(`chrome-extension://${extensionId}/sidepanel.html`);
        await sidePanelPage.waitForLoadState('domcontentloaded');

        const titleInput = sidePanelPage.locator('#videoTitle');

        await titleInput.fill('My Amazing Video Title');
        await expect(titleInput).toHaveValue('My Amazing Video Title');

        await sidePanelPage.close();
    });

    test('should allow typing in channel name field', async ({ context, extensionId }) => {
        const sidePanelPage = await context.newPage();
        await sidePanelPage.goto(`chrome-extension://${extensionId}/sidepanel.html`);
        await sidePanelPage.waitForLoadState('domcontentloaded');

        const channelInput = sidePanelPage.locator('#channelName');

        await channelInput.fill('My Channel');
        await expect(channelInput).toHaveValue('My Channel');

        await sidePanelPage.close();
    });

    test('should persist data after reopening side panel', async ({ context, extensionId }) => {
        // Open side panel and enter data
        const page1 = await context.newPage();
        await page1.goto(`chrome-extension://${extensionId}/sidepanel.html`);

        await page1.locator('#videoTitle').fill('Persistent Title');
        await page1.locator('#channelName').fill('Persistent Channel');

        // Wait for save (debounced)
        await page1.waitForTimeout(500);
        await page1.close();

        // Reopen side panel
        const page2 = await context.newPage();
        await page2.goto(`chrome-extension://${extensionId}/sidepanel.html`);

        // Check data persisted
        await expect(page2.locator('#videoTitle')).toHaveValue('Persistent Title');
        await expect(page2.locator('#channelName')).toHaveValue('Persistent Channel');

        await page2.close();
    });

    test('should clear all data when clear button clicked', async ({ context, extensionId }) => {
        // Clear any existing data first
        const page = await context.newPage();
        await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
        await page.locator('#clearData').click();
        await page.waitForTimeout(300);

        // Enter new data
        await page.locator('#videoTitle').fill('Title to Clear');
        await page.locator('#channelName').fill('Channel to Clear');
        await page.waitForTimeout(500);

        // Click clear button
        await page.locator('#clearData').click();
        await page.waitForTimeout(300);

        // Check fields are cleared
        await expect(page.locator('#videoTitle')).toHaveValue('');
        await expect(page.locator('#channelName')).toHaveValue('');

        await page.close();
    });

});
