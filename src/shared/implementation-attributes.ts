/**
Implementation attributes — how the inspected integration is built: its
integration flavor and flow, environment and region, import method, and
checkout activity, each with the signal it came from. The rules live here;
the scan assessment runs them once per scan payload, and everything else
reads the resulting record.
*/

import {
  isAdyenCheckoutResource,
  isCheckoutApiRequest,
  isSessionsRequest,
  readAdyenEndpoint,
  readEnvironmentOption,
  servedRegion,
  type AdyenEndpoint,
} from './adyen-endpoint.js';
import { hasCheckoutActivity } from './checkout-signals.js';
import { CLIENT_KEY_LIVE_PREFIX, CLIENT_KEY_TEST_PREFIX } from './constants.js';
import {
  checkoutConfigSources,
  hasCapturedCheckoutConfig,
  listCheckoutFieldObservations,
  readCheckoutField,
} from './scan-evidence.js';
import { detectSdkPresence } from './sdk-presence.js';
import type {
  AdyenEnvironment,
  AdyenRegion,
  CapturedRequest,
  ImplementationAttributes,
  IntegrationFlavor,
  ScanPayload,
} from './types.js';

const ANALYTICS_FLAVOR_MAP: Record<string, IntegrationFlavor> = {
  dropin: 'Drop-in',
  components: 'Components',
  custom: 'Custom',
};

type Attribute<K extends keyof ImplementationAttributes> = ImplementationAttributes[K];

/**
Request types that load the SDK; translation and API requests follow the configured environment instead.
*/
const SDK_ASSET_TYPES: ReadonlySet<CapturedRequest['type']> = new Set(['script', 'stylesheet']);

function detectEnvironmentFromClientKey(clientKey: string | undefined): AdyenEnvironment | null {
  if (clientKey === undefined || clientKey === '') return null;
  if (clientKey.startsWith(CLIENT_KEY_TEST_PREFIX)) return 'test';
  return clientKey.startsWith(CLIENT_KEY_LIVE_PREFIX) ? 'live' : null;
}

function detectEnvironmentFromConfig(environment: string): AdyenEnvironment | null {
  return readEnvironmentOption(environment)?.environment ?? null;
}

function detectRegionFromConfig(environment: string): AdyenRegion | null {
  return readEnvironmentOption(environment)?.region ?? null;
}

/**
Resolves the first observation that yields a value, strongest source first.
*/
function firstResolved<V, R>(
  observations: readonly { readonly value: V }[],
  resolve: (value: V) => R | null
): R | null {
  for (const { value } of observations) {
    const resolved = resolve(value);
    if (resolved !== null) return resolved;
  }
  return null;
}

/**
Captured traffic read as Adyen endpoints, split by what it can tell about the integration.
*/
interface EndpointTraffic {
  /**
  SDK script and stylesheet requests, which reflect where the SDK is loaded from.
  */
  readonly assets: readonly AdyenEndpoint[];
  /**
  Checkout API calls and analytics, which reflect the configured environment.
  */
  readonly config: readonly AdyenEndpoint[];
}

function readEndpointTraffic(payload: ScanPayload): EndpointTraffic {
  const assets: AdyenEndpoint[] = [];
  const config: AdyenEndpoint[] = [];
  for (const { url, type } of payload.capturedRequests) {
    const endpoint = readAdyenEndpoint(url);
    if (endpoint === null) continue;
    if (SDK_ASSET_TYPES.has(type) && isAdyenCheckoutResource(url)) assets.push(endpoint);
    if (isCheckoutApiRequest(url) || endpoint.role === 'analytics') config.push(endpoint);
  }
  return { assets, config };
}

function firstOf<T>(
  endpoints: readonly AdyenEndpoint[],
  read: (candidate: AdyenEndpoint) => T | null
): T | null {
  for (const endpoint of endpoints) {
    const value = read(endpoint);
    if (value !== null) return value;
  }
  return null;
}

/**
Priority: checkout config, then client key, then network traffic.
*/
function resolveEnvironment(
  payload: ScanPayload,
  traffic: EndpointTraffic
): Attribute<'environment'> {
  const clientKeys = listCheckoutFieldObservations(payload, 'clientKey');
  const network = firstOf(traffic.config, (endpoint) => endpoint.environment);
  const signals = {
    cdn: firstOf(traffic.assets, (endpoint) => endpoint.environment),
    clientKey: detectEnvironmentFromClientKey(clientKeys[0]?.value),
    network,
  };

  const fromConfig = firstResolved(
    listCheckoutFieldObservations(payload, 'environment'),
    detectEnvironmentFromConfig
  );
  if (fromConfig !== null) return { value: fromConfig, source: 'config', ...signals };

  const fromKey = firstResolved(clientKeys, detectEnvironmentFromClientKey);
  if (fromKey !== null) return { value: fromKey, source: 'client-key', ...signals };

  return network === null
    ? { value: null, source: 'unknown', ...signals }
    : { value: network, source: 'network', ...signals };
}

