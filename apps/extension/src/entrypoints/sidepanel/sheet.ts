import {
  FAN_CARD_CHOICES,
  FAN_NOTE_MAX,
  FAN_NOTE_UNREAD,
  FAN_SHEET_MASKED,
  fanFormOf,
  fanNoteLine,
  fanSourceLine,
  fanValueText,
  isClosedFanField,
  type FanFormField,
  type FanSheet,
  type FanSheetRow,
} from '@impera/contracts';

import type { SheetActions, SheetForm, SheetNote, SheetState } from '../../lib/copilot/sheet-desk';
import { h } from '../../lib/dom';
import { icon } from '../../lib/icons';
import { unbroken } from '../../lib/words';

/**
 * His sheet in the panel (« ok maquette » of 25/12/2026): the same lines, in the same order and with the same words as in
 * the CRM's « Messages » (`fanSheetOf`), drawn with the design system's `nv-fan`. Text goes in as text: his words and
 * the values of his card are data, never markup.
 */

const FORM_ID = 'cp-sheet-form';

export interface SheetScreen {
  readonly sheet: FanSheet;
  readonly state: SheetState;
  /** His name on the platform: under « Sur Reveal » once the header calls him by his first name. */
  readonly fanName: string | null;
  /** Nothing is asked of him under a cut. */
  readonly asks: boolean;
  readonly masked: boolean;
  /** A value noted after this moment is marked « nouveau » (ADR 0086 § 10). */
  readonly newSince: string | null;
  readonly now: Date;
  /** « Il ne veut pas » is said apart, above, and not twice. */
  readonly limitsApart: boolean;
}

type Click = () => void;

const press = (
  attributes: Readonly<Record<string, string | boolean | undefined>>,
  run: Click,
  ...words: (string | Node)[]
): HTMLButtonElement => {
  const button = h('button', { type: 'button', ...attributes }, ...words);
  button.addEventListener('click', run);
  return button;
};

const source = (...words: (string | Node)[]): HTMLElement =>
  h('span', { class: 'nv-fan__source nv-num' }, ...words);

/** His words a value rests on (ADR 0085 § 5): shown as his; nothing when there are none. */
const quoted = (text: string | null): HTMLElement | null =>
  text === null ? null : source('Il a écrit ', h('q', {}, unbroken(text)));

export const isNew = (observedAt: string | null, newSince: string | null): boolean =>
  observedAt !== null && newSince !== null && Date.parse(observedAt) > Date.parse(newSince);

export const newMark = (): HTMLElement => h('span', { class: 'cp-new' }, ' nouveau');

function line(row: FanSheetRow, { state, newSince }: SheetScreen, actions: SheetActions): HTMLElement {
  const { field, label, check } = row;
  const choice = state.choice?.field === field ? state.choice : null;
  const refusal = state.refusal?.field === field ? state.refusal.message : null;
  const text =
    choice === null ? row.text : 'items' in choice.body ? fanValueText(field, choice.body.items) : null;
  const value = h(
    'dd',
    { class: 'nv-fan__value', 'data-quiet': text === null ? 'true' : undefined },
    text ?? 'Rien de noté',
    choice === null && isNew(row.observedAt, newSince) ? newMark() : null,
  );
  if (choice === null) {
    if (row.source !== null && state.whole) value.append(source(row.source));
    else if (row.guessed) value.append(source('Deviné'));
    const quote = state.whole ? quoted(row.quote) : null;
    if (quote !== null) value.append(quote);
  }
  if (choice !== null)
    value.append(
      h(
        'div',
        { class: 'nv-fan__done', role: 'status' },
        source(choice.said),
        press(
          { class: 'nv-fan__link', 'data-sheet': 'undo', 'aria-label': `Annuler : ${label}` },
          actions.undo,
          'Annuler',
        ),
      ),
    );
  else if (check !== null) {
    const opened = state.gap === field;
    const says = check.folded
      ? press(
          {
            class: 'nv-fan__open nv-fan__gap',
            'data-sheet': `gap-${field}`,
            'aria-expanded': String(opened),
          },
          () => {
            actions.toggleGap(field);
          },
          check.says,
          icon('chevronDown', 16),
        )
      : source(check.says);
    const his = quoted(check.quote);
    if (his !== null) says.append(his);
    const soft = 'nv-btn nv-btn--soft nv-btn--sm';
    value.append(
      h(
        'div',
        { class: 'nv-fan__check', role: 'group', 'aria-label': `${label} : à vérifier` },
        says,
        // His age is never written through the link: both readings are said, the CRM settles it.
        check.folded && !opened
          ? null
          : field === 'age'
            ? source('À trancher dans Messages, sur Impera.')
            : h(
                'span',
                { class: 'nv-fan__do' },
                press(
                  {
                    class: soft,
                    'data-sheet': `keep-${field}`,
                    'aria-label':
                      row.text === null
                        ? `Laisser vide : ${label}`
                        : check.keepWord === 'Garder'
                          ? `Garder ${row.text}`
                          : `${check.keepWord} : ${check.says}`,
                  },
                  () => {
                    actions.choose(field, check, false);
                  },
                  check.keepWord,
                ),
                press(
                  {
                    class: soft,
                    'data-sheet': `take-${field}`,
                    'aria-label': `${check.takeWord} : ${check.says}`,
                  },
                  () => {
                    actions.choose(field, check, true);
                  },
                  check.takeWord,
                ),
              ),
      ),
    );
  }
  if (refusal !== null) value.append(problem(refusal));
  return h(
    'div',
    { class: 'nv-fan__row', 'data-field': field },
    h('dt', { class: 'nv-fan__label' }, label),
    value,
  );
}

