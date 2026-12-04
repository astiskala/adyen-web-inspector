/**
Config field schema — the single mapping from raw Adyen Web options to
Checkout configuration fields, shared by every capture path.

Content scripts bundle this module inline, so it must not depend on
anything but types.
*/

import type { CallbackSource, CheckoutConfig, StateDataOptions } from './types.js';

/**
Callback registrations evaluated by the callback checks.
*/
export const CALLBACK_KEYS = [
  'onSubmit',
  'onAdditionalDetails',
  'onPaymentCompleted',
  'onPaymentFailed',
  'onError',
  'beforeSubmit',
] as const satisfies readonly (keyof CheckoutConfig)[];

/**
Callbacks removed or renamed in Adyen Web v6.
*/
export const DEPRECATED_CALLBACK_KEYS = [
  'onValid',
  'onOrderCreated',
  'onShippingChange',
  'onShopperDetails',
] as const satisfies readonly (keyof CheckoutConfig)[];

const ALL_CALLBACK_KEYS = [...CALLBACK_KEYS, ...DEPRECATED_CALLBACK_KEYS] as const;
type CallbackKey = (typeof ALL_CALLBACK_KEYS)[number];

/**
String options copied verbatim from checkout options.
*/
export const STRING_OPTION_KEYS = [
  'clientKey',
  'environment',
  'locale',
  'countryCode',
] as const satisfies readonly (keyof CheckoutConfig)[];

const BOOLEAN_OPTION_KEYS = [
  'redirectFromTopWhenInIframe',
  'setStatusAutomatically',
  'showBrandsUnderCardNumber',
  'showFormInstruction',
] as const satisfies readonly (keyof CheckoutConfig)[];

const SOURCE_CALLBACK_KEYS = {
  onSubmit: 'onSubmitSources',
  beforeSubmit: 'beforeSubmitSources',
} as const satisfies Partial<Record<keyof CheckoutConfig, keyof CheckoutConfig>>;

/**
Maximum captured callback source length; a source this long may be truncated.
*/
export const CALLBACK_SOURCE_LIMIT = 1200;

type PlainRecord = Record<string, unknown>;
type MutableConfig = { -readonly [K in keyof CheckoutConfig]: CheckoutConfig[K] };

function isPlainRecord(value: unknown): value is PlainRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/**
Reads an explicit `enabled` flag. SDK defaults are not assumed, because
parsed page JSON also passes through this schema as inferred evidence.
*/
function readModuleToggle(value: unknown): boolean | undefined {
  return isPlainRecord(value) ? readBoolean(value['enabled']) : undefined;
}

function readHasHolderName(options: PlainRecord, placement: CallbackSource): boolean | undefined {
  if (placement !== 'component') return undefined;
  const methods = options['paymentMethodsConfiguration'];
  const card = isPlainRecord(methods) ? methods['card'] : undefined;
  const nested = isPlainRecord(card) ? readBoolean(card['hasHolderName']) : undefined;
  return readBoolean(options['hasHolderName']) ?? nested;
}

/**
Payment method types whose per-method configuration hides the pay button.
*/
function readHiddenPayButtonMethods(value: unknown): string[] {
  return isPlainRecord(value)
    ? Object.entries(value)
        .filter(([, config]) => isPlainRecord(config) && config['showPayButton'] === false)
        .map(([type]) => type)
    : [];
}

/**
Payment method types in the paymentMethodsResponse, which Adyen Web reads from AdyenCheckout only.
*/
function copyOfferedPaymentMethods(
  options: PlainRecord,
  placement: CallbackSource,
  target: MutableConfig
): void {
  const response = options['paymentMethodsResponse'];
  if (placement !== 'checkout' || !isPlainRecord(response)) return;
  const methods: unknown[] = Array.isArray(response['paymentMethods'])
    ? response['paymentMethods']
    : [];
  const types = methods
    .map((method) => (isPlainRecord(method) ? method['type'] : undefined))
    .filter((type): type is string => typeof type === 'string' && type !== '');
  if (types.length > 0) target.offeredPaymentMethods = [...new Set(types)];
}

const STATE_DATA_BOOLEAN_OPTIONS = [
  'billingAddressRequired',
  'shippingAddressRequired',
  'personalDetailsRequired',
  'showEmailAddress',
  'enableStoreDetails',
  'storePaymentMethod',
] as const;

function includesPostalAddress(value: unknown): boolean | undefined {
  return Array.isArray(value) ? value.includes('postalAddress') : undefined;
}

