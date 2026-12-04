/**
Checkout analytics — what Adyen Web's own checkout analytics request bodies
report: the SDK fields of setup and event bodies, each component's latest
rendered pay button, the components the events name, the errors Adyen Web
reports, and the payment methods Drop-in says it did not render. The config
interceptor folds the bodies the page sends, and the Scan folds the bodies
it observes on the network, through `recordAnalyticsBody()`, so a body means
the same thing whichever source saw it.

Content scripts bundle this module inline, so it may depend on types only.
*/

import type {
  AnalyticsData,
  CheckoutAnalytics,
  RenderedComponent,
  ReportedError,
} from './types.js';

type PlainRecord = Record<string, unknown>;

/**
SDK fields kept from analytics bodies; the rest of each body is discarded.
*/
const SDK_KEYS = [
  'flavor',
  'version',
  'buildType',
  'channel',
  'platform',
  'locale',
  'sessionId',
] as const satisfies readonly (keyof AnalyticsData)[];

/**
The analytics of a page where no body reported anything yet.
*/
export const EMPTY_CHECKOUT_ANALYTICS: CheckoutAnalytics = {
  sdk: {},
  rendered: [],
  paymentMethods: [],
};

function isPlainRecord(value: unknown): value is PlainRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function readSdkFields(record: PlainRecord): [keyof AnalyticsData, string][] {
  return SDK_KEYS.flatMap((key) => {
    const value = record[key];
    return isNonEmptyString(value) ? [[key, value] as [keyof AnalyticsData, string]] : [];
  });
}

/**
Reads a `rendered` event that reported showPayButton; stored payment methods are left out.
*/
function readRenderedEvent(event: PlainRecord): RenderedComponent | null {
  const { component, configData } = event;
  if (
    event['type'] !== 'rendered' ||
    event['isStoredPaymentMethod'] === true ||
    !isNonEmptyString(component) ||
    !isPlainRecord(configData)
  ) {
    return null;
  }
  const showPayButton = configData['showPayButton'];
  return typeof showPayButton === 'boolean' ? { type: component, showPayButton } : null;
}

/**
At most this many errors are kept, and this much of each message.
*/
const ERROR_LIMIT = 20;
const MESSAGE_LIMIT = 300;

function readText(value: unknown): string | undefined {
  const text = typeof value === 'number' ? value.toString() : value;
  return isNonEmptyString(text) ? text.slice(0, MESSAGE_LIMIT) : undefined;
}

/**
Reads an error as Adyen Web reports or the capture record publishes it: a component and a type,
with an optional code and message.
*/
function readReportedError(value: unknown, typeKey: 'errorType' | 'type'): ReportedError[] {
  if (!isPlainRecord(value)) return [];
  const { component } = value;
  const type = value[typeKey];
  if (!isNonEmptyString(component) || !isNonEmptyString(type)) return [];
  const code = readText(value['code']);
  const message = readText(value['message']);
  return [
    {
      component,
      type,
      ...(code !== undefined && { code }),
      ...(message !== undefined && { message }),
    },
  ];
}

/**
A script Adyen Web gave up loading after its retries, as an error naming the script.
*/
function readAbortedDownload(event: PlainRecord): ReportedError[] {
  return event['type'] === 'sdkDownloadAborted'
    ? readReportedError({ ...event, message: event['cdnUrl'] }, 'type')
    : [];
}

function addErrors(
  analytics: CheckoutAnalytics,
  errors: readonly ReportedError[]
): CheckoutAnalytics {
  const known = analytics.errors ?? [];
  const keys = new Set(known.map((error) => JSON.stringify(error)));
  const added = errors.filter((error, index) => {
    const key = JSON.stringify(error);
    return !keys.has(key) && errors.findIndex((other) => JSON.stringify(other) === key) === index;
  });
  return added.length === 0
    ? analytics
    : { ...analytics, errors: [...known, ...added].slice(0, ERROR_LIMIT) };
}

/**
The payment method types of Drop-in's `paymentListDisplayed` event that it did not render, or
undefined for any other event.
*/
function readUnavailable(event: PlainRecord): string[] | undefined {
  const methods: unknown = event['unavailablePaymentMethods'];
  if (event['type'] !== 'paymentListDisplayed' || !Array.isArray(methods)) return undefined;
  const types = methods.map((method: unknown) =>
    isPlainRecord(method) ? method['paymentMethodType'] : undefined
  );
  return [...new Set(types.filter(isNonEmptyString))];
}

