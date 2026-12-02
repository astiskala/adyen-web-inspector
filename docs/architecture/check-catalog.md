# Check Catalog

Last validated: 2026-12-03

This catalog documents the checks registered in:

- `src/background/checks/index.ts`
- `src/shared/types.ts` (`CheckId`, `CheckCategory`)

Each check implementation owns its outcomes and exceptional impact policy. Checks read checkout configuration through `readCheckoutField()` in `src/shared/scan-evidence.ts`, which reports each field as present, absent, or unobserved. A field is absent only when some inspected frame captured AdyenCheckout options whole (`observedConfig.captured.complete`) and no source shows the field. Inferred values carry their signal: Adyen request URLs or JSON the page parsed; option-shaped page JSON alone never counts as checkout configuration. Header checks read the checkout document's response headers through `readDocumentHeader()`, and CSP checks read the enforced policy through `readPagePolicy()`, both in `src/background/checks/page-policy.ts`; the headers belong to the tab's own response when checkout runs in the top document, else to a fetch of the checkout document, and header checks skip when they are unavailable. Checks read the SDK presence verdict and implementation attributes (integration flavor and flow, environment, region, import method, and checkout activity) from the runner context; the scan assessment concludes them once per scan and stores the same record on the scan result. Callback checks read captured callback source through `src/background/checks/callback-source.ts`, and the custom pay button check reads pay button visibility through `src/background/checks/pay-button.ts`: the `showPayButton` each component reported in Adyen Web's own analytics `rendered` events, then `paymentMethodsConfiguration`, then AdyenCheckout's `showPayButton` for offered methods.

## Totals

The Scan supports Adyen Web v6+. Before running checks, it stores an SDK support verdict:
metadata, analytics, script URLs, and request URLs below v6 refuse inspection in both popup
and panel. The legacy checkout `create()` API or a v5 `_parentInstance` mount also refuses
inspection unless a trusted version is v6+. Bundle-text versions are hints only and never
gate inspection. Unknown support still runs checks; unsupported results contain no checks
and offer no report exports. Deprecation and actions checks therefore apply v6 semantics,
including when a bundle hint names an older version.

| Category            | Check count | Source modules                                 |
| ------------------- | ----------: | ---------------------------------------------- |
| `sdk-identity`      |           7 | `sdk-identity.ts`, `styling.ts`                |
| `version-lifecycle` |           5 | `sdk-version.ts`, `v6-deprecations.ts`         |
| `environment`       |           5 | `environment.ts`                               |
| `auth`              |           4 | `auth.ts`                                      |
| `callbacks`         |          13 | `callbacks.ts`                                 |
| `risk`              |           3 | `risk-module.ts`                               |
| `security`          |          20 | `security.ts`, `security-csp.ts`, `wallets.ts` |
| `third-party`       |           5 | `third-party-scripts.ts`                       |
| **Total**           |      **62** | `ALL_CHECKS`                                   |

## Adyen Uplift Scope

The inspector assesses only browser-visible Uplift signals. It does not claim to verify server-side
or account-side requirements such as Checkout API request fields, webhooks, tokenization, 3D Secure
configuration, payment method ordering, or Customer Area settings.

Automated browser signals cover the co-badged card SDK minimum
(`uplift-cobadged-version`) and fraud data collection activity
(`risk-df-iframe`, `risk-module-not-disabled`).

## Wallet Scope

Wallet checks join browser evidence with observed SDK component creation or wallet-specific
Adyen analytics in the same frame. A method listed only in the Checkout API response or a
standalone wallet script does not make the check applicable. The manual Apple Pay domain
checker runs separately from the scan and never changes the health score.

## Severity Model

- `pass`: requirement or recommendation is met.
- `info`: informational signal; no direct failure.
- `notice`: non-blocking finding. Render as `Low impact` for automated recommendations, or `Manual verification` when human or PCI/compliance validation is still required. Every view takes these labels from `IMPACT_LABELS` in `src/shared/results.ts`.
- `warn`: important risk or best-practice gap.
- `fail`: high-confidence issue requiring remediation.
- `skip`: check not applicable or insufficient data.

