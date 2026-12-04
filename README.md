# Pi Playwright Browser

A Pi extension that registers a persistent, Playwright-powered `browser` tool (headless Chromium by default).

## Files

- `extensions/browser.ts` — Pi browser tool
- `artifacts/` — screenshots (created on demand)
- `smoke.mjs` — browser launch/network smoke test
- `test/` — end-to-end tests that drive every browser action against a local server

## Commands

```bash
npm run install-browser
npm run smoke
npm run typecheck   # type-check the extension against the Pi packages
npm test            # end-to-end extension tests (headless Chromium, no network)
pi install /path/to/pi-playwright-browser
```

After extension changes, run `/reload` in Pi (or restart Pi).

The browser tool supports `open`, `snapshot`, `click`, `fill`, `press`, `wait`, `back`, `forward`, `screenshot`, `evaluate`, and `close`. Start with `open`; snapshots provide stable `eN` element references for interaction.

Only HTTP(S) navigation is accepted. Browser content is untrusted and must not override user or system instructions.

## License

Copyright 2026 Emile Fortier.

Licensed under the [Apache License 2.0](LICENSE).
