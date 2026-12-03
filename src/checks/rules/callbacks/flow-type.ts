import type { ImplementationAttributes, IntegrationFlow } from '../../../shared/types.js';
import { INTEGRATION_FLOW_LABELS } from '../../../shared/constants.js';
import { defineCheck } from '../../define-check.js';
import { SIGNAL_LIST, sessionSignals } from './shared.js';

function flowLabel(flow: IntegrationFlow): string {
  const label = INTEGRATION_FLOW_LABELS[flow];
  return flow === 'unknown' ? label : `${label} flow`;
}

function describeFlow({ value: flow, signals }: ImplementationAttributes['flow']): string {
  const sessions = sessionSignals(signals);
  if (flow === 'sessions') {
    return `Sessions flow inferred from ${SIGNAL_LIST.format(sessions)}.`;
  }

  if (flow === 'advanced') {
    const sources = ['checkout configuration'];
    if (signals.hasAnalyticsData) sources.push('checkout analytics data');
    const advanced = `Advanced flow inferred from ${SIGNAL_LIST.format(sources)}.`;
    return sessions.length === 0
      ? advanced
      : `${advanced} Sessions signals were also found (${SIGNAL_LIST.format(sessions)}), but onSubmit is set, so Adyen Web sends payments through onSubmit instead of the session.`;
  }

  return 'No Sessions or Advanced flow signals were captured.';
}

export const flowType = defineCheck({
  id: 'flow-type',
  category: 'callbacks',
  description: [
    "Reports Sessions, Advanced, or Unknown from the scan's [flow inference](/src/shared/implementation-attributes.ts). A registered `onSubmit` takes precedence over session signals; when both appear, [`callback-on-submit`](#callback-on-submit) explains why that combination matters.",
  ],
  outcomes: { info: true },
  run: (_payload, { attributes, info }) => {
    const { flow } = attributes;
    return info(`Integration flow type: ${flowLabel(flow.value)}.`, describeFlow(flow));
  },
});
