import { ApiErrorSchema } from './errors';
import {
  FAN_CARD_FIELDS,
  FAN_CARD_INTENSITY_LABELS,
  FAN_CARD_ITEMS_MAX,
  FAN_CARD_LEAD_LABELS,
  FAN_CARD_OTHER_NOT_FOUND,
  FAN_CARD_FIELD_FORBIDDEN,
  FAN_CARD_VALUE_INVALID,
  FAN_CARD_VALUE_MAX,
  FAN_CARD_VALUE_UNPROCESSABLE,
  FanCardIntensitySchema,
  FanCardLeadSchema,
  fanCardFieldSpec,
  type FanCardEntry,
  type FanCardField,
  type FanCardGroup,
  type FanCardOther,
  type FanCardSource,
  type FanCardValue,
  type FanCardView,
  type FanPlatformNoteView,
  type SetFanCardFieldBody,
} from './fan-card';
import { KYC_SLOT_LABELS, type FanFlags, type KycSlot } from './fans';

/**
 * The fan's one sheet (« ok maquette », Charles, 25/12/2026): what « Messages » and the copilot panel both draw, from
 * the same lines, in the same order, with the same words. Pure: each screen only turns it into its own nodes, with the
 * design system's `nv-fan` classes.
 */

/** Each field as the sheet names it, beside its value: the card's own labels are too long for a column. */
export const FAN_SHEET_LABELS: Readonly<Record<FanCardField, string>> = {
  first_name: 'Prénom',
  pet_names: 'Petits noms',
  location: 'Ville',
  age: 'Âge',
  situation: 'Situation',
  job: 'Métier',
  hobbies: 'Passions',
  pets: 'Animaux',
  favourite_colour: 'Couleur préférée',
  life_events: 'En ce moment',
  moods: 'Humeurs',
  payday: 'A de l’argent',
  attachment: 'Attachement',
  likes_about_her: 'Aime chez elle',
  dislikes_about_her: 'Ne veut pas voir',
  outfits: 'Tenues',
  desires: 'Fantasmes',
  words_that_work: 'Mots qui marchent',
  limits: 'Il ne veut pas',
  cools_him: 'Le refroidit',
  intensity: 'Intensité',
  lead: 'Qui mène',
};

/** Who he is, over the table: his first name, then his age and his town under it. */
const IDENTITY: readonly FanCardField[] = ['first_name', 'age', 'location'];

/** The table, always in this order; what he does not want comes first. A line not known is not drawn. */
const ROWS: readonly FanCardField[] = ['limits', 'job', 'hobbies', 'situation', 'life_events', 'desires'];

/** What to ask him next, in this order. */
const ASKS: readonly { readonly field: FanCardField; readonly words: string }[] = [
  { field: 'first_name', words: 'son prénom' },
  { field: 'job', words: 'son métier' },
  { field: 'hobbies', words: 'ses passions' },
  { field: 'location', words: 'sa ville' },
  { field: 'situation', words: 'sa situation' },
  { field: 'age', words: 'son âge' },
];
const ASKS_MAX = 3;

/** What the form shows first; what he does not want before anything else. */
const FORM: readonly FanCardField[] = [
  'limits',
  'first_name',
  'location',
  'job',
  'hobbies',
  'situation',
  'life_events',
  'desires',
];

const GROUPS: readonly { readonly group: FanCardGroup; readonly title: string }[] = [
  { group: 'him', title: 'Lui' },
  { group: 'about_her', title: 'Avec elle' },
  { group: 'intimate', title: 'Intime' },
];

/** The two fields whose values are a closed list: chosen, never typed. */
type ClosedField = Extract<FanCardField, 'intensity' | 'lead'>;

export const FAN_CARD_CHOICES: Readonly<
  Record<ClosedField, readonly { readonly value: string; readonly label: string }[]>
> = {
  intensity: FanCardIntensitySchema.options.map((value) => ({
    value,
    label: FAN_CARD_INTENSITY_LABELS[value],
  })),
  lead: FanCardLeadSchema.options.map((value) => ({ value, label: FAN_CARD_LEAD_LABELS[value] })),
};

export const isClosedFanField = (field: FanCardField): field is ClosedField =>
  field === 'intensity' || field === 'lead';

const capital = (text: string): string => text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1);

