# AGENTS.md — Guidance for AI Coding Agents

This file provides context and conventions for AI coding agents (GitHub Copilot, Claude, Cursor, etc.) working on the Adyen Web Inspector codebase.

---

## Project Overview

Adyen Web Inspector is a Chrome Manifest V3 extension that analyses adyen-web (Drop-in / Components) integrations. It consists of a background service worker, content scripts, a popup, and a DevTools panel — all built with TypeScript, Preact, and Vite.

---

## Build & Test Commands

| Command                 | Purpose                                                               |
| ----------------------- | --------------------------------------------------------------------- |
| `pnpm install`          | Install dependencies (pnpm 10.33.2 pinned in `package.json`)          |
| `pnpm dev`              | Build in watch mode (`dist/`)                                         |
| `pnpm build`            | Production build                                                      |
| `pnpm typecheck`        | TypeScript type check (`tsc --noEmit`)                                |
| `pnpm lint`             | ESLint + pinned Actions check + Markdown lint                         |
| `pnpm lint:fix`         | ESLint + Markdown lint with auto-fix                                  |
| `pnpm lint:md`          | Markdown lint (`markdownlint-cli2`)                                   |
| `pnpm format`           | Prettier write                                                        |
| `pnpm format:check`     | Prettier check                                                        |
| `pnpm test`             | Unit tests (Vitest)                                                   |
| `pnpm test:coverage`    | Unit tests with V8 coverage                                           |
| `pnpm test:integration` | Integration tests (cross-module pipeline)                             |
| `pnpm test:e2e`         | E2E tests (Playwright + Chromium)                                     |
| `pnpm docs:catalog`     | Regenerate the check catalog's rule entries from `src/checks/rules/`  |
| `pnpm validate`         | Typecheck, lint, format check, depcruise, knip, coverage, integration |

Keep pnpm settings such as `overrides` and `allowBuilds` in `pnpm-workspace.yaml`. pnpm 10 ignores the `pnpm` field in `package.json`, so a lockfile regenerated with settings there silently drops the security overrides.

`minimumReleaseAge: 30240` in `pnpm-workspace.yaml` follows company policy: packages published less than 21 days ago are blocked. Dependabot uses the same 21-day cooldown, and the auto-merge workflow skips any update younger than that.

---

## Key Conventions

### TypeScript

- **Strict mode** is fully enabled: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `allowUnreachableCode: false`, `allowUnusedLabels: false`, `verbatimModuleSyntax`, `isolatedModules`, `erasableSyntaxOnly`, `noUncheckedSideEffectImports`.
- Use `globalThis` instead of `window`.
- `lib` is ES2025 (iterator helpers, `Promise.try`), so the manifest requires Chrome 128 (`minimum_chrome_version`).
- Use `node:` prefix for Node.js built-ins (e.g. `import {resolve} from 'node:path'`).
- Relative imports in `src/` include the `.js` extension (`.css` for stylesheets), even for `.ts`/`.tsx` files; there is no path alias. ESLint enforces this. Tests import `src/` without extensions.
- When a property is `string | undefined` via `exactOptionalPropertyTypes`, use spread to conditionally include it: `...(val === undefined ? {} : {key: val})`.

### Preact / JSX

- `jsxImportSource` is set to `preact` in tsconfig — no manual `import {h}` needed.
- Hooks come from `preact/hooks`.
- CSS Modules are typed as `Record<string, string | undefined>`. Read class names through the shared helper: `const s = cssModule(styles);` (`src/popup/components/css-module.ts`).
- Never use array index as a JSX key — use a stable identifier like `check.id`.

### Linting (gts / ESLint)