## Notice Presentation

- `Low impact`: automated non-blocking recommendation with a clear remediation path. The check's `noticeImpact` policy records this.
- `Manual verification`: default for other `notice` outcomes. Use this when the extension cannot verify acceptability automatically, or when PCI/script-inventory review is still required.

Current low-impact notice checks:

- `sdk-bundle-type`
- `auth-locale` (same-language fallback; other notice outcomes need manual review)
- `version-latest` (patch drift and recent minor drift paths)
- `security-referrer-policy`
- `security-x-content-type`
- `security-xss-protection`
- `security-hsts`
- `styling-css-custom-props`

Current manual-review notice checks:

- `env-not-iframe` (embedded with `redirectFromTopWhenInIframe` in a same-origin or unknown frame)
- `auth-country-code` (inferred-only value, or Sessions flow without a client `countryCode`)
- `auth-locale` (inferred-only value, partial configuration, or Sessions flow without a client `locale`)
- `callback-on-submit-filtering`
- `callback-on-submit-state-data` (whole `state.data` or truncated callback source)
- `callback-on-submit-state-data-fields` (truncated callback source)
- `callback-multiple-submissions` (no guard in callback source, unless every rendered component shows its own pay button)
- `security-csp-script-src` (`'strict-dynamic'` without a listed nonce or hash)
- `wallet-apple-pay-context` (unconfirmed browser context or iframe payment permission to verify in Safari)
- `wallet-google-pay-context` (unconfirmed browser context or payment permission)
- `wallet-google-pay-script` (Chrome reported a load error without an identified CSP block)
- `risk-card-holder-name`
- `3p-tag-manager`
- `3p-no-sri`

## Check Index