/** A value as the sheet reads it: a closed value by its label, a list in a row, a capital at its start. */
export function fanValueText(field: FanCardField, items: readonly string[]): string {
  const words = isClosedFanField(field)
    ? items.map((item) => FAN_CARD_CHOICES[field].find((one) => one.value === item)?.label ?? item)
    : items;
  const text = words.join(', ');
  return field === 'age' && /^\d{1,3}$/u.test(text.trim()) ? `${text.trim()} ans` : capital(text);
}

const SOURCE_WORDS: Readonly<Record<FanCardSource, string>> = {
  declared: 'Dit par lui',
  inferred: 'Deviné',
  noted: 'Noté par un chatteur',
};

/** « hier », « il y a 3 jours »: how old a value is, said as a person says it. */
export function agoWords(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${String(hours)} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'hier';
  if (days < 30) return `il y a ${String(days)} jours`;
  const months = Math.floor(days / 30);
  if (months < 12) return `il y a ${String(months)} mois`;
  const years = Math.floor(months / 12);
  return `il y a ${String(years)} an${years > 1 ? 's' : ''}`;
}

/** « Dit par lui, il y a 3 jours » (ADR 0085 § 5): a value guessed is said as a guess. */
export function fanSourceLine(
  value: Pick<FanCardValue, 'source' | 'observedAt' | 'notedByName'>,
  now: Date,
): string {
  const who =
    value.source === 'noted' && value.notedByName !== null
      ? `Noté par ${value.notedByName}`
      : SOURCE_WORDS[value.source];
  return `${who}, ${agoWords(value.observedAt, now)}`;
}

/** « Inès, hier »: under « Notes » each line is a note, only its author and its age are left to say. */
export const fanNoteLine = (note: FanCardOther, now: Date): string =>
  fanSourceLine(note, now).replace(/^Noté par /u, '');

/** A line of « Autres » a person wrote is a note of the team; the others are what the AI kept outside the fields. */
export const isFanNote = (other: FanCardOther): boolean => other.source === 'noted';

/* ── The note written on the platform ── */

/** His card as the screens read it, with what the team wrote on him on the platform (ADR 0018, avenant du 25/12). */
export interface FanSheetCard extends FanCardView {
  /** Null: none, or not read. */
  readonly note: FanPlatformNoteView | null;
  /** The note could not be read, and never was since he is open: said, never taken for « none ». */
  readonly noteUnread?: boolean;
}

/**
 * His card with the note just read: null when there is none to read (a server of before has no such route), undefined
 * when the reading failed. What was read before then stays, so nothing of his sheet comes and goes.
 */
export function fanCardWithNote(
  view: FanCardView,
  note: FanPlatformNoteView | null | undefined,
  before: FanSheetCard | undefined,
): FanSheetCard {
  if (note !== undefined) return { ...view, note };
  return before === undefined || before.noteUnread === true
    ? { ...view, note: null, noteUnread: true }
    : { ...view, note: before.note };
}

/** A field of his card, and what the platform's note says of it. */
export interface FanSheetEntry extends FanCardEntry {
  readonly note?: readonly string[];
}

/** « 38 », « 38 ans »: the only ages the card takes. */
const AGE = /^(\d{1,2})\s*(?:ans?)?$/iu;

/** A canvas line as the items of its field; null when the field cannot hold it (« la trentaine »). */
function noteItems(slot: KycSlot, value: string): string[] | null {
  if (slot === 'age') {
    const years = AGE.exec(value.trim())?.[1];
    return years === undefined ? null : [years];
  }
  const items = fanItemsOf(value.replaceAll('·', ','), fanCardFieldSpec(slot).shape === 'list');
  return items.length === 0 ? null : items.slice(0, FAN_CARD_ITEMS_MAX);
}

/** His card's fields with what the note says of each. */
export function fanEntriesOf(card: Pick<FanSheetCard, 'fields' | 'note'>): readonly FanSheetEntry[] {
  const said = new Map<FanCardField, string[]>();
  for (const { slot, value } of card.note?.canvas ?? []) {
    const items = noteItems(slot, value);
    if (items !== null) said.set(slot, items);
  }
  if (said.size === 0) return card.fields;
  const fields = [...new Set([...card.fields.map(({ field }) => field), ...said.keys()])];
  return fields.map((field) => {
    const entry = fanCardEntry(card.fields, field);
    const note = said.get(field);
    return note === undefined ? entry : { ...entry, note };
  });
}

