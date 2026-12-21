import type { JSX } from 'react';

import type { CreatorLine, CreatorLyah } from './creator-lines';
import { euros, frNumber } from './view';

import { Avatar } from '@/shell/Avatar';
import { Meter } from '@/shell/figures/figures';

const DOT: Readonly<Record<CreatorLyah['tone'], string>> = {
  ok: ' nv-tone--ok',
  calm: '',
  warn: ' nv-tone--warn',
  bad: ' nv-tone--bad',
};

/** What Lyah does for her, its dot first. */
function LyahDoes({ lyah }: { lyah: CreatorLyah }): JSX.Element {
  return (
    <span className="ovw-lyah">
      <span className={`nv-dot${DOT[lyah.tone]}`} aria-hidden="true" />
      {lyah.does}
    </span>
  );
}

/**
 * One line per creator: her revenue, her objective (or the gesture to set it), Lyah, what waits. Her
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
              Fans sans réponse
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
                <Avatar kind="creator" name={line.name} size={34} tint={line.tint} />
                <span>{line.name}</span>
              </button>
            </th>
            <td className="ovw-table__num ovw-table__money">
              <span className="nv-num">{euros(line.revenueMinor)}</span>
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
            {lyah ? <td>{line.lyah === null ? null : <LyahDoes lyah={line.lyah} />}</td> : null}
            {waits ? (
              <td className="ovw-table__num nv-num" data-label="sans réponse">
                {line.waiting === null ? null : frNumber(line.waiting)}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
