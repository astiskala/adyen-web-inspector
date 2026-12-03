# Checks

A check (or rule) asks one browser-visible question about an Adyen Web integration and reports
one result. This folder holds every rule the Inspector runs. Rules read the evidence a scan
collected; they do not touch the page, the network, or the browser.

## Find out why a rule reported a result

1. Take the rule's ID. The Detailed popup, the DevTools panel, and the full report show it as
   **Inspector rule**, and a JSON export has it as `id`.
2. Read its entry in the [check catalog](../../docs/architecture/check-catalog.md): the evidence
   the rule reads, what each outcome means, and what it cannot verify.
3. Open its source, `rules/<category>/<id>.ts`. The file is named by the ID, so GitHub's file
   finder (press `t`) finds it. Its `run` function decides every outcome from top to bottom, and
   each finding's title, detail, and remediation is written where it is returned, so you can
   search the file for the title you saw.

4. For worked examples, open its tests,
   [`tests/unit/checks/rules/<category>/<id>.test.ts`](../../tests/unit/checks/rules): each test
   builds scan evidence and states the outcome the rule reports for it. The catalog entry links
   both files.

A few findings are worded the same way by every rule of a family, such as a callback registered
only on a component. The rule's file names the helper that returns them, and the helper is in
that folder's `shared.ts`.

## What a rule file contains

Each rule is one [`defineCheck()`](define-check.ts) call, for example
[`rules/security/security-https.ts`](rules/security/security-https.ts):

- `id` and `category`: the stable ID, and the group the rule is listed under.
- `description`: the rule's catalog entry.
- `outcomes`: every result the rule can report, with the impact of a warning or notice, and
  whether a warning is confirmed by the evidence or only suspected. A rule cannot report an
  outcome it does not declare.
- `run`: the logic. It receives the scan payload and the scan's conclusions (SDK presence and the
  implementation attributes: flavor, flow, environment, region), and returns one outcome.

How to read `pass`, `warn`, `fail`, `notice`, `info`, and `skip` is explained in the catalog's
[How to read a result](../../docs/architecture/check-catalog.md#how-to-read-a-result).

## Layout

| Path                                           | What it holds                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| [`rules/<category>/<id>.ts`](rules)            | One rule per file                                                           |
| `rules/<category>/shared.ts`                   | Readings and wording that several rules of the category use                 |
| [`index.ts`](index.ts)                         | `ALL_CHECKS`, every rule in the order results are listed, and `runChecks()` |
| [`define-check.ts`](define-check.ts)           | `defineCheck()` and the outcome helpers a rule's `run` receives             |
| [`page-policy.ts`](page-policy.ts)             | Response headers and the enforced Content-Security-Policy                   |
| [`callback-source.ts`](callback-source.ts)     | What captured `onSubmit` and `beforeSubmit` source shows                    |
| [`state-data-fields.ts`](state-data-fields.ts) | Which `state.data` fields Adyen Web sends for each payment method           |
| [`pay-button.ts`](pay-button.ts)               | Which methods that need their own pay button render without it              |
| [`constants.ts`](constants.ts)                 | Skip reasons and wording shared across categories                           |

Rules read checkout configuration through
[`readCheckoutField()`](../shared/scan-evidence.ts), which answers `present`, `absent`, or
`unobserved` for one option; only `absent` shows that a setting is missing.

## Change or add a rule

See [Writing a Check](../../CONTRIBUTING.md#writing-a-check).
