import { calculateHealthScore } from '../../src/shared/health';
import {
  test,
  expect,
  openDevtoolsPanelFor,
  openFixture,
  requireCheck,
  scanFixture,
} from './fixtures';

const PAY_JS = 'https://pay.google.com/gp/p/js/pay.js';
const CHILD = 'https://payments.example.com/checkout';
const ASSOCIATION = '/.well-known/apple-developer-merchantid-domain-association';
const REFERENCE = `https://eu.adyen.link${ASSOCIATION}`;

function checkout(methods: string[], isCspBlocking = false, wallets: string[] = []): string {
  return `<!doctype html>
    ${isCspBlocking ? '<meta http-equiv="Content-Security-Policy" content="script-src \'nonce-fixture\'">' : ''}
    <div class="adyen-checkout__dropin"></div>
    <script nonce="fixture">
      globalThis.AdyenWebMetadata = {version: '6.31.0', bundleType: 'umd', variants: ['dropin']};
      globalThis.AdyenCheckout = () => ({});
      globalThis.AdyenWeb = {ApplePay: class {}, GooglePay: class {}, createComponent: () => ({})};
      const checkout = globalThis.AdyenCheckout({
        environment: 'test',
        paymentMethodsResponse: {paymentMethods: ${JSON.stringify(methods.map((type) => ({ type })))}},
      });
      for (const wallet of ${JSON.stringify(wallets)}) {
        if (wallet === 'paywithgoogle') globalThis.AdyenWeb.createComponent(wallet, checkout);
        else new globalThis.AdyenWeb[wallet](checkout);
      }
    </script>
    <script src="${PAY_JS}"></script>`;
}

test('unused wallets in the API response: even a blocked Google script adds no issue or score change', async ({
  context,
  extensionId,
}) => {
  await context.route('**/wallets-no-wallets.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: checkout(['scheme', 'applepay', 'googlepay'], true).replace('__dropin', '__card-input'),
    })
  );
  const result = await scanFixture(context, extensionId, 'wallets-no-wallets.html');
  const walletChecks = result.checks.filter(({ id }) => id.startsWith('wallet-'));
  expect(walletChecks.map(({ severity }) => severity)).toEqual(
    Array.from({ length: 8 }, () => 'skip')
  );
  expect(result.health).toEqual(
    calculateHealthScore(result.checks.filter(({ id }) => !id.startsWith('wallet-')))
  );
});

test('both wallets used in an embedded checkout: Chrome reports effective permission and an enforced CSP block', async ({
  context,
  extensionId,
}) => {
  await context.route(CHILD, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: checkout(['googlepay', 'applepay'], true, ['ApplePay', 'GooglePay']),
    })
  );
  await context.route('**/wallets-embedded.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: `<iframe src="${CHILD}"></iframe>` })
  );
  const result = await scanFixture(context, extensionId, 'wallets-embedded.html');
  expect(requireCheck(result, 'wallet-apple-pay-context')).toMatchObject({
    severity: 'notice',
    title: 'Verify payment permission for Apple Pay.',
  });
  expect(requireCheck(result, 'wallet-google-pay-context')).toMatchObject({
    severity: 'fail',
    detail:
      'The checkout iframe on payments.example.com does not have payment permission in Chrome.',
  });
  expect(requireCheck(result, 'wallet-google-pay-script')).toMatchObject({
    severity: 'fail',
    title: 'Google Pay script is blocked by CSP.',
  });
});

test('an authorized iframe can load Google Pay without requiring Apple Pay', async ({
  context,
  extensionId,
}) => {
  await context.route(PAY_JS, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'globalThis.fakeGooglePay = true;' })
  );
  await context.route(CHILD, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: checkout(['paywithgoogle'], false, ['paywithgoogle']),
    })
  );
  await context.route('**/wallets-allowed.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${CHILD}" allow="payment"></iframe>`,
    })
  );
  const result = await scanFixture(context, extensionId, 'wallets-allowed.html');
  expect(requireCheck(result, 'wallet-apple-pay-context').severity).toBe('skip');
  expect(requireCheck(result, 'wallet-google-pay-context').severity).toBe('pass');
  expect(requireCheck(result, 'wallet-google-pay-script').severity).toBe('pass');
});