| Category            | Check ID                                   | Validation goal                                                                                                                                                  | Possible severities                      |
| ------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `sdk-identity`      | `sdk-detected`                             | Detect Adyen Web via metadata, an Adyen-hosted SDK script, captured or mounted options, or checkout analytics SDK fields; inferred options do not count.         | `info`, `fail`                           |
| `sdk-identity`      | `sdk-flavor`                               | Identify integration flavor (`Drop-in`, `Components`, `Custom`, `unknown`) and evidence source.                                                                  | `info`                                   |
| `sdk-identity`      | `sdk-import-method`                        | Classify visible Adyen-hosted SDK script loading (`CDN`, `Adyen`); otherwise report `Unknown` rather than assuming npm.                                          | `info`                                   |
| `sdk-identity`      | `sdk-bundle-type`                          | Assess non-CDN bundle type; `auto` and self-hosted `umd` are low-impact notices; analytics `eslegacy` alone skips (`auto` reports it too).                       | `pass`, `notice`, `skip`                 |
| `sdk-identity`      | `sdk-analytics`                            | Warn when analytics.enabled is false: interaction and diagnostic events stop, but v6 still sends initial SDK data and integration flavor.                        | `pass`, `warn`, `skip`                   |
| `sdk-identity`      | `sdk-multi-init`                           | Prefer live distinct mounted checkout instances; otherwise warn on multiple lifetime initialisations, explaining SPA navigation may account for the count.       | `pass`, `warn`, `skip`                   |
| `version-lifecycle` | `version-detected`                         | Verify the inspector can determine the running `adyen-web` version, and report which signal established it.                                                      | `info`, `warn`                           |
| `version-lifecycle` | `version-latest`                           | Compare detected version with latest npm version; warn on releases older than 6 months, low-impact notice for patch or recent minor drift.                       | `pass`, `notice`, `warn`, `skip`         |
| `version-lifecycle` | `uplift-cobadged-version`                  | Verify the Adyen Uplift v6.16.0 minimum for an active Drop-in, or Components showing a card form (DOM, secured fields, analytics); otherwise skip.               | `pass`, `fail`, `skip`                   |
| `environment`       | `env-cdn-mismatch`                         | Ensure the environment of the Adyen-hosted SDK script and stylesheet requests matches the configured environment.                                                | `pass`, `fail`, `skip`                   |
| `environment`       | `env-region-mismatch`                      | Compare the region of Adyen CDN SDK requests (regionless live is EU) with the configured region; a mismatch is a low-impact warning (latency, residency).        | `pass`, `warn`, `skip`                   |
| `environment`       | `env-region`                               | Determine region from config/network evidence (or unknown/test skip).                                                                                            | `info`, `skip`                           |
| `environment`       | `env-key-mismatch`                         | Ensure client key prefix environment aligns with observed API environment.                                                                                       | `pass`, `fail`, `skip`                   |
| `environment`       | `env-not-iframe`                           | Warn when checkout is embedded in a frame, also when `redirectFromTopWhenInIframe` is set in a cross-origin frame; else that flag needs manual review.           | `pass`, `warn`, `notice`                 |
| `auth`              | `auth-client-key`                          | Detect deprecated origin keys (`pub.v2.`) and enforce client-key usage.                                                                                          | `pass`, `warn`, `skip`                   |
| `auth`              | `auth-client-key-rejected`                 | Fail when Adyen client-side endpoints return 401 or 403, which indicates an invalid client key or a missing allowed origin.                                      | `pass`, `fail`, `skip`                   |
| `auth`              | `auth-country-code`                        | Check captured `countryCode`; incomplete or inferred-only config, or a Sessions client config without it (the session may set it), requires manual verification. | `pass`, `fail`, `notice`, `skip`         |
| `auth`              | `auth-locale`                              | Resolve `locale` like Adyen Web, with custom translations; same-language fallback is low impact; inferred, partial, or Sessions config needs review.             | `pass`, `warn`, `notice`, `skip`         |
| `callbacks`         | `flow-type`                                | Infer integration flow (`Sessions`, `Advanced`, `Unknown`) from runtime signals; a session with `onSubmit` is Advanced.                                          | `info`                                   |
| `callbacks`         | `callback-on-submit`                       | Require `onSubmit` for Advanced flow; warn when a session is also detected, because `onSubmit` replaces the session's `/payments` handling.                      | `pass`, `warn`, `fail`, `skip`           |
| `callbacks`         | `callback-on-submit-filtering`             | Advanced flow: warn on apparent selective `onSubmit` filtering; otherwise indicate uncertainty or request manual review.                                         | `warn`, `notice`, `info`, `skip`         |
| `callbacks`         | `callback-on-submit-state-data`            | Advanced flow: report selected forwarding neutrally, verify the server allowlist for whole or truncated source, and warn on browser-set server-owned fields.     | `warn`, `notice`, `info`, `skip`         |
| `callbacks`         | `callback-on-submit-state-data-fields`     | Advanced flow: warn when selected forwarding omits SDK fields expected for observed methods and configuration; skip whole-object forwarding.                     | `pass`, `warn`, `notice`, `info`, `skip` |
| `callbacks`         | `callback-on-additional-details`           | Require `onAdditionalDetails` for Advanced flow follow-up actions (for example, 3DS).                                                                            | `pass`, `fail`, `skip`                   |
| `callbacks`         | `callback-on-payment-completed`            | Verify payment-success outcome handling; stricter for Sessions flow.                                                                                             | `pass`, `fail`, `warn`, `skip`           |
| `callbacks`         | `callback-on-payment-failed`               | Verify payment-failure outcome handling; stricter for Sessions flow.                                                                                             | `pass`, `fail`, `warn`, `skip`           |
| `callbacks`         | `callback-on-error`                        | Verify technical error handler is present.                                                                                                                       | `pass`, `fail`, `skip`                   |
| `callbacks`         | `callback-before-submit`                   | Sessions flow: detect optional `beforeSubmit`, which runs before the session's `/payments` call; warn in Advanced flow, where it never runs.                     | `pass`, `warn`, `info`, `skip`           |
| `callbacks`         | `callback-actions-pattern`                 | Detect v6 `actions.resolve/reject` vs legacy v5 callback style in `onSubmit`.                                                                                    | `pass`, `warn`, `info`, `skip`           |
| `callbacks`         | `callback-multiple-submissions`            | Report a possible submission guard in callback source or built-in pay buttons only; otherwise request manual review.                                             | `info`, `notice`, `skip`                 |
| `callbacks`         | `callback-custom-pay-button-compatibility` | Detect PayPal (fail) or Klarna (warn) rendered or configured with `showPayButton: false`; Click to Pay always renders its own button.                            | `pass`, `warn`, `fail`, `skip`           |
| `risk`              | `risk-df-iframe`                           | Detect current or durably observed device-fingerprint iframe activity; recommend reload/rescan when unseen, and skip when config disables risk.                  | `pass`, `warn`, `skip`                   |
| `risk`              | `risk-module-not-disabled`                 | Ensure browser risk data collection is not explicitly disabled with `risk.enabled` on AdyenCheckout.                                                             | `pass`, `warn`, `skip`                   |
| `risk`              | `risk-card-holder-name`                    | Review holder-name DOM on new-card forms, or explicit Card/Drop-in card hasHolderName before rendering; skip stored cards and identified Bancontact-only forms.  | `pass`, `notice`, `skip`                 |
| `security`          | `security-https`                           | Enforce HTTPS on live environments.                                                                                                                              | `pass`, `fail`, `skip`                   |
| `security`          | `security-sri-script`                      | Ensure Adyen-hosted SDK script tags include SRI attributes (`integrity`, `crossorigin`).                                                                         | `pass`, `fail`, `skip`                   |
| `security`          | `security-sri-css`                         | Ensure Adyen stylesheet links include SRI attributes.                                                                                                            | `pass`, `warn`, `skip`                   |
| `security`          | `security-referrer-policy`                 | Validate the applied `Referrer-Policy` (last understood token, case-insensitive) is strict.                                                                      | `pass`, `notice`, `skip`                 |
| `security`          | `security-x-content-type`                  | Validate `X-Content-Type-Options: nosniff`.                                                                                                                      | `pass`, `notice`, `skip`                 |
| `security`          | `security-xss-protection`                  | Confirm legacy `X-XSS-Protection` is absent or disabled.                                                                                                         | `pass`, `notice`, `skip`                 |
| `security`          | `security-hsts`                            | Ensure HSTS is present on live environments.                                                                                                                     | `pass`, `notice`, `skip`                 |
| `security`          | `security-iframe-referrerpolicy`           | Check Adyen iframe `referrerpolicy` usage.                                                                                                                       | `pass`, `info`                           |
| `security`          | `security-api-key-exposed`                 | Detect Adyen API keys accidentally exposed in frontend code.                                                                                                     | `pass`, `fail`                           |
| `security`          | `security-csp-present`                     | Require a CSP header or head meta tag policy when document response headers were captured.                                                                       | `pass`, `warn`, `skip`                   |
| `security`          | `security-csp-script-src`                  | Check each enforced CSP policy against observed Adyen script URLs, nonces, and integrity hashes; under `'strict-dynamic'` without either, ask for manual review. | `pass`, `warn`, `notice`, `skip`         |
| `security`          | `security-csp-frame-src`                   | Ensure each enforced CSP iframe policy, including an inherited `default-src`, allows HTTPS issuer 3DS iframes.                                                   | `pass`, `warn`, `skip`                   |
| `security`          | `security-csp-connect-src`                 | Ensure CSP `connect-src` (or `default-src`) allows the Adyen Web API, analytics, and translation origins for the configured environment.                         | `pass`, `warn`, `skip`                   |
| `security`          | `security-csp-img-src`                     | Ensure CSP `img-src` (or `default-src`) allows Adyen CDN payment method logos; blocked logos are a low-impact warning.                                           | `pass`, `warn`, `skip`                   |
| `security`          | `security-csp-form-action`                 | Ensure an explicit CSP `form-action` allows HTTPS destinations for 3DS and POST redirect form submissions.                                                       | `pass`, `warn`, `skip`                   |
| `security`          | `security-csp-frame-ancestors`             | Require anti-framing protection (`frame-ancestors`, or `X-Frame-Options` set to `DENY` or `SAMEORIGIN`).                                                         | `pass`, `warn`, `skip`                   |
| `security`          | `security-csp-reporting`                   | Validate CSP violation reporting configuration (`report-to`, `Reporting-Endpoints`, `report-uri`).                                                               | `pass`, `warn`, `info`, `skip`           |
| `security`          | `wallet-apple-pay-context`                 | Check for a secure context where Apple Pay is observed; flag embedded payment restrictions in Chrome for verification in Safari.                                 | `pass`, `fail`, `notice`, `skip`         |
| `security`          | `wallet-google-pay-context`                | Check the secure context and effective payment permission where Google Pay is observed.                                                                          | `pass`, `fail`, `notice`, `skip`         |
| `security`          | `wallet-google-pay-script`                 | Report the observed result of loading Google Pay's `pay.js` in the wallet's frame; do not assume an unobserved attempt failed.                                   | `pass`, `fail`, `notice`, `skip`         |
| `third-party`       | `3p-tag-manager`                           | Detect tag managers and the Google tag by vendor host and loader path for PCI script inventory review.                                                           | `pass`, `notice`                         |
| `third-party`       | `3p-session-replay`                        | Detect session replay/screen recording tools on checkout pages.                                                                                                  | `pass`, `warn`                           |
| `third-party`       | `3p-ad-pixels`                             | Detect advertising/conversion pixels on checkout pages.                                                                                                          | `pass`, `warn`                           |
| `third-party`       | `3p-no-sri`                                | Review missing third-party SRI: static versioned scripts can use hashes; changing loaders need suitable PCI integrity controls, inventory, and monitoring.       | `pass`, `notice`                         |
| `third-party`       | `3p-cookiebot-auto-blocking`               | Warn when Cookiebot (.com or .eu) auto-blocking could prevent Card, Custom Card secured fields, or Drop-in card fields from loading.                             | `pass`, `warn`, `skip`                   |
| `sdk-identity`      | `styling-css-custom-props`                 | Detect CSS class overrides and recommend CSS custom properties for Adyen Web v6+ styling as a low-impact improvement.                                            | `pass`, `notice`, `skip`                 |
| `version-lifecycle` | `v6-deprecated-properties`                 | Detect deprecated config properties (`setStatusAutomatically`, `showBrandsUnderCardNumber`, `showFormInstruction`, and the AdyenCheckout placements below).      | `pass`, `warn`, `skip`                   |
| `version-lifecycle` | `v6-deprecated-callbacks`                  | Detect deprecated event handlers (`onValid`, `onOrderCreated`, `onShippingChange`, `onShopperDetails`).                                                          | `pass`, `warn`, `skip`                   |

