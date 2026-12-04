# Adyen Web Inspector

Adyen Web Inspector is a Chrome Manifest V3 extension that inspects `adyen-web` integrations (Drop-in / Components) directly in the browser.

> Disclaimer: This is an independent project and is not an official Adyen product.

## Features

- Infers SDK version, integration flavor and flow, environment, region, and visible script origin; unavailable signals remain unknown.
- Runs browser-visible checks across SDK setup, callbacks, auth, risk, security, and third-party scripts.
- Explains findings with remediation guidance and links to the Inspector rule that produced them.
- Shows a health score with tiering (`excellent`, `incomplete`, `issues`, `critical`); `info`, `notice`, and `skip` results do not affect the score. The views label the tiers Healthy, Incomplete, Needs attention, and Critical.
- Separates checks that do not apply from checks the scan could not verify, and never shows Healthy while any could not be verified.
- Stamps every result with its scan time (to the second), page, and how much checkout configuration was captured; the DevTools panel shows what changed since the previous scan of the same page.
- Exports scan results with raw evidence as JSON and printable PDF reports.
- Copies a prompt that asks a coding agent to fix the findings, and says which ones the scan confirmed and which it only suspects.

## Getting Started

### Prerequisites

- Node.js 24+
- pnpm 10.33.2 (pinned in `package.json`)

### Install

```bash
pnpm install
```

### Build for development

```bash
pnpm dev
```

Then load `dist/` in Chrome:

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click Load unpacked
4. Select the `dist/` directory

### Production build

```bash
pnpm build
```

## Using the extension

1. Open a checkout page and click the extension icon. A neutral `•` badge means a mounted Adyen checkout was found and nothing has been checked yet; click **Run scan** to inspect the current tab (or **Attempt scan** if detection missed it). After a scan the badge shows the health score in the tier's colour, or `?` when the SDK is loaded but no active checkout was inspected.
2. The popup starts in **Essential** view. In **Settings**, choose **Detailed** for expandable fixes, implementation attributes, and scan details. The theme setting applies to the popup, panel, and report.
3. Select a finding in the popup to open the full report at that finding, or choose **Open full report** to see all findings, successful checks, observations, checks that could not be verified or do not apply, network requests, response headers, and extracted config. Use **Export JSON** to download the data or **Export PDF** to open the browser's print dialog with the A4 layout.
4. You can also run a scan, view the same results, and export directly from the **Adyen Inspector** panel in Chrome DevTools. Each finding there links to the tab that shows its evidence, and after a fix the **Overview** tab lists which findings the new scan resolved.

Reports and exports include evidence as scanned, including URL query values, the client key, analytics session IDs, and captured callback source. Review them before sharing.

The Inspector supports Adyen Web v6 or later. The Scan itself refuses inspection in both the popup and DevTools panel when a trusted version (metadata, analytics, script URL, or request URL) is earlier than v6. It also refuses when the legacy checkout `create()` API or a v5-shaped mounted tree is observed without a trusted version of v6 or later. Bundle-text versions are hints only and never gate inspection; unknown versions can still be scanned. Unsupported pages show an upgrade message instead of findings or export actions. Scans are snapshots of browser-visible signals, not proof of server-side settings or payment success. A check that could not be verified is not a pass, and a pass shows only what its detail says. Findings marked for manual review require independent verification.

### Fix findings with a coding agent

**Copy fix prompt**, in the full report and in the DevTools panel, copies a prompt to paste into a coding agent that has the source code of the checkout. The prompt holds:

- The scanned page and what the scan inferred about the integration.
- Every failure, warning, and finding to verify manually, each with what was observed, why it matters, the fix, its usual owner, and a documentation link.
- Recommended improvements as one line each, which the agent is told not to implement unless asked.
- How many checks the scan could not verify, as out of scope.

The findings are split by certainty. A **confirmed** finding states what the scan observed, and the agent is asked to fix it. A **suspected** finding is inferred, for example from reading captured callback source, and the agent is asked to check it against the source first and to leave the code alone if the finding does not hold. Each rule's entry in the [check catalog](docs/architecture/check-catalog.md#how-to-read-a-result) says which kind its warnings are.

