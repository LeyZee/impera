import { CONTENT_PLATFORMS, CREATOR_TINT_NAMES, type CreatorTint } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { AppearanceChoice } from './AppearanceChoice';
import { Avatar } from './Avatar';
import { EditorBar, type EditorState } from './EditorBar';
import { Fold } from './Fold';
import { Icon } from './Icon';
import { NetLogo } from './NetLogo';
import { NotFoundPage } from './NotFoundPage';
import { Switch } from './Switch';
import { Answer, Shares } from './answer/Answer';
import { Quay } from './figures/quay/Quay';
import { River, type RiverLane } from './figures/river/River';
import { ICONS, type IconName } from './icons';
import { Empty } from './states';

import './vitrine.css';

const isIconName = (name: string): name is IconName => name in ICONS;

/** Her eight tints in order, then the neutral one before she has chosen. */
const TINTS: readonly { readonly tint: CreatorTint | null; readonly name: string }[] = [
  ...CREATOR_TINT_NAMES.map((name, index) => ({ tint: index + 1, name })),
  { tint: null, name: 'Sans teinte' },
];

/** Two invented places people come from: one followed to the end, one nobody can follow past the start. */
const RIVER_LANES: readonly RiverLane[] = [
  {
    key: 'one',
    kind: 'through',
    start: 1200,
    onward: null,
    middle: 640,
    end: 210,
    colour: 'var(--nv-series-1)',
    name: 'Première page',
    from: { glyph: <Icon name="link" />, label: 'Première page', note: '1 200 visites' },
    to: { count: '210', value: '300 €', note: null },
    figures: [
      { value: '1 200', note: null },
      { value: '640', note: null },
      { value: '210', note: null },
      { value: '300 €', note: null },
    ],
    tips: { before: { title: 'Première page' }, after: { title: 'Première page' } },
    onOpen: null,
  },
  {
    key: 'two',
    kind: 'lost',
    start: 300,
    onward: 60,
    middle: 0,
    end: 0,
    leak: '1 sur 5 clique',
    colour: 'var(--nv-series-3)',
    name: 'Seconde page',
    from: { glyph: <Icon name="link" />, label: 'Seconde page', note: '300 visites' },
    to: null,
    figures: [
      { value: '300', note: null },
      { value: null, note: null },
      { value: null, note: null },
      { value: null, note: null },
    ],
    tips: { before: { title: 'Seconde page' }, after: { title: 'Seconde page' } },
    onOpen: null,
  },
];

/** An invented month, and the one before it, day by day. */
const MONTH = [12, 40, 40, 85, 130, 152, 210, 214, 260, 330, 338, 402, 455, 470].map((total, i) => ({
  key: String(i),
  title: `Jour ${String(i + 1)}`,
  total,
}));
const MONTH_BEFORE = [20, 32, 60, 71, 90, 130, 170, 190, 202, 240, 290, 300, 344, 390];

const STATES: readonly EditorState[] = ['saved', 'dirty', 'saving', 'error'];
const TEXT_SIZES = ['metric', 'title-1', 'title-2', 'headline', 'body', 'footnote', 'caption'] as const;
const STATUSES = ['sent', 'pending', 'human', 'error', 'sale'] as const;
const TONES = ['danger', 'warning', 'success', 'info'] as const;

/**
 * The showcase of the design system's bricks (Nuit pro, ADR 0179): every brick in its states, Nuit and Jour, at every
 * width. A page for whoever builds a screen, in development only; in production it is not there.
 */