- `--max-warnings=0` enforced on ESLint gate.
- On top of gts, ESLint applies the typescript-eslint `strict-type-checked` and `stylistic-type-checked` presets and the `unicorn`, `regexp`, and `sonarjs` recommended presets. The few opted-out rules are listed next to each plugin's rules in `eslint.config.js`; scoped overrides cover the config interceptor, the Vite plugin, and tests.
- `noInlineConfig: true` on source files (tests are excluded — they may use `eslint-disable` and `@ts-expect-error` with description).
- `@typescript-eslint/ban-ts-comment` blocks `@ts-ignore` and `@ts-nocheck`; `@ts-expect-error` is only allowed in test files with a description.
- `eslint-plugin-import-x` enforces no import cycles and no duplicate imports.
- `eslint-plugin-security` detects runtime hazards (eval, child process, buffer, etc.).
- No nested ternaries — extract to `if`/`else` or helper functions.
- `String#replaceAll()` over regex-based `String#replace()`.
- `element.remove()` over `parent.removeChild(element)`.
- No `document.write()` — use `iframe.srcdoc` instead.
- Write promise chains with `await` (`unicorn/prefer-await`). Discard a fire-and-forget promise with `void`: `void promise.catch(() => {})`; to ignore a failure inside an async function, `await Promise.allSettled([promise])`.
- `Number()` over `Number.parseInt()` and global `parseInt()` for integer text (`unicorn/prefer-number-coercion`).
- No multiple `Array#push()` calls — use spread: `arr.push(...items)`.
- `Array#toSorted()` over in-place `Array#sort()`.
- Export functions as function declarations, not `export const fn = () => …`.
- Empty functions are allowed only as arrows (for `.catch(() => {})`).
- Functions used as callbacks should be declared at module scope, not inside component render functions.
- Interfaces declare functions as properties (`read: (tabId: number) => Promise<T>`), not methods, so parameter types are checked strictly (`@typescript-eslint/method-signature-style`).
- Functions stay within a cyclomatic complexity of 15 and a nesting depth of 4; split a function rather than raising the limit. Parameters are not reassigned, shadowing is not allowed, and string building uses template literals.
- `knip` enforces no unused exports; remove dead code instead of suppressing. `pnpm knip` also runs `knip --production`, which ignores tests, so an export used only by tests is reported as unused.
- Architecture seams are lint-enforced too; **Key Rules** lists them and [docs/architecture/architecture.md](docs/architecture/architecture.md) names the gate of each.
- Markdown files are linted with `markdownlint-cli2`; JSDoc descriptions must be complete sentences (`jsdoc/require-description-complete-sentence`).
- JSDoc comment lines have no leading `*` (`unicorn/no-asterisk-prefix-in-documentation-comments`), so `jsdoc/check-alignment` is off.
- Deprecated APIs are errors. The one exception is `document.execCommand('copy')` in `src/popup/components/chrome-report-browser.ts`, the only way to copy from a DevTools panel, where a permissions policy refuses the Clipboard API.

### CSS Modules

- Files use `.module.css` extension.
- Access values through `cssModule(styles)`, which satisfies `noPropertyAccessFromIndexSignature` and gives an empty class for undefined names.

### Commit Messages

Conventional Commits enforced by commitlint:

```text
feat: add locale validation check
fix: correct CSP frame-src matching
test: add environment mismatch tests
```

Allowed types: `feat`, `fix`, `chore`, `docs`, `style`, `refactor`, `test`, `ci`, `build`, `revert`.

---

## Architecture

### Key Rules

The digest of the architecture. Each rule is a seam that [docs/architecture/architecture.md](docs/architecture/architecture.md) describes in full, with the gate that enforces it and the tests that cover it; read the seam for the area you are changing before you change it.