The prompt masks URL query values and fragments, client keys, and analytics session IDs and omits captured callback source. The report shows the exact text under **Fix prompt for a coding agent**. The button is unavailable when a scan has no failures, warnings, or findings to verify. The agent cannot rerun the scan, so scan the page again after its changes.

### Why did a check report this?

Follow the **Inspector rule** link in the Detailed popup, DevTools panel, or full report.
The [check catalog](docs/architecture/check-catalog.md) explains the evidence and outcomes for each rule and links to its source file, `src/checks/rules/<category>/<id>.ts`, where each finding's title is written next to the logic that returns it. [`src/checks/`](src/checks/README.md) explains how to read a rule file.
If you have a JSON export, look up its `id` in the same catalog.
For remediation guidance, select **Read Adyen documentation** in a finding (**Read documentation** when the guidance is not from Adyen).

**Errors Adyen Web reports.** The scan lists what Adyen Web itself reported going wrong since the page loaded: an Adyen Web error (such as `IMPLEMENTATION_ERROR`) that the page left uncaught or that a call into the SDK threw, error events in its analytics requests, and payment method scripts it gave up loading. The extension does not read the console: an error the page catches from a bundled SDK, or handles in `onError` without Adyen Web reporting it in analytics, is not seen, and neither are console warnings.

**Wallet diagnostics.** The scan checks for browser blockers only where it observes Apple Pay or Google Pay component creation or a wallet-specific Adyen analytics event in the same frame. An unused wallet in the API payment methods response does not count. If no wallet is observed, those checks do not affect the health score. Besides the browser context and the wallet's script, it reports any Content Security Policy directive that blocked a request to the wallet's own host. A wallet the page created that is not shown is reported as an observation, with what the scan saw that can explain it; it is not graded, and neither are shopper eligibility and merchant registration.

Where a scan observes Apple Pay that needs the Apple Pay domain association file (on live, or in any environment when Apple Pay sets `onValidateMerchant` for the merchant's own certificate), it also requests the file from the hostname Apple Pay most likely validates with (Apple Pay's `domainName` option, else the hostname of the frame that runs Apple Pay), without credentials and without following redirects, and warns when the file is not served as the certificate requires. Adyen's file is compared with Adyen's public reference file. Which hostnames are registered is not visible to a browser, so the warning is a suspicion to check, not a verdict.

