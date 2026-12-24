import {
  SetCommissionRateBodySchema,
  TEAM_MEMBER_STATUSES,
  UpdateTeamMemberBodySchema,
  type CommissionPreset,
  type CreatorSummary,
  type Shift,
  type TeamMember,
  type TeamMemberStatus,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { DepartureFields, LEAVES_NOW, type DepartureWhen } from './Departure';
import {
  changeStatus,
  DEPARTURES_KEY,
  MEMBERS_KEY,
  PLATFORM_REMOVALS_KEY,
  scheduleDeparture,
  setCommission,
  updateMember,
  useRates,
  type Outcome,
} from './api';
import {
  ERROR_MESSAGES,
  formatRate,
  lastRate,
  longDay,
  parseRate,
  periodStartsFrom,
  rateAhead,
  STATUS_LABELS,
} from './model';
import { MEMBER_PALETTE, shadeOf } from './palette';

import { usePlanning } from '@/scheduling/api';
import { useAgencyToday } from '@/screens/pay/data';
import { MEMBER_LEAD, MONEY_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';
import { Dialog } from '@/shell/Dialog';
import { Select } from '@/shell/Select';

/**
 * Changing a member once added (EQ-10, owner only): their team name, colour and creators; their rate from a 1st or a
 * 16th; their status, « Parti » after a confirmation. Each panel writes one thing and the server checks it.
 */

/**
 * A write that reads the team again when it lands, and words a refusal. A write the server sends back for want of a
 * recent confirmation (EQ-15) waits in `prompt` for the password and the code, then is sent again; it ends `false`
 * when the prompt is cancelled, nothing written.
 */
function useWrite(lead: string): {
  busy: boolean;
  problem: string | null;
  prompt: JSX.Element | null;
  run: <T>(write: () => Promise<Outcome<T>>) => Promise<boolean>;
} {
  const client = useQueryClient();
  const confirm = useConfirmAgain();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async <T,>(write: () => Promise<Outcome<T>>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    const outcome = await write();
    setBusy(false);
    if (outcome.kind === 'reauth') {
      return new Promise<boolean>((resolve) => {
        confirm.ask(
          () => {
            void run(write).then(resolve);
          },
          () => {
            resolve(false);
          },
        );
      });
    }
    if (outcome.kind === 'ok') {
      // A departure ends a removal alert too (ADR 0076 § 5): the server no longer lists a member who left.
      await Promise.all([
        client.invalidateQueries({ queryKey: MEMBERS_KEY }),
        client.invalidateQueries({ queryKey: PLATFORM_REMOVALS_KEY }),
        // « Parti » is a departure: « Accès Reveal retiré » shows on his page at once.
        client.invalidateQueries({ queryKey: DEPARTURES_KEY }),
      ]);
      return true;
    }
    setProblem(
      outcome.kind === 'refused'
        ? ERROR_MESSAGES[outcome.code]
        : 'Rien n’a changé : le serveur ne répond pas. Réessaie dans un instant.',
    );
    return false;
  };
  return { busy, problem, prompt: confirm.prompt({ lead, onBusyChange: setBusy }), run };
}

function Foot({
  busy,
  problem,
  ready,
  label,
  destructive = false,
  onClose,
}: {
  busy: boolean;
  problem: string | null;
  ready: boolean;
  label: string;
  destructive?: boolean;
  onClose: () => void;
}): JSX.Element {
  return (
    <>
      {problem === null ? null : (
        <p className="tm-warn nv-swap" role="alert">
          {problem}
        </p>
      )}
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
          Annuler
        </button>
        <button
          type="submit"
          className={`nv-btn ${destructive ? 'nv-btn--destructive' : 'nv-btn--neon'}`}
          disabled={!ready || busy}
          aria-busy={busy}
        >
          {busy ? 'Enregistrement…' : label}
        </button>
      </div>
    </>
  );
}

/** « Modifier »: the team name, the planning colour and the creators. Only what changed is sent. */
export function EditMemberPanel({
  member,
  creators,
  onClose,
}: {
  member: TeamMember;
  creators: readonly CreatorSummary[];
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const { busy, problem, prompt, run } = useWrite(MEMBER_LEAD);
  const [displayName, setDisplayName] = useState(member.displayName);
  const [color, setColor] = useState(member.color);
  const [creatorIds, setCreatorIds] = useState<readonly string[]>(member.creatorIds);
  const name = displayName.trim();
  const sameCreators =
    creatorIds.length === member.creatorIds.length &&
    creatorIds.every((one) => member.creatorIds.some((theirs) => theirs === one));
  // Only what changed, read by the contract: an empty change sends nothing.
  const body = UpdateTeamMemberBodySchema.safeParse({
    ...(name === member.displayName ? {} : { displayName: name }),
    ...(color === member.color ? {} : { color }),
    ...(sameCreators ? {} : { creatorIds }),
  });
  const ready = name !== '' && body.success;
  // The creators taken off his list: their shifts left on his name are said before saving (recette EQU-01).
  const removed = creators.filter(
    (creator) => member.creatorIds.includes(creator.id) && !creatorIds.includes(creator.id),
  );

  return (
    <Dialog title={`Modifier ${member.displayName}`} busy={busy} onClose={onClose}>
      {prompt === null ? (
        <form
          className="tm-dialog__body"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            const change = body.data;
            void run(() => updateMember(member.id, change)).then((done) => {
              if (done) onClose();
            });
          }}
        >
          <div className="nv-field tm-field" data-invalid={name === '' ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-name`}>
              Nom dans l’équipe
            </label>
            <input
              id={`${id}-name`}
              className="nv-field__control nv-glass"
              value={displayName}
              maxLength={80}
              autoComplete="off"
              data-autofocus
              aria-invalid={name === ''}
              onChange={(event) => {
                setDisplayName(event.target.value);
              }}
            />
            <span className={name === '' ? 'tm-hint tm-hint--error' : 'tm-hint'}>
              {name === '' ? 'Indique le nom que voit l’équipe.' : 'Celui du planning et des passations.'}
            </span>
          </div>
          <ShadePicker name={`${id}-color`} saved={member.color} color={color} onChange={setColor} />
          <div className="nv-field tm-field">
            <span className="nv-field__label">Créatrices</span>
            {creators.length === 0 ? (
              <span className="tm-hint">Aucune créatrice pour l’instant.</span>
            ) : (
              <div className="tm-choices" role="group" aria-label="Créatrices">
                {creators.map((creator) => {
                  const on = creatorIds.includes(creator.id);
                  return (
                    <button
                      key={creator.id}
                      type="button"
                      className="nv-chip"
                      aria-pressed={on}
                      onClick={() => {
                        setCreatorIds(
                          on ? creatorIds.filter((one) => one !== creator.id) : [...creatorIds, creator.id],
                        );
                      }}
                    >
                      {creator.displayName}
                    </button>
                  );
                })}
              </div>
            )}
            <span className="tm-hint">Celles de son travail, à partir de maintenant.</span>
          </div>
          {removed.length === 0 ? null : <CreatorShiftsLeft member={member} removed={removed} />}
          <Foot busy={busy} problem={problem} ready={ready} label="Enregistrer" onClose={onClose} />
        </form>
      ) : (
        <div className="tm-dialog__body nv-swap">{prompt}</div>
      )}
    </Dialog>
  );
}

/**
 * « Changer le taux »: a preset or a rate by hand, and the first day of a period ahead it starts on (Charles, 28/10:
 * a period is paid at one rate, nothing is recomputed backwards). A manager keeps or changes his share of the team.
 * The days offered start from today in the agency's zone, the day the server checks the date against (#290).
 */
export function RatePanel({
  member,
  presets,
  onClose,
}: {
  member: TeamMember;
  presets: readonly CommissionPreset[];
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const { busy, problem, prompt, run } = useWrite(MONEY_LEAD);
  const today = useAgencyToday();
  const starts = today === null ? [] : periodStartsFrom(today, 4);
  const rates = useRates(member.id);
  const ahead = today === null ? null : rateAhead(rates.data ?? [], today);
  // Nothing chosen at first, neither the rate nor its day: a rate is never changed by a stray tap.
  const [from, setFrom] = useState<string | null>(null);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [byHand, setByHand] = useState(presets.length === 0);
  const [rate, setRate] = useState('');
  const manager = member.teamRole === 'manager';
  // The share offered is the one set last, an ahead rate's if there is one, once the rates are read.
  const [share, setShare] = useState<string | null>(null);
  const kept = manager ? ((lastRate(rates.data ?? []) ?? member.commission)?.teamShareBps ?? null) : null;
  const shareText = share ?? (kept === null ? '' : String(kept / 100).replace('.', ','));
  const typed = parseRate(rate);
  const shareBps = shareText.trim() === '' ? null : parseRate(shareText);
  const rateOk = byHand ? typed !== null : presetId !== null;
  const shareOk = !manager || shareText.trim() === '' || shareBps !== null;
  const newRate = byHand ? typed : (presets.find((preset) => preset.id === presetId)?.rateBps ?? null);
  const body = SetCommissionRateBodySchema.safeParse({
    commission: byHand ? { rateBps: typed } : { presetId },
    teamShareBps: manager ? shareBps : null,
    effectiveFrom: from,
  });
  const ready = rateOk && shareOk && from !== null && body.success;

  return (
    <Dialog
      title="Changer le taux"
      lead={`${
        member.commission === null
          ? `${member.displayName} n’a pas encore de taux.`
          : `Aujourd’hui ${formatRate(member.commission.rateBps)}, depuis le ${longDay(member.commission.effectiveFrom)}.`
      }${ahead === null ? '' : ` ${formatRate(ahead.rateBps)} prévu à partir du ${longDay(ahead.effectiveFrom)}.`}`}
      busy={busy}
      onClose={onClose}
    >
      {prompt === null ? (
        <form
          className="tm-dialog__body"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            const rateFrom = body.data;
            void run(() => setCommission(member.id, rateFrom)).then((done) => {
              if (done) onClose();
            });
          }}
        >
          <div className="nv-field tm-field">
            <span className="nv-field__label">Nouveau taux</span>
            {/* No preset yet: no lone « Autre » to pick, the field straight away (GES-24). */}
            {presets.length === 0 ? null : (
              <div className="tm-presets" role="radiogroup" aria-label="Préréglage de commission">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    className="tm-preset"
                    aria-checked={!byHand && presetId === preset.id}
                    onClick={() => {
                      setPresetId(preset.id);
                      setByHand(false);
                    }}
                  >
                    <span className="tm-preset__name">{preset.name}</span>
                    <span className="tm-preset__rate">{formatRate(preset.rateBps)}</span>
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  className="tm-preset"
                  aria-checked={byHand}
                  onClick={() => {
                    setByHand(true);
                  }}
                >
                  <span className="tm-preset__name">Autre</span>
                  <span className="tm-preset__rate tm-preset__rate--word">À la main</span>
                </button>
              </div>
            )}
            {byHand ? (
              <span className="tm-percent nv-swap">
                <input
                  className="nv-field__control nv-glass"
                  inputMode="decimal"
                  placeholder="12,5"
                  // The field's own name, with its unit: the « % » beside it is hidden from a screen reader (EQP-15).
                  aria-label="Nouveau taux, en %"
                  aria-invalid={rate.trim() !== '' && typed === null}
                  value={rate}
                  onChange={(event) => {
                    setRate(event.target.value);
                  }}
                />
                <span aria-hidden="true">%</span>
              </span>
            ) : null}
            {byHand && rate.trim() !== '' && typed === null ? (
              <span className="tm-hint tm-hint--error">Un taux entre 0 et 100 %, par exemple 12,5.</span>
            ) : null}
          </div>
          {manager ? (
            <div className="nv-field tm-field" data-invalid={shareOk ? undefined : 'true'}>
              <label className="nv-field__label" htmlFor={`${id}-share`}>
                Part du net de l’équipe
              </label>
              <span className="tm-percent">
                <input
                  id={`${id}-share`}
                  className="nv-field__control nv-glass"
                  inputMode="decimal"
                  placeholder="5"
                  aria-invalid={!shareOk}
                  value={shareText}
                  onChange={(event) => {
                    setShare(event.target.value);
                  }}
                />
                <span aria-hidden="true">%</span>
              </span>
              <span className={shareOk ? 'tm-hint' : 'tm-hint tm-hint--error'}>
                {shareOk ? 'Vide : pas de part.' : 'Une part entre 0 et 100 %, ou rien.'}
              </span>
            </div>
          ) : null}
          <div className="nv-field tm-field">
            <span className="nv-field__label">À partir du</span>
            <div className="tm-choices" role="radiogroup" aria-label="À partir du" aria-busy={today === null}>
              {starts.map((day) => {
                // A day that already has a rate is said and closed: the server would refuse a second one.
                const set = rates.data?.find((one) => one.effectiveFrom === day);
                return (
                  <button
                    key={day}
                    type="button"
                    role="radio"
                    className="nv-chip"
                    aria-checked={from === day}
                    disabled={set !== undefined}
                    onClick={() => {
                      setFrom(day);
                    }}
                  >
                    {longDay(day)}
                    {set === undefined ? null : ` · ${formatRate(set.rateBps)} prévu`}
                  </button>
                );
              })}
            </div>
            {/* No day is chosen for her: said, so that a greyed « Enregistrer le taux » has a reason (PRO2-04). */}
            {from === null ? <span className="tm-hint">Choisis la date de départ.</span> : null}
            <span className="tm-hint">
              Une quinzaine se paie à un seul taux : le nouveau part d’un 1er ou d’un 16, rien n’est recalculé
              avant.
            </span>
          </div>
          {/* Said before it is sent: a rate saved is never changed, a slip would pay a whole period (Équipe, #318). */}
          {ready && newRate !== null ? (
            <p className="tm-recap nv-swap" role="status">
              À partir du {longDay(from)} : <b>{formatRate(newRate)}</b>
              {manager && shareBps !== null
                ? `, part de l’équipe ${formatRate(shareBps)}`
                : ''} (aujourd’hui{' '}
              {member.commission === null ? 'pas de taux' : formatRate(member.commission.rateBps)}). Un taux
              enregistré ne se modifie plus.
            </p>
          ) : null}
          <Foot busy={busy} problem={problem} ready={ready} label="Enregistrer le taux" onClose={onClose} />
        </form>
      ) : (
        <div className="tm-dialog__body nv-swap">{prompt}</div>
      )}
    </Dialog>
  );
}

/**
 * What « Parti » does, said before it is done: it cannot be undone from Impera. The fortnight that holds the day the
 * member leaves gives the final statement, paid at the normal cycle (ADR 0072 § 1).
 */
const LEAVING = (name: string): string =>
  `${name} n’aura plus accès à Impera : ses créatrices lui sont retirées et ses sessions fermées. Sa fiche, ses rapports et ses relevés restent. Son relevé final, celui de la quinzaine de son départ, lui verse tout ce qui lui reste dû, même sous le minimum de versement. Ce changement est définitif.`;

/** Left to a hand, whenever he leaves. */
const BY_HAND = 'À faire à la main : retirer son compte dans Reveal. Impera te le rappellera.';
/** No notice tells him he leaves: it is the owner's to say (ADR 0166). */
const NOT_TOLD = (name: string): string => `Impera ne prévient pas ${name} : à toi de le lui dire.`;

/** Away or suspended, the same effect: a narrow access, no new shift, the creators kept for the return. */
const AWAY = (name: string): string =>
  `${name} garde sa connexion et ne voit plus que ses propres shifts, rapports et relevés. Aucun shift ne peut lui être posé. Ses créatrices restent attachées pour son retour.`;

/** What the dialog says before any choice (recette Équipe 07/11, EQP-06: title, then the explanation, then the fields). */
const STATUS_LEAD = (name: string): string =>
  `Choisis où en est ${name}. En congé, malade, en déplacement ou suspendu : sa connexion reste, mais aucun shift ne peut lui être posé. Parti : plus aucun accès à Impera.`;

/** The planning read ahead for a member's shifts still set: what make-shifts lays, four weeks, inside the read's six. */
const AHEAD_DAYS = 42;

/** His shifts not over yet (under way or ahead), from the planning read once when the panel opens. */
function useShiftsLeft(member: TeamMember): { failed: boolean; from: string; shifts: readonly Shift[] } {
  const [range] = useState(() => {
    const from = new Date();
    return {
      from: from.toISOString(),
      to: new Date(from.getTime() + AHEAD_DAYS * 86_400_000).toISOString(),
      creatorId: null,
    };
  });
  const planning = usePlanning(range);
  return {
    failed: planning.isError,
    from: range.from,
    shifts: (planning.data?.shifts ?? []).filter(
      (shift) => shift.memberId === member.id && shift.stoppedAt === null && shift.endsAt > range.from,
    ),
  };
}

/** His shifts still to come: nobody holds them once he is away or gone, and the planning shows them to fill (EQP-03). */
function ShiftsLeft({
  member,
  from = null,
}: {
  member: TeamMember;
  /** The hour a planned departure takes effect: the shifts before it are still his. */
  from?: string | null;
}): JSX.Element | null {
  const left = useShiftsLeft(member);
  // Unread is not « none »: the owner is sent to the planning rather than told nothing is left.
  if (left.failed) {
    return (
      <p className="tm-warn nv-swap">
        Ses shifts à venir n’ont pas pu être lus.{' '}
        <Link to="/equipe/planning" search={{ membre: member.id }}>
          Vérifier au planning
        </Link>
      </p>
    );
  }
  const count = left.shifts.filter((shift) => shift.startsAt > (from ?? left.from)).length;
  if (count === 0) return null;
  return (
    <p className="tm-warn nv-swap">
      {count} shift{count > 1 ? 's' : ''} à venir {count > 1 ? 'restent' : 'reste'} à son nom : personne ne{' '}
      {count > 1 ? 'les' : 'le'} tiendra, et le planning {count > 1 ? 'les' : 'le'} montre à pourvoir.{' '}
      <Link to="/equipe/planning" search={{ membre: member.id }}>
        Voir ses shifts
      </Link>
    </p>
  );
}

/**
 * His shifts not over on the creators taken off his list, said before « Enregistrer » (recette EQU-01): from then he
 * no longer reads her, nobody holds them, and the planning shows them to fill, « Sans accès ». The access goes at
 * once all the same: a creator is never kept open to a member for the sake of a shift.
 */
function CreatorShiftsLeft({
  member,
  removed,
}: {
  member: TeamMember;
  removed: readonly CreatorSummary[];
}): JSX.Element | null {
  const left = useShiftsLeft(member);
  const toPlanning = (
    <Link className="tm-warn__link" to="/equipe/planning" search={{ membre: member.id }}>
      {left.failed ? 'Vérifier au planning' : 'Voir ses shifts'}
    </Link>
  );
  if (left.failed) {
    return (
      <div className="tm-warn nv-swap" role="status">
        <p>
          Ses shifts sur {removed.map((creator) => creator.displayName).join(' et ')} n’ont pas pu être lus.
        </p>
        {toPlanning}
      </div>
    );
  }
  const lines = removed.flatMap((creator) => {
    const hers = left.shifts.filter((shift) => shift.creatorId === creator.id);
    const live = hers.filter((shift) => shift.startsAt <= left.from).length;
    const ahead = hers.length - live;
    if (hers.length === 0) return [];
    const many = hers.length > 1;
    const counted = [
      live === 0 ? null : `${String(live)} shift en cours`,
      ahead === 0
        ? null
        : live === 0
          ? `${String(ahead)} shift${ahead > 1 ? 's' : ''} à venir`
          : `${String(ahead)} à venir`,
    ]
      .filter((part) => part !== null)
      .join(' et ');
    return [
      {
        id: creator.id,
        text: `${counted} sur ${creator.displayName} ${many ? 'restent' : 'reste'} à son nom. Sans ${creator.displayName} dans ses créatrices, personne ne ${many ? 'les' : 'le'} tiendra et le planning ${many ? 'les' : 'le'} montre à pourvoir : donne-${many ? 'les' : 'le'} à un autre membre ou annule-${many ? 'les' : 'le'}.`,
      },
    ];
  });
  if (lines.length === 0) return null;
  return (
    <div className="tm-warn nv-swap" role="status">
      {lines.map((line) => (
        <p key={line.id}>{line.text}</p>
      ))}
      {toPlanning}
    </div>
  );
}

/** « Changer le statut »: at work, away (leave, sick, travelling), suspended, or gone for good after a confirmation. */
export function StatusPanel({ member, onClose }: { member: TeamMember; onClose: () => void }): JSX.Element {
  const id = useId();
  const { busy, problem, prompt, run } = useWrite(MEMBER_LEAD);
  const [status, setStatus] = useState<TeamMemberStatus>(member.status);
  const [sure, setSure] = useState(false);
  const leaving = status === 'left';
  const [when, setWhen] = useState<DepartureWhen>(LEAVES_NOW);
  const ready = status !== member.status && (!leaving || ((when.later || sure) && when.endsAt !== undefined));

  return (
    <Dialog
      title={`Statut de ${member.displayName}`}
      lead={leaving ? undefined : STATUS_LEAD(member.displayName)}
      busy={busy}
      onClose={onClose}
    >
      {prompt === null ? (
        <form
          className="tm-dialog__body"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            const { endsAt, reason } = when;
            void run<unknown>(() =>
              leaving && endsAt !== undefined
                ? scheduleDeparture(member.id, { endsAt, reason })
                : changeStatus(member.id, status),
            ).then((done) => {
              if (done) onClose();
            });
          }}
        >
          {/* Six statuses: a list, not chips, which stop at five choices (recette Équipe 07/11). */}
          <div className="nv-field tm-field">
            <label className="nv-field__label" htmlFor={`${id}-status`}>
              Statut
            </label>
            <Select
              id={`${id}-status`}
              value={status}
              autofocus
              options={TEAM_MEMBER_STATUSES.map((one) => ({ value: one, label: STATUS_LABELS[one] }))}
              onChange={(one) => {
                setStatus(one);
                setSure(false);
              }}
            />
          </div>
          {status !== 'active' && !leaving ? (
            <p className="tm-hint nv-swap">{AWAY(member.displayName)}</p>
          ) : null}
          {status !== 'active' && !leaving ? <ShiftsLeft member={member} /> : null}
          {leaving ? <DepartureFields when={when} onChange={setWhen} /> : null}
          {leaving && when.later ? (
            <div className="nv-note tm-leave__plan nv-swap">
              <p>Jusque-là, rien ne change et tu peux annuler.</p>
              <p>Ensuite, son accès est fermé et son relevé final lui verse tout ce qui lui reste dû.</p>
              <p>{BY_HAND}</p>
              <p>{NOT_TOLD(member.displayName)}</p>
            </div>
          ) : null}
          {leaving && when.later ? <ShiftsLeft member={member} from={when.endsAt ?? null} /> : null}
          {leaving && !when.later ? (
            <div className="nv-confirm nv-swap" role="group" aria-label="Confirmer le départ">
              <div id={`${id}-leaving`} className="sc-confirm__text">
                <p>{LEAVING(member.displayName)}</p>
                <p>{BY_HAND}</p>
                <p>{NOT_TOLD(member.displayName)}</p>
              </div>
              <ShiftsLeft member={member} />
              <label className="tm-sure">
                <input
                  type="checkbox"
                  className="nv-check"
                  aria-describedby={`${id}-leaving`}
                  checked={sure}
                  onChange={(event) => {
                    setSure(event.target.checked);
                  }}
                />
                {member.displayName} quitte l’équipe
              </label>
            </div>
          ) : null}
          <Foot
            busy={busy}
            problem={problem}
            ready={ready}
            label={!leaving ? 'Enregistrer' : when.later ? 'Prévoir le départ' : 'Confirmer le départ'}
            destructive={leaving && !when.later}
            onClose={onClose}
          />
        </form>
      ) : (
        <div className="tm-dialog__body nv-swap">{prompt}</div>
      )}
    </Dialog>
  );
}

/**
 * « Couleur du planning » : the twelve shades of the palette, one tap each, the chosen one ringed and ticked (never by
 * its colour alone) and named under them. A colour saved before the palette stays first, as « Couleur actuelle »,
 * until another is chosen.
 */
function ShadePicker({
  name,
  saved,
  color,
  onChange,
}: {
  name: string;
  saved: string | null;
  color: string | null;
  onChange: (color: string) => void;
}): JSX.Element {
  const kept = saved !== null && shadeOf(saved) === null ? [{ hex: saved, name: 'Couleur actuelle' }] : [];
  const chosen = shadeOf(color);
  const hint =
    color === null
      ? 'Aucune pour l’instant.'
      : chosen === null
        ? 'Couleur d’avant la palette : garde-la ou choisis une nuance.'
        : chosen.name;
  return (
    <fieldset className="nv-field tm-field tm-shades-field">
      <legend className="nv-field__label">Couleur du planning</legend>
      <div className="tm-shades">
        {[...kept, ...MEMBER_PALETTE].map((shade) => (
          <label key={shade.hex} className="tm-shade" style={{ '--tm-shade': shade.hex }}>
            <input
              type="radio"
              className="tm-shade__input"
              name={name}
              value={shade.hex}
              aria-label={shade.name}
              checked={color === shade.hex}
              onChange={() => {
                onChange(shade.hex);
              }}
            />
            <span className="tm-shade__dot" aria-hidden="true" />
          </label>
        ))}
      </div>
      <span className="tm-hint">{hint}</span>
    </fieldset>
  );
}