const problem = (text: string): HTMLElement =>
  h('p', { class: 'nv-fan__source nv-fan__problem', role: 'alert' }, text);

const quietLine = (label: string, text: string, field?: string): HTMLElement =>
  h(
    'div',
    { class: 'nv-fan__row', 'data-field': field },
    h('dt', { class: 'nv-fan__label' }, label),
    h('dd', { class: 'nv-fan__value', 'data-quiet': 'true' }, text),
  );

const group = (title: string, ...lines: HTMLElement[]): HTMLElement[] => [
  h('h3', { class: 'nv-fan__group' }, title),
  h('dl', { class: 'nv-fan__rows' }, ...lines),
];

/** « Toute sa fiche »: what the table does not hold, by place, then what the AI kept outside, and his name on Reveal. */
function whole(screen: SheetScreen, actions: SheetActions): HTMLElement[] {
  const { sheet, fanName, masked, now } = screen;
  return [
    ...sheet.groups.flatMap(({ title, rows }) =>
      group(title, ...rows.map((row) => line(row, screen, actions))),
    ),
    ...(masked ? group('Intime', quietLine('Fantasmes', FAN_SHEET_MASKED, 'masked')) : []),
    ...(sheet.others.length === 0
      ? []
      : [
          h('h3', { class: 'nv-fan__group' }, 'Autres'),
          h(
            'ul',
            { class: 'cp-lines' },
            ...sheet.others.map((other) => h('li', {}, other.value, source(fanSourceLine(other, now)))),
          ),
        ]),
    ...(sheet.name === null || fanName === null
      ? []
      : group(
          'Sur Reveal',
          h(
            'div',
            { class: 'nv-fan__row' },
            h('dt', { class: 'nv-fan__label' }, 'Pseudo'),
            h('dd', { class: 'nv-fan__value' }, fanName),
          ),
        )),
  ];
}

/**
 * « Il ne veut pas », alone, under her answer: in a low panel the answer takes the sheet's room, and this line is the one
 * that spares a mistake (Design, 25/12).
 */
export function limitsPart(screen: SheetScreen, actions: SheetActions): HTMLElement | null {
  const row = screen.limitsApart ? screen.sheet.rows.find(({ field }) => field === 'limits') : undefined;
  return row === undefined
    ? null
    : h('dl', { class: 'cp-limits nv-fan nv-fan__rows' }, line(row, screen, actions));
}