function readInstallments(value: unknown): boolean | undefined {
  return isPlainRecord(value)
    ? Object.values(value).some(
        (option) =>
          isPlainRecord(option) &&
          ((Array.isArray(option['plans']) &&
            option['plans'].some((plan) => plan === 'revolving' || plan === 'bonus')) ||
            (Array.isArray(option['values']) &&
              option['values'].some((count) => typeof count === 'number' && count > 1)))
      )
    : undefined;
}

function readStateDataOptions(value: unknown): StateDataOptions | undefined {
  if (!isPlainRecord(value)) return undefined;
  const visibility = isPlainRecord(value['visibility']) ? value['visibility'] : {};
  const config = isPlainRecord(value['configuration']) ? value['configuration'] : {};
  const candidates: (readonly [keyof StateDataOptions, boolean | undefined])[] = [
    ...STATE_DATA_BOOLEAN_OPTIONS.map((key) => [key, readBoolean(value[key])] as const),
    ['billingAddressRequired', includesPostalAddress(value['requiredBillingContactFields'])],
    ['shippingAddressRequired', includesPostalAddress(value['requiredShippingContactFields'])],
    ['installments', readInstallments(value['installmentOptions'])],
    ['socialSecurityNumber', readVisibility(config['socialSecurityNumberMode'], 'show')],
    ['bankAccount', readVisibility(visibility['bankAccount'], 'editable')],
    ['company', readVisibility(visibility['companyDetails'], 'editable')],
    ['personalDetails', readVisibility(visibility['personalDetails'], 'editable')],
    ['invoiceBillingAddress', readVisibility(visibility['billingAddress'], 'editable')],
    ['invoiceDeliveryAddress', readVisibility(visibility['deliveryAddress'], 'editable')],
  ];
  const entries = candidates.filter(
    (entry): entry is readonly [keyof StateDataOptions, boolean] => entry[1] !== undefined
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

function readVisibility(value: unknown, shown: string): boolean | undefined {
  return typeof value === 'string' ? value === shown : undefined;
}

function copyStateDataOptions(
  options: PlainRecord,
  placement: CallbackSource,
  target: MutableConfig
): void {
  const order = options['order'];
  if (
    isPlainRecord(order) &&
    typeof order['orderData'] === 'string' &&
    typeof order['pspReference'] === 'string'
  ) {
    target.hasPaymentOrder = true;
  }
  if (placement === 'checkout') return;
  const direct = readStateDataOptions(options);
  if (direct !== undefined) target.stateDataOptions = direct;
  const methodOptions = options['paymentMethodsConfiguration'];
  if (!isPlainRecord(methodOptions)) return;
  const entries = Object.entries(methodOptions).flatMap(([method, value]) => {
    const config = readStateDataOptions(value);
    return config === undefined ? [] : [[method, config] as const];
  });
  if (entries.length > 0) target.stateDataOptionsByMethod = Object.fromEntries(entries);
}

/**
Apple Pay options that decide which domain and certificate validate the merchant, set on the
component or in Drop-in's `paymentMethodsConfiguration.applepay`.
*/
function copyApplePayOptions(
  options: PlainRecord,
  placement: CallbackSource,
  target: MutableConfig
): void {
  if (placement !== 'component') return;
  const methods = options['paymentMethodsConfiguration'];
  const applePay = isPlainRecord(methods) ? methods['applepay'] : undefined;
  const dropin = isPlainRecord(applePay) ? applePay : {};
  const domainName = options['domainName'] ?? dropin['domainName'];
  if (typeof domainName === 'string') target.applePayDomainName = domainName;
  if (typeof (options['onValidateMerchant'] ?? dropin['onValidateMerchant']) === 'function') {
    target.applePayValidatesMerchant = true;
  }
}

/**
Keeps the locale keys of AdyenCheckout's custom translations, never their text.
*/
function copyTranslationLocales(
  options: PlainRecord,
  placement: CallbackSource,
  target: MutableConfig
): void {
  const translations = options['translations'];
  if (placement === 'checkout' && isPlainRecord(translations)) {
    target.customTranslationLocales = Object.keys(translations);
  }
}

function readCallbackSource(callback: unknown): string | undefined {
  if (typeof callback !== 'function') return undefined;
  try {
    return (callback as () => unknown).toString().slice(0, CALLBACK_SOURCE_LIMIT);
  } catch {
    return undefined;
  }
}

function copyCallbacks(
  options: PlainRecord,
  placement: CallbackSource,
  target: MutableConfig
): void {
  for (const key of ALL_CALLBACK_KEYS) {
    if (typeof options[key] === 'function') target[key] = placement;
  }
  for (const [key, sourceKey] of Object.entries(SOURCE_CALLBACK_KEYS)) {
    const source = readCallbackSource(options[key]);
    if (source !== undefined) target[sourceKey] = [source];
  }
}

/**
Options whose meaning depends on being set on AdyenCheckout: Adyen Web reads
`risk` and `analytics` there only, `showPayButton` there applies to every component, and
`installmentOptions` and `paymentMethodsConfiguration` there are placements v6
ignores (only Card and Drop-in read them).
*/
function copyCheckoutOnlyOptions(options: PlainRecord, target: MutableConfig): void {
  const riskEnabled = readModuleToggle(options['risk']);
  if (riskEnabled !== undefined) target.riskEnabled = riskEnabled;
  const analyticsEnabled = readModuleToggle(options['analytics']);
  if (analyticsEnabled !== undefined) target.analyticsEnabled = analyticsEnabled;
  if (isPlainRecord(options['installmentOptions'])) target.installmentOptions = true;
  if (isPlainRecord(options['paymentMethodsConfiguration'])) {
    target.paymentMethodsConfigurationOnCheckout = true;
  }
  if (typeof options['showPayButton'] === 'boolean') {
    target.showPayButton = options['showPayButton'];
  }
}

/**
Maps raw checkout or component options to Checkout configuration fields.
Returns null when the value is not an options object (arrays included);
otherwise returns the observed fields, which may be empty.
*/
export function readCheckoutOptions(
  raw: unknown,
  placement: CallbackSource
): CheckoutConfig | null {
  if (!isPlainRecord(raw)) return null;
  const config: MutableConfig = {};

  for (const key of STRING_OPTION_KEYS) {
    const value = raw[key];
    if (typeof value === 'string') config[key] = value;
  }
  for (const key of BOOLEAN_OPTION_KEYS) {
    const value = readBoolean(raw[key]);
    if (value !== undefined) config[key] = value;
  }

  copyTranslationLocales(raw, placement, config);
  if (placement === 'checkout') copyCheckoutOnlyOptions(raw, config);
  const hasHolderName = readHasHolderName(raw, placement);
  if (hasHolderName !== undefined) config.hasHolderName = hasHolderName;
  if (isPlainRecord(raw['session'])) config.hasSession = true;
  if (placement === 'component') {
    const hidden = readHiddenPayButtonMethods(raw['paymentMethodsConfiguration']);
    if (hidden.length > 0) config.hiddenPayButtonMethods = hidden;
  }

  copyOfferedPaymentMethods(raw, placement, config);
  copyStateDataOptions(raw, placement, config);
  copyApplePayOptions(raw, placement, config);
  copyCallbacks(raw, placement, config);
  return config;
}

/**
Merges configurations where earlier values win and later ones only fill gaps.
*/
export function mergeCheckoutConfigs(configs: readonly CheckoutConfig[]): CheckoutConfig | null {
  let merged: CheckoutConfig | null = null;
  for (const config of configs) {
    if (merged === null) {
      merged = config;
      continue;
    }
    const base: CheckoutConfig = merged;
    const gaps = Object.entries(config).filter(
      ([key, value]) => value !== undefined && base[key as keyof CheckoutConfig] === undefined
    );
    merged = { ...base, ...Object.fromEntries(gaps) };
  }
  return merged;
}

/**
Applies a newer capture over an existing one. Newer values win, except that
a callback already registered on AdyenCheckout keeps its checkout placement,
and callback sources accumulate, earlier ones first.
*/
export function applyCapturedOptions(
  current: CheckoutConfig | null,
  incoming: CheckoutConfig
): CheckoutConfig {
  if (current === null) return incoming;
  const allowed = Object.entries(incoming).filter(
    ([key]) => !isCallbackKey(key) || current[key] !== 'checkout'
  );
  const sources = Object.values(SOURCE_CALLBACK_KEYS).flatMap((key) =>
    current[key] === undefined || incoming[key] === undefined
      ? []
      : [[key, [...new Set([...current[key], ...incoming[key]])]] as const]
  );
  return { ...current, ...Object.fromEntries(allowed), ...Object.fromEntries(sources) };
}

function isCallbackKey(key: string): key is CallbackKey {
  return (ALL_CALLBACK_KEYS as readonly string[]).includes(key);
}
