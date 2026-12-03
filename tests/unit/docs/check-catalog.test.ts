import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CheckOutcomes, DefinedCheck } from '../../../src/checks/define-check';
import { ALL_CHECKS } from '../../../src/checks/index';
import { checkCatalogUrl } from '../../../src/shared/check-catalog';
import { runCheck } from '../checks/requireCheck';
import {
  makeAdyenPayload,
  makeCheckoutPage,
  makeScanPayload,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

const ROOT = process.cwd();
const CATALOG_PATH = resolve(ROOT, 'docs/architecture/check-catalog.md');
const CATALOG = readFileSync(CATALOG_PATH, 'utf8');
const RULES_DIRECTORY = resolve(ROOT, 'src/checks/rules');
const TESTS_DIRECTORY = resolve(ROOT, 'tests/unit/checks/rules');
const GENERATED_BLOCK =
  /(<!-- generated-rules: ([a-z-]+) -->\n)[\s\S]*?(<!-- \/generated-rules -->)/g;
const OUTCOME_ORDER = ['pass', 'info', 'notice', 'warn', 'fail', 'skip'] as const;

function formatOutcome(
  severity: string,
  declared: NonNullable<CheckOutcomes['warn' | 'notice']> | true
): string {
  const label = `\`${severity}\``;
  if (declared === true) return label;
  if (typeof declared === 'object' && 'impact' in declared) {
    const certainty = [declared.certainty].flat().join(' or ');
    const impact = declared.impact === 'medium' ? '' : `${declared.impact}, `;
    return `${label} (${impact}${certainty})`;
  }
  return `${label} (${[declared].flat().join(' or ')})`;
}

function formatOutcomes(outcomes: CheckOutcomes): string {
  const labels: string[] = [];
  for (const severity of OUTCOME_ORDER) {
    const declared = outcomes[severity];
    if (declared !== undefined) labels.push(formatOutcome(severity, declared));
  }
  return labels.join(', ');
}

function byText(a: string, b: string): number {
  return a.localeCompare(b);
}

function sourcePath({ category, id }: DefinedCheck): string {
  return `src/checks/rules/${category}/${id}.ts`;
}

function testPath({ category, id }: DefinedCheck): string {
  return `tests/unit/checks/rules/${category}/${id}.test.ts`;
}

/**
Rule descriptions link repository files from the root; the catalog links them from docs/architecture/.
*/
function renderRule(check: DefinedCheck): string {
  const description = check.description
    .map((paragraph) => paragraph.replaceAll('](/', '](../../'))
    .join('\n\n');
  const outcomes = formatOutcomes(check.outcomes);
  return `### ${check.id}\n\n${description}\n\n**Outcomes:** ${outcomes} · [Source](../../${sourcePath(check)}) · [Tests](../../${testPath(check)})\n`;
}

function renderCatalog(markdown: string): string {
  return markdown.replaceAll(
    GENERATED_BLOCK,
    (_block, open: string, category: string, close: string) => {
      const rules = ALL_CHECKS.filter((check) => check.category === category).map(renderRule);
      return `${open}\n${rules.join('\n')}\n${close}`;
    }
  );
}

describe('check catalog', () => {
  it('is generated from the rule definitions (run pnpm docs:catalog to update)', async () => {
    await expect(renderCatalog(CATALOG)).toMatchFileSnapshot(CATALOG_PATH);
  });

  it('has one generated block per category, under that category heading', () => {
    const blocks = CATALOG.matchAll(GENERATED_BLOCK)
      .map((match) => match[2] ?? '')
      .toArray();
    const categories = new Set(ALL_CHECKS.map(({ category }) => category));
    expect(blocks.toSorted(byText)).toEqual([...categories].toSorted(byText));

    for (const category of blocks) {
      const before = CATALOG.slice(0, CATALOG.indexOf(`<!-- generated-rules: ${category} -->`));
      const heading =
        before
          .match(/^## .+$/gm)
          ?.at(-1)
          ?.slice(3) ?? '';
      expect(heading.toLowerCase().replaceAll(' ', '-'), category).toBe(category);
    }
  });

  it('keeps each rule in its own file, named by its ID, in its category folder', () => {
    for (const check of ALL_CHECKS) {
      const source = readFileSync(resolve(ROOT, sourcePath(check)), 'utf8');
      expect(source, check.id).toContain(`id: '${check.id}'`);
      expect(source, check.id).toContain(`category: '${check.category}'`);
      for (const paragraph of check.description) expect(paragraph.trim(), check.id).not.toBe('');
    }

    const registered = new Set(ALL_CHECKS.map(sourcePath));
    for (const category of readdirSync(RULES_DIRECTORY)) {
      const files = readdirSync(resolve(RULES_DIRECTORY, category));
      for (const file of files) {
        const path = `src/checks/rules/${category}/${file}`;
        if (file !== 'shared.ts') expect(registered, path).toContain(path);
      }
    }
  });

  it("keeps each rule's tests in one file, named by its ID, in its category folder", () => {
    const expected = ALL_CHECKS.map(testPath).toSorted(byText);
    const found = readdirSync(TESTS_DIRECTORY).flatMap((category) =>
      readdirSync(resolve(TESTS_DIRECTORY, category)).map(
        (file) => `tests/unit/checks/rules/${category}/${file}`
      )
    );
    expect(found.toSorted(byText)).toEqual(expected);

    for (const check of ALL_CHECKS) {
      const tests = readFileSync(resolve(ROOT, testPath(check)), 'utf8');
      expect(tests, check.id).toContain(`describe('${check.id}'`);
    }
  });

  it('links from each check ID to its catalog heading', () => {
    for (const { id } of ALL_CHECKS) {
      const url = new URL(checkCatalogUrl(id));
      expect(url.origin).toBe('https://github.com');
      expect(url.pathname).toBe(
        '/astiskala/adyen-web-inspector/blob/main/docs/architecture/check-catalog.md'
      );
      expect(url.hash).toBe(`#${id}`);
      expect(CATALOG.split('\n')).toContain(`### ${id}`);
    }
  });

  it('reports only declared outcomes for representative scan evidence', () => {
    const payloads = [
      makeScanPayload(),
      makeAdyenPayload(),
      makeAdyenPayload({ bundleType: 'auto' }),
      makeScanPayload({
        page: makeCheckoutPage({
          observedConfig: {
            inferred: { 'adyen-request': { countryCode: 'NL', locale: 'nl-NL' } },
          },
        }),
        documentHeaders: UNAVAILABLE_DOCUMENT_HEADERS,
      }),
    ];
    for (const payload of payloads) {
      for (const check of ALL_CHECKS) runCheck(check, payload);
    }
  });
});
