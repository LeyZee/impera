import { isSetupComplete, type CreatorOverview, type CreatorSummary, type Me } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { ArrivalTile } from '../arrival/ArrivalTile';
import { usePreparedScripts } from '../scripts/prepared/api';
import { awaitingReveal, isPlaying } from '../scripts/prepared/creation';
import { creatorsSearch } from '../search';

import { HerMonth, NoSaleYet } from './HerMonth';
import { useCreatorsOverview } from './api';
import { nobodyAnswersOf } from './list-lines';
import { apercuFans, apercuShifts, apercuTodos, type ApercuShift, type ApercuTodo } from './sheet-model';
import './apercu.css';
import '@/screens/dashboard/dashboard.css';
import '@/screens/dashboard/agency/owner.css';

import { CreatorAgentSwitch } from '@/agent/CreatorAgentSwitch';
import type { AgentState } from '@/agent/state';
import { useAgentState } from '@/agent/useAgentState';
import { usePlanning } from '@/scheduling/api';
import { addDays, clockAt, dayOf, dayWordOf, rangeAt, readerZone, zonedInstant } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { OwnerDecisions } from '@/screens/dashboard/OwnerDecisions';
import { Comparable, Settled } from '@/screens/dashboard/agency/AgencyInsights';
import { DigTiles } from '@/screens/dashboard/agency/Dig';
import { MoneyFrom, MoneyGoes } from '@/screens/dashboard/agency/MoneyParts';
import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import { Card } from '@/screens/dashboard/agency/Overview';
import { NotYours, useAgencyInsights, useAgencySteering } from '@/screens/dashboard/agency/api';
import { herDigItems } from '@/screens/dashboard/agency/dig-items';
import {
  comparable,
  conclusionWait,
  DEFAULT_SELECTION,
  type AgencySelection,
} from '@/screens/dashboard/agency/period';
import { MinorCases } from '@/screens/dashboard/minor/MinorCases';
import { useWaiting } from '@/screens/fans/api';
import { todosAcrossQuery } from '@/screens/tracking/api';
import { CreatorSetupBlock } from '@/setup/SetupBlocks';
import { useCreatorSetups } from '@/setup/api';
import { creatorLines, progressOf as setupProgress } from '@/setup/model';
import { Avatar } from '@/shell/Avatar';
import { FirstThing, type Thing } from '@/shell/FirstThing';
import { Icon } from '@/shell/Icon';
import { LyahName } from '@/shell/LyahName';
import { useFloatingTip } from '@/shell/figures/tip';
import { Failure } from '@/shell/states';

/**
 * Aperçu, the first tab of her sheet and the one page of a creator (« Oui, une seule page », Charles, 21/12, ADR 0200;
 * « Ok maquette », 23/12). Her month as one lit curve, then the one thing to do beside who answers her fans and Lyah's
 * switch, where her money comes from and goes, and every analysis behind a tile; her « Mise en route » at the foot, the
 * owner's. Her week, her fans and Lyah's settings are said by their own tabs, never twice. Nothing new is read: the
 * register, her card of the list, Messages, her planning.
 */
