/**
Mounted checkout — the second capture path into observed configuration:
checkout options read from the Preact tree Adyen Web mounts, the
`component` source beside the capture record's `captured` options. Runs in
the page world inside the page extractor.

Initialised core options are effective configuration, not only the merchant's:
Adyen Web writes the locale it resolved (en-US when none matched) back into
them, so the locale is not read, while a Sessions countryCode the SDK filled in
is kept, because Adyen Web requires one and uses it as configured. Component
options are read from the elements the core keeps, whose props merge global
options and component defaults under the merchant's own; only values that
differ from both by identity count as the merchant's.
*/

import { findCheckoutElements, type ShadowRootLookup } from '../shared/checkout-signals.js';
import {
  applyCapturedOptions,
  CALLBACK_KEYS,
  DEPRECATED_CALLBACK_KEYS,
  mergeCheckoutConfigs,
  readCheckoutOptions,
} from '../shared/checkout-config-schema.js';
import type { CheckoutConfig } from '../shared/types.js';

interface ElementWithVnode extends Element {
  __k?: unknown;
}

interface MountedCore {
  options?: unknown;
  /**
  The UIElements created from this core, except Drop-in's payment method elements.
  */
  components?: unknown;
}

interface VnodeProperties {
  core?: MountedCore;
  /**
  The screen reader panel every UIElement renders with; it belongs to the same core.
  */
  srPanel?: { core?: MountedCore };
  _parentInstance?: {
    options?: unknown;
  };
  /**
  Drop-in passes its own props, including per-method configuration, beside the core.
  */
  paymentMethodsConfiguration?: unknown;
}

interface PreactVNode {
  __c?: { props?: VnodeProperties };
  __k?: unknown;
}

type CoreReader = (properties: VnodeProperties) => MountedCore | undefined;

function readCoreProperty(properties: VnodeProperties): MountedCore | undefined {
  return properties.core;
}

/**
Standalone Google Pay, Apple Pay, Click to Pay, and Cash App Pay pass no core to what they
render, so their core is read from the screen reader panel.
*/
function readPanelCore(properties: VnodeProperties): MountedCore | undefined {
  return properties.srPanel?.core;
}

/**
A mounted checkout: AdyenCheckout options and the per-method configuration beside them.
*/
interface MountedOptions {
  readonly legacyCheckoutApi: boolean;
  readonly options: unknown;
  readonly paymentMethodsConfiguration: unknown;
  readonly components: unknown;
}

/**
What the mounted trees show: their merged configuration, earlier mounts
winning per field, and how many checkout instances exposed options.
*/
interface MountedCheckout {
  readonly legacyCheckoutApi?: true;
  readonly config: CheckoutConfig | null;
  readonly mountCount: number;
}

const MAX_TREE_DEPTH = 15;

/**
Recursively walks a Preact VNode tree to find the props that carry the
core's options. Returns the mounted options if found, or null.
*/
function findMountedOptions(
  root: unknown,
  rootDepth: number,
  readCore: CoreReader
): MountedOptions | null {
  let node = root;
  let depth = rootDepth;
  while (typeof node === 'object' && node !== null && depth <= MAX_TREE_DEPTH) {
    const vnode = node as PreactVNode;
    const properties = vnode.__c?.props ?? {};
    const core = readCore(properties);
    const options = core?.options ?? properties._parentInstance?.options;
    if (options !== undefined && options !== null) {
      return {
        options,
        paymentMethodsConfiguration: properties.paymentMethodsConfiguration,
        components: core?.components,
        legacyCheckoutApi: properties._parentInstance !== undefined,
      };
    }

    const children = vnode.__k;
    if (Array.isArray(children)) {
      for (const child of children) {
        const result = findMountedOptions(child, depth + 1, readCore);
        if (result !== null) return result;
      }
      return null;
    }
    node = children;
    depth += 1;
  }
  return null;
}

type PlainRecord = Record<string, unknown>;

function isPlainRecord(value: unknown): value is PlainRecord {
  return typeof value === 'object' && value !== null;
}

/**
Component options a merchant can set whose merged value still shows who set
it. Other props, such as booleans and state-data settings, are rewritten by
defaults, sessions, and formatProps, so they are not read.
*/
const MERCHANT_COMPONENT_KEYS = [
  ...CALLBACK_KEYS,
  ...DEPRECATED_CALLBACK_KEYS,
  'installmentOptions',
  'domainName',
  'onValidateMerchant',
] as const;

/**
Action elements (redirects, 3D Secure, vouchers) receive SDK-made handlers, not merchant options.
*/
function isActionElement(element: PlainRecord, properties: PlainRecord): boolean {
  const type = element['type'];
  return (
    properties['originalAction'] !== undefined ||
    (typeof type === 'string' && type.startsWith('threeDS2'))
  );
}

