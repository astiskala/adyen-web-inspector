import type { AdyenStyleInfo } from '../../../shared/types.js';
import { defineCheck } from '../../define-check.js';

const MAX_SELECTOR_EXAMPLES = 3;
const ADYEN_SELECTOR_START_PATTERN = /\.adyen-checkout__[^\s,>+~:]*/;

function pluralRules(count: number): string {
  return `${count} rule${count === 1 ? '' : 's'}`;
}

/**
The selector from its first Adyen class on; empty for selectors in the group that do not target Adyen.
*/
function focusAdyenSelector(selector: string): string {
  const normalized = selector.replaceAll(/\s+/g, ' ').trim();
  const firstAdyenClass = ADYEN_SELECTOR_START_PATTERN.exec(normalized);
  return firstAdyenClass === null ? '' : normalized.slice(firstAdyenClass.index);
}

function getSelectorExamples(selectorTexts: readonly string[]): string[] {
  const examples: string[] = [];

  for (const selectorText of selectorTexts) {
    const selectors = selectorText
      .split(',')
      .map((selector) => focusAdyenSelector(selector))
      .filter((selector) => selector !== '');

    for (const selector of selectors) {
      if (examples.includes(selector)) {
        continue;
      }

      examples.push(selector);
      if (examples.length === MAX_SELECTOR_EXAMPLES) {
        return examples;
      }
    }
  }

  return examples;
}

function buildOverrideDetail(styles: AdyenStyleInfo): string {
  const selectorExamples = getSelectorExamples(styles.classOverrideSelectors);
  const omittedCount = Math.max(styles.classOverrideCount - selectorExamples.length, 0);
  const parts = [`Found ${pluralRules(styles.classOverrideCount)} overriding Adyen class names.`];

  if (selectorExamples.length > 0) {
    parts.push(`Examples: ${selectorExamples.join(', ')}.`);
  }

  if (omittedCount > 0) {
    parts.push(`${omittedCount} more selector${omittedCount === 1 ? '' : 's'} omitted.`);
  }

  if (styles.customPropertyCount > 0) {
    parts.push(
      `Also found ${pluralRules(styles.customPropertyCount)} using CSS custom properties.`
    );
  }
  parts.push('Adyen Web v6 uses CSS custom properties for styling.');
  return parts.join(' ');
}

export const stylingCssCustomProperties = defineCheck({
  id: 'styling-css-custom-props',
  category: 'sdk-identity',
  description: [
    'Reports a low-impact notice when observed styles override Adyen CSS classes, even if they also use CSS custom properties. Passes for custom properties alone and skips when it sees neither kind of rule. It recognizes `.adyen-checkout__` class names only; newer Adyen Web components use generated CSS Module class names, which it does not match.',
  ],
  outcomes: { pass: true, notice: 'low', skip: true },
  run: (payload, { skip, pass, notice }) => {
    const styles = payload.page.adyenStyles;
    const hasOverrides = styles.classOverrideCount > 0;
    const hasCustomProperties = styles.customPropertyCount > 0;

    if (!hasOverrides && !hasCustomProperties) {
      return skip('CSS styling check skipped.', 'No custom Adyen styling detected on this page.');
    }

    return !hasOverrides && hasCustomProperties
      ? pass(
          `Adyen components styled using CSS custom properties (${pluralRules(styles.customPropertyCount)} found).`
        )
      : notice({
          title:
            'Adyen components styled through CSS class overrides instead of CSS custom properties.',
          detail: buildOverrideDetail(styles),
          remediation:
            'Migrate CSS class name overrides (.adyen-checkout__*) to --adyen-sdk-* CSS custom properties for better compatibility with future SDK upgrades.',
          docsUrl:
            'https://docs.adyen.com/online-payments/upgrade-your-integration/upgrade-to-web-v6#upgrade-your-styling',
        });
  },
});
