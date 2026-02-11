const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Authentication State Configuration', () => {
    test('setup-auth should save to local auth file path', async () => {
        const setupAuthPath = path.resolve(__dirname, '../setup-auth.js');
        const setupAuthScript = fs.readFileSync(setupAuthPath, 'utf8');

        expect(setupAuthScript).toContain('tests/auth.local.json');
    });

    test('.gitignore should ignore local auth state file', async () => {
        const gitignorePath = path.resolve(__dirname, '../.gitignore');
        const gitignore = fs.readFileSync(gitignorePath, 'utf8');

        expect(gitignore).toContain('tests/auth.local.json');
    });

    test('repository should not include checked-in auth state file', async () => {
        const trackedAuthPath = path.resolve(__dirname, 'auth.json');
        expect(fs.existsSync(trackedAuthPath)).toBe(false);
    });
});