**Wallets** in the DevTools panel shows what the last scan observed of each wallet, frame by frame (browser context, script, button, policy blocks, errors, and the Apple Pay domain file), with the results of the wallet checks. It also checks the Apple Pay association file of another hostname, or of one without running a scan. Enter the exact registered hostname (which can be the checkout iframe's hostname) and choose the certificate setup. After a scan, the hostname is filled in with the scan's best guess, which you can change: Apple Pay's `domainName` option, else the hostname of the frame where the scan observed Apple Pay (the one Adyen Web sends when it requests the Apple Pay session), else the scanned page's. The merchant's own certificate is preselected when Apple Pay sets `onValidateMerchant`. Registration itself is not visible to a browser, so the suggestion can be wrong. The check makes a credential-free HTTPS request without following redirects; for Adyen's live certificate it also compares bytes with Adyen's reference. This does not test reachability from Apple, TLS cipher support, registration, or payment success. No merchant hostname is sent to a TLS testing service.

### Known limitations

- The page extraction runs in the page's own JavaScript context, so a page can make its scan report anything; a scan describes what the page shows, not a verified integration.
- To capture CDN integrations, the config interceptor defines `AdyenCheckout`, `AdyenWeb`, and the AMD `define` as accessor properties on `window` before the page runs. Their values stay `undefined` until the SDK assigns them, but `'AdyenCheckout' in window` is `true` from the start, so page code that tests for the SDK with `in` rather than by value can wrongly conclude it is loaded.
- A page that defines `AdyenCheckout` itself as read-only, or declares it with a top-level `const`, `let`, or `class` instead of taking it from `window.AdyenWeb`, keeps an unwrapped factory. Scans then read configuration from the mounted checkout, which cannot confirm that a setting is absent.
- Scan results are kept in extension session storage (10 MB). Scanning a very large number of tabs in one browser session can exhaust it, and further scans then report a storage error until tabs are closed.

## Quality Commands

```bash
pnpm typecheck
pnpm lint
pnpm lint:md
pnpm format:check
pnpm test
pnpm test:integration
pnpm depcruise
pnpm knip
pnpm test:e2e
pnpm validate
```

`pnpm lint` runs ESLint, checks GitHub Actions are pinned, and runs markdownlint. `pnpm format:check` checks formatting without rewriting files (`pnpm format` writes changes). `pnpm test:e2e` builds before running Playwright headless; add `--headed` to watch the browser. CI also installs Chromium.
`pnpm validate` runs typecheck, lint, format check, dependency-cruiser, knip, unit coverage, and integration tests. CI also runs build and E2E tests.
Contributor workflow and coding conventions: [CONTRIBUTING.md](CONTRIBUTING.md)

## Architecture

### Main components

- `src/background/worker.ts`: service worker routing of messages and tab events to the tab state.
- `src/background/tab-state.ts`: per-tab state (checkout activity, scan result, badge, Scan in flight) and its lifecycle rules, reached through a port with Chrome (`chrome-tab-state-browser.ts`) and in-memory adapters.
- `src/background/scan-orchestrator.ts`: scan sequencing and retries, driven through the browser port in `scan-browser.ts`.
- `src/background/frame-merge.ts`: turns every frame's page extraction into the Checkout page.
- `src/background/chrome-scan-browser.ts`: Chrome adapter for the browser port (tabs, scripting, webRequest, fetch).
- `src/background/scan-assessment.ts`: payload assembly and assessment.
- [`src/checks/rules/`](src/checks/rules): one file per rule, `<category>/<id>.ts`, holding its catalog description, possible outcomes, and logic. [`src/checks/index.ts`](src/checks/index.ts) lists them; the scan assessment runs them, and they do not collect evidence or depend on Chrome.
- `src/content/config-interceptor.ts`: MAIN-world config capture (CDN and NPM).
- `src/content/detector.ts`: passive checkout activity detection.
- `src/content/page-extractor.ts`: on-demand page-world extraction.
- `src/shared/checkout-config-schema.ts`: the single mapping from raw Adyen Web options to checkout configuration fields.
- `src/shared/scan-evidence.ts`: checkout configuration evidence (present, absent, or unobserved per field).
- `src/shared/sdk-version.ts`: SDK version signals, their precedence, and the release-date lookup.
- `src/shared/implementation-attributes.ts`: integration flavor, flow, environment, region, and import method; the scan assessment derives them once per scan.
- `src/shared/export-report.ts`: the finding projection every view and report renders.
- `src/popup/*`: compact summary UI.
- `src/devtools/*`: full analysis panel UI.
- `src/shared/*`: types, constants, shared helpers, export logic.

### Scan pipeline

1. Start per-tab network/header collection.
2. Wait for the tab to be ready and allow SPA settle time.
3. Extract page data in `world: "MAIN"` in every accessible frame, retrying briefly while the SDK is still loading, then merge the frames into the Checkout page.
4. Merge collected requests with fallback request discovery.
5. Resolve the SDK version from the strongest signal, fetching same-origin bundles only as a last resort, and attach the latest npm version.
6. Build `ScanPayload` and derive its implementation attributes.
7. Run all checks.
8. Return `ScanResult`, including its SDK presence verdict and implementation attributes. The tab state stores and broadcasts it unless the tab navigated during the Scan.

The scan runs every browser operation through the `ScanBrowser` port, so steps 1–8 are unit-tested with an in-memory adapter; the tab state is tested the same way through its own port. E2E tests cover the Chrome adapters in a real browser.

## Additional Docs

- Architecture reference, with every runtime component and seam: [docs/architecture/architecture.md](docs/architecture/architecture.md)
- Check catalog and rule logic: [docs/architecture/check-catalog.md](docs/architecture/check-catalog.md)
- How to read a rule's source: [src/checks/README.md](src/checks/README.md)
- Contributor workflow: [CONTRIBUTING.md](CONTRIBUTING.md)
- Guidance for coding agents: [AGENTS.md](AGENTS.md), with the domain terms in [CONTEXT.md](CONTEXT.md)
- Security policy: [SECURITY.md](SECURITY.md)
- Privacy policy: [docs/legal/privacy-policy.md](docs/legal/privacy-policy.md)

## License

[MIT](LICENSE)