/** His sheet, read. */
export function sheetPart(screen: SheetScreen, actions: SheetActions): HTMLElement {
  const { sheet, state, asks } = screen;
  const known = sheet.name !== null || sheet.rows.length + sheet.groups.length + sheet.others.length > 0;
  const rows = sheet.rows
    .filter(({ field }) => !(screen.limitsApart && field === 'limits'))
    .map((row) => line(row, screen, actions));
  if (asks && sheet.ask !== null) rows.push(quietLine('À lui demander', sheet.ask, 'ask'));
  return h(
    'section',
    { class: 'cp-sheet nv-fan', 'aria-label': 'Ce qu’on sait de lui' },
    rows.length === 0 ? null : h('dl', { class: 'nv-fan__rows' }, ...rows),
    h(
      'div',
      { class: 'nv-fan__foot' },
      known
        ? press(
            { class: 'nv-fan__open', 'data-sheet': 'whole', 'aria-expanded': String(state.whole) },
            actions.toggleWhole,
            state.whole ? 'Voir moins' : 'Toute sa fiche',
            icon('chevronDown', 16),
          )
        : null,
      press(
        { class: 'nv-fan__link', 'data-sheet': 'edit' },
        actions.edit,
        sheet.name === null ? 'Noter ce qu’il t’a dit' : 'Corriger',
      ),
    ),
    state.whole ? h('div', {}, ...whole(screen, actions)) : null,
  );
}

