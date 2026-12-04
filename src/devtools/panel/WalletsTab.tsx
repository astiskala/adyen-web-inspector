import type { JSX, TargetedSubmitEvent } from 'preact';
import { useState } from 'preact/hooks';
import { cssModule } from '../../popup/components/css-module.js';
import { FindingGrid, SuccessGrid } from '../../popup/components/ScanTables.js';
import { buildFindingProjection } from '../../shared/export-report.js';
import type { ScanResult } from '../../shared/types.js';
import { checkApplePayDomain, suggestApplePayDomain } from '../../shared/apple-pay-domain.js';
import styles from './panel.module.css';

const s = cssModule(styles);
type Diagnostic = Awaited<ReturnType<typeof checkApplePayDomain>>;
const DIAGNOSTIC_LABELS: Readonly<Record<Diagnostic['status'], string>> = {
  pass: 'File check passed',
  fail: 'File check failed',
  inconclusive: 'Inconclusive',
};

/**
What the last scan observed of each wallet, frame by frame, and the results of the wallet checks.
*/
function WalletScan({ result }: { readonly result: ScanResult }): JSX.Element {
  const { summaries, issueGroups, successfulChecks } = buildFindingProjection(result).wallets;
  if (summaries.length === 0) {
    return (
      <section class={s('card')}>
        <h2>Wallets in the last scan</h2>
        <p class="muted">
          The last scan observed no Apple Pay or Google Pay on this page. A wallet counts once the
          page creates its component or Adyen Web reports it in its analytics.
        </p>
      </section>
    );
  }
  return (
    <>
      <section class={s('card')}>
        <h2>Wallets in the last scan</h2>
        {summaries.map(({ title, facts }) => (
          <table class="dataGrid" key={title} aria-label={title}>
            <caption>{title}</caption>
            <tbody>
              {facts.map(({ label, value }) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </section>
      <section class={s('card')}>
        <h2>Wallet checks</h2>
        {issueGroups.length === 0 && (
          <p class="muted">No wallet findings in the checks that ran.</p>
        )}
        {issueGroups.map((group) => (
          <FindingGrid key={group.status} issues={group.issues} label={group.label} />
        ))}
        {successfulChecks.length > 0 && (
          <SuccessGrid checks={successfulChecks} label="Successful wallet checks" />
        )}
      </section>
    </>
  );
}

/**
Provides a manual Apple Pay domain check that never affects the health score. The tab's scan
result, when there is one, only suggests the hostname and certificate; nothing is requested
until the form is submitted.
*/
export function WalletsTab({ result }: { readonly result: ScanResult | null }): JSX.Element {
  const [isChecking, setIsChecking] = useState(false);
  const [diagnostic, setDiagnostic] = useState<Diagnostic | null>(null);
  const { candidates, certificate: suggestedCertificate } = suggestApplePayDomain(
    result?.payload ?? null
  );
  const [suggested, ...others] = candidates;

  function submit(event: TargetedSubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const hostname = form.get('hostname');
    const certificate = form.get('certificate');
    if (typeof hostname !== 'string' || (certificate !== 'own' && certificate !== 'adyen')) {
      return;
    }
    setIsChecking(true);
    setDiagnostic(null);
    void (async (): Promise<void> => {
      setDiagnostic(await checkApplePayDomain(hostname, certificate));
      setIsChecking(false);
    })();
  }

  return (
    <div class={s('tabContent')}>
      {result !== null && <WalletScan result={result} />}
      <section class={s('card')}>
        <h2>Apple Pay domain</h2>
        <p class="muted" id="apple-pay-domain-help">
          Enter the exact hostname you registered, which can differ from the top page if checkout is
          embedded. This checks what Chrome can retrieve, not whether Apple has verified the domain.{' '}
          {suggested === undefined
            ? 'After a scan, the hostname is filled in with a best guess where the scan shows one.'
            : `The hostname is a best guess from the last scan, taken from ${suggested.basis}; change it if you registered another one.`}
          {others.length > 0 &&
            ` Other hostnames in that scan: ${others.map(({ hostname }) => hostname).join(', ')}.`}
        </p>
        <form onSubmit={submit}>
          <fieldset class={s('walletForm')} disabled={isChecking}>
            <label>
              <span>Registered hostname</span>
              <input
                name="hostname"
                required
                maxLength={253}
                autoCapitalize="none"
                autoComplete="off"
                spellcheck={false}
                placeholder="checkout.example.com"
                defaultValue={suggested?.hostname ?? ''}
                aria-describedby="apple-pay-domain-help"
              />
            </label>
            <label>
              <span>Apple Pay certificate</span>
              <select name="certificate" required>
                <option value="">Select a certificate</option>
                <option value="adyen">Adyen’s certificate (live)</option>
                <option value="own" selected={suggestedCertificate === 'own'}>
                  Merchant’s own certificate
                </option>
              </select>
            </label>
            <button class="btn btnPrimary" type="submit">
              Check Apple Pay domain
            </button>
          </fieldset>
        </form>
        <div role="status">
          {isChecking && <p>Checking the association file…</p>}
          {diagnostic !== null && (
            <p>
              <strong>{DIAGNOSTIC_LABELS[diagnostic.status]}:</strong> {diagnostic.message}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