/**
Checkout config first, then the region Checkout API and analytics hosts serve.
*/
function resolveRegion(payload: ScanPayload, traffic: EndpointTraffic): Attribute<'region'> {
  // A live CDN host naming no region, such as checkoutshopper-live.cdn.adyen.com, serves EU.
  const cdn = firstOf(traffic.assets, servedRegion) ?? 'unknown';
  const fromConfig = firstResolved(
    listCheckoutFieldObservations(payload, 'environment'),
    detectRegionFromConfig
  );
  if (fromConfig !== null) return { value: fromConfig, source: 'config', cdn };

  const fromRequests = firstOf(traffic.config, servedRegion);
  return fromRequests === null
    ? { value: 'unknown', source: 'unknown', cdn }
    : { value: fromRequests, source: 'network', cdn };
}

/**
Classifies visible Adyen-hosted SDK script origins; other import methods remain unknown.
*/
function detectImportMethod(scripts: ScanPayload['page']['scripts']): Attribute<'importMethod'> {
  const endpoints = scripts
    .filter((script) => isAdyenCheckoutResource(script.src))
    .map((script) => readAdyenEndpoint(script.src));
  if (endpoints.some((endpoint) => endpoint?.role === 'cdn')) return 'CDN';
  return endpoints.length > 0 ? 'Adyen' : 'Unknown';
}

/**
A session object, analytics session ID, or Sessions request indicates Sessions; config alone indicates Advanced.
Adyen Web calls a captured onSubmit before the session, so a session with onSubmit makes payments in Advanced flow.
*/
function resolveIntegrationFlow(payload: ScanPayload): Attribute<'flow'> {
  // A session object only counts in captured or mounted options: any page JSON can carry one.
  const session = readCheckoutField(payload, 'hasSession', { includeInferred: false });
  const signals = {
    hasSessionsRequest: payload.capturedRequests.some((request) => isSessionsRequest(request.url)),
    hasSessionConfig: session.state === 'present' && session.value,
    hasAnalyticsSessionId: Boolean(payload.analytics?.sdk.sessionId),
    hasCheckoutConfig: checkoutConfigSources(payload.page).size > 0,
    hasAnalyticsData: payload.analytics !== null,
    hasOnSubmit:
      readCheckoutField(payload, 'onSubmit', { includeInferred: false }).state === 'present',
  };
  const hasSessionSignal =
    signals.hasSessionsRequest || signals.hasSessionConfig || signals.hasAnalyticsSessionId;
  if (hasSessionSignal && !signals.hasOnSubmit) {
    return { value: 'sessions', signals };
  }
  return { value: signals.hasCheckoutConfig ? 'advanced' : 'unknown', signals };
}

/**
An Adyen URL naming Drop-in; merchant URLs such as dropin-menu.js do not count.
*/
function isAdyenDropinUrl(url: string): boolean {
  return url.toLowerCase().includes('dropin') && readAdyenEndpoint(url) !== null;
}

/**
Flavor from analytics, then Drop-in URL patterns and DOM, then captured or request-inferred config.
Adyen Web reports one flavor per checkout, that of the first component created, so a mounted
Drop-in overrides a Components report from a wallet component created before it.
*/
function resolveIntegrationFlavor(
  payload: ScanPayload,
  isCheckoutActive: boolean
): Attribute<'flavor'> {
  const analyticsFlavor = payload.analytics?.sdk.flavor?.toLowerCase();
  const mappedFlavor =
    analyticsFlavor === undefined ? undefined : ANALYTICS_FLAVOR_MAP[analyticsFlavor];
  const isDropinMounted = payload.page.hasDropinDOM === true;
  if (mappedFlavor !== undefined && !(isDropinMounted && mappedFlavor === 'Components')) {
    return { value: mappedFlavor, source: 'analytics' };
  }

  const urls = [
    ...payload.page.scripts.map((s) => s.src),
    ...payload.capturedRequests.map((r) => r.url),
  ];
  if (urls.some(isAdyenDropinUrl)) {
    return { value: 'Drop-in', source: 'dropin-pattern' };
  }

  if (isDropinMounted) {
    return { value: 'Drop-in', source: 'dropin-dom' };
  }

  const configSources = checkoutConfigSources(payload.page);
  if (configSources.has('captured') || configSources.has('inferred')) {
    return { value: 'Components', source: 'checkout-config' };
  }

  return {
    value: 'Unknown',
    source:
      !isCheckoutActive &&
      detectSdkPresence(payload, hasCapturedCheckoutConfig(payload.page)).detected
        ? 'sdk-loaded-no-checkout'
        : 'unknown',
  };
}

/**
Derives the implementation attributes of a scan payload.
*/
export function readImplementationAttributes(payload: ScanPayload): ImplementationAttributes {
  const isCheckoutActivity = hasCheckoutActivity(payload);
  const traffic = readEndpointTraffic(payload);
  return {
    flavor: resolveIntegrationFlavor(payload, isCheckoutActivity),
    flow: resolveIntegrationFlow(payload),
    environment: resolveEnvironment(payload, traffic),
    region: resolveRegion(payload, traffic),
    importMethod: detectImportMethod(payload.page.scripts),
    checkoutActivity: isCheckoutActivity,
  };
}