The v6 deprecated properties check also flags `installmentOptions` and `paymentMethodsConfiguration`
set on AdyenCheckout, where Adyen Web v6 ignores them: set them on the Card component and in the
Dropin configuration instead. On a component they are supported and not flagged.

For Advanced flow, the state.data handling check looks for browser assignments or keys next to a
`...state.data` spread that should come from the server: `amount`, `merchantAccount`, `reference`,
`shopperReference`, `returnUrl`, `shopperInteraction`, `recurringProcessingModel`,
`authenticationData`, `splits`, `additionalData`, `metadata`, `lineItems`, and `captureDelayHours`.
`channel`, `countryCode`, and `store` are not flagged, because merchants commonly set them beside
state.data. Nested SDK keys such as `bankAccount.countryCode` are not top-level assignments.

Forward all SDK-produced payment data to the merchant server. The server should allowlist the fields
it copies into `/payments`, validate `paymentMethod.type` against the methods it offers, and take
`amount`, `reference`, `merchantAccount`, and `returnUrl` from its order record. If
`clientStateDataIndicator` reaches Adyen, review the allowlist rather than just removing the flag.
In the test environment, add a harmless extra field to `state.data`, make a test payment, and check
the Adyen API logs to see whether the field arrived. The Inspector does not inspect merchant servers
or run this test.

