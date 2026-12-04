# Privacy Policy

Last updated: 2026-11-24

Adyen Web Inspector is a browser extension that analyzes browser-visible Adyen Web integrations. Its passive detector and MAIN-world configuration interceptor run on matching HTTP(S) pages, including before you request a scan. The detector checks for Adyen elements; the interceptor wraps selected page APIs to capture checkout configuration, infer values from URLs and parsed objects, and read selected fields and component events from the page's Adyen checkout analytics requests. Full inspection runs only when you start a scan.

## What the extension processes

When you run a scan, the extension may process:

- The inspected page URL, protocol, and observed request URLs (which may include query parameters)
- Checkout settings relevant to checks (including `clientKey`, `environment`, `locale`, `countryCode`, `showPayButton`, the payment method types whose configuration hides the pay button, Apple Pay's `domainName` and whether it sets `onValidateMerchant`, callback registration, and short excerpts of `onSubmit`/`beforeSubmit` function source)
- SDK metadata, script, stylesheet, iframe, and CSS-rule information, and Resource Timing entries for checkout-related requests only (Adyen hosts, Checkout API paths, SDK assets, translation files, and the device fingerprint page); other resources the page loads are not recorded
- Response headers and HTTP status codes for the inspected page and captured Adyen-related requests
- Selected Adyen checkout analytics POST fields used for SDK identification (for example `flavor`, `version`, `buildType`, `locale`, `sessionId`), read in the page as requests are sent and from requests observed during a scan; the rest of the request body is not stored
- Component events from Adyen checkout analytics requests the page sends, read in the page as they are sent: the component type, the `showPayButton` value it rendered with, whether Click to Pay was disabled on Card, and the payment method types Drop-in listed; the rest of each request body is not stored
- Errors Adyen Web itself reports while the page is open: the name and message of an Adyen Web error (such as `IMPLEMENTATION_ERROR`) that the page leaves uncaught or that a call into the SDK throws, and, from Adyen checkout analytics requests, error events (component, type, code, and message), payment method scripts Adyen Web gave up loading, and the payment method types Drop-in reports it did not render. Errors of the page's own code and console output are not read.
- Wallet component types and the browser's secure-context, payment-permission, and Google Pay and Apple Pay script-load signals for frames where a wallet was observed, whether a wallet's button or Drop-in entry is in the page, and which Content Security Policy directives blocked a request to `pay.google.com` or `applepay.cdn-apple.com`. Wallet diagnostics do not collect wallet credentials, payment tokens, or shopper account data.

## How data is used

Processed data is used locally to generate scan findings, health scores, and reports. JSON exports include the full scan payload, including observed URLs, headers, and captured and inferred configuration fields. The printable report includes captured and inferred fields, observed network data, and the checkout document's response headers. Reports and exports use the evidence as scanned. Review exports before sharing them.

**Copy fix prompt** puts a text description of the scan's findings on your clipboard for you to paste into a coding agent of your choice. The prompt masks URL query values and fragments, client keys, and analytics session IDs and omits captured callback source. The extension places the prompt on your clipboard locally. Once you paste it into another tool, that tool's terms apply.

## Network requests made by the extension

The extension can make network requests to:

- The currently scanned page URL (`GET` for response-header probing, with page credentials and the body cancelled once headers arrive; only a successful, non-redirected response is used) and script URLs the page loads from the merchant's own site, including subdomains such as a static-asset host (SDK version fallback, at most four per scan, without credentials)
- `https://registry.npmjs.org/@adyen/adyen-web` to check the latest SDK version and SDK release dates
- The Apple Pay domain association file (`/.well-known/apple-developer-merchantid-domain-association`, and the same path ending in `.txt`) on one hostname, when a scan observes Apple Pay on a live checkout page, or on any page where Apple Pay sets `onValidateMerchant`: the hostname Apple Pay's `domainName` option names, else the hostname of the frame that runs Apple Pay. Adyen's fixed public reference file at `https://eu.adyen.link` is requested to compare it with. These requests are made without credentials or referrers and do not follow redirects. Adyen is not sent the hostname. The scan result keeps the hostname and what the check found; the file contents are not stored.
- The hostname you enter in the DevTools Apple Pay domain checker, and Adyen's fixed public reference file if you select Adyen's certificate. These file requests are made only when you submit the check, without credentials or referrers. Adyen is not sent your hostname, and the file contents are not stored.

During a scan, the inspected tab's response headers and its Adyen checkout analytics POST bodies are passively observed in memory via `chrome.webRequest`. The scan keeps only the response headers of the inspected page and Adyen-related requests, and the selected analytics fields listed above; the extension does not replay those page requests.

## Data sharing

- The extension does not upload scan payloads to a project backend or telemetry service. Its version lookup sends a request to the npm registry; header probes and script fallbacks request the inspected site.
- Files you explicitly export, and the fix prompt you copy, stay under your control. The extension does not upload them.

## Storage and retention

- Per-tab scan results and passive detection state are stored in `chrome.storage.session`; tab state is cleared on tab close or navigation start.
- Opening a report temporarily places the scan result in `chrome.storage.session` for the report tab to retrieve and remove. If the report tab never loads, that handoff remains until extension session storage is cleared. The report tab keeps its own copy in its `sessionStorage`, so that reloading the tab shows the report again; that copy is removed when the tab closes.
- The theme and popup detail level are saved locally by the extension. These preferences contain no scan data.
- The latest npm version is cached in `chrome.storage.local` with a 24-hour refresh interval.

## Your controls

- You control when scans and report exports run; passive detection and config interception run automatically on matching HTTP(S) pages.
- You can clear extension data via Chrome extension settings or uninstall the extension at any time.

## Contact

For privacy questions, open an issue in the project repository.
