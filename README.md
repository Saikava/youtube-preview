# YouTube Preview Extension

Chrome extension for previewing how a custom video card (thumbnail/title/channel) looks directly on YouTube list pages before publishing.

## Injection Behavior

- Preview injection targets only cards that are fully visible in the current viewport.
- If no fully visible cards are available, injection returns an explicit error instead of injecting offscreen.
- The side panel surfaces that error to the user.
- Metadata injection updates view/time text while preserving lockup channel rows and metadata delimiters.
- Re-injecting reverts the previous card state before applying new preview data.
- Supported surfaces: Home feed, Subscriptions feed, and Suggested videos on Watch pages.

## Load Extension in Chrome

1. Open `chrome://extensions`
2. Enable Developer Mode
3. Click "Load unpacked"
4. Select the repository root folder (the one containing `manifest.json`)

## Development

Install dependencies (needed for testing only):

```
npm install
```

Development and agent operational guidance is maintained in `agents.md`.

## Release Gate

Before publishing or cutting a release, run:

1. `npm audit`
2. `npm test`
3. `npm run test:layout`

## Security

Vulnerability reporting guidance is in `SECURITY.md`.

## License

This project is licensed under the MIT License. See `LICENSE`.
