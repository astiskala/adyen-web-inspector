import { beforeEach, describe, expect, it } from 'vitest';
import { readMountedCheckout } from '../../../src/content/mounted-checkout';

interface VnodeElement extends Element {
  __k?: unknown;
}

function openShadowRoot(element: Element): ShadowRoot | null {
  return element.shadowRoot;
}

function readPage(): ReturnType<typeof readMountedCheckout> {
  return readMountedCheckout(document, openShadowRoot);
}

/**
Wraps a vnode in `depth` parent vnodes.
*/
function nestVnode(depth: number, vnode: unknown): unknown {
  let tree = vnode;
  for (let level = 0; level < depth; level += 1) tree = { __k: tree };
  return tree;
}

function coreOptions(options: unknown): unknown {
  return { __c: { props: { core: { options } } } };
}

/**
Mounts markup whose outer element carries a Preact vnode tree, like a mounted Adyen Web root.
*/
function mountTree(markup: string, tree: unknown, parent: ParentNode = document.body): Element {
  const mount = document.createElement('div');
  mount.innerHTML = markup;
  (mount as VnodeElement).__k = tree;
  parent.append(mount);
  return mount;
}

beforeEach(() => {
  document.body.replaceChildren();
});

function cardSubmit(): void {
  // only identity matters
}
function globalSubmit(): void {
  // only identity matters
}
function cardCompleted(): void {
  // only identity matters
}
function defaultError(): void {
  // only identity matters
}
function sdkDetails(): void {
  // only identity matters
}

class CardElement {
  static readonly defaultProps = { onError: defaultError };
  readonly props: Record<string, unknown>;
  constructor(properties: Record<string, unknown>) {
    this.props = properties;
  }
}

