/**
Expected top-level fields in Advanced-flow state.data, based on Adyen Web
v6.40.1's component formatData() methods and BaseElement.data.
*/

import { EMPTY_CHECKOUT_ANALYTICS } from '../../shared/checkout-analytics.js';
import { DF_IFRAME_NAME, DF_IFRAME_URL_PATTERN } from '../../shared/constants.js';
import { readCheckoutField } from '../../shared/scan-evidence.js';
import type { ScanPayload, StateDataOptions } from '../../shared/types.js';

const CARD = /^(?:card|scheme|bcmc|storedcard)$/;
const ORIGIN = /^(?:card|scheme|bcmc|storedcard|customcard|googlepay|paywithgoogle|clicktopay)$/;
const BROWSER_INFO =
  /^(?:amazonpay|onlinebanking_in|wallet_in|redirect|giropay|twint|vipps|trustly|riverty|paybybank_ais_dd)$/;
const GOOGLE_PAY = /^(?:googlepay|paywithgoogle)$/;
const BOLETO = /^(?:boletobancario(?:_itau|_santander)?|primeiropay_boleto)$/;
const OPEN_INVOICE =
  /^(?:affirm|afterpay(?:_default|_b2b)?|atome|facilypay_(?:[346]|1[02])x|ratepay(?:_directdebit)?)$/;
const DOKU = /^doku(?:_|$)/;
const ECONTEXT = /^econtext(?:_|$)/;
const DRAGONPAY = /^dragonpay(?:_|$)/;
const STORAGE = /^(?:card|scheme|bcmc|cashapp|ach|eft_directdebit_ca)$/;
const CAPTURED_ONLY = { includeInferred: false } as const;

interface MethodEvidence {
  readonly type: string;
  readonly options: StateDataOptions;
}

function hasShopperName({ type, options }: MethodEvidence): boolean {
  if (type === 'payto' || DOKU.test(type)) return true;
  if (BOLETO.test(type) || ECONTEXT.test(type)) return options.personalDetailsRequired !== false;
  if (type === 'pix') return options.personalDetailsRequired === true;
  return OPEN_INVOICE.test(type) && options.personalDetails !== false;
}

function hasShopperEmail({ type, options }: MethodEvidence): boolean {
  if (type === 'directdebit_gb' || DOKU.test(type) || DRAGONPAY.test(type)) return true;
  if (ECONTEXT.test(type)) return options.personalDetailsRequired !== false;
  if (BOLETO.test(type) || type.startsWith('banktransfer_')) {
    return options.showEmailAddress !== false;
  }
  return OPEN_INVOICE.test(type) && options.personalDetails !== false;
}

function hasBillingAddress({ type, options }: MethodEvidence): boolean {
  if (BOLETO.test(type)) return options.billingAddressRequired !== false;
  if (OPEN_INVOICE.test(type)) return options.invoiceBillingAddress !== false;
  return (
    (CARD.test(type) || GOOGLE_PAY.test(type) || type === 'applepay') &&
    options.billingAddressRequired === true
  );
}

function hasSocialSecurityNumber({ type, options }: MethodEvidence): boolean {
  if (BOLETO.test(type)) return options.personalDetailsRequired !== false;
  if (type === 'pix') return options.personalDetailsRequired === true;
  return CARD.test(type) && options.socialSecurityNumber === true;
}

const METHOD_FIELDS: Readonly<Record<string, (method: MethodEvidence) => boolean>> = {
  browserInfo: ({ type }) => ORIGIN.test(type) || BROWSER_INFO.test(type),
  origin: ({ type }) => ORIGIN.test(type),
  billingAddress: hasBillingAddress,
  deliveryAddress: (method) =>
    OPEN_INVOICE.test(method.type)
      ? hasBillingAddress(method) ||
        (method.options.invoiceDeliveryAddress ?? method.type !== 'atome')
      : (GOOGLE_PAY.test(method.type) || method.type === 'applepay') &&
        method.options.shippingAddressRequired === true,
  shopperName: hasShopperName,
  installments: ({ type, options }) => CARD.test(type) && options.installments === true,
  storePaymentMethod: ({ type, options }) =>
    (STORAGE.test(type) && options.enableStoreDetails === true) ||
    (type === 'cashapp' && options.storePaymentMethod === true),
  bankAccount: ({ type, options }) =>
    OPEN_INVOICE.test(type) && (options.bankAccount ?? type === 'ratepay_directdebit'),
  company: ({ type, options }) =>
    OPEN_INVOICE.test(type) && (options.company ?? type === 'afterpay_b2b'),
  socialSecurityNumber: hasSocialSecurityNumber,
  shopperEmail: hasShopperEmail,
  telephoneNumber: ({ type, options }) =>
    (ECONTEXT.test(type) && options.personalDetailsRequired !== false) ||
    (OPEN_INVOICE.test(type) && options.personalDetails !== false),
  dateOfBirth: ({ type, options }) => OPEN_INVOICE.test(type) && options.personalDetails !== false,
};

function observedMethods(payload: ScanPayload): MethodEvidence[] {
  const analytics = payload.analytics ?? EMPTY_CHECKOUT_ANALYTICS;
  const offered = readCheckoutField(payload, 'offeredPaymentMethods', CAPTURED_ONLY);
  const types = new Set(
    [
      ...analytics.paymentMethods,
      ...analytics.rendered.map(({ type }) => type),
      ...(offered.state === 'present' ? offered.value : []),
    ]
      .filter((type) => type !== 'dropin')
      .map((type) => type.toLowerCase())
  );
  if (
    payload.page.hasCardDOM === true &&
    [...types].every((type) => type !== 'customcard' && !CARD.test(type))
  ) {
    types.add('card');
  }
  const direct = readCheckoutField(payload, 'stateDataOptions', CAPTURED_ONLY);
  const byMethod = readCheckoutField(payload, 'stateDataOptionsByMethod', CAPTURED_ONLY);
  const configured = new Map(
    byMethod.state === 'present'
      ? Object.entries(byMethod.value).map(([type, options]) => [type.toLowerCase(), options])
      : []
  );
  return [...types].map((type) => ({
    type,
    options: {
      ...(type === 'scheme' && configured.get('card')),
      ...configured.get(type),
      ...(types.size === 1 && direct.state === 'present' && direct.value),
    },
  }));
}

function shouldExpectRiskData(payload: ScanPayload, hasMethods: boolean): boolean {
  const setting = readCheckoutField(payload, 'riskEnabled', CAPTURED_ONLY);
  return setting.state === 'present'
    ? setting.value
    : !hasMethods ||
        payload.page.iframes.some(({ name }) => name === DF_IFRAME_NAME) ||
        payload.capturedRequests.some(({ url }) => DF_IFRAME_URL_PATTERN.test(url));
}

/**
Lists fields the observed methods and options can emit, with a fallback for unknown methods.
*/
export function expectedStateDataFields(payload: ScanPayload): string[] {
  const methods = observedMethods(payload);
  const fields =
    methods.length === 0
      ? ['browserInfo', 'origin']
      : Object.entries(METHOD_FIELDS)
          .filter(([, applies]) => methods.some(applies))
          .map(([field]) => field);
  if (shouldExpectRiskData(payload, methods.length > 0)) fields.push('riskData');
  if (
    methods.length > 0 &&
    readCheckoutField(payload, 'hasPaymentOrder', CAPTURED_ONLY).state === 'present'
  ) {
    fields.push('order');
  }
  return ['paymentMethod', ...fields];
}