/** What the note says besides the fields, a line each: shown among the team's notes, changed on the platform only. */
export const fanPlatformNoteOf = (note: FanPlatformNoteView | null): string | null => {
  if (note === null) return null;
  const lines = [
    ...note.canvas
      .filter(({ slot, value }) => noteItems(slot, value) === null)
      .map(({ slot, value }) => `${KYC_SLOT_LABELS[slot]} : ${value}`),
    ...note.others,
  ];
  return lines.length === 0 ? null : lines.join('\n');
};

/**
 * Whether a person who just wrote a field settled what the platform's note says of it: yes, unless something the AI
 * read waited there too. That one was asked first, so the note's own gap is asked next, never dropped unseen.
 */
export const settlesNote = (
  before: { readonly toCheck: readonly unknown[] } | undefined,
  after: { readonly current: unknown } | undefined,
): boolean => (before?.toCheck.length ?? 0) === 0 || (after?.current ?? null) === null;

/** His card after a change: the field a person just wrote is settled, the note says no more of it. */
export function fanCardAfter(
  before: FanSheetCard | undefined,
  view: FanCardView,
  field: FanCardField | null,
): FanSheetCard {
  const note = before?.note ?? null;
  const settled =
    field !== null &&
    settlesNote(
      before?.fields.find((entry) => entry.field === field),
      view.fields.find((entry) => entry.field === field),
    );
  return {
    ...view,
    note:
      note === null || !settled
        ? note
        : { ...note, canvas: note.canvas.filter(({ slot }) => slot !== field) },
    ...(before?.noteUnread === true ? { noteUnread: true } : {}),
  };
}

/** What his sheet holds of a field: his card's value, else what the note says. */
const itemsKept = ({ current, note }: FanSheetEntry): readonly string[] => current?.items ?? note ?? [];

const plain = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR').trim();

/** What the note says that his card does not: nothing once a value of the card holds its words. */
const noteAdds = ({ field, current, note = [] }: FanSheetEntry): string[] => {
  const kept = (current?.items ?? []).map(plain);
  return current === null
    ? []
    : note.filter((item) =>
        field === 'age' ? !kept.includes(item) : !kept.some((one) => one.includes(plain(item))),
      );
};

/** What the AI read since, or the platform's note, that says otherwise, and the two ways out (ADR 0085 § 6). */
export interface FanSheetCheck {
  /** « Lyah a lu « Serveur » », « Reveal : « Serveur » ». */
  readonly says: string;
  /** His words it was read in, when they can still be read. */
  readonly quote: string | null;
  readonly keep: SetFanCardFieldBody;
  readonly take: SetFanCardFieldBody;
  /** « Remplacer »; « Ajouter » for what he does not want, which a reading never shortens. */
  readonly takeWord: string;
  /** « Remplacé », « Ajouté »: said once done. */
  readonly takenWord: string;
  /** « Garder »; « Ignorer » where taking would only add: keeping the list and leaving what is offered are one. */
  readonly keepWord: string;
  /** « Gardé », « Ignoré ». */
  readonly keptWord: string;
  /** Said in one line, its two ways out once opened: what the AI just read waits open, an old note does not (Design). */
  readonly folded: boolean;
}

export interface FanSheetRow {
  readonly field: FanCardField;
  readonly label: string;
  /** Null: nothing kept, but something waits for a person. */
  readonly text: string | null;
  /** Said even when the sheet is not whole: a guess is never read as a fact. */
  readonly guessed: boolean;
  readonly source: string | null;
  readonly quote: string | null;
  readonly observedAt: string | null;
  readonly check: FanSheetCheck | null;
}

export interface FanSheet {
  readonly name: string | null;
  /** « 38 ans », « 38 ans (contesté) », « Majeur »; null when nothing says it. */
  readonly age: string | null;
  readonly city: string | null;
  readonly rows: readonly FanSheetRow[];
  /** « son métier, ses passions et sa ville »; null when there is nothing to ask, or he must not be asked. */
  readonly ask: string | null;
  /** « Toute sa fiche »: the fields the table does not hold, by place. */
  readonly groups: readonly { readonly title: string; readonly rows: readonly FanSheetRow[] }[];
  /** What the AI kept outside the fields. */
  readonly others: readonly FanCardOther[];
  readonly notes: readonly FanCardOther[];
  /** The rest of the note written on the platform, a line each. */
  readonly platformNote: string | null;
  /** That note could not be read: `FAN_NOTE_UNREAD` in its place. */
  readonly platformUnread: boolean;
}