## Header and Content-Security-Policy Reading

The Scan does not reload the page, so the checkout document's headers usually come from a
separate request for its URL rather than the tab's own response. Nonces change with every
response, so under refetched headers `security-csp-script-src` cannot compare a script's nonce
with the policy the page loaded with: a script that carries a nonce counts as allowed when every
policy that does not otherwise allow it lists nonce sources, and the pass says so. Headers from
the tab's own response are compared exactly.

Policies in `<meta http-equiv="Content-Security-Policy">` tags of the checkout document's head
are enforced alongside the header policies, without `frame-ancestors`, `report-to`, `report-uri`,
and `sandbox`, which browsers ignore in a meta tag. They are read from the page as loaded, so
their nonces are compared exactly. When the headers are unavailable, the policy is unavailable
too, because a header policy could restrict further.

`security-csp-script-src` also checks the scripts Adyen Web inserts for payment methods
(`readPaymentMethodScript()` in `src/shared/adyen-endpoint.ts`): Google Pay, Apple Pay, PayPal and
Fastlane, Klarna, Amazon Pay, Cash App Pay, the Visa and Mastercard Click to Pay SDKs, and the Pix
Pay by Bank passkey SDK. A blocked script element stays in the page, so these are read from the
page's script tags, for npm installs too. Adyen Web inserts them itself and runs as a trusted
script, so under `'strict-dynamic'` they count as allowed.

