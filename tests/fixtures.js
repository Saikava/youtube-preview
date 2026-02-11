/**
 * Test fixtures for Chrome extension testing with Playwright
 */
const { test: base, chromium } = require('@playwright/test');
const path = require('path');

// Path to the extension
const extensionPath = path.resolve(__dirname, '..');

/**
 * Custom test fixture that launches browser with the extension loaded
 */
const test = base.extend({
    // Browser context with extension
    context: async ({ }, use) => {
        const context = await chromium.launchPersistentContext('', {
            headless: false, // Extensions require headed mode
            args: [
                `--disable-extensions-except=${extensionPath}`,
                `--load-extension=${extensionPath}`,
                '--no-first-run',
                '--disable-default-apps',
                '--start-minimized',
                '--window-position=-2000,-2000', // Move off-screen to avoid focus stealing
            ],
        });

        await use(context);
        await context.close();
    },

    // Extension ID helper - gets ID from chrome://extensions page
    extensionId: async ({ context }, use) => {
        // Navigate to extensions page to get the ID
        const extPage = await context.newPage();
        await extPage.goto('chrome://extensions');

        // Enable developer mode to see extension IDs
        await extPage.evaluate(() => {
            // Access the extensions manager to get extension info
            const manager = document.querySelector('extensions-manager');
            if (manager && manager.shadowRoot) {
                const toolbar = manager.shadowRoot.querySelector('extensions-toolbar');
                if (toolbar && toolbar.shadowRoot) {
                    const toggle = toolbar.shadowRoot.querySelector('#devMode');
                    if (toggle && !toggle.checked) {
                        toggle.click();
                    }
                }
            }
        });

        await extPage.waitForTimeout(500);

        // Get extension ID from the page
        const extensionId = await extPage.evaluate(() => {
            const manager = document.querySelector('extensions-manager');
            if (manager && manager.shadowRoot) {
                const itemsList = manager.shadowRoot.querySelector('#items-list');
                if (itemsList && itemsList.shadowRoot) {
                    const items = itemsList.shadowRoot.querySelectorAll('extensions-item');
                    for (const item of items) {
                        // Look for our extension by name
                        const name = item.shadowRoot?.querySelector('#name')?.textContent;
                        if (name && name.includes('YouTube')) {
                            return item.id;
                        }
                    }
                    // Fallback: return first extension ID
                    if (items.length > 0) {
                        return items[0].id;
                    }
                }
            }
            return null;
        });

        await extPage.close();

        if (!extensionId) {
            throw new Error('Could not find extension ID');
        }

        await use(extensionId);
    },

});

module.exports = { test };
