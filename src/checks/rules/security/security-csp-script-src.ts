import type { ScanPayload, ScriptTag } from '../../../shared/types.js';
import {
  isAdyenCheckoutResource,
  readPaymentMethodScript,
} from '../../../shared/adyen-endpoint.js';
import { COMMON_DETAILS } from '../../constants.js';
import { defineCheck, type CheckContext, type CheckOutcome } from '../../define-check.js';
import { readPagePolicy, type PageScriptAllowance } from '../../page-policy.js';
import { PCI_SCRIPT_SECURITY_DOCS_URL, skipUnenforced, type EnforcedPolicy } from './shared.js';

const SKIPPED = 'CSP script-src check skipped.';
const SDK_BLOCKED_DETAIL = `If script-src omits Adyen domains, checkout assets can be blocked or require unsafe CSP relaxations. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`;

interface PaymentMethodScript {
  readonly script: ScriptTag;
  readonly paymentMethod: string;
}

/**
Script elements stay in the page when CSP blocks them, so blocked payment method scripts are seen too.
*/
function paymentMethodScripts(payload: ScanPayload): PaymentMethodScript[] {
  return payload.page.scripts
    .map((script) => ({ script, paymentMethod: readPaymentMethodScript(script.src) }))
    .filter((method): method is PaymentMethodScript => method.paymentMethod !== null);
}

/**
Adyen Web inserts payment method scripts itself, and it runs as a trusted
script, so under 'strict-dynamic' its trust extends to them.
*/
function paymentMethodAllowance(policy: EnforcedPolicy, script: ScriptTag): PageScriptAllowance {
  const allowance = policy.scriptAllowance(script);
  return allowance === 'needs-trusted-insertion' ? 'allowed' : allowance;
}

function warnScriptSource(
  isSdkBlocked: boolean,
  blockedMethods: readonly string[],
  { warn }: Pick<CheckContext, 'warn'>
): CheckOutcome {
  const methods = `the scripts Adyen Web loads for ${blockedMethods.join(', ')}, so those payment methods cannot load`;
  if (!isSdkBlocked) {
    return warn({
      title: 'CSP may block scripts Adyen Web loads for payment methods.',
      detail: `The policy blocks ${methods}. ${COMMON_DETAILS.PCI_COMPLIANCE_NOTICE}`,
      remediation:
        "Allow the listed script origins in script-src, or use 'strict-dynamic' with a nonced or hashed Adyen Web script, so the scripts Adyen Web inserts are trusted.",
      docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
    });
  }
  return warn({
    title: 'CSP may block an observed Adyen checkout script.',
    detail:
      blockedMethods.length === 0
        ? SDK_BLOCKED_DETAIL
        : `${SDK_BLOCKED_DETAIL} The policy also blocks ${methods}.`,
    remediation:
      "Update your Content-Security-Policy to include the Adyen CDN script domains, or allow the Adyen script tag by your policy's nonce or by listing the hash in its integrity attribute.",
    docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
  });
}

function passScriptSource(
  allowances: ReadonlySet<PageScriptAllowance>,
  { pass }: Pick<CheckContext, 'pass'>
): CheckOutcome {
  return allowances.has('unverified-nonce')
    ? pass(
        'CSP allows the observed Adyen checkout scripts by nonce, assuming their nonce matches.',
        "The response headers come from a separate request for the page, and nonces change with every response, so the script's nonce could not be compared with the policy the page loaded with. The script carries a nonce and every policy that does not otherwise allow it lists nonce sources, so it is taken as allowed."
      )
    : pass('CSP allows the observed Adyen checkout scripts.');
}

export const securityCspScriptSource = defineCheck({
  id: 'security-csp-script-src',
  category: 'security',
  description: [
    "Warns when any enforced policy appears to block an observed Adyen SDK script or a recognised payment-method script loaded by Adyen Web. A listed nonce or integrity hash can allow a script without a host match. Under `'strict-dynamic'`, an SDK script whose trust cannot be established from its attributes needs manual verification. The scan distinguishes an exact nonce match from one assumed on a refetched response.",
  ],
  outcomes: { pass: true, notice: 'manual', warn: 'medium', skip: true },
  run: (payload, context) => {
    const { skip, notice } = context;
    const policy = readPagePolicy(payload);
    if (policy.status !== 'enforced') return skipUnenforced(policy, SKIPPED, context);

    const adyenScripts = payload.page.scripts.filter((script) =>
      isAdyenCheckoutResource(script.src)
    );
    const methodScripts = paymentMethodScripts(payload);
    if (adyenScripts.length === 0 && methodScripts.length === 0) {
      return skip(
        SKIPPED,
        'No Adyen-hosted checkout scripts or payment method scripts Adyen Web loads detected.'
      );
    }

    const allowances = new Set(adyenScripts.map((script) => policy.scriptAllowance(script)));
    const methodAllowances = methodScripts.map((method) => ({
      ...method,
      allowance: paymentMethodAllowance(policy, method.script),
    }));
    const blockedMethods = new Set(
      methodAllowances
        .filter(({ allowance }) => allowance === 'blocked')
        .map(({ script, paymentMethod }) => `${paymentMethod} (${new URL(script.src).origin})`)
    );
    if (allowances.has('blocked') || blockedMethods.size > 0) {
      return warnScriptSource(allowances.has('blocked'), [...blockedMethods], context);
    }
    for (const { allowance } of methodAllowances) allowances.add(allowance);
    return allowances.has('needs-trusted-insertion')
      ? notice({
          title:
            "CSP 'strict-dynamic' allows the Adyen script only if a trusted script inserted it.",
          detail:
            "Under 'strict-dynamic', host allowlists are ignored: a script without a listed nonce or integrity hash loads only when an already trusted script inserts it, and is blocked when it is in the page markup. The page does not show which applies.",
          remediation:
            "Confirm that a nonced or hashed loader inserts the Adyen script, or give its script tag your policy's nonce, or an integrity attribute whose hash the policy lists.",
          docsUrl: PCI_SCRIPT_SECURITY_DOCS_URL,
        })
      : passScriptSource(allowances, context);
  },
});