- Each rule is one file, `src/checks/rules/<category>/<id>.ts`, exporting one `defineCheck()` with its catalog description, declared outcomes, and runner; it is a pure function — no `chrome.*` calls, no side effects (lint-enforced). Run `pnpm docs:catalog` after changing a rule's description or outcomes.
- Checks read checkout config via `readCheckoutField()`, response headers via `readDocumentHeader()`, and CSP via `readPagePolicy()`, never the raw slots or `documentHeaders` (lint-enforced), and read flavor, flow, environment, and region from the runner context's `attributes`.
- Read Adyen URLs through `readAdyenEndpoint()` (`shared/adyen-endpoint.ts`) and checkout activity through `shared/checkout-signals.ts`; don't match Adyen hosts or checkout selectors elsewhere.
- The Scan runs through the `ScanBrowser` port, which reports raw network traffic; test it with `createFakeScanBrowser()`, not Chrome mocks. Per-tab state, the badge, and the Scan lifecycle live in `tab-state.ts` behind its own port (`createFakeTabStateBrowser()` in tests), and every change publishes the tab's snapshot; the popup and panel follow it through a `TabStateClient` (`connectTabStateClient()` in tests).
- Views render issue rows from the finding projection (`shared/export-report.ts`) and read `ScanResult.attributes`; they may not import `shared/results.ts`, the implementation-attribute rules, or storage keys (lint-enforced).
- A rule skips with `skip()` when it does not apply and with `unverified()` when the scan lacked the evidence; views count unverified checks and never show Healthy or green for them. Pass titles state only what the evidence shows.
- Exports go through `shared/report-export.ts` and are redacted by `redactScanResult()` unless the user includes raw evidence. Every view of a result shows `ScanStamp`.
- A rule's `warn` outcome declares its certainty (`confirmed` or `suspected`); the fix prompt (`shared/fix-prompt.ts`) is built from the issue rows, is always redacted, and tells a coding agent to check a suspected finding against the source before changing code.
- New captured checkout options go in `readCheckoutOptions()` (`src/shared/checkout-config-schema.ts`), never in a capture path.
- Wallet rules are the `wallets` category and apply only to frames where the scan observed the wallet (`walletFrames()` in `checks/rules/wallets/shared.ts`). The Apple Pay domain association file is read through `shared/apple-pay-domain.ts`: by the Scan through `ScanBrowser.probeFile()` into `ScanPayload.applePayDomain`, only where `requiresApplePayDomainFile()` holds, and by the DevTools Wallets tab on submit.
- The scan reads the errors Adyen Web itself reports (uncaught or thrown `AdyenCheckoutError`s, analytics error events), never the console: wrapping `console` would make every page's console messages point at the extension.
- The extension works on a page at rest: a scan reads what the page shows and what it recorded since the page loaded, and never clicks, submits, or reloads.
- Module boundaries are enforced by dependency-cruiser, and the seams by dependency-cruiser, ESLint, the types, and the build. `shared/` imports nothing outside `shared/`.
- `knip` enforces no unused exports (including exports used only by tests, via `knip --production`) — remove dead code, don't suppress.
- Coverage is 100% (lines, statements, branches, functions) for every file in `src/`, enforced per file in `vitest.config.ts`. Test new behaviour through the module's interface; remove unreachable branches instead of excluding them.

### Module Boundaries

Enforced by dependency-cruiser. **Do not violate these:**