export function Vitrine(): JSX.Element {
  const [title, setTitle] = useState('Sexto du soir');
  const [on, setOn] = useState(true);
  if (!import.meta.env.DEV) return <NotFoundPage />;
  return (
    <div className="dsv-page">
      <h1 className="dsv-h1">Vitrine du design system</h1>

      <section className="dsv-band" aria-labelledby="dsv-text">
        <h2 id="dsv-text" className="nv-h2">
          Texte : 7 tailles
        </h2>
        {TEXT_SIZES.map((size) => (
          <p key={size} className="dsv-sample" data-size={size}>
            {size} · Ce soir, Lina a vendu 3 scripts
          </p>
        ))}
      </section>

      <section className="dsv-band" aria-labelledby="dsv-tones">
        <h2 id="dsv-tones" className="nv-h2">
          Couleur : un sens chacune
        </h2>
        <div className="dsv-row">
          {TONES.map((tone) => (
            <span key={tone} className="dsv-tone" data-tone={tone}>
              {tone}
            </span>
          ))}
        </div>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-buttons">
        <h2 id="dsv-buttons" className="nv-h2">
          Boutons
        </h2>
        <div className="dsv-row">
          <button type="button" className="nv-btn nv-btn--neon">
            Action principale
          </button>
          <button type="button" className="nv-btn">
            Secondaire
          </button>
          <button type="button" className="nv-btn nv-btn--plain">
            Discret
          </button>
          <button type="button" className="nv-btn" disabled>
            Indisponible
          </button>
        </div>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-editor">
        <h2 id="dsv-editor" className="nv-h2">
          Barre d'éditeur
        </h2>
        {STATES.map((state) => (
          <div key={state} className="dsv-frame">
            <EditorBar
              title={title}
              titleLabel="Nom de la structure"
              onRename={setTitle}
              back={
                <button type="button" className="nv-btn nv-btn--plain" aria-label="Retour">
                  <Icon name="back" />
                </button>
              }
              state={state}
              actions={
                <button type="button" className="nv-btn nv-btn--neon">
                  Enregistrer
                </button>
              }
            />
          </div>
        ))}
      </section>

      <section className="dsv-band" aria-labelledby="dsv-controls">
        <h2 id="dsv-controls" className="nv-h2">
          Contrôles
        </h2>
        <div className="dsv-frame dsv-frame--pad">
          <AppearanceChoice />
          <label className="dsv-row">
            <Switch checked={on} onChange={setOn} />
            Interrupteur {on ? 'allumé' : 'éteint'}
          </label>
          <label className="nv-field">
            <span className="nv-field__label">Champ</span>
            <input className="nv-field__control" defaultValue="Texte saisi" />
          </label>
          <div className="dsv-row">
            {STATUSES.map((status) => (
              <span key={status} className={`nv-status nv-status--${status}`}>
                <span className="nv-status__dot" aria-hidden="true" />
                {status}
              </span>
            ))}
          </div>
          <div className="nv-tags">
            <span className="nv-tag">Étiquette</span>
            <span className="nv-tag nv-tag--tint">Teintée</span>
            <span className="nv-tag nv-tag--inferred">Déduite</span>
          </div>
        </div>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-empty">
        <h2 id="dsv-empty" className="nv-h2">
          État vide
        </h2>
        <div className="dsv-frame">
          <Empty
            icon={<Icon name="photo" size={20} />}
            plate
            title="Aucun média cette semaine."
            action={
              <button type="button" className="nv-btn">
                Déposer un média
              </button>
            }
          />
        </div>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-avatars">
        <h2 id="dsv-avatars" className="nv-h2">
          Avatars
        </h2>
        <div className="dsv-row">
          {TINTS.map(({ tint, name }) => (
            <Avatar key={name} kind="creator" name="Lina Démo" size={56} tint={tint} label={name} />
          ))}
        </div>
        <div className="dsv-row">
          {TINTS.map(({ tint, name }) => (
            <Avatar key={name} kind="creator" name="Lina Démo" size={32} tint={tint} />
          ))}
        </div>
        <div className="dsv-row">
          <Avatar kind="chatter" name="Chatteur Un" size={48} label="Chatteur" />
          <Avatar kind="manager" name="Manager Un" size={48} label="Manager" />
          <Avatar kind="chatter" name="Chatteur Un" size={32} />
          <Avatar kind="manager" name="Manager Un" size={32} />
          <Avatar kind="chatter" name="Chatteur Un" size={24} />
          <Avatar kind="manager" name="Manager Un" size={24} />
        </div>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-networks">
        <h2 id="dsv-networks" className="nv-h2">
          Réseaux
        </h2>
        <div className="dsv-row">
          {CONTENT_PLATFORMS.map((platform) => (
            <NetLogo key={platform} platform={platform} />
          ))}
          {CONTENT_PLATFORMS.map((platform) => (
            <NetLogo key={`${platform}-sm`} platform={platform} small />
          ))}
          <NetLogo platform="x" small dim />
        </div>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-answer">
        <h2 id="dsv-answer" className="nv-h2">
          La réponse d’abord : un chiffre, un geste, de quoi il est fait
        </h2>
        <Answer
          label="Attendent une réponse"
          value="12 fans"
          action={
            <button type="button" className="nv-btn nv-btn--neon">
              Ouvrir le premier
            </button>
          }
          beside={
            <Shares
              label="Qui s’en occupe"
              parts={[
                { key: 'nobody', label: 'Personne', value: 2, colour: 'var(--nv-danger)' },
                { key: 'agent', label: 'Lyah', value: 7, colour: 'var(--nv-mean-lyah)' },
                { key: 'team', label: 'Équipe', value: 3, colour: 'var(--nv-mean-team)' },
              ]}
            />
          }
        />
        <section className="nv-plate nv-plate--pad">
          <Fold title="Ses documents" sum="2 sur 3">
            <p>Le reste, une fois la ligne ouverte.</p>
          </Fold>
          <Fold title="Ses absences" sum="aucune">
            <p>Rien à montrer.</p>
          </Fold>
        </section>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-quay">
        <h2 id="dsv-quay" className="nv-h2">
          La courbe en néon : le seul endroit éclairé d’un écran
        </h2>
        {(['neon', 'agent'] as const).map((tone) => (
          <Quay
            key={tone}
            tone={tone}
            label="Exemple de cumul"
            steps={MONTH}
            before={MONTH_BEFORE}
            format={(total) => String(total)}
            names={{ now: 'ce mois', before: 'le mois d’avant' }}
            axis={tone === 'neon' ? ['Jour 1', 'Jour 14'] : ['Jour 1', 'Jour 5', 'Jour 10', 'Jour 14']}
          >
            <p className="dsv-sample" data-size="metric">
              470
            </p>
          </Quay>
        ))}
        <Quay
          label="Rien de vendu"
          steps={MONTH.slice(0, 2).map((step) => ({ ...step, total: 0 }))}
          before={null}
          format={(total) => String(total)}
          names={{ now: 'ce mois', before: 'le mois d’avant' }}
          axis={['Jour 1']}
        >
          <p className="dsv-sample" data-size="metric">
            0
          </p>
        </Quay>
      </section>

      <section className="dsv-band" aria-labelledby="dsv-river">
        <h2 id="dsv-river" className="nv-h2">
          Le fleuve : d’où ils partent, combien arrivent, ce qu’ils rapportent
        </h2>
        <River
          label="Exemple de chemin"
          narrow={false}
          hub={null}
          heads={[
            { label: 'Visitent', value: '1 500', note: null },
            { label: 'Arrivent', value: '640', note: null },
            { label: 'Deviennent fans', value: '210', note: null },
            { label: 'Net', value: '300 €', note: null },
          ]}
          lanes={RIVER_LANES}
        />
      </section>

      <section className="dsv-band" aria-labelledby="dsv-icons">
        <h2 id="dsv-icons" className="nv-h2">
          Dictionnaire d'icônes
        </h2>
        <ul className="dsv-icons">
          {Object.keys(ICONS)
            .filter(isIconName)
            .map((name) => (
              <li key={name} className="dsv-icon">
                <Icon name={name} size={20} />
                <code>{name}</code>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}