`security-csp-connect-src` compares the policy with each Checkout API path Adyen Web calls:
`v1/` (Sessions and other v1 calls), `v3/bin/binLookup`, `services/PaymentInitiation/v1/status`,
and `utility/v1/`, so a path-restricted source that allows only `v1/` still warns about BIN
lookups.

Following CSP Level 3, a `*` host in a source such as `https://*` matches any host on the
scheme's default port, and `http:` and `http://*` also match HTTPS. `*`, `https:`, `http:`,
`https://*`, and `http://*` all count as allowing every HTTPS origin, for example for issuer 3DS
frames under `security-csp-frame-src`.

`readDocumentHeader()` joins a repeated header's values with a comma, as Fetch combines them, so a
header reads the same from the tab's own response and from a separate request. The checks then
parse them as Chromium does: `security-x-content-type` reads the first value of
`X-Content-Type-Options`, `security-csp-frame-ancestors` accepts repeated `X-Frame-Options`
values only when they all name the same enforced value, and `security-referrer-policy` applies
the last valid token across every `Referrer-Policy` value.

`security-csp-frame-ancestors` counts `frame-ancestors` as protection only when some enforced
policy restricts it to listed origins: `*` and scheme sources such as `https:` let any site frame
checkout. Browsers ignore `X-Frame-Options` once a policy declares `frame-ancestors`, so such a
policy warns even with `X-Frame-Options: DENY`.

`Content-Security-Policy-Report-Only` never counts as enforcement. When it is the only policy,
`security-csp-present` warns and `security-csp-reporting` informs that CSP is
"not enforced (report-only)" rather than missing. Its sources and reporting directives never
restrict or supply reporting for an enforced policy.

## Maintenance Checklist

When adding, removing, or renaming a check:

1. Update the check implementation in `src/background/checks/`. Read checkout configuration with `readCheckoutField()`, CSP with `readPagePolicy()`, and implementation attributes from the runner context; ESLint rejects direct reads of the observed configuration and CSP primitives.
2. Update `src/shared/types.ts` (`CheckId` and, if needed, `CheckCategory`).
3. Ensure `src/background/checks/index.ts` exports the check through `ALL_CHECKS`.
4. Add or update tests in `tests/unit/checks/`.
5. Record exceptional warning or notice impact alongside the check with the `warnImpact` or `noticeImpact` policy passed to `registry.add()`.
6. Update this catalog in the same pull request.