describe('readMountedCheckout', () => {
  it('does not read the locale Adyen Web resolved into the core options', () => {
    mountTree(
      '<div class="adyen-checkout__dropin"></div>',
      coreOptions({ locale: 'en-US', countryCode: 'NL' })
    );
    expect(readPage().config).toEqual({ countryCode: 'NL' });
  });

  it("reads the merchant's own component options from the elements the core keeps", () => {
    const sessionInstallments = { card: { values: [1, 2] } };
    const options = { countryCode: 'NL', onSubmit: globalSubmit };
    const inherited = { onSubmit: globalSubmit, onError: defaultError, showPayButton: true };
    const components = [
      new CardElement({
        ...inherited,
        onSubmit: cardSubmit,
        onPaymentCompleted: cardCompleted,
        installmentOptions: { visa: { values: [1, 3] } },
      }),
      new CardElement({
        ...inherited,
        session: { configuration: { installmentOptions: sessionInstallments } },
        installmentOptions: sessionInstallments,
      }),
      {
        type: 'applepay',
        props: { domainName: 'shop.example.com', onValidateMerchant: sdkDetails },
      },
      { props: { originalAction: { type: 'redirect' }, onAdditionalDetails: sdkDetails } },
      { type: 'threeDS2Challenge', props: { onAdditionalDetails: sdkDetails } },
      { props: { session: { configuration: null }, onPaymentFailed: 'not a function' } },
      { type: 'ideal' },
      42,
    ];
    mountTree('<div class="adyen-checkout__card-input"></div>', {
      __c: { props: { core: { options, components } } },
    });

    expect(readPage().config).toEqual({
      countryCode: 'NL',
      onSubmit: 'checkout',
      onSubmitSources: [globalSubmit.toString(), cardSubmit.toString()],
      onPaymentCompleted: 'component',
      stateDataOptions: { installments: true },
      applePayDomainName: 'shop.example.com',
      applePayValidatesMerchant: true,
    });
  });

  it('recognises v5 mounts through _parentInstance instead of core', () => {
    mountTree('<div class="adyen-checkout__dropin"></div>', {
      __c: { props: { _parentInstance: { options: { countryCode: 'NL' } } } },
    });
    expect(readPage()).toEqual({
      config: { countryCode: 'NL' },
      mountCount: 1,
      legacyCheckoutApi: true,
    });
  });

  it('keeps the v5 mount signal even when its options cannot be read', () => {
    mountTree('<div class="adyen-checkout__dropin"></div>', {
      __c: { props: { _parentInstance: { options: 42 } } },
    });
    expect(readPage()).toEqual({ config: null, mountCount: 0, legacyCheckoutApi: true });
  });

  it('reads Adyen core options from a mounted Preact tree', () => {
    mountTree(
      '<div class="adyen-checkout__dropin"></div>',
      coreOptions({ clientKey: 'test_TREE', countryCode: 'NL', analytics: { enabled: false } })
    );

    expect(readPage()).toEqual({
      config: { clientKey: 'test_TREE', countryCode: 'NL', analyticsEnabled: false },
      mountCount: 1,
    });
  });

  it("reads Drop-in's per-method configuration from the props that carry the core", () => {
    mountTree('<div class="adyen-checkout__dropin"></div>', {
      __c: {
        props: {
          core: { options: { showPayButton: true } },
          paymentMethodsConfiguration: { paypal: { showPayButton: false } },
        },
      },
    });

    expect(readPage().config).toMatchObject({
      showPayButton: true,
      hiddenPayButtonMethods: ['paypal'],
    });
  });

  it('reads the core from the screen reader panel when no rendered component carries it', () => {
    // A standalone Google Pay button: its providers get the panel, and nothing gets the core.
    const options = { countryCode: 'NL', onSubmit: globalSubmit };
    mountTree('<div class="adyen-checkout__paywithgoogle"></div>', {
      __c: { props: { srPanel: { core: { options } } } },
      __k: { __c: { props: { buttonColor: 'black' } } },
    });

    expect(readPage()).toMatchObject({
      config: { countryCode: 'NL', onSubmit: 'checkout' },
      mountCount: 1,
    });
  });

  it('prefers the props that carry the core over the panel above them', () => {
    const core = { options: { countryCode: 'NL' } };
    mountTree('<div class="adyen-checkout__dropin"></div>', {
      __c: { props: { srPanel: { core } } },
      __k: {
        __c: {
          props: { core, paymentMethodsConfiguration: { paypal: { showPayButton: false } } },
        },
      },
    });

    expect(readPage().config).toEqual({ countryCode: 'NL', hiddenPayButtonMethods: ['paypal'] });
  });

  it('counts components created from one AdyenCheckout as one instance', () => {
    const shared = coreOptions({ countryCode: 'NL' });
    mountTree('<div class="adyen-checkout__card-input"></div>', shared);
    mountTree('<div class="adyen-checkout__ideal"></div>', shared);

    expect(readPage().mountCount).toBe(1);
  });

  it('finds mounts inside shadow roots and merges them, earlier mounts winning', () => {
    mountTree('<div class="adyen-checkout__card-input"></div>', coreOptions({ countryCode: 'NL' }));
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    mountTree(
      '<div class="adyen-checkout__dropin"></div>',
      coreOptions({ countryCode: 'FR', clientKey: 'test_FR' }),
      shadow
    );

    expect(readPage()).toEqual({
      config: { countryCode: 'NL', clientKey: 'test_FR' },
      mountCount: 2,
    });
  });

  it('reads through the shadow root lookup it is given, so closed roots can be reached', () => {
    const host = document.createElement('payment-widget');
    document.body.append(host);
    const closed = host.attachShadow({ mode: 'closed' });
    mountTree(
      '<div class="adyen-checkout__dropin"></div>',
      coreOptions({ countryCode: 'pl-PL' }),
      closed
    );

    expect(readPage().config).toBeNull();
    expect(
      readMountedCheckout(document, (element) => (element === host ? closed : null)).config
    ).toEqual({ countryCode: 'pl-PL' });
  });

  it.each([
    [
      'nested in a children array',
      { __k: [{ __k: null }, { __k: [coreOptions({ countryCode: 'a' })] }] },
    ],
    ['under a single child', { __k: coreOptions({ countryCode: 'a' }) }],
    [
      'after nodes without core options',
      {
        __k: [
          { other: true },
          { __c: { props: { notCore: true } } },
          coreOptions({ countryCode: 'a' }),
        ],
      },
    ],
  ])('walks the vnode tree to options %s', (_label, tree) => {
    mountTree('<div class="adyen-checkout__dropin"></div>', tree);

    expect(readPage().config).toEqual({ countryCode: 'a' });
  });

  it.each([
    ['without core options', { __k: [{ __c: { props: { something: 'else' } } }, { __k: null }] }],
    ['deeper than the walk limit', nestVnode(16, coreOptions({}))],
    ['whose core options are not an object', coreOptions(42)],
  ])('reports no configuration for a tree %s', (_label, tree) => {
    mountTree('<div class="adyen-checkout__dropin"></div>', tree);

    expect(readPage()).toEqual({ config: null, mountCount: 0 });
  });

  it('ignores Preact roots on pages without Adyen elements', () => {
    mountTree('<div class="app"></div>', coreOptions({ clientKey: 'test_OTHER' }));

    expect(readPage()).toEqual({ config: null, mountCount: 0 });
  });

  it('reads options from a root far above a deeply nested Adyen element', () => {
    const deep = `${'<div>'.repeat(12)}<div class="adyen-checkout__card-input"></div>${'</div>'.repeat(12)}`;
    mountTree(deep, coreOptions({ countryCode: 'NL' }));

    expect(readPage()).toEqual({ config: { countryCode: 'NL' }, mountCount: 1 });
  });

  it('stops scanning for vnode roots after twenty', () => {
    document.body.innerHTML = '<div class="adyen-checkout__button"></div>';
    for (let index = 0; index < 25; index += 1) {
      mountTree('<p></p>', coreOptions({ countryCode: 'a' }));
    }

    expect(readPage().mountCount).toBe(20);
  });

  it('reads an Adyen root mounted directly in a shadow root', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = document.createElement('div');
    root.className = 'adyen-checkout__dropin';
    (root as VnodeElement).__k = coreOptions({ countryCode: 'NL' });
    host.attachShadow({ mode: 'open' }).append(root);

    expect(readPage().config).toEqual({ countryCode: 'NL' });
  });
});
