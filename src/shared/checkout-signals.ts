/**
Checkout signals — the one definition of checkout activity. It owns the DOM
selectors of mounted checkout, which iframes and documents are Adyen's, how
strongly a frame's extraction shows checkout, and whether the Checkout page
shows checkout activity. The passive detector and the page extractor read
the DOM through it, the frame merge ranks and classifies frames with it, and
implementation attributes decide checkout activity with it.

Content scripts bundle this module inline, so it may depend only on types,
the Adyen endpoint reading, configuration evidence, and SDK presence.
*/

import {
  isCheckoutApiRequest,
  isSecuredFieldsResource,
  readAdyenEndpoint,
} from './adyen-endpoint.js';
import { checkoutConfigSources, hasCompleteCheckoutConfig } from './scan-evidence.js';
import { hasAdyenScriptHint } from './sdk-presence.js';
import type { CheckoutAnalytics, PageExtractResult, ScanPayload } from './types.js';

const NEW_CARD_FORM = '.adyen-checkout__card__form:not(.adyen-checkout__card__form--oneClick)';

const SELECTORS = {
  dropin: '.adyen-checkout__dropin',
  card: '.adyen-checkout__card-input',
  // Stored-card forms use the same wrapper, so only new-card forms count.
  newCardForm: NEW_CARD_FORM,
  nonBancontactForm: `${NEW_CARD_FORM}:not(.adyen-checkout__payment-method--bcmc *)`,
  cardHolderName: '.adyen-checkout__card__holderName',
  anyElement: '[class*="adyen-checkout"]',
  // A wallet's own button, or its entry in Drop-in's list, where its button renders once selected.
  applePay:
    'apple-pay-button, .adyen-checkout__applepay__button, .adyen-checkout__payment-method--applepay',
  googlePay:
    '.adyen-checkout__paywithgoogle > *, .adyen-checkout__payment-method--googlepay, .adyen-checkout__payment-method--paywithgoogle',
} as const;

/**
What a document's DOM shows of mounted checkout.
*/
export interface CheckoutDom {
  readonly dropin: boolean;
  readonly card: boolean;
  readonly newCardForm: boolean;
  readonly bancontactOnlyForm: boolean;
  readonly cardHolderName: boolean;
  /**
  Any element with an adyen-checkout class, such as a mounted Component.
  */
  readonly anyElement: boolean;
  readonly adyenIframe: boolean;
  /**
  The Apple Pay button, or Apple Pay's entry in Drop-in's list.
  */
  readonly applePay: boolean;
  /**
  The Google Pay button, or Google Pay's entry in Drop-in's list.
  */
  readonly googlePay: boolean;
}

/**
The parts of an iframe that identify it.
*/
interface IframeIdentity {
  readonly name?: string | undefined;
  readonly src?: string | undefined;
}

/**
The parts of a frame's extraction that show checkout.
*/
type FrameSignals = Pick<
  PageExtractResult,
  | 'observedConfig'
  | 'componentMountCount'
  | 'hasDropinDOM'
  | 'hasCardDOM'
  | 'adyenMetadata'
  | 'scripts'
  | 'iframes'
>;

/**
Returns true for an iframe Adyen Web renders: named adyen-*, or served from an Adyen host.
*/
function isAdyenIframe({ name, src }: IframeIdentity): boolean {
  return (
    name?.startsWith('adyen-') === true || (src !== undefined && readAdyenEndpoint(src) !== null)
  );
}

/**
Reads an element's shadow root; the default sees open roots only.
*/
export type ShadowRootLookup = (element: Element) => ShadowRoot | null;

function openShadowRoot(element: Element): ShadowRoot | null {
  return element.shadowRoot;
}

/**
At most this many elements are inspected for shadow roots, so very large pages stay cheap.
*/
const SHADOW_SCAN_LIMIT = 20_000;

/**
Returns the open shadow roots under a root, nested ones included, for
checkout that web components or design systems mount inside Shadow DOM.
*/
function collectShadowRoots(
  root: ParentNode,
  shadowRootOf: ShadowRootLookup = openShadowRoot
): ShadowRoot[] {
  const shadowRoots: ShadowRoot[] = [];
  const pending: ParentNode[] = [root];
  let scanned = 0;
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    for (const element of current.querySelectorAll('*')) {
      scanned += 1;
      if (scanned > SHADOW_SCAN_LIMIT) return shadowRoots;
      const shadowRoot = shadowRootOf(element);
      if (shadowRoot === null) {
        continue;
      }

      shadowRoots.push(shadowRoot);
      pending.push(shadowRoot);
    }
  }
  return shadowRoots;
}

/**
Returns every adyen-checkout element under a root and its shadow roots.
*/
export function findCheckoutElements(root: ParentNode, shadowRootOf: ShadowRootLookup): Element[] {
  return [root, ...collectShadowRoots(root, shadowRootOf)].flatMap((parent) => [
    ...parent.querySelectorAll(SELECTORS.anyElement),
  ]);
}

