# Architecture Notes

## Runtime Components

- `background.js`
  - Configures side panel opening behavior on extension action click.
- `sidepanel.html` + `sidepanel.js`
  - Collects preview input (thumbnail/title/channel/metadata).
  - Persists data in `chrome.storage.local`.
  - Sends `startSelection` and `injectPreview` messages to active YouTube tab.
- `content.js`
  - Handles `startSelection` and `injectPreview` messages.
  - Supports current YouTube card containers used by:
    - Home feed
    - Subscriptions feed
    - Watch-page suggested videos
  - Selection mode:
    - highlights candidate cards
    - extracts selected card data
    - sends `videoSelected` back to extension runtime
  - Injection mode:
    - picks a fully visible candidate card (in viewport)
    - rejects hidden/zero-size/offscreen cards
    - returns explicit error when no fully visible card exists
    - applies preview values (including metadata where supported)
    - preserves lockup metadata delimiters and channel row text
    - stores original state and reverts prior injection on next inject.

## Message Flow

1. User clicks **Select from Page** in side panel.
2. Side panel sends `{ action: 'startSelection' }` to content script.
3. Content script enters selection mode and emits `{ action: 'videoSelected', data }` after click.
4. Side panel updates local state and UI from extracted data.
5. User clicks **Inject Preview**.
6. Side panel sends `{ action: 'injectPreview', data }`.
7. Content script injects preview into one fully visible card and returns `{ success: true }` or `{ success: false, error }`.

## Test Structure

- Default deterministic lane (`npm test`):
  - `tests/auth-config.spec.js`
  - `tests/edge-cases.spec.js`
  - `tests/homepage.spec.js`
  - `tests/injection-visibility.spec.js`
  - `tests/revert-regression.spec.js`
  - `tests/sidepanel-behavior.spec.js`
  - `tests/sidepanel.spec.js`
  - `tests/subscriptions-channel-info.spec.js`
- Live layout contract lane (`npm run test:layout`):
  - `tests/layout-contract.spec.js`: strict live YouTube DOM contract checks for Home and Watch suggested cards.

## Known Stability Constraints

- Live YouTube DOM and consent/geo variations are inherently unstable.
- Critical homepage/subscription selector behavior is covered by deterministic fixture tests.
- Layout-contract lane runs with zero retries to detect DOM drift immediately.
