import {
  ageOn,
  LANGUAGES,
  PERSONA_OPTIONS,
  PERSONA_SHEET_BOUNDS,
  SHEET_LONG_MAX,
  SHEET_SHORT_MAX,
  type SheetQuestion,
} from '@impera/contracts';
import { useContext, useId, useState, type JSX, type ReactNode } from 'react';

import { Sections, type SectionItem, type SectionOnScreen } from '../sections/Sections';

import { Field, FormContext, NumberInput, Picker } from './fields';
import {
  answeredIn,
  answerText,
  BARELY_KNOWN,
  hasChange,
  isPlaceholder,
  issueCountByPanel,
  localDay,
  localTime,
  panelId,
  panelTitle,
  SHEET_ON_SCREEN,
  type Answer,
  type PanelKey,
  type SheetDraft,
} from './model';

import { useGrowingArea } from '@/lib/growing-area';
import { DayField } from '@/scheduling/DayField';
import { cityOf } from '@/scheduling/time';

/**
 * Sa fiche (ADR 0079): Desirali's seven panels, in the order of `SHEET_ON_SCREEN`, one on screen at a time beside the list of
 * them (« ok maquette », 23/12), with its labels word for word and its layout (the whole row, half of it or a third; one column on a phone). Every answer is free text the model reads, but six: the date,
 * the two measures, the number of partners, the time zone (hers, shown, never changed here) and the languages.
 */
export function SheetPanels({
  sheet,
  onAnswer,
  section,
  timezone,
  isOwner,
}: {
  sheet: SheetDraft;
  onAnswer: (panel: PanelKey, key: string, value: Answer) => void;
  /** The one on screen; the page picks another to show a field in it. */
  section: SectionOnScreen;
  /** The creator's own zone (`creators.timezone`), the one the code goes by (ADR 0079 § 3). */
  timezone: string | null;
  isOwner: boolean;
}): JSX.Element {
  const form = useContext(FormContext);
  const id = useId();
  const counts = issueCountByPanel(form.issues);
  const items = SHEET_ON_SCREEN.map((panel): SectionItem => {
    const toFix = counts[panel.key] ?? 0;
    const { answered, total } = answeredIn(panel.key, sheet);
    return {
      id: panelId(panel.key),
      label: panelTitle(panel.key),
      state:
        toFix > 0
          ? `${String(toFix)} à corriger`
          : total === 1
            ? answered === 1
              ? 'Répondu'
              : 'Pas encore de réponse'
            : `${String(answered)} ${answered > 1 ? 'réponses' : 'réponse'} sur ${String(total)}`,
      warn: toFix > 0 || answered / total < BARELY_KNOWN,
    };
  });
  const unsaved = SHEET_ON_SCREEN.filter((panel) => hasChange(form.changed, `sheet.${panel.key}`));
  return (
    <Sections
      items={items}
      label="Les rubriques de sa fiche"
      section={section}
      unsaved={unsaved.map((panel) => panelId(panel.key))}
    >
      {SHEET_ON_SCREEN.map((panel) => (
        // Hidden, its answers stay in the page: « Voir » finds them, and nothing typed is lost.
        <section
          key={panel.key}
          id={panelId(panel.key)}
          className="nv-plate ps-sheet-panel"
          data-panel={panel.key}
          aria-labelledby={`${id}-${panel.key}`}
          hidden={section.current !== panelId(panel.key)}
        >
          <h3 className="nv-h3 ps-sheet-panel__title" id={`${id}-${panel.key}`}>
            {panelTitle(panel.key)}
          </h3>
          <div className="ps-sheet-panel__body">
            {panel.questions.map((question) => (
              <Question
                key={question.key}
                panel={panel.key}
                question={question}
                value={sheet[panel.key][question.key]}
                onAnswer={(value) => {
                  onAnswer(panel.key, question.key, value);
                }}
                timezone={timezone}
                isOwner={isOwner}
              />
            ))}
          </div>
        </section>
      ))}
    </Sections>
  );
}

type Language = (typeof LANGUAGES)[number];
const isLanguage = (value: string): value is Language => LANGUAGES.some((language) => language === value);

/**
 * « 26 ans », her age on the local calendar of today (recette créatrice 10: « aujourd’hui » read like a birthday);
 * nothing for a date not yet whole or still to come.
 */
export function ageLine(birthDate: string, today: string = localDay()): string | undefined {
  try {
    const age = ageOn(birthDate, today);
    return age >= 0 ? `${String(age)} ans` : undefined;
  } catch {
    return undefined;
  }
}

