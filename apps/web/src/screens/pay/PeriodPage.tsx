import {
  payPeriodLastDay,
  PayPeriodSchema,
  type CommissionStatement,
  type Me,
  type PayPeriod,
  type PayPeriodBlock,
  type PayrollPeriod,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useState, type JSX, type ReactNode } from 'react';

import { CloseDialog } from './CloseDialog';
import { HeldSalesPanel } from './HeldSalesPanel';
import { NextPayoutCard } from './NextPayoutCard';
import { PayNav } from './PayNav';
import { PayPrerequisiteNote } from './PayPrerequisiteNote';
import { SaleClaimsPanel } from './SaleClaimsPanel';
import { SalesToGivePanel } from './SalesToGivePanel';
import { StatementDialog } from './StatementDialog';
import { StatementGlance, papersText } from './StatementGlance';
import {
  useAgencySettingsDown,
  useAgencyToday,
  useCurrentPeriod,
  usePayNames,
  usePeriodBlock,
  useShownPeriod,
  type PayMember,
  type PayNames,
  type PeriodBlock,
} from './data';
import { Chip, Delta, Empty, Gauge, Loading, PayoutHoldLine, PeriodArrows, Unreachable } from './parts';
import {
  answeredValidation,
  cutText,
  cutValidations,
  endValidations,
  queueValidations,
} from './validation-queue';