function applyInfoEvent(analytics: CheckoutAnalytics, event: unknown): CheckoutAnalytics {
  if (!isPlainRecord(event)) return analytics;
  const rendered = readRenderedEvent(event);
  const unavailable = readUnavailable(event);
  const { component } = event;
  const named =
    isNonEmptyString(component) && !analytics.paymentMethods.includes(component) ? [component] : [];
  const reported = addErrors(analytics, readAbortedDownload(event));
  if (rendered === null && unavailable === undefined && named.length === 0) return reported;
  return {
    ...reported,
    rendered:
      rendered === null
        ? analytics.rendered
        : [...analytics.rendered.filter(({ type }) => type !== rendered.type), rendered],
    paymentMethods: [...analytics.paymentMethods, ...named],
    ...(unavailable !== undefined && { unavailable }),
  };
}

function applySdkFields(analytics: CheckoutAnalytics, body: PlainRecord): CheckoutAnalytics {
  const changed = readSdkFields(body).filter(([key, value]) => analytics.sdk[key] !== value);
  return changed.length === 0
    ? analytics
    : { ...analytics, sdk: { ...analytics.sdk, ...Object.fromEntries(changed) } };
}

function readList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
Records one analytics request body: its SDK fields, where later bodies win
per field, its info events, and its error events. Returns the same record
when the body adds nothing.
*/
export function recordAnalyticsBody(
  analytics: CheckoutAnalytics,
  body: unknown
): CheckoutAnalytics {
  if (!isPlainRecord(body)) return analytics;
  let recorded = applySdkFields(analytics, body);
  const info = readList(body['info']);
  for (const event of info) recorded = applyInfoEvent(recorded, event);
  return addErrors(
    recorded,
    readList(body['errors']).flatMap((event) => readReportedError(event, 'errorType'))
  );
}

/**
Returns the analytics, or undefined when no body reported anything.
*/
export function reportedAnalytics(analytics: CheckoutAnalytics): CheckoutAnalytics | undefined {
  const { sdk, rendered, paymentMethods, errors, unavailable } = analytics;
  const isEmpty =
    Object.keys(sdk).length === 0 &&
    rendered.length === 0 &&
    paymentMethods.length === 0 &&
    errors === undefined &&
    unavailable === undefined;
  return isEmpty ? undefined : analytics;
}

/**
Merges the analytics of several frames: earlier frames win per SDK field
and rendered component type, and payment methods, errors, and the methods
Drop-in did not render are combined. Returns undefined when no frame
reported anything.
*/
export function mergeCheckoutAnalytics(
  frames: readonly (CheckoutAnalytics | undefined)[]
): CheckoutAnalytics | undefined {
  const reported = frames.filter((analytics) => analytics !== undefined);
  if (reported.length === 0) return undefined;
  const rendered = reported.flatMap((analytics) => analytics.rendered);
  const unavailable = reported.flatMap((analytics) => analytics.unavailable ?? []);
  const merged: CheckoutAnalytics = {
    sdk: Object.fromEntries(reported.toReversed().flatMap(({ sdk }) => Object.entries(sdk))),
    rendered: rendered.filter(
      (component, index) => rendered.findIndex(({ type }) => type === component.type) === index
    ),
    paymentMethods: [...new Set(reported.flatMap((analytics) => analytics.paymentMethods))],
    ...(unavailable.length > 0 && { unavailable: [...new Set(unavailable)] }),
  };
  return addErrors(
    merged,
    reported.flatMap((analytics) => analytics.errors ?? [])
  );
}

function readRendered(value: unknown): RenderedComponent[] {
  if (!isPlainRecord(value)) return [];
  const { type, showPayButton } = value;
  return typeof showPayButton === 'boolean' && isNonEmptyString(type)
    ? [{ type, showPayButton }]
    : [];
}

/**
Reads published analytics back, tolerating page scripts that overwrote them.
*/
export function readCheckoutAnalytics(value: unknown): CheckoutAnalytics {
  if (!isPlainRecord(value)) return EMPTY_CHECKOUT_ANALYTICS;
  const { sdk, rendered, paymentMethods, unavailable } = value;
  const analytics: CheckoutAnalytics = {
    sdk: isPlainRecord(sdk) ? Object.fromEntries(readSdkFields(sdk)) : {},
    rendered: Array.isArray(rendered) ? rendered.flatMap(readRendered) : [],
    paymentMethods: readList(paymentMethods).filter(isNonEmptyString),
    ...(Array.isArray(unavailable) && { unavailable: unavailable.filter(isNonEmptyString) }),
  };
  return addErrors(
    analytics,
    readList(value['errors']).flatMap((error) => readReportedError(error, 'type'))
  );
}
