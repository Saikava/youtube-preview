// @ts-check
const { defineConfig } = require('@playwright/test');
const path = require('path');

module.exports = defineConfig({
    testDir: './tests',
    fullyParallel: true, // Run tests in parallel
    forbidOnly: !!process.env.CI,
    retries: 1, // Retry once for flaky YouTube tests
    workers: 5, // Run 5 tests in parallel
    timeout: 60000, // 60 second timeout per test
    reporter: 'list', // Use 'list' to avoid opening browser; run 'npx playwright show-report' manually if needed

    use: {
        // Capture screenshot on failure
        screenshot: 'only-on-failure',
        // Record video on failure
        video: 'retain-on-failure',
        // Trace on failure for debugging
        trace: 'retain-on-failure',
    },

    projects: [
        {
            name: 'chromium-extension',
            use: {
                // Launch browser minimized to avoid stealing focus
                launchOptions: {
                    args: [
                        '--start-minimized',
                        '--window-position=-2000,-2000', // Move off-screen
                        '--mute-audio', // Mute audio during tests
                    ],
                },
            },
        },
    ],
});
