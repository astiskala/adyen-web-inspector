# Check catalog

This catalog explains every check that Adyen Web Inspector runs on an Adyen Web Drop-in or
Components integration. For each rule, it describes the evidence that the rule reads, what
each outcome means, and what the rule cannot verify. Use it to find out why the Inspector
reported a finding, or to browse the checks by category.

## Requirements

| Requirement          | Description                                                                                                                                                                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Integration type** | Adyen Web Drop-in or Components v6 or later. A trusted version earlier than v6 prevents checks from running. So does legacy `create()` or v5 mounted-tree evidence without a trusted version of v6 or later. A version found only in bundle text does not gate the scan. Unknown support still runs the checks. |
| **Limitations**      | The Inspector reads browser-visible evidence only. It does not make a payment, and it does not inspect your server or your Customer Area settings.                                                                                                                                                              |

## Look up a finding

1. In the Detailed popup, the DevTools panel, or the full report, expand the finding.

   In exported JSON, find the `id` of the finding instead.

2. Select the **Inspector rule** link, or search this catalog for the `id`.

   The entry explains why the check reports that outcome. For example,
   [`security-csp-present`](#security-csp-present) explains why a report-only Content Security
   Policy produces a warning even when a CSP header is visible.

3. To read the logic, select the **Source** link of the entry.

   The link opens the rule's own file, `src/checks/rules/<category>/<id>.ts`. The file holds
   this explanation, the possible outcomes, and the `run` function that decides between them
   from top to bottom. Each finding's title, detail, and remediation is written where it is
   returned, so search the file for the title that you saw.

4. To see worked examples, select the **Tests** link of the entry.

   The tests show the evidence behind each outcome.

For remediation guidance instead, select **Read Adyen documentation** in the finding. The link
reads **Read documentation** when the guidance comes from another source.

[`src/checks/`](../../src/checks/README.md) explains how to read a rule file. The extension
opens this catalog on `main`; for a specific release, switch to its `vX.Y.Z` tag in GitHub.

## Browse checks

- [SDK identity](#sdk-identity): detection, import method, bundle, analytics, and styling.
- [Version lifecycle](#version-lifecycle): version detection, updates, and v6 migrations.
- [Environment](#environment): test or live, region, and embedded checkout.
- [Auth](#auth): client keys, country, and locale.
- [Callbacks](#callbacks): flow, payment handlers, submitted data, and pay buttons.
- [Risk](#risk): device fingerprinting and cardholder name.
- [Security](#security): HTTPS, integrity attributes, headers, and CSP.
- [Wallets](#wallets): Apple Pay and Google Pay browser context, scripts, CSP, domain file, and buttons.
- [Third-party](#third-party): external scripts and consent loading.

## How to read a result

- `fail`: a high-confidence issue in the browser evidence. `warn`: an important risk
  or best-practice gap. These count against the health score. A warning is medium impact
  unless its rule lists it as `warn` (high) or `warn` (low).
- Each rule also lists its warnings as **confirmed**, when the evidence shows what the warning
  states, or **suspected**, when the rule infers it, for example from reading callback source.
  A rule that can report both lists both. A `fail` is always confirmed, and a finding to
  verify manually is always suspected. JSON exports carry this as `certainty`, and the
  [fix prompt](../../README.md#fix-findings-with-a-coding-agent) tells a coding agent to check
  a suspected finding against the source before changing code.
- `notice`: either a **Low impact** recommendation, listed under **Improve**, or
  **Manual verification** when the scan cannot tell whether the setup is acceptable, listed
  under **Verify manually**. Neither counts against the score.
- `pass`: the observed evidence met the rule, and nothing more; its detail says what the pass
  does not show. `info`: an observation, not a verdict, listed under **Observations**.
- `skip`: the rule gave no verdict. The report lists it as **Not applicable** when the rule
  does not apply to the integration, or as **Could not verify** when the scan lacked the
  evidence to decide, in which case the rule can still apply. A check that could not be
  verified is not a pass: the health tier is **Incomplete** rather than **Healthy** while any
  remain, unless a failure or warning already sets it. See each reason in the report.
- Only passes, warnings, and failures enter the health score.

Each rule's **Outcomes** list every result it can report, in that order:
`pass`, `info`, `notice`, `warn`, `fail`, `skip`.

A configuration field can be observed directly (captured options or a mounted component),
inferred (Adyen requests or page JSON), or unobserved. Only a complete capture of
AdyenCheckout options can establish that an unseen field was absent. For headers, an
unavailable response is different from a response that omitted a header.

<!-- Rule entries between the generated markers come from each rule's description and outcomes in src/checks/rules/. Edit them there, then run pnpm docs:catalog. -->

## SDK identity

<!-- generated-rules: sdk-identity -->

### sdk-detected

Reports `info` when the page shows SDK metadata, an Adyen-hosted SDK asset, captured or mounted checkout options, or SDK fields in checkout analytics. Asks for manual verification without any of these signals, because the scan cannot tell a page without the SDK from an SDK it did not observe. Inferred options alone do not count, and SDK presence need not mean checkout is mounted.

**Outcomes:** `info`, `notice` (manual) · [Source](../../src/checks/rules/sdk-identity/sdk-detected.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-detected.test.ts)

### sdk-flavor

Reports Drop-in, Components, Custom, or Unknown from checkout analytics and browser signals such as Drop-in markup and observed checkout options. An SDK loaded without checkout activity is not enough to identify the flavor.

**Outcomes:** `info` · [Source](../../src/checks/rules/sdk-identity/sdk-flavor.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-flavor.test.ts)

### sdk-import-method

Reports CDN or another Adyen-hosted script when the script URL identifies it. Unknown means the scan did not identify its source, not that it confirmed an npm import.

**Outcomes:** `info` · [Source](../../src/checks/rules/sdk-identity/sdk-import-method.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-import-method.test.ts)

### sdk-bundle-type

Gives a low-impact notice for an `auto` or self-hosted `umd` bundle. Skips Adyen-hosted SDK scripts; for other builds it prefers SDK metadata over analytics. An analytics-only `eslegacy` signal is inconclusive because the `auto` bundle reports it too.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/sdk-identity/sdk-bundle-type.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-bundle-type.test.ts)

### sdk-analytics

Warns when an active Adyen checkout explicitly sets `analytics.enabled: false`. Initial SDK data can still be sent in v6; interaction and diagnostic events stop. Skips if the setting is only inferred or cannot be verified.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/sdk-identity/sdk-analytics.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-analytics.test.ts)

### sdk-multi-init

Warns when more than one distinct mounted checkout instance is observed. If the mount count is unavailable and interception recorded more than one initialization, asks for manual verification instead: a lifetime count can include SPA navigation and does not show concurrent mounts.

**Outcomes:** `pass`, `notice` (manual), `warn` (confirmed), `skip` · [Source](../../src/checks/rules/sdk-identity/sdk-multi-init.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-multi-init.test.ts)

### sdk-errors

Warns when Adyen Web itself reported that something went wrong on the page, and lists each report: an Adyen Web error (such as `IMPLEMENTATION_ERROR`) that the page left uncaught or that a call into the SDK threw, an error event in its analytics requests (such as `ApiError` with its code), or a payment method script it gave up loading.

The scan records these from the moment the page loads, without reading the console. An error a bundled SDK throws is seen only when the page leaves it uncaught; an error the page handles in `onError` is seen only when Adyen Web also reports it in analytics; and analytics events are seen once Adyen Web has sent them, which it does not do when analytics are disabled. Console warnings are not read. A pass means only that no error was observed.

**Outcomes:** `pass`, `warn` (confirmed) · [Source](../../src/checks/rules/sdk-identity/sdk-errors.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/sdk-errors.test.ts)

### styling-css-custom-props

Reports a low-impact notice when observed styles override Adyen CSS classes, even if they also use CSS custom properties. Passes for custom properties alone and skips when it sees neither kind of rule. It recognizes `.adyen-checkout__` class names only; newer Adyen Web components use generated CSS Module class names, which it does not match.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/sdk-identity/styling-css-custom-props.ts) · [Tests](../../tests/unit/checks/rules/sdk-identity/styling-css-custom-props.test.ts)

<!-- /generated-rules -->

## Version lifecycle

<!-- generated-rules: version-lifecycle -->

### version-detected

Asks for manual verification when the running version cannot be identified, because that is a limit of the scan, not a defect in the integration. Otherwise reports the version and, when known, what established it: SDK metadata, analytics, an Adyen SDK URL, or text in a same-origin bundle. The npm registry version is not the running version.

**Outcomes:** `info`, `notice` (manual) · [Source](../../src/checks/rules/version-lifecycle/version-detected.ts) · [Tests](../../tests/unit/checks/rules/version-lifecycle/version-detected.test.ts)

### version-latest

Compares the detected version with the latest npm release. If behind, a release older than six months warns, as do major drift and minor drift without a confirmed recent release. Patch drift and minor drift confirmed to be within six months give a low-impact notice. Skips if versions cannot be compared.

**Outcomes:** `pass`, `notice` (low), `warn` (confirmed), `skip` · [Source](../../src/checks/rules/version-lifecycle/version-latest.ts) · [Tests](../../tests/unit/checks/rules/version-lifecycle/version-latest.test.ts)

### uplift-cobadged-version

Warns for versions earlier than v6.16.0 for active Drop-in or Components with evidence of card checkout (such as a card form, secured fields, or analytics). No card evidence is required for Drop-in. The scan cannot tell whether the integration uses Adyen Uplift, so this is a warning, not a failure. Skips when the check does not apply or the minimum cannot be evaluated. This is one browser-visible Adyen Uplift requirement, not an Uplift certification.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/version-lifecycle/uplift-cobadged-version.ts) · [Tests](../../tests/unit/checks/rules/version-lifecycle/uplift-cobadged-version.test.ts)

### v6-deprecated-properties

Warns when observed options set `setStatusAutomatically`, `showBrandsUnderCardNumber`, or `showFormInstruction`. It also flags `installmentOptions` or `paymentMethodsConfiguration` on AdyenCheckout; use Card or Drop-in configuration, respectively. It does not flag supported component placements. Skips without usable config evidence.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/version-lifecycle/v6-deprecated-properties.ts) · [Tests](../../tests/unit/checks/rules/version-lifecycle/v6-deprecated-properties.test.ts)

### v6-deprecated-callbacks

Warns on observed `onValid`, `onOrderCreated`, `onShippingChange`, or `onShopperDetails` handlers. The finding lists which ones it saw and their replacements where applicable. Skips without usable config evidence.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/version-lifecycle/v6-deprecated-callbacks.ts) · [Tests](../../tests/unit/checks/rules/version-lifecycle/v6-deprecated-callbacks.test.ts)

<!-- /generated-rules -->

## Environment

<!-- generated-rules: environment -->

### env-cdn-mismatch

Fails when the environment of the Adyen-hosted SDK assets and the checkout environment disagree on whether the environment is test or live. Live regions are compared by a [separate check](#env-region-mismatch). Skips if either environment is unknown.

**Outcomes:** `pass`, `fail`, `skip` · [Source](../../src/checks/rules/environment/env-cdn-mismatch.ts) · [Tests](../../tests/unit/checks/rules/environment/env-cdn-mismatch.test.ts)

### env-region-mismatch

Warns at low impact when the Adyen CDN region differs from the checkout region, for latency and data-residency review. A regionless live CDN host means EU. Skips if either region is unknown.

**Outcomes:** `pass`, `warn` (low, confirmed), `skip` · [Source](../../src/checks/rules/environment/env-region-mismatch.ts) · [Tests](../../tests/unit/checks/rules/environment/env-region-mismatch.test.ts)

### env-region

Reports the live region from configuration or observed network evidence, or Unknown if neither establishes it. Skips for the test environment, which uses global endpoints.

**Outcomes:** `info`, `skip` · [Source](../../src/checks/rules/environment/env-region.ts) · [Tests](../../tests/unit/checks/rules/environment/env-region.test.ts)

### env-key-mismatch

Fails if the client key prefix disagrees with the configured `environment` on whether it is test or live; Adyen Web then throws when checkout is created. Without a configured environment it compares the prefix with observed Adyen API traffic. Skips if the key was not observed, its environment is not recognized, or neither environment is known.

**Outcomes:** `pass`, `fail`, `skip` · [Source](../../src/checks/rules/environment/env-key-mismatch.ts) · [Tests](../../tests/unit/checks/rules/environment/env-key-mismatch.test.ts)

### env-not-iframe

Warns when checkout runs in a merchant iframe, including a cross-origin iframe with `redirectFromTopWhenInIframe` enabled. Without the flag the warning is suspected: the rule reports the iframe without establishing that redirects fail in it. For a cross-origin parent with the flag set it is confirmed. When that flag is enabled and the parent is same-origin or its origin is unknown, verify top-level redirects manually. Adyen's secured-fields iframes are not the checkout iframe this rule checks.

**Outcomes:** `pass`, `notice` (manual), `warn` (confirmed or suspected) · [Source](../../src/checks/rules/environment/env-not-iframe.ts) · [Tests](../../tests/unit/checks/rules/environment/env-not-iframe.test.ts)

<!-- /generated-rules -->

## Auth

<!-- generated-rules: auth -->

### auth-client-key

Warns if the observed key begins with `pub.v2.`, which identifies a deprecated origin key. Skips if no key is observed. Passing this check does not verify that the client key works; see [`auth-client-key-rejected`](#auth-client-key-rejected).

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/auth/auth-client-key.ts) · [Tests](../../tests/unit/checks/rules/auth/auth-client-key.test.ts)

### auth-client-key-rejected

Fails if an observed Adyen client-key-authenticated request returns HTTP 401 or 403. An invalid key, wrong environment, or missing allowed origin can cause this. A pass means only that no observed response was a 401 or 403, not that every request succeeded. If the scan has no status for an applicable request, it skips rather than assuming success.

**Outcomes:** `pass`, `fail`, `skip` · [Source](../../src/checks/rules/auth/auth-client-key-rejected.ts) · [Tests](../../tests/unit/checks/rules/auth/auth-client-key-rejected.test.ts)

### auth-country-code

Fails when `countryCode` is verifiably absent outside Sessions. In Sessions the server can supply it, so the same missing field instead needs manual verification. Inferred values and incomplete config also need review. Passes when the scan can read the field from checkout options or a mounted component; no config evidence skips.

**Outcomes:** `pass`, `notice` (manual), `fail`, `skip` · [Source](../../src/checks/rules/auth/auth-country-code.ts) · [Tests](../../tests/unit/checks/rules/auth/auth-country-code.test.ts)

### auth-locale

Checks the observed `locale` against built-in and configured custom translations. An exact match passes. A same-language fallback gives a low-impact notice before v6.47.0, where regional formatting follows the fallback, and passes from v6.47.0, which keeps the requested formatting. Fallback to `en-US` or a verified missing field outside Sessions warns. Inferred values, incomplete config, and a missing Sessions locale need manual review; no config evidence skips.

**Outcomes:** `pass`, `notice` (low or manual), `warn` (confirmed), `skip` · [Source](../../src/checks/rules/auth/auth-locale.ts) · [Tests](../../tests/unit/checks/rules/auth/auth-locale.test.ts)

<!-- /generated-rules -->

## Callbacks

The Inspector reads where callbacks are registered and, for some checks, their captured
source. It does not execute handlers. Source can be unavailable or truncated. In
particular, a call in captured source does not prove every runtime path reaches it.
See [callback source](../../src/checks/callback-source.ts) for how signals are read.

<!-- generated-rules: callbacks -->

### flow-type

Reports Sessions, Advanced, or Unknown from the scan's [flow inference](../../src/shared/implementation-attributes.ts). A registered `onSubmit` takes precedence over session signals; when both appear, [`callback-on-submit`](#callback-on-submit) explains why that combination matters.

**Outcomes:** `info` · [Source](../../src/checks/rules/callbacks/flow-type.ts) · [Tests](../../tests/unit/checks/rules/callbacks/flow-type.test.ts)

### callback-on-submit

Fails when `onSubmit` is verifiably absent outside Sessions. Gives a low-impact notice if session signals are also present: `onSubmit` then replaces the session's `/payments` request, which Adyen documents for additional use cases such as updating the amount, and your server must make the request. Gives the same notice level if it is registered only on a component. Skips for Sessions or when registration cannot be verified.

**Outcomes:** `pass`, `notice` (low), `fail`, `skip` · [Source](../../src/checks/rules/callbacks/callback-on-submit.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-submit.test.ts)

### callback-on-submit-filtering

Warns when captured source appears to branch by payment method or action code before submission without a clear catch-all. Truncated source or a visible v6 actions pattern without obvious filtering can still require manual verification. Skips when it has no applicable source.

**Outcomes:** `info`, `notice` (manual), `warn` (suspected), `skip` · [Source](../../src/checks/rules/callbacks/callback-on-submit-filtering.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-submit-filtering.test.ts)

### callback-on-submit-state-data

Warns when browser code sets server-owned fields, such as `amount`, `merchantAccount`, `reference`, or `returnUrl`, alongside or into `state.data`. A whole-object handoff or truncated source calls for manual review of what the server actually sends to Adyen. Selected forwarding is informational here; a [separate check](#callback-on-submit-state-data-fields) looks for omitted SDK fields.

Send SDK-produced payment data to your server. Construct `/payments` there from allowed fields and trusted order data. The scan cannot see that allowlist or verify what the server forwarded.

The rule also checks `shopperReference`, `shopperInteraction`, `recurringProcessingModel`, `authenticationData`, `splits`, `additionalData`, `metadata`, `lineItems`, and `captureDelayHours`. It does not flag `channel`, `countryCode`, or `store` beside `state.data`, or nested SDK fields such as `bankAccount.countryCode`.

**Outcomes:** `info`, `notice` (manual), `warn` (suspected), `skip` · [Source](../../src/checks/rules/callbacks/callback-on-submit-state-data.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-submit-state-data.test.ts)

### callback-on-submit-state-data-fields

Warns when selective field reads appear to omit SDK fields needed for the observed methods or options. The finding names the reads and the missing fields. Skips whole-object forwarding or unavailable source; truncated source needs manual review and unclear forwarding is informational. See [expected fields](../../src/checks/state-data-fields.ts).

**Outcomes:** `pass`, `info`, `notice` (manual), `warn` (suspected), `skip` · [Source](../../src/checks/rules/callbacks/callback-on-submit-state-data-fields.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-submit-state-data-fields.test.ts)

### callback-on-additional-details

Fails when this handler is verifiably absent outside Sessions. It handles follow-up data for actions such as 3D Secure. Component-only registration gives a low-impact notice; Sessions or unverified registration skips.

**Outcomes:** `pass`, `notice` (low), `fail`, `skip` · [Source](../../src/checks/rules/callbacks/callback-on-additional-details.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-additional-details.test.ts)

### callback-on-payment-completed

Fails in Sessions and warns otherwise when the success handler is verifiably absent. Component-only registration gives a low-impact notice; unverified registration skips. The handler updates shopper-facing UI, not the server's source of truth for fulfillment.

**Outcomes:** `pass`, `notice` (low), `warn` (confirmed), `fail`, `skip` · [Source](../../src/checks/rules/callbacks/callback-on-payment-completed.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-payment-completed.test.ts)

### callback-on-payment-failed

Fails in Sessions and warns otherwise when the failure handler is verifiably absent. Component-only registration gives a low-impact notice; unverified registration skips. This is about shopper-facing handling of failed payments, not how your server reconciles them.

**Outcomes:** `pass`, `notice` (low), `warn` (confirmed), `fail`, `skip` · [Source](../../src/checks/rules/callbacks/callback-on-payment-failed.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-payment-failed.test.ts)

### callback-on-error

Warns when the technical error handler is verifiably absent. Adyen documents `onError` as optional, so this is a best-practice gap, not a failure. Component-only registration gives a low-impact notice, and unverified registration skips.

**Outcomes:** `pass`, `notice` (low), `warn` (confirmed), `skip` · [Source](../../src/checks/rules/callbacks/callback-on-error.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-on-error.test.ts)

### callback-before-submit

Warns if `beforeSubmit` is registered in Advanced flow, where it does not run. Component-only registration gives a low-impact notice. A verified absence is informational because the callback is optional; unverified registration skips.

**Outcomes:** `pass`, `info`, `notice` (low), `warn` (confirmed), `skip` · [Source](../../src/checks/rules/callbacks/callback-before-submit.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-before-submit.test.ts)

### callback-actions-pattern

For captured `onSubmit` source, passes when it recognizes the v6 `actions.resolve()` or `actions.reject()` pattern in all observed handlers. Warns if it sees legacy component callbacks instead, and reports `info` if the pattern is unclear. Skips without applicable callback source.

**Outcomes:** `pass`, `info`, `warn` (suspected), `skip` · [Source](../../src/checks/rules/callbacks/callback-actions-pattern.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-actions-pattern.test.ts)

### callback-multiple-submissions

Asks for manual verification if the scan sees no possible guard in applicable `onSubmit` or Sessions `beforeSubmit` source and cannot confirm that all rendered components show their own pay buttons. A possible guard or built-in buttons only is informational. If you also submit from a custom button, verify it stays disabled during submission.

**Outcomes:** `info`, `notice` (manual), `skip` · [Source](../../src/checks/rules/callbacks/callback-multiple-submissions.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-multiple-submissions.test.ts)

### callback-custom-pay-button-compatibility

Fails for PayPal and warns for Klarna when the component's own pay button is hidden. The scan prefers what the component reported rendering, then the method configuration, then checkout-level `showPayButton` for a known offered method ([evidence precedence](../../src/checks/pay-button.ts)). Click to Pay keeps its own button regardless of that option. Skips without visibility evidence.

**Outcomes:** `pass`, `warn` (confirmed), `fail`, `skip` · [Source](../../src/checks/rules/callbacks/callback-custom-pay-button-compatibility.ts) · [Tests](../../tests/unit/checks/rules/callbacks/callback-custom-pay-button-compatibility.test.ts)

<!-- /generated-rules -->

## Risk

These checks assess browser-visible signals, not account-side or server-side
Adyen Uplift requirements.

<!-- generated-rules: risk -->

### risk-df-iframe

Asks for manual verification when checkout is active but no Adyen device-fingerprint iframe or matching request was observed, including evidence recorded before the scan. The iframe is removed after it runs, so a late scan cannot prove that it was blocked; reload and scan again. Skips if checkout is inactive or risk collection was explicitly disabled.

**Outcomes:** `pass`, `notice` (manual), `skip` · [Source](../../src/checks/rules/risk/risk-df-iframe.ts) · [Tests](../../tests/unit/checks/rules/risk/risk-df-iframe.test.ts)

### risk-module-not-disabled

Warns at high impact when observed checkout options explicitly set `risk.enabled: false`. Skips if the scan cannot establish the setting. This does not check that collection actually ran; see [`risk-df-iframe`](#risk-df-iframe).

**Outcomes:** `pass`, `warn` (high, confirmed), `skip` · [Source](../../src/checks/rules/risk/risk-module-not-disabled.ts) · [Tests](../../tests/unit/checks/rules/risk/risk-module-not-disabled.test.ts)

### risk-card-holder-name

Asks for manual review if a rendered new-card form lacks a cardholder name field, or if observed options disable it before a card form renders. Skips stored-card forms, identified Bancontact-only forms, and cases without usable form or config evidence.

**Outcomes:** `pass`, `notice` (manual), `skip` · [Source](../../src/checks/rules/risk/risk-card-holder-name.ts) · [Tests](../../tests/unit/checks/rules/risk/risk-card-holder-name.test.ts)

<!-- /generated-rules -->

## Security

For checks that need response headers, see [how the scan reads headers and CSP](#header-and-content-security-policy-reading).

<!-- generated-rules: security -->

### security-https

Fails when the document running live checkout does not use HTTPS. Skips when the environment is test or unknown. This check does not test the security of every ancestor frame; the wallet context checks use the browser's secure-context verdict.

**Outcomes:** `pass`, `fail`, `skip` · [Source](../../src/checks/rules/security/security-https.ts) · [Tests](../../tests/unit/checks/rules/security/security-https.test.ts)

### security-sri-script

Warns when an observed Adyen-hosted SDK script tag has an absent or empty `integrity` or `crossorigin` attribute. Adyen recommends Subresource Integrity; it is not a requirement. Skips without applicable script tags. It checks attribute presence, not whether the digest matches the bytes.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/security/security-sri-script.ts) · [Tests](../../tests/unit/checks/rules/security/security-sri-script.test.ts)

### security-sri-css

Warns when an observed Adyen SDK stylesheet link lacks a nonempty `integrity` or `crossorigin` attribute. Adyen recommends Subresource Integrity; it is not a requirement. Skips without applicable links.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/security/security-sri-css.ts) · [Tests](../../tests/unit/checks/rules/security/security-sri-css.test.ts)

### security-referrer-policy

Gives a low-impact notice if the last valid `Referrer-Policy` token is missing or not one of `strict-origin-when-cross-origin`, `strict-origin`, `no-referrer`, or `same-origin`. A missing header leaves the policy to the browser default, which is `strict-origin-when-cross-origin` in current browsers. Skips if the response headers are unavailable.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/security/security-referrer-policy.ts) · [Tests](../../tests/unit/checks/rules/security/security-referrer-policy.test.ts)

### security-x-content-type

Gives a low-impact notice if the first `X-Content-Type-Options` value is not `nosniff` (case-insensitive), including when the header is absent. Skips if headers are unavailable.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/security/security-x-content-type.ts) · [Tests](../../tests/unit/checks/rules/security/security-x-content-type.test.ts)

### security-xss-protection

Gives a low-impact notice if the legacy `X-XSS-Protection` header is nonempty and not `0`. Modern protections do not depend on this filter. Skips if headers are unavailable.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/security/security-xss-protection.ts) · [Tests](../../tests/unit/checks/rules/security/security-xss-protection.test.ts)

### security-hsts

Gives a low-impact notice if a live checkout's response has no nonempty `Strict-Transport-Security` header. This is a presence check, not a check of the header's directives. Skips outside live and if headers are unavailable.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/security/security-hsts.ts) · [Tests](../../tests/unit/checks/rules/security/security-hsts.test.ts)

### security-api-key-exposed

Fails when page extraction finds a possible server-side Adyen API key in inline scripts or in what the config interceptor captured; external script files are not scanned. This is distinct from an Adyen client key, which is meant for the browser. A pass does not prove that no secret is present in the integration.

**Outcomes:** `pass`, `fail` · [Source](../../src/checks/rules/security/security-api-key-exposed.ts) · [Tests](../../tests/unit/checks/rules/security/security-api-key-exposed.test.ts)

### security-csp-present

Warns when the checkout document has no enforced `Content-Security-Policy` header or applicable head meta policy. A `Content-Security-Policy-Report-Only` header is not enforcement. If the scan cannot read the response headers, it skips instead.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/security/security-csp-present.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-present.test.ts)

### security-csp-script-src

Warns at high impact when any enforced policy appears to block an observed Adyen SDK script or a recognized payment-method script loaded by Adyen Web. A listed nonce or integrity hash can allow a script without a host match. Under `'strict-dynamic'`, an SDK script whose trust cannot be established from its attributes needs manual verification. The scan distinguishes an exact nonce match from one assumed on a refetched response.

**Outcomes:** `pass`, `notice` (manual), `warn` (high, suspected), `skip` · [Source](../../src/checks/rules/security/security-csp-script-src.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-script-src.test.ts)

### security-csp-frame-src

Warns at high impact if any enforced policy restricts arbitrary HTTPS issuer iframes required for 3D Secure. Gives a low-impact notice if neither `frame-src` nor `child-src` is declared, even if the fallback allows those frames. Skips without a known enforced policy.

**Outcomes:** `pass`, `notice` (low), `warn` (high, confirmed), `skip` · [Source](../../src/checks/rules/security/security-csp-frame-src.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-frame-src.test.ts)

### security-csp-connect-src

Warns at high impact if any enforced `connect-src` (or its `default-src` fallback) blocks an Adyen Web request needed for the configured environment. It checks API, analytics, and applicable translations against specific URLs, so permitting only the Sessions path can still block another operation such as a BIN lookup. Gives a low-impact notice when only checkout analytics is blocked, because payments still work. Skips without an enforced policy or a usable environment.

**Outcomes:** `pass`, `notice` (low), `warn` (high, confirmed), `skip` · [Source](../../src/checks/rules/security/security-csp-connect-src.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-connect-src.test.ts)

### security-csp-img-src

Warns at low impact if the checkout environment's CDN payment-method logos are blocked by any enforced `img-src` (or its `default-src` fallback). Skips without an enforced policy or a usable environment.

**Outcomes:** `pass`, `warn` (low, confirmed), `skip` · [Source](../../src/checks/rules/security/security-csp-img-src.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-img-src.test.ts)

### security-csp-form-action

Warns at high impact if an enforced `form-action` restricts HTTPS destinations used for 3D Secure or POST redirects. With no `form-action` there is no restriction from this directive: it does not inherit `default-src`. Skips without a known enforced policy.

**Outcomes:** `pass`, `warn` (high, confirmed), `skip` · [Source](../../src/checks/rules/security/security-csp-form-action.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-form-action.test.ts)

### security-csp-frame-ancestors

Gives a low-impact notice if there is no effective anti-framing policy. Once enforced CSP declares `frame-ancestors`, `X-Frame-Options` does not override it; an unrestricted value still gives the notice. Without `frame-ancestors`, the rule accepts `DENY` or `SAMEORIGIN`. If repeated, the `X-Frame-Options` values must agree.

**Outcomes:** `pass`, `notice` (low), `skip` · [Source](../../src/checks/rules/security/security-csp-frame-ancestors.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-frame-ancestors.test.ts)

### security-csp-reporting

Warns when enforced CSP declares `report-to` but no response header names its endpoint. Gives a low-impact notice when only the deprecated `Report-To` header names it (Chromium still delivers those reports), for `report-uri` alone, or for no reporting. Report-only CSP with no enforced policy is informational. Skips without a CSP or without response headers. A pass does not verify endpoint delivery.

**Outcomes:** `pass`, `info`, `notice` (low), `warn` (confirmed), `skip` · [Source](../../src/checks/rules/security/security-csp-reporting.ts) · [Tests](../../tests/unit/checks/rules/security/security-csp-reporting.test.ts)

<!-- /generated-rules -->

## Wallets

The wallet checks apply only where the scan observes wallet component creation
or wallet-specific Adyen analytics in the same frame. An offered method in an API
response or a standalone script does not qualify. The checks do not grade shopper
eligibility, merchant registration, or whether a button is visible.

Where the scan observes Apple Pay that needs it, it also requests the Apple Pay domain
association file from the hostname Apple Pay most likely validates with, and Adyen's public
reference file to compare it with ([wallet-apple-pay-domain](#wallet-apple-pay-domain)).
The Apple Pay domain checker in the Wallets tab of the DevTools panel checks a hostname
you enter; it runs separately and never affects the health score.

<!-- generated-rules: wallets -->

### wallet-apple-pay-context

Fails when any observed Apple Pay frame is not a secure context in Chrome. An embedded frame with denied payment permission is a request to verify in Safari, not an Apple Pay failure verdict. Unknown secure context also needs manual review.

**Outcomes:** `pass`, `notice` (manual), `fail`, `skip` · [Source](../../src/checks/rules/wallets/wallet-apple-pay-context.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-apple-pay-context.test.ts)

### wallet-apple-pay-script

Fails on an observed CSP block of Apple's `apple-pay-sdk.js` in an Apple Pay frame: Adyen Web loads the script before it offers Apple Pay, and removes its script element after three failed attempts, so [security-csp-script-src](#security-csp-script-src) can miss the block. Other observed load errors need manual review. Passes only if all observed Apple Pay frames report it loaded.

An unobserved load is not a failure: Adyen Web before 6.10.0 does not load the script, and the check does not apply there.

**Outcomes:** `pass`, `notice` (manual), `fail`, `skip` · [Source](../../src/checks/rules/wallets/wallet-apple-pay-script.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-apple-pay-script.test.ts)

### wallet-apple-pay-domain

Where the scan observes Apple Pay that needs it, it requests the Apple Pay domain association file from the hostname Apple Pay most likely validates with: the Apple Pay `domainName` option, else the hostname of the frame that runs Apple Pay, which Adyen Web sends when it requests the Apple Pay session. The request carries no credentials and follows no redirects ([how the file is read](../../src/shared/apple-pay-domain.ts)).

Adyen's Apple Pay certificate needs the file on live only: it must be served as `text/plain` and match Adyen's reference file byte for byte. The merchant's own certificate, which Apple Pay's `onValidateMerchant` shows, needs its `.txt` file in every environment, and the check passes when that file is served and is not an HTML page; on live, the `.txt` file also counts when Adyen's file is not served. Skips otherwise, without a request. Warns when the file is missing, redirected, refused, or altered.

A browser cannot see which hostnames are registered with Apple or Adyen, whether Apple verified the domain, or whether Apple can reach the file, so a warning is suspected and a pass shows only that the file is served. Check another hostname in the Wallets tab of the DevTools panel.

**Outcomes:** `pass`, `warn` (suspected), `skip` · [Source](../../src/checks/rules/wallets/wallet-apple-pay-domain.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-apple-pay-domain.test.ts)

### wallet-google-pay-context

Fails if any observed Google Pay frame is insecure or the browser reports that payment permission is denied. Unknown context or permission needs manual verification. Check the checkout document and its embedding permissions, not just the top-level URL.

**Outcomes:** `pass`, `notice` (manual), `fail`, `skip` · [Source](../../src/checks/rules/wallets/wallet-google-pay-context.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-google-pay-context.test.ts)

### wallet-google-pay-script

Fails on an observed CSP block of `pay.js` in a Google Pay frame. Other observed load errors need manual review. Passes only if all observed Google Pay frames report it loaded; an unobserved load is not a failure.

**Outcomes:** `pass`, `notice` (manual), `fail`, `skip` · [Source](../../src/checks/rules/wallets/wallet-google-pay-script.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-google-pay-script.test.ts)

### wallet-google-pay-opener-policy

Warns when a page that runs Google Pay is served with `Cross-Origin-Opener-Policy: same-origin`. A browser that shows the Google Pay payment sheet in a pop-up then cuts the pop-up off from the page, which Google reports as `OR_BIBED_15`. Google sees this mostly outside Chromium browsers, so a test in Chrome may not show it. Passes for any other policy, or none.

The policy of the top-level page applies. When checkout runs in an iframe, the scan has the headers of the iframe’s document only, so the check is not verified.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/wallets/wallet-google-pay-opener-policy.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-google-pay-opener-policy.test.ts)

### wallet-csp-blocked

Fails when an enforced Content Security Policy blocked a request to a wallet's own host (`pay.google.com` or `applepay.cdn-apple.com`) in a frame where the scan observed that wallet, under any directive: a frame, a connection, an image. It names each directive. A blocked wallet script is left to [wallet-google-pay-script](#wallet-google-pay-script) and [wallet-apple-pay-script](#wallet-apple-pay-script).

The scan records a block when the browser reports it, from the moment the page loads, so it sees only the requests the wallet has made so far; the payment sheet makes more once the shopper opens it. A pass means only that no block was observed.

**Outcomes:** `pass`, `fail`, `skip` · [Source](../../src/checks/rules/wallets/wallet-csp-blocked.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-csp-blocked.test.ts)

### wallet-button-shown

Reports, without grading it, a wallet the page created that is not shown: neither its button nor its entry in Drop-in’s list is in the frame that runs it, and Adyen Web did not report rendering it. It adds what the scan observed that can explain it: Drop-in reporting that it did not render the wallet (Adyen Web 6.42.0 and later), an error Adyen Web reported for the wallet, or Adyen Web before 6.10.0, which offers Apple Pay in Safari only.

Adyen Web shows a wallet only when the wallet says it can pay in this browser, and a standalone component only once the page mounts it, so a wallet that is not shown in Chrome can still show for a shopper in another browser. The scan reads the page as it is when scanned; a wallet inside a shadow root next to other checkout elements can be missed.

**Outcomes:** `pass`, `info`, `skip` · [Source](../../src/checks/rules/wallets/wallet-button-shown.ts) · [Tests](../../tests/unit/checks/rules/wallets/wallet-button-shown.test.ts)

<!-- /generated-rules -->

## Third-party

These checks match known script URLs in the checkout document; a pass is not a
complete script inventory or a PCI compliance decision.

<!-- generated-rules: third-party -->

### 3p-tag-manager

Asks for manual verification when a script URL matches a recognized tag manager or Google tag loader. The URL match does not show what the loader executes. Review authorization, inventory, and integrity controls for checkout scripts.

**Outcomes:** `pass`, `notice` (manual) · [Source](../../src/checks/rules/third-party/3p-tag-manager.ts) · [Tests](../../tests/unit/checks/rules/third-party/3p-tag-manager.test.ts)

### 3p-session-replay

Warns when a script URL matches a known session replay or screen recording vendor. It cannot tell from the URL whether recording was active or which fields were masked.

**Outcomes:** `pass`, `warn` (confirmed) · [Source](../../src/checks/rules/third-party/3p-session-replay.ts) · [Tests](../../tests/unit/checks/rules/third-party/3p-session-replay.test.ts)

### 3p-ad-pixels

Asks for manual verification when a script URL matches a known advertising or conversion pixel. The scan does not establish what the pixel collected. Review whether the checkout needs it.

**Outcomes:** `pass`, `notice` (manual) · [Source](../../src/checks/rules/third-party/3p-ad-pixels.ts) · [Tests](../../tests/unit/checks/rules/third-party/3p-ad-pixels.test.ts)

### 3p-no-sri

Asks for manual verification when a recognized third-party script lacks a nonempty `integrity` attribute. Static versioned scripts can use fixed digests; changing loaders can need other integrity controls. The scan does not verify those controls.

**Outcomes:** `pass`, `notice` (manual) · [Source](../../src/checks/rules/third-party/3p-no-sri.ts) · [Tests](../../tests/unit/checks/rules/third-party/3p-no-sri.test.ts)

### 3p-cookiebot-auto-blocking

Warns when a Cookiebot loader from its `.com` or `.eu` consent host has `data-blockingmode="auto"` on a page showing Card, Custom Card secured fields, or Drop-in. It reports a potential interaction, not that fields were actually blocked.

**Outcomes:** `pass`, `warn` (confirmed), `skip` · [Source](../../src/checks/rules/third-party/3p-cookiebot-auto-blocking.ts) · [Tests](../../tests/unit/checks/rules/third-party/3p-cookiebot-auto-blocking.test.ts)

<!-- /generated-rules -->

## Header and Content-Security-Policy Reading

The scan reads the checkout document's headers, not the headers of a parent page
embedding checkout. It can use the tab's own response or make a separate request
for the checkout document. The scan does not reload the inspected page. On refetch,
a nonce is assumed to match if a script carries one and every policy that does not
otherwise allow it lists a nonce source. Tab-response and meta-policy nonces are
compared exactly.

An enforced header and a CSP meta tag in the document head apply together; a resource
must be allowed by every policy. Meta policies do not enforce `frame-ancestors` or
`sandbox` and cannot supply reporting directives. Report-only policies do not enforce
anything. If the response headers are unavailable, the scan cannot verify the policy
even if it sees a meta tag.

[`security-csp-script-src`](#security-csp-script-src) can identify payment-method
scripts by their tags even when the browser blocked loading and for npm integrations.
Adyen Web inserts those scripts, so the check treats them as trusted insertions
under `'strict-dynamic'`. See [supported payment-method scripts](../../src/shared/adyen-endpoint.ts)
and [policy interpretation](../../src/checks/page-policy.ts).

## Working on checks

Each rule is one file, [`src/checks/rules/<category>/<id>.ts`](../../src/checks/rules), that
calls [`defineCheck()`](../../src/checks/define-check.ts) with its ID, category, catalog
description, declared outcomes, and runner. A runner receives a helper only for each outcome
its rule declares, so a rule cannot report a result its entry here does not list. The runner
decides every outcome in the rule's own file. Readings and wording that several rules in a
category share live in that folder's `shared.ts`, and the readings of page policy, callback
source, and pay button visibility live in [`src/checks/`](../../src/checks/README.md).

The [check layer](../../src/checks/index.ts) consumes scan evidence and produces check
results without using the browser. It computes the SDK presence and implementation
attributes once for each scan. See [Writing a Check](../../CONTRIBUTING.md#writing-a-check) for
the registration, evidence interfaces, and tests. Treat an ID as a public reference: it
appears in saved results and exports and is used as the catalog anchor.

## See also

- [How to read a rule file](../../src/checks/README.md)
- [Writing a Check](../../CONTRIBUTING.md#writing-a-check)
- [Adyen best practices for web integrations](https://docs.adyen.com/online-payments/web-best-practices/)
- [Adyen script security for ecommerce](https://docs.adyen.com/development-resources/pci-dss-compliance-guide/script-security)
