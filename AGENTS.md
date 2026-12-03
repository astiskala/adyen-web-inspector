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
- Architecture seams are lint-enforced (see **Key Seams**): no module but configuration evidence (and the finding projection's raw config view) may read a page's `observedConfig`; checks may not read `documentHeaders` or import CSP parsing primitives (outside `page-policy.ts`), or use `chrome`, `fetch`, `setTimeout`, or `Date.now`; the Scan (`scan-orchestrator.ts`, `scan-assessment.ts`, `frame-merge.ts`, `captured-traffic.ts`) and the tab state (`tab-state.ts`) may not use `chrome`, `fetch`, `setTimeout`, or `Date.now`; the scan lifecycle hook may not use `chrome`; popup, DevTools, and the worker may not reference the `'sdk-detected'` check ID, or import the implementation-attribute rules, `shared/results.ts`, or the `STORAGE_*` key prefixes.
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

### Key Runtime Components

| Component                 | Entry                                             | Role                                                             |
| ------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| Background service worker | `src/background/worker.ts`                        | Routes messages and tab events to the tab state                  |
| Tab state                 | `src/background/tab-state.ts`                     | Per-tab storage keys, badge, Scan lifecycle, snapshots           |
| Chrome tab state adapter  | `src/background/chrome-tab-state-browser.ts`      | Chrome adapter for the tab state port                            |
| Scan orchestrator         | `src/background/scan-orchestrator.ts`             | Scan sequencing and retries through the browser port             |
| Scan assessment           | `src/background/scan-assessment.ts`               | Builds the scan payload; checks, health, and Standard assessment |
| Frame merge               | `src/background/frame-merge.ts`                   | Frame extractions → Checkout page, per-field scope               |
| Captured traffic          | `src/background/captured-traffic.ts`              | Raw network → document headers, requests, analytics              |
| Scan browser port         | `src/background/scan-browser.ts`                  | Port types the Scan needs from the browser                       |
| Chrome scan adapter       | `src/background/chrome-scan-browser.ts`           | Chrome adapter for the port; document and script fetches         |
| Network recorder          | `src/background/network-recorder.ts`              | Records raw responses and analytics bodies during scans          |
| Rule definition           | `src/checks/define-check.ts`                      | `defineCheck()`: declared outcomes and the helpers runners get   |
| Check rules               | `src/checks/rules/<category>/<id>.ts`             | One pure rule per file: description, outcomes, runner            |
| Rule inventory            | `src/checks/index.ts`                             | `ALL_CHECKS` in result order, and `runChecks()`                  |
| Page policy               | `src/checks/page-policy.ts`                       | Document header evidence and the enforced CSP for checks         |
| Callback source           | `src/checks/callback-source.ts`                   | Reads captured onSubmit/beforeSubmit source for checks           |
| Pay button visibility     | `src/checks/pay-button.ts`                        | Which button-required methods render without their button        |
| Config interceptor        | `src/content/config-interceptor.ts`               | MAIN-world SDK config capture (CDN + NPM)                        |
| Content script            | `src/content/detector.ts`                         | Lightweight always-on checkout activity signal                   |
| Page extractor            | `src/content/page-extractor.ts`                   | MAIN-world extraction of page globals/config                     |
| Mounted checkout          | `src/content/mounted-checkout.ts`                 | Checkout options read from Adyen Web's mounted Preact trees      |
| Popup                     | `src/popup/Popup.tsx` → `PopupApp.tsx`            | Quick health summary + scan trigger                              |
| Scan lifecycle hook       | `src/popup/components/useScanLifecycle.ts`        | Renders a tab snapshot through the tab state client              |
| Chrome tab state client   | `src/popup/components/chrome-tab-state-client.ts` | Chrome adapter for the client: runtime messages                  |
| DevTools panel            | `src/devtools/panel/`                             | Full inspection UI                                               |
| Report export             | `src/shared/report-export.ts`                     | Report handoff and JSON download through a port                  |
| Export redaction          | `src/shared/export-redaction.ts`                  | What a scan result looks like once it leaves the browser         |
| Fix prompt                | `src/shared/fix-prompt.ts`                        | A scan's findings as a prompt for a coding agent                 |
| Printable report          | `src/report/Report.tsx`                           | Preact view the report page renders and prints                   |
| Chrome report adapter     | `src/popup/components/chrome-report-browser.ts`   | Chrome adapter for report export                                 |
| Shared contracts          | `src/shared/types.ts`                             | Core interfaces and types used across layers                     |
| Adyen endpoint            | `src/shared/adyen-endpoint.ts`                    | What an Adyen URL means: role, environment, region               |
| Checkout analytics        | `src/shared/checkout-analytics.ts`                | Analytics bodies → SDK fields and component events               |
| Capture record            | `src/shared/checkout-capture.ts`                  | How the interceptor accumulates captures in a frame              |
| Shadow-root record        | `src/shared/shadow-root-record.ts`                | Closed shadow roots the interceptor records for the extractor    |
| Config field schema       | `src/shared/checkout-config-schema.ts`            | Raw options → `CheckoutConfig` for all captures                  |
| Configuration evidence    | `src/shared/scan-evidence.ts`                     | Present / absent / unobserved per config field                   |
| Checkout signals          | `src/shared/checkout-signals.ts`                  | Checkout DOM, frame strength, checkout activity                  |
| SDK presence              | `src/shared/sdk-presence.ts`                      | SDK presence verdict stored on `ScanResult`                      |
| SDK version               | `src/shared/sdk-version.ts`                       | Version signals, URL/bundle patterns, release dates              |
| Implementation attributes | `src/shared/implementation-attributes.ts`         | Flavor, flow, environment, region; once per scan                 |
| Finding projection        | `src/shared/export-report.ts`                     | Issue rows for popup, panel, and reports                         |

### Key Seams

Each seam names the gate that enforces it.

- **Content-script build**: `vite.config.ts` builds each content script as its own self-contained IIFE after the main build, so content scripts may import from `shared/` without emitting ESM chunk imports. _Build_: fails if a content-script bundle contains `import`/`export` statements.
- **Config field schema**: both capture paths (AdyenCheckout interception and the mounted Preact tree, read by `readMountedCheckout()` in `src/content/mounted-checkout.ts`) map raw options through `readCheckoutOptions()` in `src/shared/checkout-config-schema.ts`. Add new captured fields there, never in a capture path. _depcruise_ `config-schema-inline-safe`: the schema may depend on `shared/types.ts` only, because it is inlined into every content script.
- **Page function wrapping**: the config interceptor wraps every page function it observes (AdyenCheckout, `AdyenWeb` namespace functions, a checkout instance's `create`, `fetch`, `XMLHttpRequest.open`, `JSON.parse`, `Element.prototype.attachShadow` and `HTMLElement.prototype.attachInternals`, which record closed shadow roots (attached, or declared in HTML and reached through internals) in the shadow-root record for the page extractor, and an AMD `define`, whose Adyen Web module, under RequireJS as on Magento, never becomes a global; factories RequireJS reads for `require()` calls are passed through as they are) with `observeCalls()` (`AdyenWeb.Core`, exported since 6.17.0, is read like AdyenCheckout: an initialisation whose first argument is the checkout options), a `Proxy` whose hooks cannot throw into the page, so statics (including inherited ones such as `txVariants`, which v6 Drop-in reads from `paymentMethodComponents`), prototypes, subclassing, `new`, and errors stay the original's. Options are read from `createComponent(type, checkout, options)`'s third argument and from the second argument of other namespace functions. _Tests_: `config-interceptor.test.ts` drives SDK-shaped class hierarchies, and the E2E dummy SDK mirrors them.
- **Capture record**: the config interceptor records everything it observes in one frame through `src/shared/checkout-capture.ts`: options captured from AdyenCheckout and component calls with their completeness (`CapturedCheckoutOptions`), values inferred per signal (`adyen-request` or `page-json`), the initialisation count, and what Adyen checkout analytics bodies report (`recordAnalytics()`, through checkout analytics; the interceptor reads only string bodies sent to analytics hosts, with the native `JSON.parse`). It publishes the record on one page global, and the page extractor reads it back with `readCheckoutCapture()`, so "complete but no options" cannot be represented. _depcruise_ `checkout-capture-inline-safe`.
- **Configuration evidence**: a frame's extraction and the Checkout page carry checkout configuration as one `observedConfig` value (`ObservedCheckoutConfig`: `captured` options, mounted `component` config, and `inferred` values per signal), and `src/shared/scan-evidence.ts` is its only reader. It also merges configuration across frames (`mergeObservedConfigs()`: the selected frame first, earlier frames winning per field, and only the first frame that shows configuration deciding completeness, so another checkout's whole capture cannot make fields absent) and adds the request-derived locale, so a new source or signal changes the type and this module only. Checks read checkout options with `readCheckoutField()`, which applies source precedence (captured → component → inferred from Adyen requests → page JSON) and the absence rule, and returns `present` (with its source and, for inferred values, its signal), `absent`, or `unobserved`. Page-level questions go through `checkoutConfigSources()`, `hasCapturedCheckoutConfig()`, and `hasCompleteCheckoutConfig()`; option-shaped page JSON alone never shows that checkout is configured; frame strength in the checkout signals reads `checkoutConfigSources()` too. _ESLint_: every `src/` module except `scan-evidence.ts` and the raw config view in `export-report.ts` is barred from reading `observedConfig`.
- **Scan browser port**: `runScan(tabId, browser)` takes a `ScanBrowser` (`src/background/scan-browser.ts`) and returns the `ScanResult`; the port is I/O only (tab, frames, raw network observations, document and script fetches, npm, clock). The network capture reports raw responses and analytics POST bodies (`ObservedNetwork`); what they mean is the Scan's decision. Production passes `chromeScanBrowser`; unit tests use `createFakeScanBrowser()` from `tests/fixtures/fakeScanBrowser.ts` with a virtual clock, raw network traffic, and in-memory script texts. _depcruise_ `scan-through-browser-port`, `scan-port-types-only`, `chrome-adapter-wired-by-worker`, `browser-io-behind-chrome-adapter`; _ESLint_: the Scan may not use `chrome`, `fetch`, `setTimeout`, or `Date.now`.
- **Checkout analytics**: `src/shared/checkout-analytics.ts` is the one reading of Adyen Web's analytics request bodies (`CheckoutAnalytics`): SDK fields (later bodies win per field), each component's latest rendered `showPayButton`, and the payment methods the events name. The config interceptor folds the bodies the page sends with `recordAnalyticsBody()`, the frame merge combines frames with `mergeCheckoutAnalytics()`, and captured traffic folds the bodies the Scan observed on the network after the page's, into `ScanPayload.analytics`, which checks, implementation attributes, and the SDK version read. _ESLint_: outside captured traffic, `src/` may not read the frames' `page.analytics`; _depcruise_ `checkout-analytics-inline-safe`.
- **Captured traffic**: `readCapturedTraffic()` in `src/background/captured-traffic.ts` turns the raw observations into the checkout document's headers, the main-document and Adyen requests checks read (filled in from the page's script tags, links, and Resource Timing), and the Scan's checkout analytics: the page's, then each analytics body observed on the network. It decides whose headers apply in one place: the tab's own response when checkout runs in the top document, else a fetch of the checkout document's URL, so availability and content always describe the same document (`DocumentHeaders`). _ESLint_: it follows the Scan's no-`chrome`/`fetch`/clock rule.
- **Frame merge**: `mergeFrames()` in `src/background/frame-merge.ts` is the only place that turns frame extractions (`PageExtractResult`) into the Checkout page (`CheckoutPage`). `FIELD_SCOPE` classifies every extraction field as read from the selected frame, merchant frames, or all frames; `CheckoutPage.checkoutInIframe` replaces the per-frame `isInsideIframe`. Frame strength and merchant-frame rules come from the checkout signals. _Types_: `FIELD_SCOPE` satisfies `Record<keyof PageExtractResult, …>`, so a new extraction field does not compile until it is classified; _ESLint_: the frame merge follows the Scan's no-`chrome`/`fetch`/clock rule.
- **Tab state**: `createTabState(browser, scan)` in `src/background/tab-state.ts` owns the per-tab storage keys, the badge, one Scan per page, and discarding a Scan when its tab navigates. Navigation (`status: loading`, which Chrome also reports for hash and `pushState` changes) resets the tab, and `loaded()` (`status: complete`) asks the top-frame detector to report again through `TabStateBrowser.requestCheckoutActivity()`, because a same-document navigation keeps the old detector. Every transition publishes the tab's whole `TabSnapshot` (result, checkout activity, and scan status: idle, running, or failed) as `MSG_TAB_STATE_CHANGED`. It reaches Chrome through `TabStateBrowser`; production passes `chromeTabStateBrowser`, tests use `createFakeTabStateBrowser()` from `tests/fixtures/fakeTabStateBrowser.ts`. _depcruise_ `tab-state-through-port`, `chrome-adapter-wired-by-worker`; _ESLint_: the tab state may not use `chrome`, `fetch`, `setTimeout`, or `Date.now`, and popup, DevTools, and the worker may not import the `STORAGE_*` key prefixes.
- **Tab state client**: the popup and DevTools render a tab through `useScanLifecycle(target, client)`, which reads and follows the tab's snapshots through a `TabStateClient`, never `chrome.storage` or raw runtime messages. The popup and panel roots pass `chromeTabStateClient`; tests connect the real tab state with `connectTabStateClient()` from `tests/fixtures/inMemoryTabStateClient.ts`. _depcruise_ `tab-state-client-wired-by-views`; _ESLint_: the hook may not use `chrome`.
- **SDK version**: `resolveVersionInfo()` in `src/shared/sdk-version.ts` owns version precedence, the Adyen URL and bundle patterns, and the release-date lookup, and records the signal in `VersionInfo.source`. The detector reads versions with `findSdkVersionInUrls()` from the same module. Minimum-version rules (the supported version, the Standard Drop-in and Uplift minimums, v6 deprecations) read `meetsMinimumVersion()` from `src/shared/version-utilities.ts`, which answers `met`, `unmet`, or `unknown` when a version cannot be read. _Tests_: `tests/unit/shared/sdk-version.test.ts` drives every signal through `resolveVersionInfo()`, with bundle text served in memory.
- **Scan conclusions**: `runChecks(payload, checks)` in `src/checks/index.ts` is the only way checks run: it derives the SDK presence verdict and the implementation attributes once (`ScanConclusions`) and passes the same record to every `Check.run(payload, conclusions)`; the scan assessment stores it on the `ScanResult`. _Tests_: `scan-assessment.test.ts` asserts every check receives the stored record; check tests run through `requireCheck()`/`runCheck()` from `tests/unit/checks/requireCheck.ts`, and `makeScanResult()` takes its conclusions from `runChecks()`.
- **Rule definition**: every rule is one file, `src/checks/rules/<category>/<id>.ts`, named by its ID and exporting one `defineCheck()` call: its ID and category (typed against `CheckIdsByCategory`), its catalog `description`, its declared `outcomes` (for example `{ pass: true, warn: { impact: 'high', certainty: 'confirmed' }, skip: true }`), and its runner. The runner's context holds a helper only for each declared severity, and each issue carries the impact declared for its severity, so a rule cannot report an outcome its catalog entry does not list; a notice that can be either impact declares both and names one per finding. A warning also carries the certainty its rule declares (`confirmed` when the evidence shows what it states, `suspected` when the rule infers it), and a rule that reports both kinds declares both and names one per warning. The runner decides every outcome in the rule's file; readings and wording that several rules in a category share live in that folder's `shared.ts`, and other files there are rules. `src/checks/README.md` tells a reader arriving from GitHub how to find and read a rule. _Types_: an undeclared helper does not compile, and neither does a warning without a certainty where its rule declares both; _Tests_: `runCheck()` and `requireCheck()` in `tests/unit/checks/requireCheck.ts` assert every result, and a warning's certainty, against its rule's declaration, and `check-catalog.test.ts` checks that each registered rule sits in the file its ID names, that every file there is registered, and that each rule's tests are the one file `tests/unit/checks/rules/<category>/<id>.test.ts`.
- **Rule references**: `CheckReference` uses each result's stable ID to link to its catalog entry from the Detailed popup, panel, and report. This is separate from the finding's remediation link. The catalog's rule entries are generated from each rule's description and outcomes into marked blocks, one per category, and each links to the rule's file and its tests; page prose around them is written by hand. _Tests_: `check-catalog.test.ts` regenerates the blocks and fails when the catalog differs (`pnpm docs:catalog` rewrites it), and checks that every ID resolves to a heading.
- **SDK support**: `readSdkSupport()` in `src/shared/sdk-support.ts` applies the v6+ policy after version resolution. Metadata, analytics, script URL, and request URL versions are trusted; bundle-text versions are hints only and never gate. A trusted version below v6, or the legacy checkout `create()` API or v5 `_parentInstance` mounted tree without a trusted v6+ version, makes the Scan run no checks and store `ScanResult.sdkSupport` as unsupported. The popup and panel show the upgrade state without exports, the badge shows `!`, and a report receiving that result shows the same upgrade message. Unknown support still permits checks.
- **Implementation attributes**: `readImplementationAttributes(payload)` holds the rules for flavor, flow, environment, region, import method, and checkout activity. Checks read them from the runner context (`(payload, { attributes }) => …`); views and reports read `ScanResult.attributes` (through `summarizeImplementation()` for display values), never the inference rules. _ESLint_: popup, DevTools, and the worker may not import `shared/implementation-attributes.ts`.
- **SDK presence**: checks read it from the runner context (`{ sdkPresence }`); views and the badge read `ScanResult.sdkPresence`; they must not infer it from the `sdk-detected` check's severity. _ESLint_: popup, DevTools, and the worker may not reference `'sdk-detected'`.
- **Page policy**: checks read the checkout document's response headers through `src/checks/page-policy.ts`: `readDocumentHeader()` returns `present`, `absent`, or `unavailable`, and `readPagePolicy()` returns the enforced CSP, from the headers and the meta tags of the document head, which every enforced policy must allow a resource under. Scripts go through `scriptAllowance()`, which follows CSP Level 3 as Chromium implements it: a listed nonce or integrity hash allows the script on any host, and under `'strict-dynamic'` a script without either is `needs-trusted-insertion`, because the page does not show whether a trusted script inserted it. _ESLint_: other checks may not read `payload.documentHeaders` or import `parseCsp`, `isUrlAllowedByCsp`, `getEffectiveCspSources`, or `readScriptAllowance`.
- **Adyen endpoint**: `src/shared/adyen-endpoint.ts` is the one reading of Adyen URLs (`isAdyenCheckoutResource()` accepts only SDK asset paths such as `/checkoutshopper/sdk/…`, so risk-data scripts, API calls, and images on Adyen hosts are not the SDK): `readAdyenEndpoint()` returns the role (`cdn`, `checkoutshopper`, `checkout-api`, `analytics`, `other`) and the environment and region the host names, and the module also owns the origins Adyen Web derives from its `environment` option and the requests it makes there per CSP directive (`readAdyenWebRequests()`, which the connect-src and img-src checks compare with the page policy), the Checkout API and translation paths, the analytics host patterns, and the scripts Adyen Web inserts for payment methods (`readPaymentMethodScript()`, which the script-src check compares with the page policy). Traffic capture, the interceptor, the content scripts, implementation attributes, and checks ask it instead of matching hosts. _depcruise_ `adyen-endpoint-inline-safe`: it may depend on `shared/types.ts` only.
- **Checkout signals**: `src/shared/checkout-signals.ts` is the one definition of checkout activity: the DOM selectors of mounted checkout (`readCheckoutDom()`, `hasMountedCheckout()`, `findCheckoutElements()`), Adyen iframes and merchant documents, frame strength (`checkoutStrength()`, `isRenderingCheckout()`), and page-level activity (`hasCheckoutActivity()`). The detector and page extractor read the DOM through it, the frame merge ranks frames with it, and implementation attributes decide checkout activity with it. _depcruise_ `checkout-signals-inline-safe`, `evidence-inline-safe`.
- **Callback source**: callback checks read captured onSubmit and beforeSubmit source through `readOnSubmitSource()` and `readSubmissionGuard()` in `src/checks/callback-source.ts`, which decide availability (captured config, not Sessions flow, source present; beforeSubmit source counts only in Sessions flow, the only flow where Adyen Web calls it) and possible truncation; the checks keep their own severities. Capture keeps every distinct source (`onSubmitSources`, AdyenCheckout's first), and the readings combine them: a finding in any source counts, `resolvesActions` must hold for all. Comments are ignored, and the `component` and `actions` names come from the callback's own parameter list (a destructured `{ resolve, reject }`, renamed or not, is read as the actions calls), branches on the response such as `resultCode` only count as filtering before the submission is handed off, so minified source such as `(e,t,n)=>n.resolve(…)` is read. _Module_: the source parsers are private, so checks can only use these readings.
- **Pay button visibility**: the custom pay button check reads `readPayButtonVisibility()` in `src/checks/pay-button.ts`, which decides which of PayPal and Klarna would render without their own pay button. Precedence: the `showPayButton` a component reported in its analytics `rendered` event (`ScanPayload.analytics`), then `paymentMethodsConfiguration` (`hiddenPayButtonMethods`), then AdyenCheckout's `showPayButton` for offered methods (named in analytics events or listed in AdyenCheckout's `paymentMethodsResponse`, `offeredPaymentMethods`); Click to Pay always renders its own button independently of showPayButton. Callbacks such as `beforeSubmit` or selective `onSubmit` branches are not custom pay button signals, because they fire for the component's own button too.
- **Finding projection**: every issue view renders `IssueRow`s from `groupIssues()`, `listIssues()`, or `buildFindingProjection()` in `src/shared/export-report.ts`; rows are grouped by status (Fail, Warning, Verify manually, Improve; `ISSUE_STATUSES`) and ordered by impact, and carry the impact label, the certainty (`getCertainty()` in `src/shared/results.ts`: a fail and a low-impact notice are confirmed, a notice for manual verification is suspected, and a warning is what its rule declares, or suspected when a stored result predates the declaration), the observed value, reader-friendly remediation, a docs link with fallback, and an owner from the category, so no view sorts or rewords issues. JSON reports flatten the same rows. The projection also lists observations (`info` results), splits skipped checks into unverified and not applicable, counts coverage (`summarizeCoverage()`), stamps a scan with its page and config capture (`describeScan()`), compares a scan with the previous scan of the same page (`compareScans()`, where a finding is resolved only when its check now passes), and gives views the SDK presence guidance (`sdkNotDetectedGuidance()`), so that every result a scan produced is rendered somewhere and a view never reads as clean because evidence was missing. Implementation attributes are labelled and ordered once by `implementationRows()`, which the popup's `IdentityCard` and the printable report both render; flow labels come from `INTEGRATION_FLOW_LABELS`. Which severities are issues, their priority order, which ones count toward the health score, and each issue's impact are defined once in `src/shared/results.ts`; a skipped check's reason is its detail. _ESLint_: popup, DevTools, and the worker may not import `shared/results.ts`.
- **Report export**: the popup, the DevTools panel, and the report page export through `src/shared/report-export.ts`: `openReport()` stores the result under a one-time token and opens the report page (removing the handoff if the tab cannot open; its options print, include raw evidence, or open at a finding), `takeReport()` takes it out of shared storage once with the report metadata, or the reason it cannot, and keeps it for the report tab (`ReportBrowser.keep()`/`recall()`), so a reload shows the report again, and the report page renders it with the Preact `Report` view (`src/report/Report.tsx`), so no report markup is built as strings, and `exportJson()` downloads the JSON report. Exports are redacted by `redactScanResult()` in `src/shared/export-redaction.ts` unless the user includes the raw evidence: it walks every string of the result, masking URL query values and fragments, client keys, and analytics session IDs, and leaving out captured callback source, so a new field cannot leak by being forgotten; only a check result's `docsUrl` is kept whole, because its rule writes it and its query and fragment select the guide. `copyFixPrompt()` copies the fix prompt through `ReportBrowser.copy()`. File names and the report title come from `exportFileStem()` and `reportTitle()` (`src/shared/export-metadata.ts`), which use the scanned host and scan time only. They reach Chrome through `ReportBrowser`; production passes `chromeReportBrowser`, tests use `createFakeReportBrowser()` from `tests/fixtures/fakeReportBrowser.ts`. _depcruise_ `report-browser-wired-by-views`; _ESLint_: `shared/` may not use `chrome`.
- **Fix prompt**: `buildFixPrompt(result)` in `src/shared/fix-prompt.ts` writes a scan's findings as a Markdown prompt for a coding agent that has the merchant's repository but not the browser, or returns null when the scan has no failure, warning, or finding to verify. It redacts the result first, whatever the raw evidence setting, and builds every entry from the finding projection's `IssueRow`s, so wording and order match the views. Confirmed findings are listed apart from suspected ones (suspected warnings and findings to verify manually), which the agent is told to check against the source before changing code; Improve findings are one line each and not asked for; unverified checks are only counted. Each documentation link is given once, values from the page are kept on one line so they cannot add a section, and the prompt tells the agent to treat them as data. Add guidance for the agent to the prompt's fixed text, not to rules: a rule states the finding, its certainty, its fix, and its documentation. `FixPromptButton` (`src/popup/components/`) offers it in the DevTools panel and the report, which also previews the text; the Chrome adapter falls back to the copy command where a DevTools panel is refused the Clipboard API. _Tests_: `tests/unit/shared/fix-prompt.test.ts` pins the sections, redaction, and a length budget for a scan with more than thirty findings.
- **Shadow-root record**: the config interceptor records closed shadow roots through `src/shared/shadow-root-record.ts` (`recordAttachedShadowRoot()`, `recordElementInternals()`, which keeps at most 1000 internals) on one page global, and the page extractor reads it back with `readShadowRootRecord()`, a `ShadowRootLookup` that checks every part a page script could replace; neither script knows the record's storage shapes. _depcruise_ `shadow-root-record-inline-safe`: it may depend on nothing.
- **Page globals**: `PageGlobalValues` in `src/shared/constants.ts` declares what each `PAGE_GLOBALS` key holds; the config interceptor and page extractor both read and write through it. _Types_: both scripts type their page globals as `PageGlobalValues`.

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

- Check catalog: `docs/architecture/check-catalog.md`
- Reading a rule's source: `src/checks/README.md`
- Adyen Web docs: [docs.adyen.com/online-payments](https://docs.adyen.com/online-payments/)