export const FAN_NOTE_UNREAD = 'La note de Reveal n’a pas pu être lue.';

/** Said in the place of what is intimate while his age is in doubt (ADR 0141 § 9). */
export const FAN_SHEET_MASKED = 'Masqué tant que son âge n’est pas vérifié.';

/** What the screen knows of him besides his card. */
export interface FanSheetContext {
  /** Null while they are not read: nothing is then asked of him. */
  readonly flags: FanFlags | null;
  /** While his age is in doubt, nothing intimate is drawn, but what he does not want (ADR 0141 § 9). */
  readonly masked?: boolean;
  readonly now: Date;
}

export function fanCardEntry(entries: readonly FanSheetEntry[], field: FanCardField): FanSheetEntry {
  return entries.find((one) => one.field === field) ?? { field, current: null, toCheck: [] };
}

function noteCheckOf(entry: FanSheetEntry): FanSheetCheck | null {
  const { field, current } = entry;
  const said = noteAdds(entry);
  if (current === null || said.length === 0) return null;
  // A list only grows: what the card knows besides is still true.
  const adds = fanCardFieldSpec(field).shape === 'list';
  return {
    says: `Reveal\u00a0: «\u00a0${fanValueText(field, said)}\u00a0»`,
    quote: null,
    keep: { items: current.items },
    take: { items: adds ? [...current.items, ...said].slice(0, FAN_CARD_ITEMS_MAX) : said },
    takeWord: adds ? 'Ajouter' : 'Remplacer',
    takenWord: adds ? 'Ajouté' : 'Remplacé',
    keepWord: adds ? 'Ignorer' : 'Garder',
    keptWord: adds ? 'Ignoré' : 'Gardé',
    folded: true,
  };
}

function checkOf(entry: FanSheetEntry): FanSheetCheck | null {
  const { field, toCheck } = entry;
  const [newest] = toCheck;
  if (newest === undefined) return noteCheckOf(entry);
  const kept = itemsKept(entry);
  // A reading never takes away a thing he refuses: it is added to what is known.
  const adds = field === 'limits' && kept.length > 0;
  const items = adds ? [...new Set([...kept, ...newest.items])].slice(0, FAN_CARD_ITEMS_MAX) : newest.items;
  return {
    says: `Lyah a lu «\u00a0${fanValueText(field, newest.items)}\u00a0»`,
    quote: newest.sourceQuote,
    keep: kept.length === 0 ? { clear: true } : { items: [...kept] },
    take: { items },
    takeWord: adds ? 'Ajouter' : 'Remplacer',
    takenWord: adds ? 'Ajouté' : 'Remplacé',
    keepWord: 'Garder',
    keptWord: 'Gardé',
    folded: false,
  };
}

/** Where a value of the platform's note comes from, said as the other sources are. */
const FROM_NOTE = 'Écrit dans Reveal';

function rowOf(entry: FanSheetEntry, now: Date): FanSheetRow | null {
  const { field, current } = entry;
  const check = checkOf(entry);
  const items = itemsKept(entry);
  if (items.length === 0 && check === null) return null;
  return {
    field,
    label: FAN_SHEET_LABELS[field],
    text: items.length === 0 ? null : fanValueText(field, items),
    guessed: current?.source === 'inferred',
    source: current !== null ? fanSourceLine(current, now) : items.length === 0 ? null : FROM_NOTE,
    quote: current?.sourceQuote ?? null,
    observedAt: current?.observedAt ?? null,
    check,
  };
}

const inWords = (list: readonly string[]): string | null => {
  const last = list.at(-1);
  if (last === undefined) return null;
  return list.length === 1 ? last : `${list.slice(0, -1).join(', ')} et ${last}`;
};

/** Nothing is asked of a fan to spare, nor of one nobody writes to; closed while his limits are not read. */
const mayAsk = (flags: FanFlags | null): boolean =>
  flags !== null &&
  flags.fragile === undefined &&
  flags.doNotContact === undefined &&
  flags.ageDisputed === undefined;

