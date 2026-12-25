import {
  AccountPayRulesIdSchema,
  CurrencySchema,
  EARNINGS_SOURCES,
  earningsBaseOf,
  newId,
  payRulesFor,
  type AccountPayRules,
  type AccountPayRulesList,
  type Currency,
  type EarningsSource,
  type PayPeriod,
  type Platform,
  type PlanningAccount,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { BigSales } from './BigSales';
import { LateUnlock } from './LateUnlock';
import { MinimumPayout } from './MinimumPayout';
import { PayoutDelay } from './PayoutDelay';
import { ReportGap } from './ReportGap';

import { addPayRules, usePayRules, useRefreshPayRules, type ReportRefusal } from '@/reports/api';
import {
  parsePercent,
  percentText,
  periodLine,
  periodLineFrom,
  READ_AGAIN,
  refusalText,
  SOURCE_LABELS,
  startablePeriods,
  vatText,
} from '@/reports/model';
import '@/reports/reports.css';
import { accountLine, platformName } from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import { MONEY_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Dialog } from '@/shell/Dialog';
import '@/screens/team/team.css';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import { Empty, Failure } from '@/shell/states';

type Entry = AccountPayRulesList['accounts'][number];

const CURRENCY_NAMES: Readonly<Record<Currency, string>> = { EUR: 'Euros', USD: 'Dollars' };

/** « Euros · TVA 20 % · plateforme 20 % · rapports de fin de shift »: rules in one line. */
/** On the platform's net (ADR 0050 § 8), the VAT and the commission go unused: the line leaves them out. */
const rulesLine = (rules: AccountPayRules, platform: Platform): string =>
  (earningsBaseOf(platform, rules.earningsSource) === 'platform_net'
    ? [
        CURRENCY_NAMES[rules.currency],
        SOURCE_LABELS[rules.earningsSource].toLowerCase(),
        'net de la plateforme',
      ]
    : [
        CURRENCY_NAMES[rules.currency],
        `TVA ${percentText(rules.vatBps)}`,
        `plateforme ${percentText(rules.platformFeeBps)}`,
        SOURCE_LABELS[rules.earningsSource].toLowerCase(),
      ]
  ).join(' · ');

/**
 * The VAT the rules in force take off, when the platform reads another one on the account's sales of the last 30 days
 * (recette PARC-10): a point apart or more, on the chain that uses it (never on the platform's net). Pay follows the
 * platform's VAT (Charles, 04/12, L01-16) and the rules only fill a fortnight it read nothing on: the gap says the
 * rules are off, so the owner corrects them; it also goes to « À faire ».
 */
export function vatGapOf(
  inForce: AccountPayRules | null,
  platform: Platform,
  observedVatBps: number | null,
): { readonly rules: number; readonly read: number } | null {
  if (inForce === null || observedVatBps === null) return null;
  if (earningsBaseOf(platform, inForce.earningsSource) === 'platform_net') return null;
  if (Math.abs(inForce.vatBps - observedVatBps) < 100) return null;
  return { rules: inForce.vatBps, read: observedVatBps };
}

/**
 * The periods new rules of an account may start with (EQ-03, ADR 0084): those that have not begun (the current one too
 * for its first rules) and, for its platform's net, the fortnight its platform's latest clean check covers, begun or
 * over, as the server offers it; never one the account has rules from already.
 */
function periodsFor(entry: Entry, currentPeriod: PayPeriod, source: EarningsSource): PayPeriod[] {
  const startable = startablePeriods(currentPeriod, entry.rules.length === 0);
  const checked = source === 'detected' && entry.checkedPeriod !== null ? [entry.checkedPeriod] : [];
  return [...new Set([...checked, ...startable])]
    .filter((period) => !entry.rules.some((one) => one.fromPeriod === period))
    .toSorted((a, b) => a.localeCompare(b));
}

/**
 * Réglages › Règles de paie (EQ-03, ADR 0023), owner only: for each account, the currency, the VAT, the platform's
 * commission and where pay reads the sales, dated by period. Rules are only ever added: new rules start with a period
 * that has not begun (an account's first may start with the current one), or, to read the platform's net, with the
 * fortnight its latest clean check covers (ADR 0084); a mistake is put right by the next rules. Until an account has
 * some, its reports are refused: those accounts come first.
 */
export function PayRulesSection(): JSX.Element {
  const list = usePayRules();
  const [open, setOpen] = useState<Entry | null>(null);

  if (list.isError) {
    return (
      <section className="rp-rules">
        <Failure
          onRetry={() => {
            void list.refetch();
          }}
        />
      </section>
    );
  }
  if (list.data === undefined) {
    return (
      <section className="rp-rules" aria-busy="true" aria-label="Règles de paie">
        <div className="sc-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </section>
    );
  }

  const { currentPeriod, accounts } = list.data;
  const missing = accounts.filter((entry) => payRulesFor(entry.rules, currentPeriod) === null);
  const ordered = [...missing, ...accounts.filter((entry) => !missing.includes(entry))];

  return (
    <section className="rp-rules">
      <SettingCard title="Pour toute l’équipe">
        <MinimumPayout />
        <PayoutDelay />
        <LateUnlock />
        <BigSales />
        <ReportGap />
      </SettingCard>
      {accounts.length === 0 ? (
        // No screen creates an account yet (recette du 28/10): the text asks for nothing the page cannot do.
        <section className="nv-plate" aria-label="Par créatrice">
          <Empty
            icon={<Icon name="link" size={20} />}
            title="Aucune créatrice n’est encore reliée à une plateforme."
            action={
              <Link to="/reglages/ventes" className="nv-btn nv-btn--soft">
                Ouvrir Plateformes
              </Link>
            }
          />
        </section>
      ) : (
        <SettingCard title="Par créatrice">
          {ordered.map((entry) => (
            <AccountRules
              key={entry.account.id}
              entry={entry}
              currentPeriod={currentPeriod}
              onAdd={() => {
                setOpen(entry);
              }}
            />
          ))}
        </SettingCard>
      )}
      {open === null ? null : (
        <RulesPanel
          entry={open}
          currentPeriod={currentPeriod}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

/** One creator's account: the rules in force, what is wrong with them, and what came before or comes next, folded. */
function AccountRules({
  entry,
  currentPeriod,
  onAdd,
}: {
  entry: Entry;
  currentPeriod: PayPeriod;
  onAdd: () => void;
}): JSX.Element {
  const inForce = payRulesFor(entry.rules, currentPeriod);
  const coming = entry.rules
    .filter((one) => one.fromPeriod > currentPeriod)
    .toSorted((a, b) => a.fromPeriod.localeCompare(b.fromPeriod));
  const past = entry.rules.filter((one) => one.fromPeriod <= currentPeriod && one.id !== inForce?.id);
  const vatGap = vatGapOf(inForce, entry.account.platform, entry.observedVatBps);
  const platform = platformName(entry.account.platform);
  const label = inForce === null && coming.length === 0 ? 'Poser' : 'Changer';
  return (
    <SettingLine
      name={entry.account.creatorName}
      value={
        inForce === null
          ? `Aucune règle pour la quinzaine ${periodLine(currentPeriod)} : ses rapports sont refusés`
          : `${rulesLine(inForce, entry.account.platform)}, depuis la quinzaine ${periodLineFrom(inForce.fromPeriod, currentPeriod)}`
      }
      tone={inForce === null ? 'warn' : 'quiet'}
      hint={
        <>
          {accountLine(entry.account)}
          {vatGap === null ? null : (
            <span className="rp-account__gap" role="status">
              {`${platform} lit ${vatText(vatGap.read)} de TVA, tes règles disent ${percentText(vatGap.rules)}. La paie prend celle de ${platform} : corrige-les.`}
            </span>
          )}
          {entry.checkedPeriod === null ? null : (
            <span className="rp-account__ready">
              Ventes vérifiées : peut passer aux ventes relevées dès la quinzaine{' '}
              {periodLineFrom(entry.checkedPeriod, currentPeriod)}.
            </span>
          )}
        </>
      }
      below={
        coming.length + past.length === 0 ? null : (
          <details className="nv-disclosure nv-disclosure--flush">
            <summary>
              <span className="nv-disclosure__title">
                {coming.length === 0 ? 'Avant' : 'Ses autres règles'}
              </span>
              <span className="nv-disclosure__sum">
                {coming.length === 0
                  ? `${String(past.length)} règle${past.length > 1 ? 's' : ''} précédente${past.length > 1 ? 's' : ''}`
                  : `${String(coming.length)} à venir`}
              </span>
            </summary>
            <ul className="nv-disclosure__body rp-lines">
              {coming.map((rules) => (
                <li key={rules.id} className="rp-account__old">
                  <span className="nv-num">{rulesLine(rules, entry.account.platform)}</span>
                  <span className="rp-account__since">
                    à partir de la quinzaine {periodLineFrom(rules.fromPeriod, currentPeriod)}
                  </span>
                </li>
              ))}
              {past.map((rules) => (
                <li key={rules.id} className="rp-account__old">
                  <span className="nv-num">{rulesLine(rules, entry.account.platform)}</span>
                  <span className="rp-account__since">
                    dès la quinzaine {periodLineFrom(rules.fromPeriod, currentPeriod)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )
      }
    >
      <button
        type="button"
        className="nv-btn nv-btn--soft nv-btn--sm"
        aria-label={`${entry.account.creatorName} : ${label.toLowerCase()} les règles`}
        onClick={onAdd}
      >
        {label}
      </button>
    </SettingLine>
  );
}

/**
 * New rules for one account, in two steps: the values, then a recap to confirm, since rules never change once
 * posted. The id is made when the panel opens, so a retry records one rule.
 */
function RulesPanel({
  entry,
  currentPeriod,
  onClose,
}: {
  entry: Entry;
  currentPeriod: PayPeriod;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const refresh = useRefreshPayRules();
  const first = entry.rules.length === 0;
  const base = entry.rules[0] ?? null;
  // Only a platform that gives a net can be paid on its sales read (ADR 0050 § 8).
  const hasNet = earningsBaseOf(entry.account.platform, 'detected') === 'platform_net';
  const [source, setSource] = useState<EarningsSource>('declared');
  const periods = periodsFor(entry, currentPeriod, source);
  const [rulesId] = useState(() => newId(AccountPayRulesIdSchema));
  // Until the owner picks one, the earliest period the source allows: with « Ventes relevées », the checked
  // fortnight; back to the reports, the first period that has not begun.
  const [chosenPeriod, setFromPeriod] = useState<PayPeriod | null>(null);
  const fromPeriod =
    chosenPeriod !== null && periods.includes(chosenPeriod) ? chosenPeriod : (periods[0] ?? null);
  const backdated = source === 'detected' && fromPeriod !== null && fromPeriod <= currentPeriod;
  const [currency, setCurrency] = useState<Currency>(base?.currency ?? 'EUR');
  const [vat, setVat] = useState(base === null ? '' : String(base.vatBps / 100).replace('.', ','));
  const [fee, setFee] = useState(base === null ? '' : String(base.platformFeeBps / 100).replace('.', ','));
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<ReportRefusal | null>(null);

  // On the platform's net the VAT and the commission go unused: not asked, the rules keep the account's last ones.
  const netOnly = hasNet && source === 'detected';
  const vatBps = netOnly ? (base?.vatBps ?? 0) : parsePercent(vat);
  const feeBps = netOnly ? (base?.platformFeeBps ?? 0) : parsePercent(fee);
  const ready = fromPeriod !== null && vatBps !== null && feeBps !== null;

  const confirm = useConfirmAgain();

  const send = async (): Promise<void> => {
    if (!ready || busy) return;
    setBusy(true);
    setRefusal(null);
    const outcome = await addPayRules({
      id: rulesId,
      platformAccountId: entry.account.id,
      fromPeriod,
      currency,
      vatBps,
      platformFeeBps: feeBps,
      earningsSource: source,
    });
    setBusy(false);
    if (outcome.kind === 'reauth') {
      // Nothing was written: the password and the code, then the same rules again.
      confirm.ask(() => {
        void send();
      });
      return;
    }
    if (outcome.kind === 'ok') {
      await refresh();
      onClose();
      return;
    }
    if (outcome.kind === 'refused' && READ_AGAIN.has(outcome.code)) await refresh();
    setRefusal(outcome);
    setStep('edit');
  };

  return (
    <Dialog
      title={first ? 'Poser les règles de paie' : 'Nouvelles règles de paie'}
      lead={<AccountLead account={entry.account} />}
      busy={busy}
      onClose={onClose}
    >
      {step === 'confirm' && ready ? (
        <div className="tm-dialog__body">
          <div className="rp-recap nv-enter">
            <p className="nv-eyebrow">À partir de la quinzaine {periodLineFrom(fromPeriod, currentPeriod)}</p>
            <dl className="rp-recap__list">
              <div>
                <dt>Devise</dt>
                <dd>{CURRENCY_NAMES[currency]}</dd>
              </div>
              {netOnly ? (
                <div>
                  <dt>TVA et commission</dt>
                  <dd>Sans effet</dd>
                </div>
              ) : (
                <>
                  <div>
                    <dt>TVA</dt>
                    <dd className="nv-num">{percentText(vatBps)}</dd>
                  </div>
                  <div>
                    <dt>Commission de la plateforme</dt>
                    <dd className="nv-num">{percentText(feeBps)}</dd>
                  </div>
                </>
              )}
              <div>
                <dt>Source des ventes</dt>
                <dd>{SOURCE_LABELS[source]}</dd>
              </div>
            </dl>
          </div>
          {backdated ? (
            <p className="tm-warn nv-enter">
              {fromPeriod < currentPeriod
                ? 'Cette quinzaine est déjà finie'
                : 'Cette quinzaine a déjà commencé'}
              {'\u00a0'}: ses relevés en brouillon seront recalculés sur les ventes relevées, et les ventes
              déclarées dans ses rapports ne compteront plus.
            </p>
          ) : null}
          <p className="tm-hint">
            Ces règles ne changeront plus. Une erreur se corrige par de nouvelles règles à une quinzaine
            suivante.
          </p>
          {confirm.prompt({ lead: MONEY_LEAD, onBusyChange: setBusy }) ?? (
            <div className="tm-dialog__foot">
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={busy}
                onClick={() => {
                  setStep('edit');
                }}
              >
                Modifier
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--neon"
                data-autofocus
                disabled={busy}
                aria-busy={busy}
                onClick={() => {
                  void send();
                }}
              >
                {busy ? 'Enregistrement…' : 'Poser ces règles'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <form
          className="tm-dialog__body"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (ready) setStep('confirm');
          }}
        >
          <div className="nv-field tm-field">
            <span className="nv-field__label" id={`${id}-source`}>
              Source des ventes
            </span>
            <div className="tm-choices" role="radiogroup" aria-labelledby={`${id}-source`}>
              {EARNINGS_SOURCES.map((one) => (
                <button
                  key={one}
                  type="button"
                  role="radio"
                  className="nv-chip"
                  aria-checked={source === one}
                  disabled={one === 'detected' && !hasNet}
                  onClick={() => {
                    setSource(one);
                    setRefusal(null);
                  }}
                >
                  {SOURCE_LABELS[one]}
                </button>
              ))}
            </div>
            <p className="tm-hint">
              {!hasNet
                ? 'Cette plateforme ne donne pas de net : la paie de ce compte lit les rapports validés.'
                : source === 'declared'
                  ? 'La paie lit les rapports de fin de shift validés.'
                  : 'La paie lit les ventes relevées chez la plateforme, à son net : ni TVA ni commission à retirer. Chacune va au chatteur relié qui était en poste, qui ne déclare plus ses ventes.'}
            </p>
          </div>

          <div className="nv-field tm-field">
            <label className="nv-field__label" htmlFor={`${id}-from`}>
              À partir de la quinzaine
            </label>
            {periods.length === 0 ? (
              <p className="tm-hint tm-hint--error">
                Les prochaines quinzaines ont déjà leurs règles : rien à poser avant elles.
              </p>
            ) : (
              <Select
                id={`${id}-from`}
                value={fromPeriod ?? ''}
                autofocus
                options={periods.map((period) => ({
                  value: period,
                  label: periodLineFrom(period, currentPeriod),
                  ...(source === 'detected' && period === entry.checkedPeriod
                    ? { hint: 'vérifiée' }
                    : period === currentPeriod
                      ? { hint: 'en cours' }
                      : {}),
                }))}
                onChange={(value) => {
                  setFromPeriod(periods.find((period) => period === value) ?? null);
                }}
              />
            )}
            <p className="tm-hint">
              {source === 'detected' && entry.checkedPeriod !== null
                ? 'Les ventes relevées peuvent partir de la quinzaine vérifiée, tant qu’aucune quinzaine n’est clôturée depuis.'
                : source === 'detected'
                  ? // The server asks a clean check for any start (assertSourceSwitchable): said before the password (L08-M04).
                    'Les ventes relevées demandent d’abord une vérification de fiabilité propre sur une quinzaine entière, dans Réglages › Plateformes. Sans elle, elles ne peuvent pas être posées.'
                  : first
                    ? 'Les premières règles d’un compte peuvent partir de la quinzaine en cours.'
                    : 'De nouvelles règles partent d’une quinzaine qui n’a pas commencé.'}
            </p>
          </div>

          <div className="nv-field tm-field">
            <span className="nv-field__label" id={`${id}-currency`}>
              Devise des ventes
            </span>
            <div className="tm-choices" role="radiogroup" aria-labelledby={`${id}-currency`}>
              {CurrencySchema.options.map((one) => (
                <button
                  key={one}
                  type="button"
                  role="radio"
                  className="nv-chip"
                  aria-checked={currency === one}
                  onClick={() => {
                    setCurrency(one);
                  }}
                >
                  {CURRENCY_NAMES[one]}
                </button>
              ))}
            </div>
          </div>

          {netOnly ? null : (
            <div className="tm-pair">
              <Percent
                id={`${id}-vat`}
                label="TVA"
                hint="Retirée du brut, après la conversion en euros."
                value={vat}
                invalid={touched && vatBps === null}
                onChange={setVat}
              />
              <Percent
                id={`${id}-fee`}
                label="Commission de la plateforme"
                hint="Ce que la plateforme garde sur le hors-taxe."
                value={fee}
                invalid={touched && feeBps === null}
                onChange={setFee}
              />
            </div>
          )}

          {refusal === null ? null : (
            <p className="tm-warn sc-refusal nv-swap" role="alert">
              {refusal.kind === 'failed'
                ? 'Le serveur ne répond pas : rien n’a été enregistré. Réessaie dans un instant.'
                : refusalText(refusal)}
            </p>
          )}

          <div className="tm-dialog__foot">
            <button type="button" className="nv-btn nv-btn--plain" onClick={onClose}>
              Annuler
            </button>
            <button
              type="submit"
              className="nv-btn nv-btn--neon"
              disabled={periods.length === 0 || (source === 'detected' && entry.checkedPeriod === null)}
            >
              Vérifier
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function AccountLead({ account }: { account: PlanningAccount }): JSX.Element {
  return (
    <>
      <span className="rp-lead__who">{account.creatorName}</span>
      <span className="rp-lead__sep"> · </span>
      <span className="rp-lead__account">{accountLine(account)}</span>
    </>
  );
}

function Percent({
  id,
  label,
  hint,
  value,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <div className="nv-field tm-field" data-invalid={invalid ? 'true' : undefined}>
      <label className="nv-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="tm-percent">
        <input
          id={id}
          className="nv-field__control nv-glass nv-num"
          inputMode="decimal"
          autoComplete="off"
          placeholder="20"
          value={value}
          aria-invalid={invalid}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        %
      </div>
      <p className={invalid ? 'tm-hint tm-hint--error' : 'tm-hint'}>
        {invalid ? 'Un taux entre 0 et 100, comme 20 ou 5,5.' : hint}
      </p>
    </div>
  );
}
