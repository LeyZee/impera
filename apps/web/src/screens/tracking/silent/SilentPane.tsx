import type { CreatorSummary, SilentFan, SilentGroup } from '@impera/contracts';
import { useEffect, useState, type JSX, type ReactNode } from 'react';

import { FanGroup, focusLine, type FanLineView } from '../FanList';
import { Reader } from '../Reader';

import { useSilentFans } from './api';
import { gapWords, GROUP_TITLES, lineWords, readState, silentTitle } from './words';

import { Icon } from '@/shell/Icon';
import { Empty, Failure, Skeleton } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

const GROUPS: readonly SilentGroup[] = ['recent', 'older', 'contacted'];
const PAGE = 20;
const FIRST: Readonly<Record<SilentGroup, number>> = { recent: PAGE, older: PAGE, contacted: PAGE };
/** Typed letters are asked of the server once the hand rests. */
const REST_MS = 250;

/**
 * « Jamais écrit » (« ok maquette », 26/12/2026): the subscribers who never wrote, in place of the conversations. Three
 * groups, one open at a time, so that the first is a list one can finish. Nobody here is late: no number of it goes to
 * the menu. Leaving for Reveal takes the fan, so that two people never write to the same one.
 */
export function SilentPane({
  creators,
  creatorId,
  onEveryone,
  choice,
  selected,
  onSelect,
  now,
  selfScope,
  notice,
}: {
  creators: readonly Pick<CreatorSummary, 'id' | 'displayName' | 'tint'>[];
  /** The only creator shown; `null`, every one of them. */
  creatorId: string | null;
  /** Set when she was asked for by a link: every creator again. */
  onEveryone: (() => void) | null;
  /** The segment that led here. */
  choice: ReactNode;
  selected: string | null;
  onSelect: (conversationId: string | null) => void;
  now: Date;
  /** A chatter: his creator of now, by whom to begin, without a search. */
  selfScope: boolean;
  notice: ReactNode;
}): JSX.Element {
  const [search, setSearch] = useState('');
  const [asked, setAsked] = useState('');
  const [shown, setShown] = useState(FIRST);
  /** `undefined`, nobody chose: the first group that has someone. */
  const [chosen, setChosen] = useState<SilentGroup | null | undefined>(undefined);
  const beside = useBesideList();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAsked(search.trim());
    }, REST_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [search]);
  const query = useSilentFans({ creatorId, q: asked, shown });
  const { data } = query;
  const state = data === undefined ? null : readState(data.creators);
  const total = data === undefined ? 0 : GROUPS.reduce((sum, group) => sum + data.counts[group], 0);
  const known = state === 'ok' && data !== undefined ? data : null;
  const filled = known === null ? [] : GROUPS.filter((group) => known.counts[group] > 0);
  const open = chosen === undefined || (chosen !== null && !filled.includes(chosen)) ? filled[0] : chosen;
  const everyone = known === null ? [] : GROUPS.flatMap((group) => known[group]);
  const inOpen = known === null || open == null ? [] : known[open];
  const shownId = selected ?? (beside ? (inOpen[0]?.conversationId ?? null) : null);
  // The fan read stays read when his line leaves the list: written to, he may fall behind the lines asked.
  const [last, setLast] = useState<SilentFan | null>(null);
  const found = everyone.find((fan) => fan.conversationId === shownId);
  if (found !== undefined && found !== last) setLast(found);
  const reading = found ?? (last?.conversationId === shownId ? last : null);

  const creatorOf = (id: string) => creators.find((creator) => creator.id === id);
  const viewOf = (fan: SilentFan): FanLineView => {
    const said = lineWords(fan, now);
    return {
      key: fan.conversationId,
      conversationId: fan.conversationId,
      name: fan.displayName,
      creator: {
        displayName: creatorOf(fan.creatorId)?.displayName ?? '',
        tint: creatorOf(fan.creatorId)?.tint ?? null,
      },
      when: '',
      tone: null,
      reason: said.mine ? said.words : null,
      words: said.words,
      spentMinor: 0,
    };
  };

  const nobody =
    data === undefined ? null : state !== 'ok' ? (
      <div className="ws-nobody" role="alert">
        <Empty
          icon={<Icon name="warning" size={20} />}
          title={
            state === 'never'
              ? 'Impera n’a pas encore lu ses abonnés dans Reveal'
              : 'Reveal n’a pas répondu, on ne sait pas qui n’a jamais écrit'
          }
          action={
            <button type="button" className="nv-btn nv-btn--soft" onClick={() => void query.refetch()}>
              Réessayer
            </button>
          }
        />
      </div>
    ) : total === 0 && asked === '' ? (
      <div className="ws-nobody">
        <Empty icon={<Icon name="done" size={20} />} title="Tous les abonnés ont écrit au moins une fois" />
      </div>
    ) : null;
  const failed = query.isError ? <Failure inline onRetry={() => void query.refetch()} /> : null;
  const alone = data === undefined ? failed : nobody;
  const title =
    known === null || total === 0 ? null : (
      <h2 className="nv-h3 ws-list__title nv-num">{silentTitle(total)}</h2>
    );
  const her = creatorId === null ? undefined : creatorOf(creatorId);

  return (
    <div className="tr-layout ws">
      <div className="tr-side ws-list">
        {notice}
        <div className="ws-list__head">
          {selfScope ? (
            title
          ) : (
            <label>
              <span className="sr-only">Chercher un fan par son pseudo</span>
              <input
                type="search"
                className="nv-field__control"
                placeholder="Chercher un fan"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
              />
            </label>
          )}
          {choice}
          {onEveryone === null || her === undefined ? null : (
            <button
              type="button"
              className="nv-chip ws-only"
              aria-label={`Chez ${her.displayName} : voir toutes les créatrices`}
              onClick={onEveryone}
            >
              Chez {her.displayName}
              <Icon name="close" size={16} />
            </button>
          )}
          {selfScope ? null : title}
        </div>
        <div className="ws-list__rows" role="group" aria-label="Fans qui n’ont jamais écrit">
          {data === undefined && !query.isError ? (
            <Skeleton label="Chargement des fans…">
              <i className="nv-skeleton__bar" />
              <i className="nv-skeleton__bar" />
              <i className="nv-skeleton__bar" />
            </Skeleton>
          ) : null}
          {beside ? null : alone}
          {known !== null && total === 0 && asked !== '' ? (
            <p className="ws-none">Aucun fan ne porte ce pseudo dans la liste.</p>
          ) : null}
          {known === null
            ? null
            : filled.map((group) => (
                <section key={group} className="ws-group">
                  <h3 className="nv-eyebrow ws-fold">
                    <button
                      type="button"
                      aria-expanded={open === group}
                      onClick={() => {
                        setChosen(open === group ? null : group);
                      }}
                    >
                      <span>{GROUP_TITLES[group]}</span>
                      <span className="ws-fold__count nv-num">{known.counts[group]}</span>
                      <Icon name="expand" />
                    </button>
                  </h3>
                  {open === group ? (
                    <>
                      <FanGroup
                        title={null}
                        label={GROUP_TITLES[group]}
                        lines={known[group].map(viewOf)}
                        shown={Infinity}
                        openId={shownId}
                        onOpen={onSelect}
                      />
                      {known.counts[group] > known[group].length ? (
                        <button
                          type="button"
                          className="ws-more"
                          disabled={query.isPlaceholderData}
                          onClick={() => {
                            setShown((all) => ({ ...all, [group]: all[group] + PAGE }));
                          }}
                        >
                          {`En voir ${String(Math.min(PAGE, known.counts[group] - known[group].length))} de plus`}
                          <Icon name="expand" />
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </section>
              ))}
          {known === null
            ? null
            : gapWords(known.creators, (id) => creatorOf(id)?.displayName).map((words) => (
                <p key={words} className="ws-none">
                  {words}
                </p>
              ))}
        </div>
      </div>
      {alone !== null && beside ? (
        <section className="tr-reader tr-reader--idle ws-alone" aria-label="Conversation">
          {alone}
        </section>
      ) : reading === null ? (
        <section className="tr-reader tr-reader--idle ws-alone" aria-label="Conversation">
          {data === undefined ? null : (
            <Empty icon={<Icon name="message" size={20} />} title="Choisis un fan à gauche." />
          )}
        </section>
      ) : (
        <Reader
          key={reading.conversationId}
          creatorId={reading.creatorId}
          conversationId={reading.conversationId}
          canDecide
          selfScope={selfScope}
          silent={reading}
          holderName={reading.heldBy === null || reading.heldBy.you ? null : reading.heldBy.name}
          creatorName={creators.length > 1 ? creatorOf(reading.creatorId)?.displayName : undefined}
          onClose={() => {
            onSelect(null);
            focusLine(reading.conversationId);
          }}
        />
      )}
    </div>
  );
}