export function fanSheetOf(
  view: Pick<FanSheetCard, 'fields' | 'others' | 'note' | 'noteUnread'>,
  { flags, masked = false, now }: FanSheetContext,
): FanSheet {
  const entries = fanEntriesOf(view);
  const entry = (field: FanCardField): FanSheetEntry => fanCardEntry(entries, field);
  const said = (field: FanCardField): string | null => {
    const items = itemsKept(entry(field));
    return items.length === 0 ? null : fanValueText(field, items);
  };
  const hidden = (field: FanCardField): boolean =>
    masked && field !== 'limits' && fanCardFieldSpec(field).group === 'intimate';
  const lines = (fields: readonly FanCardField[]): FanSheetRow[] =>
    fields.flatMap((field) => {
      const row = hidden(field) ? null : rowOf(entry(field), now);
      return row === null ? [] : [row];
    });
  // His age confirmed by a person with no number on the card: he is an adult, and nobody asks again (IA-12).
  const adult = flags?.ageConfirmedAt !== undefined && flags.ageDisputed === undefined;
  const known = (field: FanCardField): boolean =>
    itemsKept(entry(field)).length > 0 || entry(field).toCheck.length > 0 || (field === 'age' && adult);
  // Who he is reads over the table; it takes a line of it only while something waits for a person there.
  const waiting = IDENTITY.filter((field) => checkOf(entry(field)) !== null);
  const inTable = [...waiting, ...ROWS];
  // Never a doubt read as a fact; a weak sign has its own words where each screen says it.
  const contested = flags?.ageDisputed !== undefined && flags.ageDisputed.weak !== true;
  const age = said('age') ?? (adult ? 'Majeur' : null);
  return {
    name: said('first_name'),
    // No number to contest: the alert over the thread says it, once.
    age: contested && age !== null ? `${age} (contesté)` : age,
    city: said('location'),
    rows: lines([...ROWS.slice(0, 1), ...waiting, ...ROWS.slice(1)]),
    ask: mayAsk(flags)
      ? inWords(
          ASKS.filter(({ field }) => !known(field))
            .slice(0, ASKS_MAX)
            .map(({ words }) => words),
        )
      : null,
    groups: GROUPS.map(({ group, title }) => ({
      title,
      rows: lines(
        FAN_CARD_FIELDS.filter((spec) => spec.group === group && !inTable.includes(spec.field)).map(
          ({ field }) => field,
        ),
      ),
    })).filter(({ rows }) => rows.length > 0),
    others: view.others.filter((other) => !isFanNote(other)),
    notes: view.others.filter(isFanNote),
    platformNote: fanPlatformNoteOf(view.note),
    platformUnread: view.noteUnread === true,
  };
}

/** How many fields wait for a person: said on the way to his sheet. */
export const fanChecksCount = (card: Pick<FanSheetCard, 'fields' | 'note'>): number =>
  fanEntriesOf(card).filter((entry) => checkOf(entry) !== null).length;

/* ── The form ── */

export interface FanFormField {
  readonly field: FanCardField;
  readonly label: string;
  /** What is kept, as he reads it in the field: a list in a row, separated by commas. */
  readonly text: string;
  readonly list: boolean;
}

/**
 * « Corriger », and « Noter ce qu'il t'a dit » for a fan nobody knows: what to fill first, then the rest behind « Tout
 * remplir ». `age` only where his age is already corrected today (the CRM).
 */
export function fanFormOf(
  entries: readonly FanSheetEntry[],
  { age, masked = false }: { readonly age: boolean; readonly masked?: boolean },
): { readonly first: readonly FanFormField[]; readonly rest: readonly FanFormField[] } {
  const unknown = itemsKept(fanCardEntry(entries, 'first_name')).length === 0;
  const open = (field: FanCardField): boolean =>
    (age || field !== 'age') &&
    !(masked && field !== 'limits' && fanCardFieldSpec(field).group === 'intimate');
  const asked = ASKS.map(({ field }) => field).filter(
    (field) => field !== 'age' && itemsKept(fanCardEntry(entries, field)).length === 0,
  );
  const first = (unknown ? asked.slice(0, ASKS_MAX) : FORM).filter(open);
  const all = [
    ...FORM,
    ...FAN_CARD_FIELDS.map(({ field }) => field).filter((field) => !FORM.includes(field)),
  ];
  const line = (field: FanCardField): FanFormField => {
    return {
      field,
      label: FAN_SHEET_LABELS[field],
      text: formText(field, itemsKept(fanCardEntry(entries, field))),
      list: fanCardFieldSpec(field).shape === 'list',
    };
  };
  return {
    first: first.map(line),
    rest: all.filter((field) => open(field) && !first.includes(field)).map(line),
  };
}