function readDom(roots: readonly ParentNode[]): CheckoutDom {
  const hasElement = (selector: string): boolean =>
    roots.some((root) => root.querySelector(selector) !== null);
  const hasNewCardForm = hasElement(SELECTORS.newCardForm);
  return {
    dropin: hasElement(SELECTORS.dropin),
    card: hasElement(SELECTORS.card),
    newCardForm: hasNewCardForm,
    bancontactOnlyForm: hasNewCardForm && !hasElement(SELECTORS.nonBancontactForm),
    cardHolderName: hasElement(SELECTORS.cardHolderName),
    anyElement: hasElement(SELECTORS.anyElement),
    applePay: hasElement(SELECTORS.applePay),
    googlePay: hasElement(SELECTORS.googlePay),
    adyenIframe: roots.some((root) =>
      [...root.querySelectorAll('iframe')].some((frame) =>
        isAdyenIframe({ name: frame.name, src: frame.src })
      )
    ),
  };
}

/**
Reads what a document's DOM shows of mounted checkout. Open shadow roots are
searched only when the light DOM shows no checkout, which keeps the common
case to a few selector queries.
*/
export function readCheckoutDom(
  root: ParentNode,
  shadowRootOf: ShadowRootLookup = openShadowRoot
): CheckoutDom {
  const light = readDom([root]);
  return hasMountedCheckout(light)
    ? light
    : readDom([root, ...collectShadowRoots(root, shadowRootOf)]);
}

/**
Returns true when a document shows mounted checkout: an adyen-checkout
element or an Adyen iframe. SDK script tags alone do not count.
*/
export function hasMountedCheckout(dom: CheckoutDom): boolean {
  return dom.anyElement || dom.adyenIframe;
}

/**
Returns true for a document not served from an Adyen host, so hosted card fields do not count as merchant checkout.
*/
export function isMerchantDocument(url: string): boolean {
  return readAdyenEndpoint(url) === null;
}

function hasMountedTree(
  frame: Pick<FrameSignals, 'hasDropinDOM' | 'hasCardDOM' | 'componentMountCount'>
): boolean {
  return (
    frame.hasDropinDOM === true || frame.hasCardDOM === true || (frame.componentMountCount ?? 0) > 0
  );
}

/**
How strongly a frame's extraction shows checkout: captured options, then a
mounted tree's options, a Drop-in, SDK metadata, an Adyen script, and an
Adyen iframe, in falling weight.
*/
export function checkoutStrength(frame: FrameSignals): number {
  const configSources = checkoutConfigSources(frame);
  let strength = 0;
  if (configSources.has('captured')) strength += 100;
  if (configSources.has('component')) strength += 90;
  if (frame.hasDropinDOM === true) strength += 60;
  if (frame.adyenMetadata !== null) strength += 40;
  if (hasAdyenScriptHint(frame)) strength += 20;
  if (frame.iframes.some(isAdyenIframe)) strength += 10;
  return strength;
}

/**
Returns true when a frame renders checkout itself: complete AdyenCheckout options, or a mounted Drop-in, Card, or Adyen tree.
*/
export function isRenderingCheckout(frame: FrameSignals): boolean {
  return hasCompleteCheckoutConfig(frame) || hasMountedTree(frame);
}

/**
Component types of card payment forms, as checkout analytics name them.
*/
const CARD_COMPONENT_TYPES: ReadonlySet<string> = new Set([
  'card',
  'scheme',
  'storedCard',
  'bcmc',
  'customcard',
]);

function cardComponentTypes(analytics: CheckoutAnalytics | null): string[] {
  if (analytics === null) return [];
  return [
    ...analytics.rendered.map((component) => component.type),
    ...analytics.paymentMethods,
  ].filter((type) => CARD_COMPONENT_TYPES.has(type));
}

/**
Returns true when Bancontact is the only card component type checkout analytics named.
*/
export function hasOnlyBancontactCard(payload: ScanPayload): boolean {
  const types = cardComponentTypes(payload.analytics);
  return types.length > 0 && types.every((type) => type === 'bcmc');
}

/**
Returns true when the Checkout page shows a card form: Card DOM, secured fields iframes (Custom
Card included), or a card component in checkout analytics.
*/
export function hasCardCheckout(payload: ScanPayload): boolean {
  const { page, analytics } = payload;
  return (
    page.hasCardDOM === true ||
    page.hasNewCardFormDOM === true ||
    page.iframes.some((frame) => frame.src !== undefined && isSecuredFieldsResource(frame.src)) ||
    cardComponentTypes(analytics).length > 0
  );
}

/**
Returns true when the Checkout page shows checkout activity: configuration,
a mounted Drop-in, Card, or Adyen tree, an Adyen iframe, checkout analytics,
or Checkout API traffic. SDK presence alone is not activity.
*/
export function hasCheckoutActivity(payload: ScanPayload): boolean {
  const { page } = payload;
  return (
    checkoutConfigSources(page).size > 0 ||
    hasMountedTree(page) ||
    page.iframes.some(isAdyenIframe) ||
    payload.analytics !== null ||
    payload.capturedRequests.some((request) => isCheckoutApiRequest(request.url))
  );
}
