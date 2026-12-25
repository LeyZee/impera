import {
  FAN_NOTE_MAX,
  fanEntriesOf,
  planFanForm,
  type FanCardField,
  type FanCardView,
  type FanFormTexts,
  type FanSheetCard,
  type FanSheetCheck,
  type FanSheetEntry,
  type SetFanCardFieldBody,
} from '@impera/contracts';

import type { CardFromPanel, CardWritten } from './card-write';

/**
 * What the chatter does on his sheet in the panel (« ok maquette » of 25/12/2026): keep or replace what the AI read
 * otherwise, correct the whole of it in one form, add a note. The state only; view draws it, the service worker writes.
 */

/** How long « Annuler » stays: the choice is only written then, so that undone it leaves no trace. */
export const UNDO_MS = 8_000;

interface SheetChoice {
  readonly field: FanCardField;
  readonly body: SetFanCardFieldBody;
  /** « Gardé », « Remplacé ». */
  readonly said: string;
}

export interface SheetForm {
  /** His sheet when the form opened: one read again meanwhile never moves the fields under his fingers. */
  readonly entries: readonly FanSheetEntry[];
  readonly masked: boolean;
  readonly texts: FanFormTexts;
  /** Already written, so never twice, when another field was refused. */
  readonly written: readonly FanCardField[];
  readonly whole: boolean;
  readonly busy: boolean;
  /** Something he refuses would go: asked once more. */
  readonly asking: boolean;
  readonly problems: FanFormTexts;
}

export interface SheetNote {
  readonly text: string;
  readonly busy: boolean;
  readonly problem: string | null;
}

export interface SheetState {
  readonly whole: boolean;
  /** The one gap with the platform's note whose two ways out are open. */
  readonly gap: FanCardField | null;
  readonly notesOpen: boolean;
  readonly choice: SheetChoice | null;
  readonly refusal: { readonly field: FanCardField; readonly message: string } | null;
  readonly form: SheetForm | null;
  readonly note: SheetNote | null;
  /** Said to a screen reader once written. */
  readonly saved: string | null;
}

export const SHEET_AT_REST: SheetState = {
  whole: false,
  gap: null,
  notesOpen: false,
  choice: null,
  refusal: null,
  form: null,
  note: null,
  saved: null,
};

export interface SheetActions {
  readonly toggleWhole: () => void;
  readonly toggleGap: (field: FanCardField) => void;
  readonly toggleNotes: (open: boolean) => void;
  readonly choose: (field: FanCardField, check: FanSheetCheck, take: boolean) => void;
  readonly undo: () => void;
  readonly edit: () => void;
  readonly fill: (field: FanCardField, text: string) => void;
  readonly fillAll: (first: FanCardField | undefined) => void;
  /** What he refuses goes back in its field, as it was. */
  readonly putBack: (field: FanCardField, text: string) => void;
  readonly save: (sure?: boolean) => void;
  readonly startNote: () => void;
  readonly typeNote: (text: string) => void;
  readonly saveNote: () => void;
  /** « Annuler », the form or the note. */
  readonly leave: () => void;
  /** Escape: only leaves what holds nothing typed. */
  readonly escape: () => void;
}

export interface SheetFan {
  readonly creatorId: CardFromPanel['creatorId'];
  readonly fanId: CardFromPanel['fanId'];
}

/** What the desk needs of the page around it. */
interface Around {
  readonly send: (ask: CardFromPanel) => Promise<CardWritten>;
  readonly card: () => FanSheetCard | null;
  readonly masked: () => boolean;
  /** His card once written; `field`: the one just settled, a note settles none. */
  readonly onCard: (card: FanCardView, field: FanCardField | null) => void;
  /** Draws again; `focus` is where the keyboard goes, as a selector of ours. */
  readonly redraw: (focus?: string) => void;
}

const UNLINKED = 'Extension non reliée : relie-la dans la popup. Rien n’a été écrit.';
const EDIT = '[data-sheet="edit"]';
const NOTE = '[data-sheet="note"]';

