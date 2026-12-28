import type { Me } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { french, Guide, withKeys } from './Guide';
import { AUDIENCE_COLOUR, audienceOf } from './beside';
import { HELP, type HelpAudience, type HelpGuide } from './guides';

import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { NavIcon, type NavIconName } from '@/shell/NavIcon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty } from '@/shell/states';

import './help.css';

/** The pages of help that already exist, each for whom it serves. */
const PAGES: readonly {
  readonly to: '/aide/installer' | '/aide/extension' | '/aide/reveal' | '/notifications';
  /** Reveal's plug is the dictionary's: the same gesture wears it on every screen (recette L06-26). */
  readonly icon: NavIconName | 'reveal';
  readonly label: string;
  readonly for: readonly HelpAudience[];
}[] = [
  {
    to: '/aide/installer',
    icon: 'phone',
    label: 'Installer Impera',
    for: ['owner', 'manager', 'chatter', 'creator'],
  },
  {
    to: '/notifications',
    icon: 'bell',
    label: 'Régler mes notifications',
    for: ['owner', 'manager', 'chatter', 'creator'],
  },
  {
    to: '/aide/extension',
    icon: 'puzzle',
    label: 'Installer l’extension',
    for: ['owner', 'manager', 'chatter'],
  },
  { to: '/aide/reveal', icon: 'reveal', label: 'Reconnecter Reveal', for: ['owner'] },
];

/** Without its accents nor its capitals: « equipe » finds « Équipe ». */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Whether every word typed is somewhere in the text. */
function says(texts: readonly string[], query: string): boolean {
  const text = plain(texts.join(' '));
  return plain(query)
    .split(/\s+/u)
    .every((word) => text.includes(word));
}

/** A guide by its words on the page and in its steps: « deux facteurs » finds the first day too. */
const wordsOf = (guide: HelpGuide): readonly string[] => [
  guide.title,
  guide.summary,
  ...guide.steps.map((step) => step.do),
];

/**
 * The person's guide (« ok maquette » du 23/12): what do you want to do, first; then where to begin (what this space
 * is for, the pages of help, the real questions) beside every guide, folded, the essential ones first. A search keeps
 * what answers it, guides and questions alike.
 */
export function HelpContent({ audience }: { audience: HelpAudience }): JSX.Element {
  const book = HELP[audience];
  const colour = AUDIENCE_COLOUR[audience];
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const guides = [...book.guides]
    .sort((left, right) => Number(right.essential === true) - Number(left.essential === true))
    .filter((guide) => !searching || says(wordsOf(guide), query.trim()));
  const questions = book.faq.filter(
    (item) => !searching || says([item.q, item.a, ...(item.reasons ?? [])], query.trim()),
  );
  return (
    <div className="hp__stack" style={{ '--_c': colour }}>
      <label className="hp__search">
        <span className="sr-only">Que veux-tu faire ?</span>
        <input
          type="search"
          className="nv-field__control"
          placeholder="Que veux-tu faire ?"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </label>
      {guides.length === 0 && questions.length === 0 ? (
        <div className="nv-plate nv-plate--pad" role="status">
          <Empty title="Aucun guide ne parle de ça.">
            {/* The owner is the agency: nobody above him to ask. */}
            {audience === 'owner' ? 'Essaie un autre mot.' : 'Essaie un autre mot, ou demande à l’agence.'}
          </Empty>
        </div>
      ) : (
        <div className="hp__cards" data-search={searching ? '' : undefined}>
          <div className="hp__side">
            {searching ? null : (
              <section className="nv-plate nv-plate--pad hp__card" aria-labelledby="hp-start">
                <h2 className="nv-h2" id="hp-start">
                  Pour commencer
                </h2>
                <p className="hp__lead">{french(book.lead)}</p>
                <ul className="hp__links">
                  {PAGES.filter((page) => page.for.includes(audience)).map((page) => (
                    <li key={page.to}>
                      <Link to={page.to} className="hp__link">
                        <span className="hp__link-icon" aria-hidden="true">
                          {page.icon === 'reveal' ? (
                            <Icon name="reveal" size={20} />
                          ) : (
                            <NavIcon name={page.icon} />
                          )}
                        </span>
                        {page.label}
                        <Icon name="next" className="hp__go" />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Fold title="Ta journée en trois temps">
                  <ol className="hp__day">
                    {book.day.map((beat) => (
                      <li key={beat.title}>
                        <b>{french(beat.title)}</b> {withKeys(beat.text)}
                      </li>
                    ))}
                  </ol>
                </Fold>
              </section>
            )}
            {questions.length === 0 ? null : (
              <section className="nv-plate nv-plate--pad hp__card" aria-labelledby="hp-faq">
                <h2 className="nv-h2" id="hp-faq">
                  Questions fréquentes
                </h2>
                <div>
                  {questions.map((item) => (
                    <Fold key={item.q} title={french(item.q)}>
                      <p className="hp__a">{withKeys(item.a)}</p>
                      {item.reasons === undefined ? null : (
                        <Fold title="Voir les motifs possibles">
                          <ul className="hp__a">
                            {item.reasons.map((reason) => (
                              <li key={reason}>{french(reason)}</li>
                            ))}
                          </ul>
                        </Fold>
                      )}
                    </Fold>
                  ))}
                </div>
              </section>
            )}
          </div>
          {guides.length === 0 ? null : (
            <section className="nv-plate nv-plate--pad hp__card" aria-labelledby="hp-guides">
              <h2 className="nv-h2" id="hp-guides">
                {searching ? 'Les guides qui en parlent' : 'Tous les guides'}
              </h2>
              <div className="hp__guides">
                {guides.map((guide) => (
                  <Guide key={guide.id} guide={guide} colour={colour} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Aide: the person's guide, the owner's, a manager's, a chatter's or a creator's, outside every tab since the names of
 * 06/12 (ex Moi › Aide and Réglages › Aide), reached from the account's menu and from Moi › Compte.
 */
export function HelpPage({ user }: { user: Me }): JSX.Element {
  return (
    <Page>
      <PageHeader title="Aide" />
      <HelpContent audience={audienceOf(user)} />
    </Page>
  );
}