import {
  useLatestPayPeriod,
  usePayPeriod,
  useRefreshPayroll,
  validateStatement,
  type PayRefusal,
} from '@/payroll/api';
import {
  amountWhat,
  besidesLine,
  blockedText,
  carryLine,
  carryWhat,
  changeBps,
  computedText,
  dayMonthText,
  daysLeft,
  gaugePercent,
  lateWords,
  rateOverdue,
  momentAt,
  opensOn,
  payRefusalText,
  periodHeadOf,
  phaseChip,
  phaseOf,
  rateText,
  roundAmountText,
  rowChips,
  salesSplit,
  sameStageOf,
  statementsCsv,
  stopsThePeriod,
  tierAt,
  validatable,
  whoName,
  type RefusalNames,
  type Share,
} from '@/payroll/model';
import { useAppHold, type HoldResult } from '@/reports/Hold';
import '@/payroll/pay.css';
import '@/reports/reports.css';
import {
  amountText,
  awaitsDecision,
  followingPeriod,
  gapWaits,
  percentText,
  periodLine,
  previousPeriod,
  signedAmountText,
} from '@/reports/model';
import { accountLine, platformName } from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import { dayOf, longDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import '@/screens/team/team.css';
import { MONEY_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { FirstPayoutList, useFirstPayoutGaps } from '@/setup/FirstPayoutCard';
import { gapCount } from '@/setup/first-payout';
import { Avatar } from '@/shell/Avatar';
import { Dialog } from '@/shell/Dialog';
import { Fold, openFoldOf } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { Answer } from '@/shell/answer/Answer';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { useBesideList } from '@/shell/useBesideList';

/**
 * Paie › Quinzaine (EQ-05, ADR 0024): one period, the money first — what to pay once it has ended, the team's net and
 * its forecast while it runs — then a row per member. The drafts are checked by default and validated one by one in
 * the members' order; the first validation closes the period for the team (ADR 0032) and says so before. What blocks
 * a period is said above its rows, with what lifts it, and nothing can be validated meanwhile.
 */
export function PeriodPage({
  user,
  chosen,
  member = null,
  onPeriod,
}: {
  user: Me;
  chosen: PayPeriod | null;
  /** The member whose statement opens once the period is read: « Son relevé » on his record in Équipe (EQ-11). */
  member?: string | null;
  onPeriod: (period: PayPeriod | null) => void;
}): JSX.Element {
  const period = useShownPeriod(chosen, user.role === 'owner');
  return (
    <PeriodView key={period ?? 'none'} user={user} period={period} member={member} onPeriod={onPeriod} />
  );
}

/** A validation that stopped on a refusal of the whole period, while the period reads the same. */
interface Stopped {
  readonly refusal: PayRefusal;
  readonly seen: string;
}

/** What a period's statements are: a refusal said about them holds until one of them changes. */
/** Where « Voir les ventes de ce shift » scrolls to. */
const GIVE_ANCHOR = 'py-give';
/** Where « N papiers manquent » leads. */
const PAPERS_ANCHOR = 'py-papers';
/** Wide enough for the statements, their boxes and their amounts beside one member's money. */
const GLANCE = '(min-width: 1180px)';

/** Opens the line `id` is folded in and brings it into view. */
function showFold(id: string): void {
  const target = document.getElementById(id);
  openFoldOf(target);
  target?.closest('details')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** After a batch, the period read once more so late: another validator's last validations land without a reload. */
const SETTLE_READ_MS = 4_000;

/** Statements another validator validated while this batch left (recette L08-E08): said once, never a refusal. */
const alreadyText = (count: number): string =>
  count === 0
    ? ''
    : count === 1
      ? '1 relevé était déjà validé par un autre valideur.'
      : `${String(count)} relevés étaient déjà validés par un autre valideur.`;

const stateOf = (period: PayrollPeriod): string =>
  `${period.closing?.closedAt ?? ''}|${period.statements.map((one) => `${one.id}:${String(one.revision)}:${one.status}`).join(',')}`;

function PeriodView({
  user,
  period,
  member,
  onPeriod,
}: {
  user: Me;
  period: PayPeriod | null;
  member: string | null;
  onPeriod: (period: PayPeriod | null) => void;
}): JSX.Element {
  const owner = user.role === 'owner';
  const me = { id: user.id, name: user.name };
  const now = useNow();
  const today = useAgencyToday();
  const current = useCurrentPeriod();
  const down = useAgencySettingsDown();
  const read = usePayPeriod(period);
  const before = usePayPeriod(period === null ? null : previousPeriod(period));
  const names = usePayNames(period, true);
  // Every gap before the first transfer, on top of Paie (recette PARC-01): the owner's alone.
  const firstPayout = useFirstPayoutGaps(owner);
  const data = read.data?.period === period ? read.data : undefined;
  const previous =
    before.data?.period === (period === null ? null : previousPeriod(period)) ? before.data : undefined;
  const block = usePeriodBlock(data);
  const appHold = useAppHold();
  const confirm = useConfirmAgain();
  const refresh = useRefreshPayroll();
  const latest = useLatestPayPeriod();
  // What is ticked: everything for the owner, nothing for a manager (recette MAN-11: the first statement validated
  // closes the fortnight for the whole team, a gesture never prepared for him); `flipped` are the ones changed since.
  const [choice, setChoice] = useState<{
    readonly byDefault: boolean;
    readonly flipped: ReadonlySet<string>;
  }>(() => ({ byDefault: owner, flipped: new Set() }));
  const isChecked = (id: string): boolean => choice.byDefault !== choice.flipped.has(id);
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [refusals, setRefusals] = useState<ReadonlyMap<string, PayRefusal>>(new Map());
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const beside = useBesideList(GLANCE);
  const [seenId, setSeenId] = useState<string | null>(null);
  const [closing, setClosing] = useState<readonly CommissionStatement[] | null>(null);
  const [opened, setOpened] = useState<{ readonly id: string; readonly paying: boolean } | null>(null);
  // « Voir les ventes de ce shift » opens « Donner une vente » again on that day (ADR 0101 § 19).
  const [giveFrom, setGiveFrom] = useState<{ readonly day: string; readonly opened: number } | null>(null);
  // The statement asked from a member's record: opened once the period is read, or said missing (EQ-11).
  const [asked, setAsked] = useState(member);
  const [absent, setAbsent] = useState<string | null>(null);
  // A batch of validations the page was left during, said once the period is read again (recette COUV-13).
  const [cut, setCut] = useState<number | null>(null);
  const [cutRead, setCutRead] = useState(false);
  if (!cutRead && data !== undefined) {
    setCutRead(true);
    setCut(cutValidations(data.period, data.statements));
  }
  // The validations leave one by one: leaving the page while they do asks first.
  const underWay = sending.size > 0;
  useEffect(() => {
    if (!underWay) return;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [underWay]);
  if (asked !== null && data !== undefined) {
    const theirs = data.statements.find((one) => one.memberId === asked);
    setAsked(null);
    if (theirs === undefined) setAbsent(asked);
    else setOpened({ id: theirs.id, paying: false });
  }

  const rows =
    data?.statements.toSorted((a, b) =>
      names.member(a.memberId).name.localeCompare(names.member(b.memberId).name, 'fr'),
    ) ?? [];
  const stop =
    stopped !== null && data !== undefined && stopped.seen === stateOf(data) ? stopped.refusal : null;
  // Pay could not compute the period at its last try: its figures are out of date, nothing validates on them.
  const computing = data?.blocked ?? null;
  const blocked = computing !== null || block !== null || stop !== null;
  const pickable = data === undefined || blocked ? [] : validatable({ ended: data.ended, statements: rows });
  const chosen = pickable.filter((one) => isChecked(one.id) && !sending.has(one.id));
  const reread = rows.find((one) => {
    const refusal = refusals.get(one.id);
    return refusal?.kind === 'refused' && refusal.code === 'commission_statement_changed_conflict';
  });
  const refusalNames = (statement?: CommissionStatement): RefusalNames => ({
    memberName: (memberId) => names.member(memberId).name,
    ...(statement === undefined ? {} : { statement }),
  });

  /**
   * Validates `batch` one by one, in order: each refusal stays on its row, one of the period's stops the rest. When
   * the page goes away, all at once instead: a closed tab sends only what left before it closed (recette 27/11, C4).
   */
  const run = async (batch: readonly CommissionStatement[], leaving = false) => {
    const ids: ReadonlySet<string> = new Set(batch.map((one) => one.id));
    setRefusals((was) => new Map([...was].filter(([id]) => !ids.has(id))));
    let done = 0;
    // Validated by another validator meanwhile (recette L08-E08): said, never counted as a refusal.
    let already = 0;
    const refused: [CommissionStatement, PayRefusal][] = [];
    let halted: PayRefusal | null = null;
    // What the password and the code must be given again for (EQ-15): the rest of the batch, from the first refused.
    let unconfirmed: readonly CommissionStatement[] = [];
    if (data !== undefined) queueValidations(data.period, [...ids]);
    setCut(null);
    const sentNow = leaving ? batch.map((one) => validateStatement(one.id, one.revision)) : null;
    for (const [index, one] of batch.entries()) {
      const outcome = await (sentNow?.[index] ?? validateStatement(one.id, one.revision));
      if (outcome.kind === 'ok' || outcome.kind === 'refused') answeredValidation(one.id);
      if (outcome.kind === 'ok') {
        done += 1;
        continue;
      }
      if (outcome.kind === 'reauth') {
        unconfirmed = batch.slice(index);
        break;
      }
      // Already validated by someone else: validating twice does nothing more, the period reads again.
      if (outcome.kind === 'refused' && outcome.code === 'commission_statement_status_conflict') {
        already += 1;
        continue;
      }
      if (stopsThePeriod(outcome)) {
        halted = outcome;
        break;
      }
      refused.push([one, outcome]);
    }
    endValidations();
    await refresh();
    // Another validator may still be at it (recette L08-E08): what he validates just after this read lands without a
    // reload, a few seconds later, not at the next minute's read.
    window.setTimeout(() => {
      void refresh();
    }, SETTLE_READ_MS);
    setRefusals(
      (was) => new Map([...was, ...refused.map(([one, refusal]): [string, PayRefusal] => [one.id, refusal])]),
    );
    if (halted !== null && data !== undefined) {
      // The stop holds until the period changes from what it is now, after the validations that passed: never from
      // what it was before they were sent, which would hide it at once.
      const now = await latest(data.period);
      setStopped({ refusal: halted, seen: stateOf(now ?? data) });
    }
    setSending(new Set());
    return { done, already, refused, halted, unconfirmed };
  };

  const validate = (batch: readonly CommissionStatement[]): void => {
    if (batch.length === 0 || data === undefined) return;
    if (data.closing === null) {
      setClosing(batch);
      return;
    }
    // The password and the code at the click, before the countdown, never after it (recette navigation PARC-02).
    confirm.askFirst(() => {
      hold(batch);
    });
  };

  /** Validates `batch` after the app's hold, then says what passed and what did not, the first closing included. */
  const hold = (batch: readonly CommissionStatement[]): void => {
    const count = batch.length;
    const sum = amountText(
      batch.reduce((total, one) => total + one.payableMinor, 0),
      'EUR',
    );
    const [only] = batch;
    setSending(new Set(batch.map((one) => one.id)));
    appHold.hold(
      {
        title:
          count === 1 && only !== undefined
            ? `Validation du relevé de ${names.member(only.memberId).name}`
            : `Validation de ${String(count)} relevés`,
        text: `${sum} à verser`,
        onCancel: () => {
          setSending(new Set());
        },
      },
      async (leaving): Promise<HoldResult> => {
        const { done, already, refused, halted, unconfirmed } = await run(batch, leaving);
        if (unconfirmed.length > 0) {
          // The island says it, and its « Confirmer » opens the prompt: never both at once, the island would cover
          // the dialog's fields on a phone.
          const again = () => {
            confirm.ask(() => {
              hold(unconfirmed);
            });
          };
          return {
            ok: false,
            title:
              done === 0
                ? 'Pas encore validé'
                : `${String(done)} validé${done > 1 ? 's' : ''}, la suite attend`,
            text: 'Confirme ton mot de passe et ton code pour valider la suite.',
            action: { label: 'Confirmer', run: again },
          };
        }
        const [first] = refused;
        if (first === undefined && halted === null)
          return {
            ok: true,
            title:
              done === 0 && already > 0
                ? 'Déjà validé'
                : done === 1
                  ? 'Relevé validé'
                  : `${String(done)} relevés validés`,
            text: done === 0 ? alreadyText(already) : [sum, alreadyText(already)].filter(Boolean).join(' · '),
          };
        const left = count - done;
        return {
          ok: false,
          title:
            done === 0
              ? 'Rien n’a été validé'
              : `${String(done)} validé${done > 1 ? 's' : ''}, ${String(left)} non validé${left > 1 ? 's' : ''}`,
          text:
            halted !== null
              ? payRefusalText(halted, refusalNames())
              : first === undefined
                ? ''
                : `${names.member(first[0].memberId).name} : ${payRefusalText(first[1], refusalNames(first[0]))}`,
        };
      },
    );
  };

  const openedStatement = opened === null ? undefined : rows.find((one) => one.id === opened.id);
  const previousNet = (memberId: string): number | null =>
    previous?.statements.find((one) => one.memberId === memberId)?.netMinor ?? null;

  const missing = firstPayout === null ? 0 : gapCount(firstPayout);
  const papersOf = (memberId: string): number =>
    firstPayout?.members.find((one) => one.memberId === memberId)?.gaps.length ?? 0;
  // The screen's one neon, beside the amount it acts on: what a refusal asks to read again, what is ticked to
  // validate, else the papers that hold every transfer back.
  const action =
    reread !== undefined ? (
      <button
        type="button"
        className="nv-btn nv-btn--neon"
        onClick={() => {
          setOpened({ id: reread.id, paying: false });
        }}
      >
        Relire le relevé de {names.member(reread.memberId).name}
      </button>
    ) : pickable.length > 0 ? (
      <button
        type="button"
        className="nv-btn nv-btn--neon"
        disabled={chosen.length === 0}
        onClick={() => {
          validate(chosen);
        }}
      >
        {chosen.length === 0 ? 'Valider' : `Valider (${String(chosen.length)})`}
      </button>
    ) : missing > 0 && !blocked ? (
      <button
        type="button"
        className="nv-btn nv-btn--neon"
        onClick={() => {
          showFold(PAPERS_ANCHOR);
        }}
      >
        Compléter les dossiers
      </button>
    ) : null;

  const head = (
    <PageHeader
      eyebrow="Paie"
      title="Quinzaine"
      tabs={<PayNav user={user} period={period} />}
      controls={
        period === null ? undefined : (
          <PeriodArrows period={period} current={current} onPeriod={onPeriod} named />
        )
      }
    />
  );

  if (period === null && down !== null)
    return (
      <Page className="py-page">
        {head}
        <div className="py-board">
          <Panel className="nv-enter">
            <Unreachable what="la quinzaine en cours" onRetry={down} />
          </Panel>
        </div>
      </Page>
    );
  if (period === null || (data === undefined && !read.isError)) {
    return (
      <Page className="py-page">
        {head}
        <div className="py-board">
          <Panel className="py-sum">
            <Loading rows={1} />
          </Panel>
          <Panel>
            <Loading />
          </Panel>
        </div>
      </Page>
    );
  }
  if (data === undefined) {
    return (
      <Page className="py-page">
        {head}
        <div className="py-board">
          <Panel>
            <Unreachable
              what="la quinzaine"
              onRetry={() => {
                void read.refetch();
              }}
            />
          </Panel>
        </div>
      </Page>
    );
  }

  const ended = data.ended;
  const sameStage = sameStageOf(rows, ended);
  const seen = beside ? (rows.find((one) => one.id === seenId) ?? rows[0]) : undefined;
  const allChecked =
    pickable.length > 0 && chosen.length === pickable.filter((one) => !sending.has(one.id)).length;

  const standing = standingOf(data, owner);

  return (
    <Page className="py-page">
      {head}
      <div className="py-board">
        {standing === null ? null : <p className="py-quiet">{standing}</p>}
        <Summary
          data={data}
          stale={computing !== null}
          previous={previous}
          names={names}
          me={me}
          now={now}
          rate={block?.kind === 'rate_missing'}
          missing={missing}
          action={action}
        />
        {/* The money that comes in, beside the one that goes out: only while the period shown is now's or the last. */}
        {owner &&
        data.window !== null &&
        current !== null &&
        (data.period === current || data.period === previousPeriod(current)) ? (
          <NextPayoutCard zone={data.window.timeZone} />
        ) : null}
        <div className="py-cols" data-beside={seen === undefined ? undefined : 'true'}>
          <Panel
            className="py-statements nv-enter"
            // A title, not an eyebrow alone, as every card of Paie (recette visuelle 16/11, GES-07).
            title={
              ended || data.beforeFirstClosing ? 'Relevés de commissions' : 'À ce jour, membre par membre'
            }
            actions={
              rows.length === 0 ? undefined : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  onClick={() => {
                    downloadCsv(data, names);
                  }}
                >
                  Exporter (CSV)
                </button>
              )
            }
          >
            <div className="rp-sec">
              {computing !== null ? (
                <ComputingNotice
                  block={computing}
                  owner={owner}
                  names={names}
                  zone={data.window?.timeZone ?? null}
                />
              ) : block !== null ? (
                <BlockNotice block={block} zone={data.window?.timeZone ?? null} now={now} owner={owner} />
              ) : stop !== null ? (
                <StopNotice
                  refusal={stop}
                  text={payRefusalText(stop, refusalNames())}
                  onPeriod={onPeriod}
                  onRetry={() => {
                    setStopped(null);
                  }}
                />
              ) : null}
              {absent === null ? null : (
                <p className="py-quiet">Pas de relevé de {names.member(absent).name} sur cette quinzaine.</p>
              )}
              {cut === null || cut === 0 ? null : (
                <p className="py-quiet" role="status">
                  {cutText(cut)}
                </p>
              )}
              {pickable.length === 0 ? null : (
                <SelectAll
                  all={allChecked}
                  chosen={chosen.length}
                  held={pickable.filter((one) => sending.has(one.id)).length}
                  of={pickable.length}
                  onAll={() => {
                    setChoice({ byDefault: !allChecked, flipped: new Set() });
                  }}
                />
              )}
              {rows.length === 0 ? (
                data.beforeFirstClosing ? (
                  <Empty
                    whisper="Aucun relevé avant la première clôture."
                    text="Un rapport de cette quinzaine compte en retard sur la première quinzaine ouverte de l’équipe."
                  />
                ) : (
                  <Empty
                    whisper="Pas encore de relevé sur cette quinzaine."
                    text="Il arrive avec le premier rapport de fin de shift validé."
                  />
                )
              ) : (
                <ul className="py-rows" data-stale={computing === null ? undefined : 'true'}>
                  {rows.map((statement, index) => {
                    const member = names.member(statement.memberId);
                    const pick = pickable.some((one) => one.id === statement.id);
                    const refusal = refusals.get(statement.id) ?? null;
                    return (
                      <MemberRow
                        key={statement.id}
                        index={index}
                        statement={statement}
                        member={member}
                        ended={ended}
                        sameStage={sameStage}
                        own={member.userId === me.id}
                        seen={seen?.id === statement.id}
                        papers={papersOf(statement.memberId)}
                        column={pickable.length > 0}
                        pick={pick}
                        checked={pick && isChecked(statement.id)}
                        sending={sending.has(statement.id)}
                        who={(userId) => whoName(userId, me, names.members)}
                        refusal={
                          refusal === null
                            ? null
                            : { refusal, text: payRefusalText(refusal, refusalNames(statement)) }
                        }
                        canPay={
                          owner &&
                          statement.status === 'validated' &&
                          statement.payableMinor > 0 &&
                          statement.payoutBlock === null
                        }
                        canSettle={owner}
                        onCheck={(on) => {
                          setChoice((was) => {
                            const flipped = new Set(was.flipped);
                            if (on === was.byDefault) flipped.delete(statement.id);
                            else flipped.add(statement.id);
                            return { ...was, flipped };
                          });
                        }}
                        onOpen={(paying) => {
                          // Beside the list, a row is read where the eye is; its sheet opens from there.
                          if (beside && !paying) setSeenId(statement.id);
                          else setOpened({ id: statement.id, paying });
                        }}
                        onReread={() => {
                          setOpened({ id: statement.id, paying: false });
                        }}
                      />
                    );
                  })}
                </ul>
              )}
              {rows.length === 0 ? null : <p className="py-quiet">{quietOf(data, now, blocked)}</p>}
            </div>
          </Panel>
          {seen === undefined ? null : (
            <StatementGlance
              key={seen.id}
              statement={seen}
              member={names.member(seen.memberId)}
              names={names}
              owner={owner}
              papers={papersOf(seen.memberId)}
              onOpen={() => {
                setOpened({ id: seen.id, paying: false });
              }}
            />
          )}
        </div>
        <SaleClaimsPanel
          period={data.period}
          names={names}
          me={me}
          reads={user.teamScope === 'owner' || user.teamScope === 'agency'}
          onShowDay={
            today === null || data.closing !== null
              ? null
              : (day) => {
                  setGiveFrom((was) => ({ day, opened: (was?.opened ?? 0) + 1 }));
                  requestAnimationFrame(() => {
                    showFold(GIVE_ANCHOR);
                  });
                }
          }
        />
        <HeldSalesPanel
          period={data.period}
          names={names}
          me={me}
          reads={user.teamScope === 'owner' || user.teamScope === 'agency'}
        />
        <PayPrerequisiteNote owner={owner} today={today} when="ready" />
        <div className="nv-plate py-more">
          {firstPayout === null || missing === 0 ? null : (
            <Fold
              title="Avant ton premier versement"
              sum={<span className="py-papers">{papersCount(missing)}</span>}
              id={PAPERS_ANCHOR}
            >
              <FirstPayoutList gaps={firstPayout} />
            </Fold>
          )}
          <SalesFold data={data} names={names} />
          {today === null ? null : (
            <SalesToGivePanel
              anchor={GIVE_ANCHOR}
              key={`${data.period}:${String(giveFrom?.opened ?? 0)}`}
              startDay={giveFrom?.day}
              period={data.period}
              open={data.closing === null}
              today={today}
              names={names}
              me={me}
              reads={user.teamScope === 'owner' || user.teamScope === 'agency'}
              owner={user.teamScope === 'owner'}
            />
          )}
        </div>
        <PayPrerequisiteNote owner={owner} today={today} when="waiting" />
      </div>
      {openedStatement === undefined || opened === null ? null : (
        <StatementDialog
          key={`${openedStatement.id}:${String(openedStatement.revision)}`}
          statement={openedStatement}
          period={data}
          names={names}
          previousNet={previous === undefined ? null : previousNet(openedStatement.memberId)}
          me={me}
          owner={owner}
          canValidateNow={ended && !blocked}
          paying={opened.paying}
          onValidate={(statement) => {
            setOpened(null);
            validate([statement]);
          }}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
      {confirm.asking ? (
        <Dialog title="Valider les relevés" onClose={confirm.cancel}>
          <div className="tm-dialog__body nv-swap">{confirm.prompt({ lead: MONEY_LEAD })}</div>
        </Dialog>
      ) : null}
      {closing === null ? null : (
        <CloseDialog
          period={data}
          batch={closing}
          onConfirm={() => {
            setClosing(null);
            confirm.askFirst(() => {
              hold(closing);
            });
          }}
          onClose={() => {
            setClosing(null);
          }}
        />
      )}
    </Page>
  );
}

/** Where the period stands, said above it only when no amount, state or button of the screen does. */
function standingOf(data: PayrollPeriod, owner: boolean): string | null {
  if (data.blocked !== null) return null;
  if (data.beforeFirstClosing)
    return 'Avant la première clôture de l’équipe : la quinzaine est close sans relevé.';
  if (!data.ended) {
    const reads = data.statements.some((one) => one.lines.some((line) => line.base === 'platform_net'));
    const when = reads ? 'à chaque vente lue et à chaque rapport validé' : 'à chaque rapport validé';
    return data.window === null
      ? `Les relevés se calculent ${reads ? when : 'dès qu’un rapport est validé'}.`
      : `Les relevés se calculent ${when}. La quinzaine se valide à partir du ${longDay(opensOn(data.window))}.`;
  }
  return phaseOf(periodHeadOf(data)) === 'to_pay' && !owner
    ? 'Validée : le propriétaire verse les relevés.'
    : null;
}

/** The quiet line under the rows: when the statements were computed, and what a click does. */
function quietOf(data: PayrollPeriod, now: Date, blocked: boolean): string {
  const zone = data.window?.timeZone ?? null;
  const computed = data.statements.reduce<string | null>(
    (latest, one) => (latest === null || one.computedAt > latest ? one.computedAt : latest),
    null,
  );
  const at = computed === null || zone === null ? '' : `Calculé ${computedText(computed, zone, now)}. `;
  if (!data.ended) return `${at}Rien ne se valide avant la fin de la quinzaine.`;
  if (blocked) return at.trim();
  if (data.closing !== null)
    return `${at}Close : ${lateWords(data.statements)} maintenant va sur la quinzaine ${periodLine(followingPeriod(data.period))}.`;
  return `${at}Le premier relevé validé clôt la quinzaine pour toute l’équipe : ${lateWords(data.statements)} ensuite va sur la suivante.`;
}

/** The period's head: its state, the one figure that leads, at most three beside it, and the split of its sales. */
function Summary({
  data,
  stale,
  previous,
  names,
  me,
  now,
  rate,
  missing,
  action,
}: {
  data: PayrollPeriod;
  /** The figures are those of the last computation that passed: said so, never shown as the truth. */
  stale: boolean;
  previous: PayrollPeriod | undefined;
  names: PayNames;
  me: { readonly id: string; readonly name: string };
  now: Date;
  /** The dollar's rate is missing to close it: what the dollar sales bring is provisional. */
  rate: boolean;
  /** Every paper still missing before a first transfer: 0 for a manager, who does not settle them. */
  missing: number;
  /** The one gesture the period asks for, beside its amount. */
  action: ReactNode;
}): JSX.Element | null {
  const { window, statements } = data;
  // Every sum, forecast and share of the goal is the server's (ADR 0047 § 2): the screen only words them.
  const summary = periodHeadOf(data);
  const phase = phaseOf(summary);
  const net = data.summary.netMinor;
  const lastDay = payPeriodLastDay(data.period);
  const forecast = statements.length === 0 ? null : data.pace.forecastNetMinor;
  const previousNet =
    previous === undefined || previous.statements.length === 0 ? null : previous.summary.netMinor;
  const versus = periodLine(previousPeriod(data.period));
  const goal = data.collectiveGoal;
  const reached = data.pace.goal?.reachedBps ?? 0;
  const zone = window?.timeZone ?? null;

  const state: ReactNode =
    data.closing !== null ? (
      <>
        <span className="py-lock">
          <Icon name="locked" />
          <span>
            Close le {zone === null ? '' : momentAt(data.closing.closedAt, zone)}
            {data.closing.closedBy === null
              ? ''
              : ` par ${whoName(data.closing.closedBy, me, names.members)}`}
          </span>
        </span>
        {phase === 'paid' || phase === 'to_pay' ? <Chip chip={phaseChip(summary)} /> : null}
      </>
    ) : !data.ended ? (
      <>
        <Chip chip={phaseChip(summary)} />
        {window === null ? null : <span>{daysLeftText(daysLeft(window, now))}</span>}
      </>
    ) : data.blocked !== null ? (
      <Chip chip={phaseChip(summary)} />
    ) : null;

  /** « +12 % par rapport à la quinzaine du 16 au 30 septembre »: a change, and what it is against, in French (EQP-13). */
  const against = (now: number): ReactNode =>
    previous === undefined || previousNet === null ? null : (
      <>
        <Delta bps={changeBps(now, previousNet)} title={`${amountText(previousNet, 'EUR')} de net`} /> par
        rapport à la quinzaine {versus}
      </>
    );

  const figures: JSX.Element[] = [];
  if (data.ended)
    figures.push(
      <Figure key="net" label="Net de l’équipe" value={amountText(net, 'EUR')} note={against(net)} />,
    );
  else if (forecast !== null && net > 0)
    figures.push(
      <Figure
        key="forecast"
        label="Prévision de fin"
        value={roundAmountText(Math.round(forecast / 100) * 100, 'EUR')}
        note={previousNet === null ? `à ce rythme, le ${longDay(lastDay)}` : against(forecast)}
      />,
    );
  if (goal !== null) {
    const forecastBps =
      !data.ended && forecast !== null ? (data.pace.goal?.forecastReachedBps ?? null) : null;
    const tier = tierAt(goal.tiers, forecastBps ?? reached);
    const bonus = tier === null ? '' : `${signedAmountText(tier.bonusMinor, 'EUR')} par chatteur`;
    figures.push(
      <Figure
        key="goal"
        label="Objectif collectif"
        value={percentText(Math.floor(reached / 100) * 100)}
        extra={
          <Gauge
            // The figure above it is a share of the goal: a full bar is 100 %, its forecast on the same scale.
            value={gaugePercent(reached, 10_000)}
            mark={forecastBps === null ? null : gaugePercent(forecastBps, 10_000)}
          />
        }
        note={
          forecastBps === null
            ? tier === null
              ? `aucun palier atteint, sur ${amountText(goal.targetMinor, 'EUR')}`
              : `palier ${percentText(tier.reachedBps)} atteint : ${bonus}`
            : `prévu ${percentText(Math.floor(forecastBps / 100) * 100)} : ${
                tier === null ? 'aucun palier' : `palier ${percentText(tier.reachedBps)}, ${bonus}`
              }`
        }
      />,
    );
  }

  // Before the team's first closing there is nothing to sum: no statement, ever (the header says so).
  if (data.beforeFirstClosing) return null;
  const said = data.ended
    ? endedHero({
        statements,
        paid: phase === 'paid',
        stale,
        // The reader's own, which another member validates (recette MAN-09): said beside the count.
        mine: statements.filter(
          (one) => one.status === 'draft' && names.member(one.memberId).userId === me.id,
        ).length,
      })
    : {
        label: stale ? 'Net de l’équipe au dernier calcul réussi' : 'Net de l’équipe à ce jour',
        minor: net,
        // No forecast without a first full day, and none of a net of nothing.
        notes: stale
          ? ['Plus à jour : le calcul est bloqué.']
          : forecast === null && statements.length > 0
            ? ['La prévision vient après un premier jour entier.']
            : [],
      };

  return (
    <div className="py-sum nv-enter" data-stale={stale ? 'true' : undefined}>
      <Answer
        label={said.label}
        value={<span className="py-sum__value">{amountText(said.minor, 'EUR')}</span>}
        beside={figures.length === 0 ? null : <div className="py-figs">{figures}</div>}
        action={action}
      >
        <span className="py-sum__notes">
          {said.notes.length === 0 ? null : (
            <span className="py-sum__note nv-num">
              {said.notes.map((note, index) => (index === 0 ? capital(note) : note)).join(' · ')}
            </span>
          )}
          {data.ended && rate ? (
            <span className="py-sum__note">
              Provisoire : les ventes en dollars seront converties au taux de la BCE de la fin de la
              quinzaine.
            </span>
          ) : null}
          {missing === 0 ? null : (
            <button
              type="button"
              className="py-sum__papers"
              onClick={() => {
                showFold(PAPERS_ANCHOR);
              }}
            >
              <b className="nv-num">{papersText(missing)}</b> avant le premier versement
            </button>
          )}
          {state === null ? null : <span className="py-sum__state">{state}</span>}
        </span>
      </Answer>
    </div>
  );
}

/** « Ventes par créatrice et par plateforme », folded: the period's sales split two ways; nothing without a sale. */
function SalesFold({ data, names }: { data: PayrollPeriod; names: PayNames }): JSX.Element | null {
  const { statements } = data;
  const creators = salesSplit(
    statements,
    (line) => names.account(line.platformAccountId)?.creatorName ?? 'Autre',
  );
  const platforms = salesSplit(statements, (line) => {
    const account = names.account(line.platformAccountId);
    return account === null ? 'Autre' : platformName(account.platform);
  });

  if (creators.length === 0) return null;
  return (
    <Fold
      title="Ventes par créatrice et par plateforme"
      long
      sum={[...creators, ...platforms]
        .map((share) => `${share.name} ${percentText(roundedPercent(share))}`)
        .join(' · ')}
    >
      <div className="py-salesfold">
        <Split label="Par créatrice" shares={creators} />
        <Split label="Par plateforme" shares={platforms} />
      </div>
    </Fold>
  );
}

const sumOf = (statements: readonly CommissionStatement[]): number =>
  statements.reduce((total, one) => total + one.payableMinor, 0);

/** « 2 papiers », on a member's line. */
const papersCount = (count: number): string => `${String(count)} papier${count > 1 ? 's' : ''}`;

const statementsWord = (count: number): string => `${String(count)} relevé${count > 1 ? 's' : ''}`;

/** « , dont le tien : un autre membre le valide »: why « Valider (N) » counts fewer (recette MAN-09). */
const ownWords = (mine: number): string =>
  mine === 0 ? '' : `, dont le tien : un autre membre de l’agence le valide`;

/**
 * An ended period's one amount, never what is not validated counted as owed: what is paid once all is paid; what is
 * left to send of the validated statements once one is; before, what the drafts would pay once validated.
 */
function endedHero({
  statements,
  paid,
  stale,
  mine = 0,
}: {
  statements: readonly CommissionStatement[];
  paid: boolean;
  /** The figures are those of the last computation that passed: said so, never shown as the truth. */
  stale: boolean;
  /** Drafts of the reader's own: counted, never his to validate (recette MAN-09). */
  mine?: number;
}): { readonly label: string; readonly minor: number; readonly notes: readonly string[] } {
  const drafts = statements.filter((one) => one.status === 'draft');
  const validated = statements.filter((one) => one.status === 'validated');
  const payments = statements.filter((one) => one.status === 'paid');
  const sent = payments.reduce((total, one) => total + (one.payment?.sentMinor ?? 0), 0);
  const carried = statements.filter((one) => one.carryOverOutMinor !== 0 && one.status !== 'draft').length;
  // Counted with the words of the rows' chips (carryChip): under the minimum, or under zero.
  const carryingDrafts = statements.filter((one) => one.carryOverOutMinor !== 0 && one.status === 'draft');
  const under = carryingDrafts.filter((one) => one.totalMinor >= 0).length;
  const belowZero = carryingDrafts.length - under;
  const [label, minor] = paid
    ? ['Versé pour la quinzaine', sent]
    : validated.length + payments.length === 0
      ? ['À verser une fois validé', sumOf(drafts)]
      : ['Reste à envoyer', sumOf(validated)];
  // What waits for a tax residence certificate is said apart (ADR 0041 § 4): it cannot be sent yet.
  const blocked = validated.filter((one) => one.payoutBlock !== null);
  const notes = stale
    ? ['Plus à jour : le calcul est bloqué.']
    : [
        // « dont » right after the amount it is part of; what is not part of it said as such (COUV-01).
        blocked.length === 0
          ? null
          : `dont ${amountText(sumOf(blocked), 'EUR')} au versement bloqué (${statementsWord(blocked.length)})`,
        !paid && sent > 0 ? `déjà versé ${amountText(sent, 'EUR')}` : null,
        drafts.length === 0
          ? null
          : validated.length + payments.length === 0
            ? mine === 0
              ? null
              : `${statementsWord(drafts.length)} à valider${ownWords(mine)}`
            : `hors ce montant : ${amountText(sumOf(drafts), 'EUR')} encore à valider (${statementsWord(drafts.length)}${ownWords(mine)})`,
        paid && statements.length > 0
          ? `${statementsWord(payments.length)} payé${payments.length > 1 ? 's' : ''}`
          : null,
        carried > 0 ? `${String(carried)} reporté${carried > 1 ? 's' : ''}` : null,
        under > 0 ? `${String(under)} sous le minimum` : null,
        belowZero > 0 ? `${String(belowZero)} sous zéro` : null,
      ].filter((note) => note !== null);
  return { label: stale ? `${label}, au dernier calcul réussi` : label, minor, notes };
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const roundedPercent = (share: Share): number => Math.round(share.bps / 100) * 100;

const daysLeftText = (days: number): string => (days <= 1 ? 'dernier jour' : `encore ${String(days)} jours`);

function Figure({
  label,
  value,
  note,
  extra,
}: {
  label: string;
  value: ReactNode;
  note: ReactNode;
  extra?: ReactNode;
}): JSX.Element {
  return (
    <div className="py-fig">
      <p className="py-fig__label">{label}</p>
      <p className="py-fig__value nv-num">{value}</p>
      {extra}
      {note === null ? null : <p className="py-fig__note nv-num">{note}</p>}
    </div>
  );
}

/**
 * The colours of a split's parts, in order (docs/design, « Couleur »): from `data-1`, then `data-2`, then the ink at
 * 60 % and 25 %; `salesSplit` gives as many parts as there are colours.
 */
const SPLIT_COLORS = [
  'var(--nv-data-1)',
  'var(--nv-data-2)',
  'color-mix(in oklab, var(--nv-ink) 60%, transparent)',
  'color-mix(in oklab, var(--nv-ink) 25%, transparent)',
] as const;

/** A split of the sales: the design system's bar (`nv-split`), its parts and its legend in the same colours. */
function Split({ label, shares }: { label: string; shares: readonly Share[] }): JSX.Element {
  const colorOf = (index: number): string => SPLIT_COLORS[index] ?? SPLIT_COLORS[3];
  return (
    <div>
      <p className="py-fig__label">{label}</p>
      <span className="nv-split py-salesplit" aria-hidden="true">
        {shares.map((share, index) => (
          <i
            key={share.name}
            className="nv-split__part"
            style={{ '--nv-w': `${String(share.bps / 100)}%`, '--_c': colorOf(index) }}
            title={share.name}
          />
        ))}
      </span>
      <ul className="nv-legend py-legend">
        {shares.map((share, index) => (
          <li key={share.name} className="nv-legend__item" title={amountText(share.minor, 'EUR')}>
            <i className="nv-legend__key" style={{ '--_c': colorOf(index) }} aria-hidden="true" />
            {share.name} {percentText(roundedPercent(share))}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** « Tout sélectionner n sur n ». */
function SelectAll({
  all,
  chosen,
  held,
  of,
  onAll,
}: {
  all: boolean;
  chosen: number;
  /** Being validated (the app's hold, then the requests): neither chosen nor to choose (recette 27/11, C4). */
  held: number;
  of: number;
  onAll: () => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="py-allrow">
      <label className="rp-all" htmlFor={`${id}-all`}>
        <input
          id={`${id}-all`}
          type="checkbox"
          className="nv-check"
          checked={held > 0 ? false : all}
          disabled={held > 0 && held === of}
          onChange={onAll}
        />
        Tout sélectionner
        <span className="rp-all__count nv-num">
          {held > 0
            ? `${String(held)} en validation${chosen > 0 ? `, ${String(chosen)} sur ${String(of - held)}` : ''}`
            : `${String(chosen)} sur ${String(of)}`}
        </span>
      </label>
    </div>
  );
}

/** One member's statement: who, what they made and earn, its state; checked or not; a refusal under it. */
function MemberRow({
  index,
  statement,
  member,
  ended,
  sameStage,
  own,
  seen,
  papers,
  column,
  pick,
  checked,
  sending,
  who,
  refusal,
  canPay,
  canSettle,
  onCheck,
  onOpen,
  onReread,
}: {
  index: number;
  statement: CommissionStatement;
  member: PayMember;
  ended: boolean;
  /** Every row of the period is at the same stage: a row does not repeat it. */
  sameStage: boolean;
  own: boolean;
  /** Its money is the one read beside the list. */
  seen: boolean;
  /** What his file lacks before a transfer, for the owner. */
  papers: number;
  /** The list has a column of boxes: a row without one keeps its place. */
  column: boolean;
  pick: boolean;
  checked: boolean;
  sending: boolean;
  who: (userId: string) => string;
  refusal: { readonly refusal: PayRefusal; readonly text: string } | null;
  canPay: boolean;
  /** The owner: a transfer that waits leads to where it is settled (recette EQP-04). */
  canSettle: boolean;
  onCheck: (on: boolean) => void;
  onOpen: (paying: boolean) => void;
  /** Opens the statement itself, to read again what changed. */
  onReread: () => void;
}): JSX.Element {
  const id = useId();
  const zone = statement.window.timeZone;
  const carry = carryLine(statement, ended);
  const besides = besidesLine(statement);
  const chips = rowChips(statement, ended, sameStage);
  const carried = carryWhat(statement);
  const hover = (label: string): string | undefined => {
    if (label === 'Validé' && statement.validatedAt !== null)
      return `Validé le ${momentAt(statement.validatedAt, zone)}${statement.validatedBy === null ? '' : ` par ${who(statement.validatedBy)}`}`;
    if (label === 'Payé' && statement.payment !== null)
      return `Payé le ${longDay(statement.payment.paidOn)}${statement.paidBy === null ? '' : `, marqué par ${who(statement.paidBy)}`}`;
    return undefined;
  };
  const locked = own && statement.status === 'draft' && ended;
  const changed =
    refusal?.refusal.kind === 'refused' && refusal.refusal.code === 'commission_statement_changed_conflict';
  const missingRate =
    refusal?.refusal.kind === 'refused' && refusal.refusal.code === 'commission_rate_missing_conflict';

  return (
    <li
      className="rp-review py-member nv-enter"
      style={{ '--nv-i': Math.min(index, 8) }}
      data-nopick={column ? undefined : 'true'}
      data-checked={checked ? 'true' : undefined}
      data-locked={locked ? 'true' : undefined}
      data-seen={seen ? 'true' : undefined}
      aria-busy={sending}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('input, button, a, label') !== null)
          return;
        onOpen(false);
      }}
    >
      {!column ? null : pick || locked ? (
        <label className="rp-review__pick" htmlFor={`${id}-pick`}>
          <input
            id={`${id}-pick`}
            type="checkbox"
            className="nv-check"
            checked={checked || sending}
            disabled={!pick || sending}
            aria-label={`Sélectionner le relevé de ${member.name}`}
            onChange={(event) => {
              onCheck(event.target.checked);
            }}
          />
        </label>
      ) : (
        <span className="rp-review__pick" aria-hidden="true" />
      )}
      <div className="rp-review__main py-member__main">
        <p className="rp-review__who py-member__who">
          <Avatar kind={member.manager ? 'manager' : 'chatter'} name={member.name} size={32} />
          <button
            type="button"
            className="py-member__open"
            aria-current={seen ? 'true' : undefined}
            onClick={() => {
              onOpen(false);
            }}
          >
            {member.name}
          </button>
          {member.manager ? <span className="py-member__role">Manager</span> : null}
          {member.left ? <span className="rp-chip rp-chip--neutral">Parti</span> : null}
        </p>
        <p className="py-member__line nv-num">
          net <b>{amountText(statement.netMinor, 'EUR')}</b>
          {besides === null ? null : ` · ${besides}`}
          {papers === 0 ? null : <span className="py-papers">{papersCount(papers)}</span>}
        </p>
        {carry === null ? null : <p className="py-member__line">{carry}</p>}
        <PayoutHoldLine statement={statement} owner={canSettle} className="py-member__line" />
        {locked ? (
          <p className="rp-review__locked py-member__locked">
            Ton relevé : un autre membre de l’agence le valide.
          </p>
        ) : null}
      </div>
      <div className="rp-review__side">
        <span className="py-member__amount">
          <span className="rp-review__amount py-member__figure nv-num">
            {amountText(statement.payableMinor, 'EUR')}
          </span>
          {/* Every row to validate: the amount on top says once that they are to pay. */}
          {sameStage && ended && statement.status === 'draft' && statement.payableMinor > 0 ? null : (
            <small className="nv-num">{amountWhat(statement, ended, sameStage)}</small>
          )}
          {carried === null ? null : <small className="nv-num">{carried}</small>}
        </span>
        {!sending && chips.length === 0 ? null : (
          <div className="py-chips">
            {sending ? (
              <span className="rp-review__held">En validation</span>
            ) : (
              chips.map((chip) => <Chip key={chip.label} chip={chip} title={hover(chip.label)} />)
            )}
          </div>
        )}
        {canPay ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              onOpen(true);
            }}
          >
            Marquer payé
          </button>
        ) : null}
      </div>
      {refusal === null ? null : (
        <div className="py-member__refused rp-notice" data-tone="warn" role="alert">
          <div className="py-notice-row">
            <p className="rp-notice__text">{refusal.text}</p>
            {changed ? (
              <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onReread}>
                Relire
              </button>
            ) : missingRate ? (
              <Link
                to="/equipe/membres"
                search={{ membre: statement.memberId }}
                className="nv-btn nv-btn--soft nv-btn--sm"
              >
                Ouvrir sa fiche
              </Link>
            ) : null}
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * What stops pay from computing the period (recette du 28/10, Équipe G1), in amber above the rows: who or what, what
 * lifts it, and that the figures below are out of date. No button: no gesture of the screen lifts it (`blockedText`).
 */
function ComputingNotice({
  block,
  owner,
  names,
  zone,
}: {
  block: PayPeriodBlock;
  owner: boolean;
  names: PayNames;
  zone: string | null;
}): JSX.Element {
  const { title, text } = blockedText(block, { owner, memberName: (id) => names.member(id).name }, zone);
  return (
    <div className="rp-notice" data-tone="warn" role="status">
      <p className="rp-notice__title">{title}</p>
      <p className="rp-notice__text">{text}</p>
    </div>
  );
}

/** What blocks the period before anyone tries, in amber above the rows, with the gesture that lifts it. */
function BlockNotice({
  block,
  zone,
  now,
  owner,
}: {
  block: PeriodBlock;
  zone: string | null;
  now: Date;
  owner: boolean;
}): JSX.Element {
  if (block.kind === 'rate_missing') {
    const { latest } = block;
    const read =
      latest === null
        ? 'Aucun taux lu pour l’instant.'
        : `Dernier lu : ${rateText(latest.rateMicros, latest.currency)} le ${dayMonthText(latest.day).replace(/\.$/u, '')}.`;
    const stale = latest !== null && zone !== null && rateOverdue(latest.day, dayOf(now, zone));
    return (
      <div className="rp-notice" data-tone="warn">
        <p className="rp-notice__title">Le taux du dollar de la BCE manque pour la fin de la quinzaine</p>
        <p className="rp-notice__text nv-num">
          {read}{' '}
          {stale
            ? `Le taux n’arrive plus depuis plus de deux jours ouvrés : la lecture des taux de la BCE est en panne.${owner ? '' : ' Préviens le propriétaire.'}`
            : 'Il arrive chaque jour ouvré vers 16 h : la quinzaine se valide dès qu’il est là. Rien à faire de ton côté.'}
        </p>
      </div>
    );
  }
  const count = block.reports.length;
  const toDecide = block.reports.filter((report) => awaitsDecision(report, now)).length;
  // The reader's own (his shift, or a correction he made): waiting too, but for someone else (MAN-05, H-13).
  const mine = block.reports.filter((report) => report.status === 'submitted' && !report.canReview).length;
  // A gap still waiting for its member cannot be validated yet, and holds the period too (ADR 0073 § 5): sending it
  // back frees the period, the report then counts on a later one once validated.
  const explaining = block.reports.filter((report) => gapWaits(report, now)).length;
  const named = block.reports.slice(0, 3).map((report) => {
    const { name, startsAt } = block.whose(report);
    return startsAt === null || zone === null ? name : `${name}, ${dayMonthText(dayOf(startsAt, zone))}`;
  });
  const more = count - named.length;
  const list =
    more > 0
      ? `${named.join(' ; ')} et ${String(more)} autre${more > 1 ? 's' : ''}.`
      : `${named.slice(0, -1).join(' ; ')}${named.length > 1 ? ' et ' : ''}${named.at(-1) ?? ''}.`;
  return (
    <div className="rp-notice" data-tone="warn">
      <div className="py-notice-row">
        <div>
          <p className="rp-notice__title">
            {count === 1
              ? 'Un rapport de la quinzaine attend sa relecture'
              : `${String(count)} rapports de la quinzaine attendent leur relecture`}
            {toDecide < count && mine > 0
              ? `${count === 1 ? ', le tien' : `, dont ${String(mine)} à toi`} : un autre membre de l’agence ${mine === 1 ? 'le' : 'les'} relit`
              : null}
          </p>
          <p className="rp-notice__text">
            {list} Tant {count === 1 ? 'qu’il attend' : 'qu’ils attendent'}, la quinzaine ne se clôt pas :{' '}
            {count === 1 ? 'il compterait' : 'ils compteraient'} sans avoir été relu{count === 1 ? '' : 's'}.
            {explaining === 0
              ? null
              : explaining === 1
                ? ' Un rapport en écart attend l’explication de son membre, 48 h au plus : le renvoyer libère la quinzaine.'
                : ` ${String(explaining)} rapports en écart attendent l’explication de leur membre, 48 h au plus : les renvoyer libère la quinzaine.`}
          </p>
        </div>
        {/* What the reader decides now, as Équipe › Rapports counts it: a manager never reviews his own, and a gap
            waiting for its member is not to decide yet (recette visuelle 16/11, GES-19). */}
        {toDecide === 0 ? (
          <Link to="/equipe/rapports" className="nv-btn nv-btn--soft nv-btn--sm">
            Voir les rapports
          </Link>
        ) : (
          <Link to="/equipe/rapports" className="nv-btn nv-btn--neon nv-btn--sm">
            {toDecide === 1 ? 'Relire le rapport' : `Relire les ${String(toDecide)} rapports`}
          </Link>
        )}
      </div>
    </div>
  );
}

/** A validation the server stopped for the whole period: what it said, and what to do about it. */
function StopNotice({
  refusal,
  text,
  onPeriod,
  onRetry,
}: {
  refusal: PayRefusal;
  text: string;
  onPeriod: (period: PayPeriod | null) => void;
  onRetry: () => void;
}): JSX.Element {
  const earlier =
    refusal.kind === 'refused' && refusal.code === 'pay_period_order_conflict'
      ? PayPeriodSchema.safeParse(refusal.details.period)
      : null;
  return (
    <div className="rp-notice" data-tone="warn" role="alert">
      <div className="py-notice-row">
        <p className="rp-notice__text">{text}</p>
        {refusal.kind !== 'refused' ? (
          <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onRetry}>
            Réessayer
          </button>
        ) : refusal.code === 'pay_period_reports_pending_conflict' ? (
          <Link to="/equipe/rapports" className="nv-btn nv-btn--neon nv-btn--sm">
            Relire les rapports
          </Link>
        ) : earlier?.success === true ? (
          <button
            type="button"
            className="nv-btn nv-btn--neon nv-btn--sm"
            onClick={() => {
              onPeriod(earlier.data);
            }}
          >
            Ouvrir cette quinzaine
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** How long the export's file stays readable after its download starts. */
const CSV_KEPT_MS = 60_000;

/** The period's statements as a spreadsheet, made in the browser from what is read: no route, no right of its own. */
function downloadCsv(data: PayrollPeriod, names: PayNames): void {
  const csv = statementsCsv(
    data,
    (memberId) => names.member(memberId).name,
    (accountId) => {
      const account = names.account(accountId);
      return account === null ? 'Compte' : `${account.creatorName} (${accountLine(account)})`;
    },
  );
  // The mark tells a spreadsheet the file is UTF-8: « Théo » stays « Théo ».
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `releves-${data.period}.csv`;
  link.click();
  // Freed once the browser has read it: revoked at once, Safari and Firefox may save nothing.
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, CSV_KEPT_MS);
}