- `popup/` → can import from `popup/` and `shared/`
- `devtools/` → can import from `devtools/`, `shared/`, and `popup/components/` (reused UI)
- `content/` → can import from `content/` and `shared/`
- `checks/` → can import from `checks/` and `shared/`
- `shared/` → no imports from other layers
- `background/{scan-orchestrator,scan-assessment,frame-merge,captured-traffic}.ts` → cannot import the Chrome adapters, network recorder, npm registry, worker, or tab state
- `background/tab-state.ts` → cannot import the Chrome adapters, network recorder, npm registry, worker, or the Scan
- Only `background/scan-assessment.ts` imports the `checks/` layer, through `checks/index.ts`
- `background/scan-browser.ts` → can import `shared/types.ts` only
- `background/chrome-{scan,tab-state}-browser.ts` → imported only by `background/worker.ts`
- `background/{network-recorder,npm-registry}.ts` → imported only by `background/chrome-scan-browser.ts`
- `popup/components/chrome-report-browser.ts` → imported only by `popup/PopupApp.tsx`, `devtools/panel/Panel.tsx`, and `report/reportEntry.ts`
- `popup/components/chrome-tab-state-client.ts` → imported only by `popup/PopupApp.tsx` and `devtools/panel/Panel.tsx`
- `shared/{checkout-config-schema,adyen-endpoint}.ts` → can import `shared/types.ts` only
- `shared/{scan-evidence,sdk-presence}.ts` → can import `shared/types.ts`, `shared/adyen-endpoint.ts`, and the config field schema only
- `shared/checkout-capture.ts` → can import types, the config field schema, and the Adyen endpoint only
- `shared/shadow-root-record.ts` → imports nothing
- `shared/checkout-signals.ts` → can import types, the Adyen endpoint, configuration evidence, and SDK presence only

### Layer Responsibilities

| Layer         | What it does                                         | What it must NOT do                             |
| ------------- | ---------------------------------------------------- | ----------------------------------------------- |
| `shared/`     | Types, constants, pure utility functions             | Import from any other layer                     |
| `content/`    | DOM reading, page-world extraction                   | Access `chrome.storage`, run checks             |
| `background/` | Orchestration, network interception, scan assessment | Render UI, touch the DOM                        |
| `checks/`     | Pure rules that evaluate scan evidence               | Collect evidence, access the browser or clock   |
| `popup/`      | Quick summary UI                                     | Run checks directly, access `chrome.webRequest` |
| `devtools/`   | Full inspection panel UI                             | Run checks directly, access `chrome.webRequest` |

### Check Rules

Every rule is a **pure function** — synchronous, no side effects, no `chrome.*` API calls — defined in its own file, `src/checks/rules/<category>/<id>.ts`:

```typescript
export const riskModuleNotDisabled = defineCheck({
  id: 'risk-module-not-disabled',
  category: 'risk',
  description: ['Warns at high impact when observed checkout options explicitly set `risk.enabled: false`. …'],
  outcomes: { pass: true, warn: { impact: 'high', certainty: 'confirmed' }, skip: true },
  run: (payload, { pass, warn, skip }) => { … },
});
```

Rule-specific guidance:

- The file name is the rule's ID, and the folder is its category. A merchant who follows the catalog's **Source** link lands on this file, so keep everything the rule reports in it: its description, outcomes, and the title, detail, remediation, and `docsUrl` of each finding written where it is returned. Name a string constant only when the rule repeats it. The runner decides every outcome in the rule's own file, even when a sibling rule follows the same steps; do not pass a rule's texts to a shared runner. That folder's `shared.ts` holds readings and wording several rules in the category share, and may return an outcome only when every rule words it the same way (`callbackPresent()`, `skipUnenforced()`).
- `description` is the rule's catalog entry, one string per paragraph: what evidence it reads, what each outcome means, and what it cannot verify. Link repository files by their path from the root (a link target such as `/src/checks/callback-source.ts`) and other rules by anchor (`#risk-df-iframe`). Run `pnpm docs:catalog` after changing a description or outcomes.
- `outcomes` declares every severity the rule can report. `pass`, `info`, `fail`, and `skip` are `true` (a `fail` is always high impact); `warn` names its impact (`'medium'`, `'high'`, or `'low'`) and its certainty: `{ impact: 'medium', certainty: 'confirmed' }` when the evidence shows what the warning states, `'suspected'` when the rule infers it (static reading of callback source, or a title worded "appears to"), or both (`['confirmed', 'suspected']`), in which case each `warn({ …, certainty })` names one. The fix prompt tells a coding agent to fix confirmed findings and to check suspected ones against the source first, so do not declare an inference confirmed; `notice` names `'manual'` or `'low'`, or both (`['low', 'manual']`), in which case each `notice({ …, impact })` names one.
- Runner helpers: `pass(title, detail?)`, `info(title, detail?)`, `skip(title, reason)`, `unverified(title, reason)`, and `fail`/`warn`/`notice({ title, detail?, observed?, remediation?, docsUrl? })`. A rule that declares `skip` gets both skip helpers: `skip` when the rule does not apply to the integration (Sessions flow, test environment, no CSP to inspect), and `unverified` when the scan lacked the evidence to decide (no captured configuration, unavailable headers, no observed status). Views count unverified checks beside the health result and the tier cannot be Healthy while any remain, so choose deliberately. Put the value a finding rests on in `observed`, and keep `detail` for the consequence. A pass title states only what the evidence shows; say what it does not show in its detail. Destructure them in the runner signature (`(payload, { pass, skip }) => …`); a shared helper that reports takes `Pick<CheckContext, 'pass' | 'skip'>`.
- Read the scan conclusions — SDK presence and implementation attributes (flavor, flow, environment, region, import method, checkout activity) — from the runner context, `(payload, { sdkPresence, attributes, pass }) => …`, not by re-deriving them from the payload. Use `documentationIntegration(attributes)` from `checks/constants.ts` for Drop-in/Components docs links.
- Add each new ID under its category in `CheckIdsByCategory` in `src/shared/types.ts`, and add the rule to `ALL_CHECKS` in `src/checks/index.ts`, whose order is the order results are listed in.
- Severity set is: `pass`, `warn`, `fail`, `notice`, `info`, `skip`. Use `notice` for "a person must verify this" outcomes, and `unverified()` for "this scan could not see the evidence" outcomes.
- A rule's tests are one file mirroring its source, `tests/unit/checks/rules/<category>/<id>.test.ts`, so the catalog can link them as worked examples; a test that needs several rules belongs to the rule its expectation is about. Tests of the readings (`page-policy`, `callback-source`) and the registry stay in `tests/unit/checks/`.
- `tests/unit/docs/check-catalog.test.ts` checks that the catalog matches the rules, that each rule and its tests are in the files its ID names, that IDs resolve to headings, and representative outcomes; `tests/unit/docs/documentation.test.ts` checks local Markdown links, documented pnpm commands, README health tiers, and manifest/Sonar/package version parity.

---

## Testing

### Unit Tests