function readMerchantComponentOptions(element: unknown, global: PlainRecord): PlainRecord | null {
  if (!isPlainRecord(element) || !isPlainRecord(element['props'])) return null;
  const properties = element['props'];
  if (isActionElement(element, properties)) return null;
  const { constructor } = element as { constructor?: { defaultProps?: unknown } };
  const defaults = isPlainRecord(constructor?.defaultProps) ? constructor.defaultProps : {};
  const session = isPlainRecord(properties['session']) ? properties['session'] : {};
  const sessionConfig = isPlainRecord(session['configuration']) ? session['configuration'] : {};
  const entries = MERCHANT_COMPONENT_KEYS.flatMap((key) => {
    const value = properties[key];
    const inherited = [undefined, global[key], defaults[key], sessionConfig[key]];
    const isInherited = inherited.includes(value);
    return isInherited ? [] : [[key, value] as const];
  });
  return Object.fromEntries(entries);
}

function readComponentConfigs(global: PlainRecord, components: unknown): CheckoutConfig[] {
  if (!Array.isArray(components)) return [];
  return components.flatMap((element: unknown) => {
    const config = readCheckoutOptions(readMerchantComponentOptions(element, global), 'component');
    return config === null ? [] : [config];
  });
}

function readMountedConfig(mounted: MountedOptions): CheckoutConfig | null {
  const resolved = readCheckoutOptions(mounted.options, 'checkout');
  if (resolved === null) return null;
  const config = Object.fromEntries(
    Object.entries(resolved).filter(([key]) => key !== 'locale')
  ) as CheckoutConfig;
  const { paymentMethodsConfiguration } = mounted;
  let merged: CheckoutConfig = {
    ...config,
    ...readCheckoutOptions({ paymentMethodsConfiguration }, 'component'),
  };
  for (const component of readComponentConfigs(
    mounted.options as PlainRecord,
    mounted.components
  )) {
    merged = applyCapturedOptions(merged, component);
  }
  return merged;
}

/**
Finds the nearest ancestor element (including the element itself) with `__k`.
Walks up to `maxLevels` parent levels.
*/
function findVnodeAncestor(element: Element, maxLevels: number): ElementWithVnode | null {
  let current: Element | null = element;
  for (let index = 0; index <= maxLevels; index++) {
    if (current === null) return null;
    const vnodeElement = current as ElementWithVnode;
    if (vnodeElement.__k !== undefined) return vnodeElement;
    current = current.parentElement;
  }
  return null;
}

/**
Finds ALL Preact vnode root mount points on the page, including inside
Shadow DOMs. A root is a DOM element with `__k` whose parent does NOT
have `__k`.
*/
function findAllVnodeRoots(body: Element, shadowRootOf: ShadowRootLookup): ElementWithVnode[] {
  const roots: ElementWithVnode[] = [];
  let scanned = 0;

  function isVnodeRoot(element: Element): boolean {
    const vnodeElement = element as ElementWithVnode;
    if (vnodeElement.__k === undefined) return false;
    const parent = element.parentElement;
    if (parent === null) return true;
    const parentVnodeElement = parent as ElementWithVnode;
    return parentVnodeElement.__k === undefined;
  }

  function walkNode(element: Element): void {
    if (scanned > 10_000 || roots.length >= 20) return;
    scanned++;

    if (isVnodeRoot(element)) {
      roots.push(element);
    }

    const shadowRoot = shadowRootOf(element);
    if (shadowRoot !== null) {
      for (const child of shadowRoot.children) {
        walkNode(child);
      }
    }

    for (const child of element.children) {
      walkNode(child);
    }
  }

  walkNode(body);
  return roots;
}

function collectMountPoints(
  document: Document,
  shadowRootOf: ShadowRootLookup
): Set<ElementWithVnode> {
  const adyenElements = findCheckoutElements(document, shadowRootOf);
  const mountPoints = new Set<ElementWithVnode>();

  for (const element of adyenElements) {
    const parentElement = element.parentElement ?? element;
    const ancestor = findVnodeAncestor(parentElement, 10);
    if (ancestor !== null) {
      mountPoints.add(ancestor);
    }
  }

  // Only scan for additional vnode roots when Adyen elements are present on
  // the page. This avoids counting unrelated Preact apps as Adyen mounts.
  if (adyenElements.length > 0) {
    const allRoots = findAllVnodeRoots(document.body, shadowRootOf);
    for (const root of allRoots) {
      mountPoints.add(root);
    }
  }

  return mountPoints;
}

/**
Reads the checkout configuration Adyen Web's mounted Preact trees expose.
Components created from one AdyenCheckout share its options object, so
distinct options objects count checkout instances, not mounted components,
and unrelated Preact trees are not counted.
*/
export function readMountedCheckout(
  document: Document,
  shadowRootOf: ShadowRootLookup
): MountedCheckout {
  const configs: CheckoutConfig[] = [];
  const instances = new Set<unknown>();
  let hasLegacyMount = false;

  for (const mount of collectMountPoints(document, shadowRootOf)) {
    const mounted =
      findMountedOptions(mount.__k, 0, readCoreProperty) ??
      findMountedOptions(mount.__k, 0, readPanelCore);
    if (mounted?.legacyCheckoutApi === true) hasLegacyMount = true;
    const config = mounted === null ? null : readMountedConfig(mounted);
    if (mounted === null || config === null) {
      continue;
    }

    instances.add(mounted.options);
    configs.push(config);
  }

  return {
    config: mergeCheckoutConfigs(configs),
    mountCount: instances.size,
    ...(hasLegacyMount && { legacyCheckoutApi: true }),
  };
}