function formField(
  { field, label, text, list }: FanFormField,
  form: SheetForm,
  actions: SheetActions,
): HTMLElement {
  const id = `cp-fill-${field}`;
  const value = form.texts[field] ?? text;
  const wrong = form.problems[field];
  const described = wrong === undefined ? undefined : `${id}-problem`;
  const box = h('div', { class: 'nv-fan__field' });
  if (isClosedFanField(field)) {
    const chips = FAN_CARD_CHOICES[field].map((choice) => {
      const chip = press(
        {
          class: 'nv-chip',
          'data-fill': `${field}-${choice.value}`,
          'aria-pressed': String(value === choice.value),
          disabled: form.busy,
        },
        () => {
          const on = chip.getAttribute('aria-pressed') === 'true';
          for (const one of chips) one.setAttribute('aria-pressed', String(one === chip && !on));
          actions.fill(field, on ? '' : choice.value);
        },
        choice.label,
      );
      return chip;
    });
    box.append(
      h('span', { class: 'nv-fan__label', id }, label),
      h('div', { class: 'nv-fan__do', role: 'group', 'aria-labelledby': id }, ...chips),
    );
  } else {
    const shared = {
      class: 'nv-field__control',
      id,
      'data-fill': field,
      disabled: form.busy,
      'aria-invalid': wrong === undefined ? undefined : 'true',
      'aria-describedby': described,
    };
    const input = list
      ? h('textarea', { ...shared, class: 'nv-field__control cp-grow', rows: 1 })
      : h('input', { ...shared, type: 'text', autocomplete: 'off' });
    input.value = value;
    input.addEventListener('input', () => {
      actions.fill(field, input.value);
    });
    if (list)
      input.addEventListener('keydown', (event) => {
        // It grows with its words but stays one line: Enter saves, as in the other fields.
        if (!(event instanceof KeyboardEvent) || event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        actions.save();
      });
    box.append(h('label', { class: 'nv-fan__label', for: id }, label), input);
  }
  if (wrong !== undefined)
    box.append(h('p', { class: 'nv-fan__problem', id: described, role: 'alert' }, wrong));
  if (field === 'limits' && form.asking)
    box.append(
      h(
        'div',
        { class: 'nv-fan__check', role: 'alertdialog', 'aria-label': 'Effacer ce qu’il ne veut pas' },
        h(
          'p',
          { class: 'nv-fan__problem' },
          'Lyah ne saura plus qu’il le refuse. Ton nom reste dans l’historique.',
        ),
        h(
          'div',
          { class: 'nv-fan__do' },
          press(
            { class: 'nv-btn nv-btn--soft nv-btn--sm', 'data-sheet': 'put-back' },
            () => {
              actions.putBack(field, text);
            },
            'Le remettre',
          ),
          press(
            { class: 'nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm', 'data-sheet': 'erase' },
            () => {
              actions.save(true);
            },
            'Oui, effacer',
          ),
        ),
      ),
    );
  return box;
}

/** « Corriger », and « Noter ce qu'il t'a dit »: his sheet as one form; its buttons stand in the gesture's place. */
export function sheetForm(form: SheetForm, actions: SheetActions): HTMLElement {
  // His age keeps its own gesture: it is corrected in the CRM.
  const { first, rest } = fanFormOf(form.entries, { age: false, masked: form.masked });
  const node = h(
    'form',
    { class: 'cp-sheet nv-fan nv-fan__form', id: FORM_ID, 'aria-label': 'Corriger sa fiche' },
    ...first.map((one) => formField(one, form, actions)),
    ...(form.whole
      ? rest.map((one) => formField(one, form, actions))
      : [
          press(
            { class: 'nv-fan__link', 'data-sheet': 'fill-all' },
            () => {
              actions.fillAll(rest[0]?.field);
            },
            'Tout remplir',
          ),
        ]),
  );
  node.addEventListener('submit', (event) => {
    event.preventDefault();
    actions.save();
  });
  return node;
}

function noteField(note: SheetNote, actions: SheetActions): HTMLElement {
  const area = h('textarea', {
    class: 'nv-field__control cp-grow',
    'data-fill': 'note',
    'aria-label': 'Ta note',
    placeholder: 'Ce que l’équipe doit savoir de lui',
    rows: 3,
    maxlength: FAN_NOTE_MAX,
    disabled: note.busy,
  });
  area.value = note.text;
  area.addEventListener('input', () => {
    actions.typeNote(area.value);
  });
  return h('div', { class: 'nv-fan__field' }, area, note.problem === null ? null : problem(note.problem));
}

/** What the team wrote on him, folded: how many, and how the latest begins (Design, 25/12). */
export function notesFold({ sheet, state, now }: SheetScreen, actions: SheetActions): HTMLElement {
  const { notes, platformNote, platformUnread } = sheet;
  const count = notes.length + (platformNote === null ? 0 : 1);
  const fold = h(
    'details',
    { class: 'cp-fold cp-notes nv-fan', 'data-group': 'notes', open: state.notesOpen },
    h(
      'summary',
      {},
      h(
        'span',
        { class: 'cp-fold__title' },
        'Notes',
        count === 0 ? null : h('span', { class: 'cp-notes__count' }, ` ${String(count)}`),
      ),
      h(
        'span',
        { class: 'cp-fold__sum' },
        platformNote ?? notes[0]?.value ?? (platformUnread ? 'Note de Reveal pas lue' : 'Aucune'),
      ),
      h('span', { class: 'cp-fold__chevron', 'aria-hidden': 'true' }, icon('chevronRight', 16)),
    ),
    h(
      'div',
      { class: 'cp-notes__body' },
      platformUnread ? source(FAN_NOTE_UNREAD) : null,
      count === 0
        ? null
        : h(
            'ul',
            { class: 'cp-lines' },
            platformNote === null
              ? null
              : h(
                  'li',
                  {},
                  h('span', { class: 'cp-lines__written' }, platformNote),
                  source('Écrit dans Reveal'),
                ),
            ...notes.map((note) => h('li', {}, note.value, source(fanNoteLine(note, now)))),
          ),
      state.note === null
        ? press({ class: 'nv-fan__link', 'data-sheet': 'note' }, actions.startNote, 'Ajouter une note')
        : noteField(state.note, actions),
    ),
  );
  fold.addEventListener('toggle', () => {
    actions.toggleNotes(fold.open);
  });
  return fold;
}

/** While he types, in the gesture's place: the way to save, always in view, and the draft that waits. */
export function savingBar(state: SheetState, waits: Node | null, actions: SheetActions): HTMLElement {
  const busy = state.form?.busy === true || state.note?.busy === true;
  const save = h(
    'button',
    {
      type: state.form === null ? 'button' : 'submit',
      class: 'nv-btn nv-btn--soft',
      form: state.form === null ? undefined : FORM_ID,
      'data-sheet': 'save',
      disabled: busy,
    },
    busy ? 'Enregistrement…' : 'Enregistrer',
  );
  if (state.form === null) save.addEventListener('click', actions.saveNote);
  return h(
    'div',
    { class: 'cp-saving' },
    h(
      'div',
      { class: 'cp-saving__do' },
      save,
      press(
        { class: 'nv-btn nv-btn--plain', 'data-sheet': 'leave', disabled: busy },
        actions.leave,
        'Annuler',
      ),
    ),
    waits,
  );
}