export function ApercuSheet({
  creator,
  user,
  day = null,
}: {
  creator: CreatorSummary;
  user: Pick<Me, 'role' | 'teamScope' | 'team'>;
  /** The day she opens on; the month running today without one. */
  day?: string | null;
}): JSX.Element {
  const isOwner = user.role === 'owner';
  const now = useNow();
  const tip = useFloatingTip();
  const [selection, setSelection] = useState<AgencySelection>(
    day === null ? DEFAULT_SELECTION : { unit: 'day', at: day },
  );
  const [opened, setOpened] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const overview = useCreatorsOverview();
  const queue = useQuery(todosAcrossQuery);
  const waiting = useWaiting();
  const scripts = usePreparedScripts(creator.id);
  const setups = useCreatorSetups(isOwner);
  const insights = useAgencyInsights(selection, creator.id);
  const steering = useAgencySteering(creator.id);
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  const setup = setups.data?.find((one) => one.creatorId === creator.id);
  const lyah = useAgentState(creator, isOwner);
  // Her figures are not this account's (a scope of its own): the page says the rest, and no money.
  const refused = insights.error instanceof NotYours;
  const data = refused || insights.data?.creators.length === 0 ? undefined : insights.data;
  const neverSold =
    insights.data !== undefined &&
    !refused &&
    (insights.data.registerSince === null || insights.data.creators.length === 0);
  const steps =
    setup === undefined || isSetupComplete(setup.steps) ? null : creatorLines(creator.id, setup.steps);
  const left = (steps ?? []).filter((line) => line.state === 'todo');
  const todos = apercuTodos({
    card,
    // Nobody on shift and Lyah held back: whoever writes now waits for no one in particular.
    nobodyAnswers: nobodyAnswersOf(card, lyah),
    count: queue.data?.creators.find((one) => one.creatorId === creator.id),
    fans: apercuFans(waiting.data, creator.id, now),
    scripts:
      scripts.data === undefined
        ? null
        : {
            toCopy: awaitingReveal(scripts.data, now).length,
            ready: scripts.data.filter((one) => one.state === 'matched' || isPlaying(one.creation)).length,
          },
    lyahWithoutScripts: lyah?.kind === 'no_scripts',
    noObjective: isOwner && data?.objectives?.objectiveMinor === null,
    today: dayOf(now, creator.timezone),
  });
  const goTo = (id: string): void => {
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const setUp = (): void => {
    setSettingUp(true);
    goTo('mise-en-route');
  };
  // Nothing sold and nothing waiting: what is left of her « Mise en route » is the first thing to do.
  const things: readonly Thing[] =
    neverSold && todos.length === 0
      ? left.slice(0, 3).map((line) => ({
          key: line.key,
          title: line.label,
          detail: line.hint,
          urgent: line.urgent === true,
          gesture: 'Commencer',
          wrap: (className, children) => (
            <button type="button" className={className} onClick={setUp}>
              {children}
            </button>
          ),
        }))
      : todos.map((todo) =>
          thingOf(creator, todo, (key) => {
            setOpened(key);
            goTo(`creuser-${key}`);
          }),
        );
  const who = [{ id: creator.id, displayName: creator.displayName }];
  return (
    <section className="ap-page" aria-label={`Aperçu de ${creator.displayName}`}>
      {/* A fan whose age waits on a person comes before all (ADR 0178). */}
      <MinorCases creators={who} enabled />
      {refused ? null : neverSold ? (
        <NoSaleYet setup={steps === null ? null : setupProgress(steps)} onSetup={setUp} />
      ) : data === undefined ? (
        insights.isError ? (
          <Failure onRetry={() => void insights.refetch()} />
        ) : (
          <div
            className="db-loading nv-plate ap-month--loading"
            role="status"
            aria-busy="true"
            aria-label="Chargement de son chiffre d’affaires"
          />
        )
      ) : (
        <HerMonth insights={data} selection={selection} onSelection={setSelection} />
      )}
      <div className="ap-now">
        <FirstThing
          things={things}
          empty={
            card === undefined && !overview.isError ? '…' : `Rien ne t’attend chez ${creator.displayName}`
          }
        />
        <WhoAnswers
          creator={creator}
          card={card}
          lyah={lyah}
          now={now}
          gesture={<CreatorAgentSwitch creator={creator} user={user} />}
        />
      </div>
      {/* What she has not answered yet, the owner answering in her place (INS-05): nothing if nothing waits. */}
      {isOwner ? (
        <>
          <OwnerDecisions creators={[creator]} showWho={false} at="top" />
          <OwnerDecisions creators={[creator]} showWho={false} at="under-day" />
        </>
      ) : null}
      {data === undefined || neverSold ? null : (
        <Comparable.Provider value={comparable(data)}>
          <Settled.Provider value={conclusionWait(data) === null}>
            {data.totals.current.revenueMinor > 0 ? (
              <div className="cnl-pair">
                {data.kinds.length === 0 ? null : (
                  <Card title={`D’où viennent les ${wholeEuros(data.totals.current.revenueMinor)}`}>
                    <MoneyFrom insights={data} />
                  </Card>
                )}
                <Card title="Où ils vont">
                  <MoneyGoes insights={data} several={false} her={creator.displayName} />
                </Card>
              </div>
            ) : null}
            <Card title="Pour creuser">
              <DigTiles
                items={herDigItems({
                  insights: data,
                  steering: steering.data,
                  opensTracking: true,
                  canEdit: isOwner,
                  tip,
                })}
                door={<ArrivalTile creatorId={creator.id} />}
                opened={opened}
                onOpen={setOpened}
              />
              {data.dollarsLeftOut ? (
                <p className="ins-note" role="note">
                  Des ventes en dollars sont laissées de côté : aucun taux de change n’est encore connu
                  (Équipe › Paie).
                </p>
              ) : null}
            </Card>
          </Settled.Provider>
        </Comparable.Provider>
      )}
      {isOwner ? <CreatorSetupBlock creatorId={creator.id} open={settingUp} onToggle={setSettingUp} /> : null}
      {tip.element}
    </section>
  );
}

/** A line of hers as « À toi » draws it: her tab, a tile of « Pour creuser », or words alone. */
function thingOf(creator: CreatorSummary, todo: ApercuTodo, onDig: (key: string) => void): Thing {
  const { key, title, detail, urgent, gesture, place } = todo;
  return {
    key,
    title,
    detail,
    urgent,
    gesture,
    wrap:
      place === null
        ? null
        : place.kind === 'dig'
          ? (className, children) => (
              <button
                type="button"
                className={className}
                onClick={() => {
                  onDig(place.key);
                }}
              >
                {children}
              </button>
            )
          : (className, children) => (
              <Link to="/creatrices" search={creatorsSearch(place.sheet, creator.id)} className={className}>
                {children}
              </Link>
            ),
  };
}

/** Who answers her fans now and who comes next, from her planning; then Lyah, with the gestures that stop her. */
function WhoAnswers({
  creator,
  card,
  lyah,
  now,
  gesture,
}: {
  creator: CreatorSummary;
  card: CreatorOverview | undefined;
  lyah: AgentState | null;
  now: Date;
  gesture: ReactNode;
}): JSX.Element {
  const zone = readerZone();
  const today = dayOf(now, zone);
  const planning = usePlanning({
    from: zonedInstant(addDays(today, -1), 0, zone).toISOString(),
    to: zonedInstant(addDays(today, 7), 0, zone).toISOString(),
    creatorId: creator.id,
  });
  const shifts = apercuShifts(planning.data, now);
  const answers = lyah?.kind === 'on' && card?.mode !== 'copilot';
  return (
    <section className="nv-plate ap-who" aria-labelledby="ap-who">
      <h2 id="ap-who" className="nv-h3">
        Qui répond
      </h2>
      {shifts === null ? (
        <p className="ap-who__note">{planning.isError ? 'Son planning ne se charge pas.' : '…'}</p>
      ) : shifts.current.length === 0 ? (
        <div>
          <p className="ap-who__lead">{answers ? <LyahName /> : 'Personne'}</p>
          {shifts.next === null ? (
            <p className="ap-who__note">Aucun shift à son nom ces sept jours.</p>
          ) : answers ? (
            <p className="ap-who__note">Personne de l’équipe n’est en shift.</p>
          ) : null}
        </div>
      ) : (
        shifts.current.map((shift) => (
          <div key={shift.memberId}>
            <p className="ap-who__lead ap-who__lead--cut">{shift.name}</p>
            <p className="ap-who__note nv-num">
              Jusqu’à {clockAt(shift.endsAt, zone)}
              {shift.checkedInAt === null ? ', poste pas encore pris' : ''}
            </p>
          </div>
        ))
      )}
      {gesture}
      {shifts?.next == null ? null : <NextShift shift={shifts.next} zone={zone} today={today} />}
    </section>
  );
}

/** Who comes next; the line opens the planning. */
function NextShift({ shift, zone, today }: { shift: ApercuShift; zone: string; today: string }): JSX.Element {
  return (
    <Link to="/equipe/planning" className="wl-row ap-who__next">
      <Avatar kind="chatter" name={shift.name} size={32} />
      <span className="wl-text">
        <span className="wl-title ap-who__name">Ensuite, {shift.name}</span>
        <span className="wl-detail nv-num">
          {dayWordOf(shift.startsAt, zone, today)}, {rangeAt(shift.startsAt, shift.endsAt, zone)}
        </span>
      </span>
      <Icon name="next" className="wl-go" />
    </Link>
  );
}
