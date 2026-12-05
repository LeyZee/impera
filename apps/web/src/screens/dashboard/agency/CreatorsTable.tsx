import type { JSX } from 'react';

import { Delta } from './AgencyInsights';
import type { CreatorLine, LyahWord } from './creators-table';
import type { KindBar } from './owner';
import { euros, frNumber } from './view';

import { Avatar } from '@/shell/Avatar';
import { Meter } from '@/shell/figures/figures';

/*
 * The creators' table, Lyah's word in the header and the kinds' bars of the owner's Dashboard (maquette validée le
 * 04/12, Design 05/12).
 */

const DOT: Readonly<Record<LyahWord['tone'], string>> = {
  ok: ' nv-tone--ok',
  calm: '',
  warn: ' nv-tone--warn',
  bad: ' nv-tone--bad',
};

/** Lyah's word, its dot first. */
export function LyahWordView({ word }: { word: LyahWord }): JSX.Element {
  return (
    <span className="ovw-lyah">
      <span className={`nv-dot${DOT[word.tone]}`} aria-hidden="true" />
      {word.text}
    </span>
  );
}

/** Top right of the page: what Lyah does for the creators, leading to their table. */
export function LyahChip({ word }: { word: LyahWord }): JSX.Element {
  return (
    <a className="nv-btn nv-btn--soft nv-btn--sm ovw-lyah-chip" href="#ovw-creators">
      <span className={`nv-dot${DOT[word.tone]}`} aria-hidden="true" />
      <span>Lyah · {word.text}</span>
    </a>
  );
}

/**
 * One line per creator: her revenue and its change, her objective (or the gesture to set it), Lyah, what waits. Her
 * name opens her Dashboard.
 */
export function CreatorsTable({
  lines,
  monthly,
  onCreator,
  onObjective,
}: {
  lines: readonly CreatorLine[];
  /** A month is read: the objective column has a meaning. */
  monthly: boolean;
  onCreator: (creatorId: string) => void;
  /** The owner sets the objectives: a creator without one offers « Fixer ». */
  onObjective: (() => void) | null;
}): JSX.Element {
  const waits = lines.some((line) => line.waiting !== null);
  const lyah = lines.some((line) => line.lyah !== null);
  return (
    <table className="ovw-table">
      <thead>
        <tr>
          <th scope="col">Créatrice</th>
          <th scope="col" className="ovw-table__num">
            Chiffre d’affaires
          </th>
          {monthly ? <th scope="col">Objectif</th> : null}
          {lyah ? <th scope="col">Lyah</th> : null}
          {waits ? (
            <th scope="col" className="ovw-table__num">
              À traiter
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.creatorId}>
            <th scope="row">
              <button
                type="button"
                className="ovw-table__who"
                onClick={() => {
                  onCreator(line.creatorId);
                }}
              >
                <Avatar kind="creator" name={line.name} size={28} tint={line.tint} />
                <span>{line.name}</span>
              </button>
            </th>
            <td className="ovw-table__num ovw-table__money">
              <span className="nv-num">{euros(line.revenueMinor)}</span>
              <Delta current={line.revenueMinor} previous={line.previousRevenueMinor} />
            </td>
            {monthly ? (
              <td className="ovw-table__goal">
                {line.objective !== null ? (
                  <>
                    <span className="ovw-table__k">Objectif </span>
                    <Meter percent={line.objective} label={`${String(line.objective)} % de son objectif`} />
                    <span className="nv-num">{line.objective}&nbsp;%</span>
                  </>
                ) : onObjective === null ? (
                  <span className="ovw-table__none">aucun</span>
                ) : (
                  <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onObjective}>
                    {/* « Fixer » under its column's title; alone on a phone's line, it says what (Design 05/12). */}
                    <span className="ovw-table__k">Objectif : </span>
                    <span className="ovw-table__fix">Fixer</span>
                  </button>
                )}
              </td>
            ) : null}
            {lyah ? <td>{line.lyah === null ? null : <LyahWordView word={line.lyah} />}</td> : null}
            {waits ? (
              <td className="ovw-table__num nv-num" data-label="à traiter">
                {line.waiting === null ? null : frNumber(line.waiting)}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** « D'où vient l'argent » in sorted bars (maquette): the label, its bar against the largest, its share. */
export function KindBars({ bars }: { bars: readonly KindBar[] }): JSX.Element {
  return (
    <ul className="ovw-bars">
      {bars.map((bar) => (
        <li key={bar.key} className="ovw-bars__row">
          <span className="ovw-bars__label">{bar.label}</span>
          <Meter
            percent={bar.width}
            colour="var(--nv-data-1)"
            label={`${bar.label} : ${euros(bar.cents)}, ${String(bar.share)} %`}
          />
          <span className="ovw-bars__share nv-num">{bar.share}&nbsp;%</span>
        </li>
      ))}
    </ul>
  );
}
