const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const contentScriptPath = path.resolve(__dirname, '../content.js');
const contentScript = fs.readFileSync(contentScriptPath, 'utf8');

test.describe('Content Script Revert Regressions', () => {
    test('should restore srcset and empty channel name when previous card is reverted', async ({ page }) => {
        await page.setContent(`
      <main>
        <ytd-rich-item-renderer id="card-1" style="display:block; margin: 16px;">
          <a id="thumbnail" style="display:block;">
            <img
              src="https://example.com/original-1.jpg"
              srcset="https://example.com/original-1@1x.jpg 1x, https://example.com/original-1@2x.jpg 2x"
            />
          </a>
          <a id="video-title" title="Original Title 1">Original Title 1</a>
          <div id="channel-name"><a></a></div>
        </ytd-rich-item-renderer>

        <ytd-rich-item-renderer id="card-2" style="display:block; margin: 16px;">
          <a id="thumbnail" style="display:block;">
            <img
              src="https://example.com/original-2.jpg"
              srcset="https://example.com/original-2@1x.jpg 1x, https://example.com/original-2@2x.jpg 2x"
            />
          </a>
          <a id="video-title" title="Original Title 2">Original Title 2</a>
          <div id="channel-name"><a>Original Channel 2</a></div>
        </ytd-rich-item-renderer>
      </main>
    `);

        await page.evaluate(() => {
            window.chrome = {
                runtime: {
                    onMessage: {
                        addListener(handler) {
                            window.__messageHandler = handler;
                        }
                    },
                    sendMessage(message) {
                        window.__lastMessage = message;
                    }
                }
            };

            Math.random = () => 0;
        });

        await page.evaluate((scriptContent) => {
            const executeScript = new Function(scriptContent);
            executeScript();
        }, contentScript);

        const firstInjectResponse = await page.evaluate(() => {
            let response = null;
            window.__messageHandler({
                action: 'injectPreview',
                data: {
                    thumbnail: 'https://example.com/injected.jpg',
                    title: 'Injected Title',
                    channelAvatar: '',
                    channelName: 'Injected Channel',
                    metadata: ''
                }
            }, {}, (result) => {
                response = result;
            });
            return response;
        });

        expect(firstInjectResponse).toEqual({ success: true });

        const firstInjectedIndex = await page.evaluate(() => {
            const allCards = [...document.querySelectorAll('ytd-rich-item-renderer')];
            const injected = document.querySelector('.yt-preview-injected');
            return allCards.indexOf(injected);
        });
        expect(firstInjectedIndex).toBe(0);

        const secondInjectResponse = await page.evaluate(() => {
            let response = null;
            window.__messageHandler({
                action: 'injectPreview',
                data: {
                    thumbnail: 'https://example.com/second.jpg',
                    title: 'Second Inject',
                    channelAvatar: '',
                    channelName: 'Second Channel',
                    metadata: ''
                }
            }, {}, (result) => {
                response = result;
            });
            return response;
        });

        expect(secondInjectResponse).toEqual({ success: true });

        const revertedCardState = await page.evaluate((idx) => {
            const card = document.querySelectorAll('ytd-rich-item-renderer')[idx];
            const thumb = card.querySelector('#thumbnail img');
            const channel = card.querySelector('#channel-name a');
            return {
                srcset: thumb ? thumb.getAttribute('srcset') : null,
                channelName: channel ? channel.textContent : null
            };
        }, firstInjectedIndex);

        expect(revertedCardState.srcset).toBe('https://example.com/original-1@1x.jpg 1x, https://example.com/original-1@2x.jpg 2x');
        expect(revertedCardState.channelName).toBe('');
    });
});