/** One question, drawn by its kind, at its width; its path in the persona is `sheet.<panel>.<key>`. */
function Question({
  panel,
  question,
  value,
  onAnswer,
  timezone,
  isOwner,
}: {
  panel: PanelKey;
  question: SheetQuestion;
  value: Answer | undefined;
  onAnswer: (value: Answer) => void;
  timezone: string | null;
  isOwner: boolean;
}): JSX.Element {
  const id = useId();
  const path = `sheet.${panel}.${question.key}`;
  const [dateUnreadable, setDateUnreadable] = useState(false);
  const label = question.label;
  const field = (control: ReactNode, hint?: ReactNode, controlId: string | undefined = id): JSX.Element => (
    <div className="ps-q" data-width={question.width}>
      <Field label={label} hint={hint ?? question.help} path={path} id={controlId}>
        {control}
      </Field>
    </div>
  );

  switch (question.kind) {
    case 'short':
    case 'long':
      return field(
        <FreeAnswer
          id={id}
          value={answerText(value)}
          long={question.kind === 'long'}
          onChange={(text) => {
            // An emptied field is no answer, never an empty string (the schema reads null).
            onAnswer(text.trim() === '' ? null : text);
          }}
        />,
      );
    case 'date': {
      const day = answerText(value);
      return field(
        <DayField
          id={id}
          className="ps-input"
          value={isPlaceholder(day) ? '' : day}
          toward="past"
          optional
          onChange={onAnswer}
          invalid={dateUnreadable}
          onUnreadable={setDateUnreadable}
        />,
        dateUnreadable ? 'Un jour comme 12/05/1998, ou 120598.' : ageLine(day),
      );
    }
    case 'decimal':
      return field(
        <Decimal
          id={id}
          value={typeof value === 'number' ? value : null}
          unit={question.key === 'height_m' ? 'm' : 'kg'}
          onChange={onAnswer}
        />,
      );
    case 'integer':
      return field(
        <NumberInput
          id={id}
          nullable
          unit=""
          bounds={PERSONA_SHEET_BOUNDS.bodyCount}
          value={typeof value === 'number' ? value : null}
          onChange={onAnswer}
        />,
      );
    case 'timezone':
      // Not a field: it does not change here (ADR 0079 § 3). Her city and her hour, one line (CREA-27).
      return field(
        timezone === null ? (
          <p className="ps-static-line">Fuseau de la créatrice pas encore réglé</p>
        ) : (
          <p className="ps-static-line" title={timezone}>
            {cityOf(timezone)} · {localTime(timezone)} chez elle
          </p>
        ),
        isOwner ? 'Celui de la créatrice, à changer dans Compte › Profil.' : 'Celui de la créatrice.',
        undefined,
      );
    case 'languages':
      return field(
        <Picker
          id={id}
          label={label}
          placeholder="Choisir une ou plusieurs langues"
          empty="Aucune langue ne correspond"
          options={PERSONA_OPTIONS.languages}
          // Her first language is the one she answers in: a new pick goes last, her order stays.
          keepOrder
          values={Array.isArray(value) ? value.filter(isLanguage) : []}
          onChange={onAnswer}
        />,
      );
  }
}

/**
 * A free answer: never cut, it grows with what is written (Desirali's one-line fields hold paragraphs, recette
 * persona 06/11). A long answer starts on three lines and counts its characters; a short one starts on one line and
 * counts them only near its end.
 */
function FreeAnswer({
  id,
  value,
  long,
  onChange,
}: {
  id: string;
  value: string;
  long: boolean;
  onChange: (value: string) => void;
}): JSX.Element {
  const shown = isPlaceholder(value) ? '' : value;
  const max = long ? SHEET_LONG_MAX : SHEET_SHORT_MAX;
  // A folded panel has no height to measure: where the browser does not size it, the field keeps its rows until typed in.
  const ref = useGrowingArea(shown);
  const near = shown.length > max * 0.9;
  return (
    <div className="ps-area" data-long={long ? 'true' : undefined}>
      <textarea
        ref={ref}
        id={id}
        className="nv-glass nv-field__control ps-input ps-answer"
        value={shown}
        rows={long ? 3 : 1}
        maxLength={max}
        placeholder="À remplir"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {long || near ? (
        <span className="ps-area__count" data-near={near ? 'true' : undefined}>
          {shown.length.toLocaleString('fr-FR')} / {max.toLocaleString('fr-FR')}
        </span>
      ) : null}
    </div>
  );
}

/** « 1,68 » as she types it: a comma or a point, the unit after. Emptied, it is no answer. */
function Decimal({
  id,
  value,
  unit,
  onChange,
}: {
  id: string;
  value: number | null;
  unit: string;
  onChange: (value: number | null) => void;
}): JSX.Element {
  const [text, setText] = useState(() => shownDecimal(value));
  // Another value than the one typed (an import, « Tout annuler »): the field shows it.
  if (parseDecimal(text) !== value && !(Number.isNaN(value) && Number.isNaN(parseDecimal(text)))) {
    setText(shownDecimal(value));
  }
  return (
    <div className="nv-glass nv-field__control ps-number">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className="ps-number__input ps-number__input--free"
        value={text}
        placeholder="—"
        onChange={(event) => {
          setText(event.target.value);
          onChange(parseDecimal(event.target.value));
        }}
      />
      <span className="ps-number__unit">{unit}</span>
    </div>
  );
}

const shownDecimal = (value: number | null): string =>
  value === null || Number.isNaN(value) ? '' : value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/** Empty is no answer; anything else not a number is NaN, which the schema refuses with its message. */
const parseDecimal = (text: string): number | null => {
  const trimmed = text.trim().replace(/\s/gu, '').replace(',', '.');
  return trimmed === '' ? null : Number(trimmed);
};