export interface SheetDesk {
  readonly actions: SheetActions;
  readonly state: () => SheetState;
  /** Something is being typed: the draft's keys rest. */
  readonly typing: () => boolean;
  /** Another fan, or none: what was chosen is written at once, what was being typed waits for his return. */
  readonly show: (next: SheetFan | null) => void;
  /** Writes a choice at once, « Annuler » or not: the panel is going away. */
  readonly flush: () => void;
}

export function sheetDesk({ send, card, masked, onCard, redraw }: Around): SheetDesk {
  let fan: SheetFan | null = null;
  let state = SHEET_AT_REST;
  let waiting: { readonly choice: SheetChoice; readonly timer: ReturnType<typeof setTimeout> } | null = null;
  /** What was being typed on a fan left on the way, for as long as the panel lives. */
  const unfinished = new Map<string, SheetState>();

  const set = (patch: Partial<SheetState>, focus?: string): void => {
    state = { ...state, ...patch };
    redraw(focus);
  };
  /** The words of a refusal; null once written, his sheet then shown as it now is. */
  const taken = (sent: CardWritten, mine: SheetFan, field: FanCardField | null): string | null => {
    if (sent.kind !== 'written') return sent.kind === 'unlinked' ? UNLINKED : sent.message;
    if (fan === mine) onCard(sent.card, field);
    return null;
  };

  const write = async (choice: SheetChoice): Promise<void> => {
    waiting = null;
    const mine = fan;
    if (mine === null) return;
    const { field, body } = choice;
    const message = taken(await send({ type: 'panel/card-field', ...mine, field, body }), mine, field);
    if (fan !== mine) return;
    set({
      choice: state.choice === choice ? null : state.choice,
      ...(message === null ? {} : { refusal: { field, message } }),
    });
  };
  const flush = (): void => {
    if (waiting === null) return;
    clearTimeout(waiting.timer);
    void write(waiting.choice);
  };

  const patchForm = (patch: Partial<SheetForm>, focus?: string): void => {
    if (state.form !== null) set({ form: { ...state.form, ...patch } }, focus);
  };
  const save = async (sure: boolean): Promise<void> => {
    const { form } = state;
    const mine = fan;
    if (form === null || mine === null || form.busy) return;
    const plan = planFanForm(form.entries, form.texts, form.written);
    const wrong = (problems: FanFormTexts): string | undefined => {
      const [first] = Object.keys(problems);
      return first === undefined ? undefined : `[data-fill="${first}"]`;
    };
    if (Object.keys(plan.problems).length > 0) {
      patchForm({ problems: plan.problems }, wrong(plan.problems));
      return;
    }
    if (!sure && plan.erases) {
      patchForm({ asking: true }, '[data-sheet="put-back"]');
      return;
    }
    patchForm({ asking: false, busy: true });
    const written = [...form.written];
    const problems: Partial<Record<FanCardField, string>> = {};
    for (const { field, body } of plan.edits) {
      const message = taken(await send({ type: 'panel/card-field', ...mine, field, body }), mine, field);
      if (message === null) written.push(field);
      else problems[field] = message;
    }
    const done = Object.keys(problems).length === 0;
    if (fan !== mine) {
      if (done) unfinished.delete(mine.fanId);
      return;
    }
    if (done)
      set({ form: null, saved: written.length > 0 ? 'Sa fiche est à jour, Lyah la lit aussi.' : null }, EDIT);
    else patchForm({ written, problems, busy: false }, wrong(problems));
  };

  const saveNote = async (): Promise<void> => {
    const { note } = state;
    const mine = fan;
    const text = note?.text.trim() ?? '';
    if (note === null || mine === null || note.busy || text === '') return;
    set({ note: { ...note, busy: true, problem: null } });
    const body = { note: text.slice(0, FAN_NOTE_MAX) };
    const problem = taken(await send({ type: 'panel/card-note', ...mine, body }), mine, null);
    if (fan !== mine) {
      if (problem === null) unfinished.delete(mine.fanId);
      return;
    }
    if (problem === null) set({ note: null, saved: 'Note ajoutée, Lyah la lit aussi.' }, NOTE);
    else set({ note: { ...note, problem } }, '[data-fill="note"]');
  };

  const leave = (): void => {
    if (state.form?.busy === true || state.note?.busy === true) return;
    set({ form: null, note: null }, state.form === null ? NOTE : EDIT);
  };

  return {
    state: () => state,
    typing: () => state.form !== null || state.note !== null,
    flush,
    show: (next) => {
      if (fan?.fanId === next?.fanId && fan?.creatorId === next?.creatorId) return;
      flush();
      const { form, note } = state;
      if (fan !== null) {
        if (form === null && note === null) unfinished.delete(fan.fanId);
        else
          unfinished.set(fan.fanId, {
            ...SHEET_AT_REST,
            notesOpen: note !== null,
            form: form === null ? null : { ...form, busy: false },
            note: note === null ? null : { ...note, busy: false },
          });
      }
      fan = next;
      state = (next === null ? undefined : unfinished.get(next.fanId)) ?? SHEET_AT_REST;
    },
    actions: {
      toggleWhole: () => {
        set({ whole: !state.whole });
      },
      toggleGap: (field) => {
        set({ gap: state.gap === field ? null : field }, `[data-sheet="gap-${field}"]`);
      },
      // Kept without a redraw: the fold is already as he left it.
      toggleNotes: (open) => {
        state = { ...state, notesOpen: open };
      },
      choose: (field, check, take) => {
        flush();
        const choice = {
          field,
          body: take ? check.take : check.keep,
          said: take ? check.takenWord : check.keptWord,
        };
        waiting = { choice, timer: setTimeout(() => void write(choice), UNDO_MS) };
        set({ choice, gap: null, refusal: null, saved: null }, '[data-sheet="undo"]');
      },
      undo: () => {
        if (waiting !== null) clearTimeout(waiting.timer);
        waiting = null;
        set({ choice: null }, EDIT);
      },
      edit: () => {
        const shown = card();
        if (shown === null || state.form !== null) return;
        flush();
        set(
          {
            form: {
              entries: fanEntriesOf(shown),
              masked: masked(),
              texts: {},
              written: [],
              whole: false,
              busy: false,
              asking: false,
              problems: {},
            },
            note: null,
            refusal: null,
            saved: null,
          },
          '[data-fill]',
        );
      },
      fill: (field, text) => {
        const { form } = state;
        if (form === null) return;
        const { [field]: problem, ...problems } = form.problems;
        const next: SheetForm = {
          ...form,
          texts: { ...form.texts, [field]: text },
          written: form.written.filter((one) => one !== field),
          problems,
          asking: false,
        };
        // Drawn again only when a word under it goes away: the field under his fingers is left alone.
        if (problem !== undefined || form.asking) set({ form: next });
        else state = { ...state, form: next };
      },
      fillAll: (first) => {
        patchForm({ whole: true }, first === undefined ? undefined : `[data-fill="${first}"]`);
      },
      putBack: (field, text) => {
        const { form } = state;
        if (form === null) return;
        patchForm({ asking: false, texts: { ...form.texts, [field]: text } }, `[data-fill="${field}"]`);
      },
      save: (sure = false) => void save(sure),
      startNote: () => {
        if (state.note !== null) return;
        set(
          { note: { text: '', busy: false, problem: null }, notesOpen: true, saved: null },
          '[data-fill="note"]',
        );
      },
      typeNote: (text) => {
        if (state.note !== null) state = { ...state, note: { ...state.note, text } };
      },
      saveNote: () => void saveNote(),
      leave,
      escape: () => {
        const { form, note } = state;
        if (form !== null ? Object.keys(form.texts).length === 0 : note?.text.trim() === '') leave();
      },
    },
  };
}
