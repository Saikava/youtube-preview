const { chromium } = require('@playwright/test');
const path = require('path');

async function setupAuth() {
    console.log('Launching browser for authentication...');
    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext();
    const page = await context.newPage();

    console.log('Navigating to YouTube...');
    await page.goto('https://www.youtube.com');

    console.log('Please log in manually in the opened browser window.');
    console.log('Waiting for user avatar (indicating login)... (timeout: 5 minutes)');

    try {
        // Wait for the avatar image in top right, which indicates user is logged in
        // Selector might need adjustment if YouTube changes, but this is standard for now
        await page.waitForSelector('button#avatar-btn, ytd-topbar-menu-button-renderer #img', { state: 'visible', timeout: 300000 });

        console.log('Login detected! Waiting 3 seconds for cookies to settle...');
        await page.waitForTimeout(3000);

        const authPath = process.env.PLAYWRIGHT_AUTH_FILE
            ? path.resolve(process.cwd(), process.env.PLAYWRIGHT_AUTH_FILE)
            : path.resolve(__dirname, 'tests/auth.local.json');
        await context.storageState({ path: authPath });
        console.log(`SUCCESS: Auth state saved to ${authPath}`);
        console.log('You can close the browser now if it doesn\'t close automatically.');
    } catch (error) {
        console.error('FAILED: Timed out waiting for login or error occurred.');
        console.error(error);
    } finally {
        await browser.close();
    }
}

setupAuth();