- Location: `tests/unit/` (subdirectories: `background/`, `checks/`, `content/`, `devtools/`, `popup/`, `shared/`, `docs/`)
- Framework: Vitest with jsdom
- Fixtures: `tests/fixtures/makeScanPayload.ts` — use `makeScanPayload()`, `makeAdyenPayload()` (complete captured options), `makeCheckoutPage()` (the merged page on a payload), `makePageExtract()` (one frame's extraction; both take `observedConfig` with only the observed sources, such as `{ captured: makeCapturedConfig(…) }`), `makeCapturedConfig(options, complete?)`, `makeCheckoutConfig()`, `makeDocumentHeaders(headers?)` and `UNAVAILABLE_DOCUMENT_HEADERS`, `makeAdyenMetadata()`, `makeRequest()`, `makeHeader()`, `makeScanResult()` (derives the conclusions, health score, and Standard assessment from its payload and checks; the default payload exposes SDK metadata, so pass a payload without it for a scan that found no SDK). Run a check with `requireCheck(ALL_CHECKS, id).run(payload)` or `runCheck(check, payload)`; both fail the test when a result is not one of the rule's declared outcomes.
- Scan tests: drive `runScan()` through `createFakeScanBrowser()` and `framesOf()` from `tests/fixtures/fakeScanBrowser.ts`, passing raw network traffic (`network: { responses, posts }`); assert on the returned `ScanResult` and the recorded port calls. Test traffic reading, document headers, and analytics through `runScan()`; test frame selection and field scope with `mergeFrames()` directly.
- Tab state tests: drive `createTabState()` with `createFakeTabStateBrowser()` and a controllable scan function; assert on stored state, badges, and the published snapshots, including navigation while a Scan is pending.
- Scan lifecycle hook tests: connect the real tab state with `connectTabStateClient()` from `tests/fixtures/inMemoryTabStateClient.ts` and render the hook; no `chrome` stubs are needed.
- Page extraction tests: set up the jsdom document and page globals (the capture record on `PAGE_GLOBALS.checkoutCapture`), import `src/content/page-extractor.ts`, and read the `PageExtractResult` it publishes. Test the mounted Preact tree walk through `readMountedCheckout(document, shadowRootOf)` directly.
- Coverage is **100% lines, statements, branches, and functions for every file in `src/`**, enforced per file (`vitest.config.ts`: `thresholds: { 100: true, perFile: true }`); only declaration-only modules are excluded. Entry points, the service worker, the detector, and the report page have unit tests too. Cover new behaviour with a test through the module's interface; when a branch cannot be reached, remove it rather than excluding it.

### Integration Tests

- Location: `tests/integration/`
- Framework: Vitest with jsdom (separate config: `vitest.integration.config.ts`)
- Purpose: Cross-module pipeline tests — exercises `ALL_CHECKS → health score → standard compliance` end-to-end.
- Uses the same fixtures as unit tests.

### E2E Tests

- Location: `tests/e2e/`
- Framework: Playwright with Chromium persistent context loading the built extension. Runs headless using the full Chromium build (`channel: 'chromium'`), because the default headless shell cannot load extensions; pass `--headed` (for example `pnpm test:e2e --headed`) to watch the browser.
- Fixture pages: `tests/fixtures/*.html`; `tests/e2e/fixture-server.mjs` serves them on port 4321 and supplies scenario-specific security headers.
- `tests/e2e/scenarios.test.ts` scans offline dummy merchant scenarios using `scanFixture()` from `tests/e2e/fixtures.ts`; external script/API requests are fulfilled locally and the npm version cache is seeded for deterministic results.
- Keep a meaningful browser-result assertion for each registered check ID in `scenarios.test.ts`. Use the optional `duringScan` callback on `scanFixture()` for traffic that must occur during a scan (such as analytics POSTs).
- `tests/e2e/ui.test.ts` checks what the built popup and DevTools panel render. The popup inspects the active tab of its window, so open it with `openPopupFor()`, which adds it as a background tab beside the fixture page. `openDevtoolsPanelFor()` loads the real panel bundle in a tab and stubs only `chrome.devtools.inspectedWindow.tabId`, because Playwright cannot open DevTools panels.
- `tests/e2e/accessibility.test.ts` runs axe-core (`@axe-core/playwright`) against the scanned popup and every DevTools panel tab, with findings expanded, in light and dark colour schemes; it fails on any WCAG 2.2 AA violation.
- `dummy-adyen-web.js` simulates both the legacy `checkout.create()` path and v6 `AdyenWeb.Dropin`/`Card`/`PayPal` constructors and `createComponent()`; like v6, components inherit statics from a `UIElement` base and Drop-in reads them from `paymentMethodComponents`, so a wrapper that drops inherited statics breaks the `sessions-server` scenario; when a scenario sets `analytics: { enabled: true }`, mounted components also send v6-style `rendered` analytics events with their `showPayButton`; the fixture server stubs `/api/sessions`, `/api/paymentMethods`, `/api/payments`, and `/api/payments/details` without real Adyen requests or credentials.

---

## macOS Filesystem Note

macOS has a **case-insensitive** filesystem. This means `popup.tsx` and `Popup.tsx` refer to the same file. Entry points and component files must have distinct lowercase names:

- Popup entry: `Popup.tsx` (component: `PopupApp.tsx`)
- Panel entry: `panelEntry.tsx` (component: `Panel.tsx`)

---

## File Organisation Patterns

When adding a new check:

1. Add its stable ID to `CheckIdsByCategory` in `src/shared/types.ts`
2. Create `src/checks/rules/<category>/<id>.ts` with one `defineCheck()` call: its description, declared outcomes, and runner
3. Read checkout configuration with `readCheckoutField()` and choose a severity for each evidence state (`present`, `absent`, `unobserved`); read response headers with `readDocumentHeader()` and CSP with `readPagePolicy()`; read what an Adyen URL means with `readAdyenEndpoint()`; read flavor, flow, environment, and region from the context's `attributes`
4. Add the rule to `ALL_CHECKS` in `src/checks/index.ts`
5. Add `tests/unit/checks/rules/<category>/<id>.test.ts` with a top-level `describe('<id>', …)` covering each declared outcome
6. Run `pnpm docs:catalog` to generate its catalog entry

When capturing a new checkout option:

1. Add the field to `CheckoutConfig` in `src/shared/types.ts`
2. Map it in `readCheckoutOptions()` in `src/shared/checkout-config-schema.ts` (both capture paths pick it up)
3. Add a case to `tests/unit/shared/checkout-config-schema.test.ts`

When adding a new UI component:

1. Create `ComponentName.tsx` and `ComponentName.module.css` in the appropriate folder
2. Read styles through `cssModule(styles)`; avoid inline `style` objects
3. Use Preact hooks from `preact/hooks`
4. For a centered popup state (icon, title, text, optional scan button or link), use `EmptyState`
5. Put copy, labels, or colours that also appear in the PDF report in `shared/` (for example `STANDARD_COMPLIANCE_COPY`, `HEALTH_TIER_LABELS`, `ISSUE_LABELS`, `buildRawConfigSections()`, `implementationRows()`)
6. Stamp a view of a scan result with `ScanStamp`, and print scan times with `formatScannedAt()`, so every surface says which scan it shows
7. Before a scan, and for anything the scan could not verify, use a neutral tone: green and ticks are for verified passes only

---

## Releasing

To publish a new version:

1. **Bump the version in all three files** — `package.json`, `public/manifest.json`, and `sonar.projectVersion` in `sonar-project.properties` must match (the documentation tests enforce this). The Chrome Web Store rejects uploads where the manifest version is not greater than the currently published version.
2. **Commit** with message `chore: bump version to X.Y.Z`.
3. **Push** to `main`.
4. **Tag** the commit: `git tag vX.Y.Z && git push origin vX.Y.Z`.
5. **CI handles the rest** — the `release` job in `.github/workflows/ci.yml` builds, packages (`pnpm package:chrome`), and creates a GitHub Release with the zip artifact attached.
6. **Update release notes** — CI auto-generates notes, but we replace them with curated bullet points. Use the same style as previous releases (past-tense sentences, one bullet per change, ending with a `**Full Changelog**` link).
7. **Upload to Chrome Web Store** — download the zip from the GitHub Release and upload it via the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

### Common mistakes

- Forgetting to bump `public/manifest.json` — the Chrome Web Store will reject the upload with _"Invalid version number"_.
- Tagging before pushing — if you tag a commit that isn't on `main` yet, the release zip won't include the latest changes.

---

## Docs

Read the ones relevant to your task before you start.

- Architecture reference, with every runtime component and seam: `docs/architecture/architecture.md`
- Domain terms, for naming things and reading scan results: `CONTEXT.md`
- Check catalog, generated from the rules: `docs/architecture/check-catalog.md`
- Reading a rule's source: `src/checks/README.md`
- Contributor workflow and CI: `CONTRIBUTING.md`
- What the extension reads and requests: `docs/legal/privacy-policy.md`; update it when a scan reads or requests something new
- Adyen Web docs: [docs.adyen.com/online-payments](https://docs.adyen.com/online-payments/)
