import type { JSX, TargetedSubmitEvent } from 'preact';
import { useState } from 'preact/hooks';
import { cssModule } from '../../popup/components/css-module.js';
import { checkApplePayDomain } from './apple-pay-domain.js';
import styles from './panel.module.css';

const s = cssModule(styles);
type Diagnostic = Awaited<ReturnType<typeof checkApplePayDomain>>;
const DIAGNOSTIC_LABELS: Readonly<Record<Diagnostic['status'], string>> = {
  pass: 'File check passed',
  fail: 'File check failed',
  inconclusive: 'Inconclusive',
};

/**
Provides a manual Apple Pay domain check that is independent of the scan and health score.
*/
export function WalletsTab(): JSX.Element {
  const [isChecking, setIsChecking] = useState(false);
  const [diagnostic, setDiagnostic] = useState<Diagnostic | null>(null);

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
      <section class={s('card')}>
        <h2>Apple Pay domain</h2>
        <p class="muted" id="apple-pay-domain-help">
          Enter the exact hostname you registered, which can differ from the top page if checkout is
          embedded. This checks what Chrome can retrieve, not whether Apple has verified the domain.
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
                aria-describedby="apple-pay-domain-help"
              />
            </label>
            <label>
              <span>Apple Pay certificate</span>
              <select name="certificate" required>
                <option value="">Select a certificate</option>
                <option value="adyen">Adyen’s certificate (live)</option>
                <option value="own">Merchant’s own certificate</option>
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