const formText = (field: FanCardField, items: readonly string[]): string =>
  isClosedFanField(field) ? (items[0] ?? '') : items.join(', ');

/** What a person typed, as the items the server takes: one value, or what the commas and the lines part. */
function fanItemsOf(text: string, list: boolean): string[] {
  const parts = list ? text.split(/[,\n]/u) : [text];
  return parts.map((part) => part.replace(/\s+/gu, ' ').trim()).filter((part) => part !== '');
}

type FanFormEdit =
  { readonly body: SetFanCardFieldBody; readonly erases: boolean } | { readonly problem: string };

/**
 * What a field of the form writes, null when it says what is already kept. `erases`: it takes away something he
 * refuses, which Lyah goes by: asked once more before it is written.
 */
function fanFormEdit(
  entries: readonly FanSheetEntry[],
  field: FanCardField,
  text: string,
): FanFormEdit | null {
  const kept = itemsKept(fanCardEntry(entries, field));
  const list = fanCardFieldSpec(field).shape === 'list';
  if (text.trim() === formText(field, kept).trim()) return null;
  const items = fanItemsOf(text, list);
  const erases = field === 'limits' && items.length < kept.length;
  if (items.length === 0) return kept.length === 0 ? null : { body: { clear: true }, erases };
  if (items.length > FAN_CARD_ITEMS_MAX)
    return { problem: `${String(FAN_CARD_ITEMS_MAX)} éléments au plus.` };
  if (items.some((item) => item.length > FAN_CARD_VALUE_MAX))
    return { problem: `${String(FAN_CARD_VALUE_MAX)} caractères au plus.` };
  return { body: { items }, erases };
}

export type FanFormTexts = Readonly<Partial<Record<FanCardField, string>>>;

export interface FanFormPlan {
  readonly edits: readonly { readonly field: FanCardField; readonly body: SetFanCardFieldBody }[];
  /** Said under its field; nothing is written while there is one. */
  readonly problems: FanFormTexts;
  /** Something he refuses would go: asked once more. */
  readonly erases: boolean;
}

/** What saving the form writes: only the fields touched, those already written (`written`) left out. */
export function planFanForm(
  entries: readonly FanSheetEntry[],
  texts: FanFormTexts,
  written: readonly FanCardField[],
): FanFormPlan {
  const edits: { field: FanCardField; body: SetFanCardFieldBody }[] = [];
  const problems: Partial<Record<FanCardField, string>> = {};
  let erases = false;
  for (const { field } of FAN_CARD_FIELDS) {
    const text = texts[field];
    if (text === undefined || written.includes(field)) continue;
    const edit = fanFormEdit(entries, field, text);
    if (edit === null) continue;
    if ('problem' in edit) problems[field] = edit.problem;
    else {
      edits.push({ field, body: edit.body });
      erases ||= edit.erases;
    }
  }
  return { edits, problems, erases };
}

/** A copied text never carries the paid media: said the same way in « Messages » and in the panel. */
export const joinMediaWords = (price: string | null): string =>
  `Joins le média${price === null ? '' : ` à ${price}`} dans Reveal`;

/** A refusal of the server, in a person's words; nothing was written. */
export function fanCardError(status: number, body: unknown): string {
  const answer = ApiErrorSchema.safeParse(body);
  const code = answer.success ? answer.data.error.code : null;
  if (code === FAN_CARD_FIELD_FORBIDDEN)
    return 'Son âge se corrige dans Messages, sur Impera : rien n’a été écrit.';
  if (code === FAN_CARD_VALUE_UNPROCESSABLE || status === 422)
    return 'La fiche ne garde ni adresse, ni numéro, ni e‑mail, ni compte ailleurs : rien n’a été écrit.';
  if (code === FAN_CARD_VALUE_INVALID || status === 400)
    return 'Cette valeur ne va pas dans cette case : rien n’a été écrit.';
  if (code === FAN_CARD_OTHER_NOT_FOUND) return 'Cette ligne n’est déjà plus sur sa fiche.';
  if (status === 404) return 'Ce fan n’existe plus.';
  if (status === 403) return 'Tu ne peux plus ouvrir ce fan : rien n’a été écrit.';
  if (status === 401) return 'Ta session a expiré : reconnecte-toi.';
  return 'Le serveur ne répond pas : rien n’a été écrit. Réessaie dans un instant.';
}
