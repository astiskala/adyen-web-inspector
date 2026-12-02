import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_CHECKS } from '../../../src/checks/index';
import { checkCatalogUrl } from '../../../src/shared/check-catalog';
import { runCheck } from '../checks/requireCheck';
import {
  makeAdyenPayload,
  makeCheckoutPage,
  makeScanPayload,
  UNAVAILABLE_DOCUMENT_HEADERS,
} from '../../fixtures/makeScanPayload';

const CATALOG_PATH = resolve(process.cwd(), 'docs/architecture/check-catalog.md');
const CATALOG = readFileSync(CATALOG_PATH, 'utf8');
const CATALOG_LINES = CATALOG.split('\n');

interface CatalogEntry {
  readonly category: string;
  readonly id: string;
  readonly explanation: string;
  readonly outcomes: readonly string[];
  readonly source: string;
}

function readEntries(): CatalogEntry[] {
  return CATALOG.split(/^## /m)
    .slice(1)
    .flatMap((section) => {
      const [heading = '', ...rules] = section.split(/^### /m);
      const category = heading.split('\n')[0]?.toLowerCase().replaceAll(' ', '-') ?? '';
      return rules.map((rule) => {
        const [id = '', ...lines] = rule.split('\n');
        const [explanation = '', references = ''] = lines.join('\n').split('\n**Outcomes:** ');
        const [outcomes = ''] = references.split(' · ');
        return {
          category,
          id,
          explanation: explanation.trim(),
          outcomes: outcomes.split(', '),
          source: /\[Source\]\(([^)]+)\)/.exec(references)?.[1] ?? '',
        };
      });
    });
}

const ENTRIES = readEntries();

function byText(a: string, b: string): number {
  return a.localeCompare(b);
}

describe('check catalog', () => {
  it('documents each registered check exactly once in its category', () => {
    expect(ENTRIES.map(({ id, category }) => `${category}/${id}`).toSorted(byText)).toEqual(
      ALL_CHECKS.map(({ id, category }) => `${category}/${id}`).toSorted(byText)
    );
    expect(new Set(ENTRIES.map(({ id }) => id)).size).toBe(ENTRIES.length);
  });

  it('links from each check ID to its catalog heading and from there to its implementation', () => {
    for (const { id } of ALL_CHECKS) {
      const url = new URL(checkCatalogUrl(id));
      expect(url.origin).toBe('https://github.com');
      expect(url.pathname).toBe(
        '/astiskala/adyen-web-inspector/blob/main/docs/architecture/check-catalog.md'
      );
      expect(url.hash).toBe(`#${id}`);
      expect(CATALOG_LINES).toContain(`### ${id}`);
    }

    for (const entry of ENTRIES) {
      expect(entry.explanation, entry.id).not.toBe('');
      expect(entry.source, entry.id).toMatch(/^\.\.\/\.\.\/src\/checks\/[a-z\d-]+\.ts$/);
      const source = readFileSync(resolve(dirname(CATALOG_PATH), entry.source), 'utf8');
      const declaredIds = source
        .matchAll(/\.add\(\s*'([a-z\d-]+)'/g)
        .map((match) => match[1])
        .toArray();
      expect(declaredIds, entry.source).toContain(entry.id);
    }
  });

  it('lists only valid, distinct outcomes and classifies every notice', () => {
    for (const { id, outcomes } of ENTRIES) {
      const severities = outcomes.map((outcome) => outcome.split(' ')[0]);
      expect(new Set(severities).size, id).toBe(outcomes.length);
      for (const outcome of outcomes) {
        expect(outcome, id).toMatch(
          /^(?:`(?:pass|fail|info|skip)`|`warn`(?: \((?:high|low)\))?|`notice` \((?:low|manual|low or manual)\))$/
        );
      }
    }
  });

  it('covers severities and notice impact produced by representative scan evidence', () => {
    const byId = new Map(ENTRIES.map((entry) => [entry.id, entry]));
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
      for (const check of ALL_CHECKS) {
        const result = runCheck(check, payload);
        const match = byId
          .get(check.id)
          ?.outcomes.find((outcome) => outcome.startsWith(`\`${result.severity}\``));
        expect(match, check.id).toBeDefined();
        if (result.severity === 'notice') {
          expect(match, check.id).toContain(result.impact === 'low' ? 'low' : 'manual');
        }
      }
    }
  });
});