test('a scan reports an uncaught Adyen Web error, a blocked wallet frame, and a wallet that is not shown', async ({
  context,
  extensionId,
}) => {
  await context.route('**/wallets-errors.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
        <meta http-equiv="Content-Security-Policy" content="frame-src 'none'">
        <div class="adyen-checkout__dropin"></div>
        <div class="adyen-checkout__paywithgoogle"><button></button></div>
        <script>
          globalThis.AdyenWebMetadata = {version: '6.31.0', bundleType: 'umd', variants: ['dropin']};
          globalThis.AdyenCheckout = () => ({});
          globalThis.AdyenWeb = {ApplePay: class {}, GooglePay: class {}};
          const checkout = globalThis.AdyenCheckout({environment: 'test'});
          new globalThis.AdyenWeb.ApplePay(checkout);
          new globalThis.AdyenWeb.GooglePay(checkout);
          const frame = document.createElement('iframe');
          frame.src = 'https://pay.google.com/gp/p/ui/payframe';
          document.body.append(frame);
          const error = new Error('Apple Pay - Missing configuration.merchantId');
          error.name = 'IMPLEMENTATION_ERROR';
          throw error;
        </script>`,
    })
  );
  const result = await scanFixture(context, extensionId, 'wallets-errors.html');
  expect(requireCheck(result, 'sdk-errors')).toMatchObject({
    severity: 'warn',
    observed: 'IMPLEMENTATION_ERROR: Apple Pay - Missing configuration.merchantId',
  });
  expect(requireCheck(result, 'wallet-csp-blocked')).toMatchObject({
    severity: 'fail',
    observed: 'Google Pay: frame-src',
  });
  expect(requireCheck(result, 'wallet-button-shown')).toMatchObject({
    severity: 'info',
    title: 'Apple Pay was created but is not shown in the page.',
  });
});

test('a live scan checks the Apple Pay association file on the hostname of the frame that runs Apple Pay', async ({
  context,
  extensionId,
}) => {
  const requests: string[] = [];
  await context.route(`https://*.example.com${ASSOCIATION}`, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/plain', body: 'association\n' });
  });
  await context.route(REFERENCE, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/plain', body: 'association\n' });
  });
  await context.route(CHILD, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: checkout(['applepay'], false, ['ApplePay']).replace(
        "environment: 'test'",
        "environment: 'live'"
      ),
    })
  );
  await context.route('**/wallets-live.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${CHILD}" allow="payment"></iframe>`,
    })
  );

  const result = await scanFixture(context, extensionId, 'wallets-live.html');
  expect(requireCheck(result, 'wallet-apple-pay-domain')).toMatchObject({
    severity: 'pass',
    title: 'Apple Pay domain association file is served on payments.example.com.',
  });
  expect(requests).toEqual([`https://payments.example.com${ASSOCIATION}`, REFERENCE]);
});

test('Wallets tab suggests the hostname of the frame where a scan observes Apple Pay, without a request', async ({
  context,
  extensionId,
}) => {
  const requests: string[] = [];
  await context.route(`https://*.example.com${ASSOCIATION}`, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await context.route(CHILD, (route) =>
    route.fulfill({ contentType: 'text/html', body: checkout(['applepay'], false, ['ApplePay']) })
  );
  await context.route('**/wallets-suggested.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${CHILD}" allow="payment"></iframe>`,
    })
  );

  const page = await openFixture(context, 'wallets-suggested.html');
  const panel = await openDevtoolsPanelFor(context, extensionId, page);
  await panel.getByRole('tab', { name: 'Wallets' }).click();
  const hostname = panel.getByRole('textbox', { name: 'Registered hostname' });
  await expect(hostname).toHaveValue('');
  await panel.getByRole('button', { name: 'Run scan' }).click();
  await expect(hostname).toHaveValue('payments.example.com');
  await expect(panel.getByRole('tabpanel')).toContainText(
    'a best guess from the last scan, taken from the checkout iframe that runs Apple Pay'
  );
  expect(requests).toEqual([]);
});

test('Wallets tab probes only on submit and does not follow an Apple Pay file redirect', async ({
  context,
  extensionId,
}) => {
  const requests: string[] = [];
  await context.route(`https://*.example.com${ASSOCIATION}`, async (route) => {
    const request = route.request();
    requests.push(request.url());
    if (new URL(request.url()).hostname === 'redirect.example.com') {
      await route.fulfill({
        status: 302,
        headers: { location: `https://checkout.example.com${ASSOCIATION}` },
      });
      return;
    }
    await route.fulfill({ contentType: 'text/plain', body: 'association\n' });
  });
  await context.route(REFERENCE, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/plain', body: 'association\n' });
  });

  const page = await openFixture(context, 'no-adyen.html');
  const panel = await openDevtoolsPanelFor(context, extensionId, page);
  await panel.getByRole('tab', { name: 'Wallets' }).click();
  const hostname = panel.getByRole('textbox', { name: 'Registered hostname' });
  await hostname.fill('localhost');
  await panel.getByRole('combobox', { name: 'Apple Pay certificate' }).selectOption('adyen');
  const button = panel.getByRole('button', { name: 'Check Apple Pay domain' });
  await button.click();
  await expect(panel.getByRole('tabpanel').getByRole('status')).toContainText(
    'Enter a public hostname'
  );
  expect(requests).toEqual([]);

  await hostname.fill('redirect.example.com');
  await button.click();
  await expect(panel.getByRole('tabpanel').getByRole('status')).toContainText(
    'The file URL redirected'
  );
  expect(requests).toEqual([`https://redirect.example.com${ASSOCIATION}`]);

  await hostname.fill('checkout.example.com');
  await button.click();
  await expect(panel.getByRole('tabpanel').getByRole('status')).toContainText(
    'its bytes match the Adyen reference'
  );
  expect(requests).toEqual([
    `https://redirect.example.com${ASSOCIATION}`,
    `https://checkout.example.com${ASSOCIATION}`,
    REFERENCE,
  ]);
  await expect(panel.getByRole('button', { name: 'Export JSON' })).toBeDisabled();
});
