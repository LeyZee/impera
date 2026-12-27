import { sameWord, subjectWords, type CreatorId, type HerFact } from '@impera/contracts';
import { useRef, type JSX } from 'react';

import { KeepIt } from '../KeepIt';
import { tellUsed } from '../api';
import { agoWords } from '../words';

import { COPIED_WORDS, useCopy } from './CopyWords';

import { readerZone } from '@/scheduling/time';

/** The words of the line that answer his, underlined: he sees why it came up. */
function Lit({ text, query }: { text: string; query: string }): JSX.Element {
  const wanted = subjectWords(query);
  return (
    <>
      {text.split(/([\p{L}\d]+)/u).map((part, at) => {
        const [word] = subjectWords(part);
        return word !== undefined && wanted.some((one) => sameWord(one, word)) ? (
          <mark key={at}>{part}</mark>
        ) : (
          part
        );
      })}
    </>
  );
}

/** What a line says; her limits read one by one, never as one sentence with capitals inside. */
export const EachLine = ({ fact, query = '' }: { fact: HerFact; query?: string }): JSX.Element => (
  <>
    {(fact.each ?? [fact.value]).map((line) => (
      <span key={line} className="ah-each">
        <Lit text={line} query={query} />
      </span>
    ))}
  </>
);

/**
 * One answer of the search and where it comes from. Only her own words to her fans copy: a line of her sheet is read,
 * then said his way, and what is for the team is never one tap from a fan.
 */
export function FactLine({
  creatorId,
  creatorName,
  fact,
  group,
  query,
  now,
}: {
  creatorId: CreatorId;
  creatorName: string;
  fact: HerFact;
  group: string | null;
  query: string;
  now: Date;
}): JSX.Element {
  const words = useRef<HTMLParagraphElement>(null);
  const { state, copy } = useCopy(fact.value, words);
  const { said } = fact;
  return (
    <div className="ah-fact">
      <small>{group === null ? fact.label : `${group}, ${fact.label.toLowerCase()}`}</small>
      <p className="ah-value" ref={words}>
        <EachLine fact={fact} query={query} />
      </p>
      {said?.audience === 'team' ? <KeepIt /> : null}
      <div className="ah-fact__foot">
        <small>
          {said === undefined
            ? 'Dans sa fiche'
            : `Dit par ${creatorName}, ${agoWords(said.at, now, readerZone()).toLowerCase()}`}
        </small>
        {said?.audience === 'fans' ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            aria-live="polite"
            onClick={() => {
              void copy();
              void tellUsed(creatorId, said.id);
            }}
          >
            {state === 'idle' ? 'Copier' : COPIED_WORDS[state]}
          </button>
        ) : null}
      </div>
    </div>
  );
}
