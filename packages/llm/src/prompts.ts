import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { z } from 'zod';

import { LlmRoleSchema } from './config';

const PromptHeaderSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  role: LlmRoleSchema,
  model_hint: z.string().min(1),
  output_schema: z.string().min(1),
});
type PromptHeader = z.infer<typeof PromptHeaderSchema>;

export interface PromptTemplate {
  readonly name: string;
  /**
   * The modules its body marks (`<!-- module: name -->` … `<!-- /module -->`): text a prompt by phase leaves out when
   * its turn does not need it (`selectModules`). Without a selection the markers vanish and the text stays whole.
   */
  readonly modules: readonly string[];
  readonly header: PromptHeader;
  /** sha256 of the whole file: stored with each call so a draft says which prompt wrote it. */
  readonly hash: string;
  readonly body: string;
  readonly variables: readonly string[];
  /** The body with its module markers, for `selectModules`. */
  readonly marked: string;
}

const VARIABLE = /\{\{(\w+)\}\}/g;
/** A module of a prompt: its name, then its text up to its end marker; a marker on its own line takes its line break. */
const MODULE = /<!-- module: ([a-z_]+) -->\n?([\s\S]*?)<!-- \/module -->\n?/g;
const MODULE_MARK = /<!-- \/?module\b/;

const variablesOf = (body: string): string[] => [
  ...new Set([...body.matchAll(VARIABLE)].map((m) => m[1] ?? '')),
];

export function parsePrompt(name: string, raw: string): PromptTemplate {
  // A Windows checkout may turn LF into CRLF: same prompt, same hash on every machine.
  const source = raw.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (match?.[1] === undefined || match[2] === undefined) {
    throw new Error(`prompt ${name}: missing YAML header`);
  }
  const fields = Object.fromEntries(
    match[1].split('\n').map((line) => {
      const separator = line.indexOf(':');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    }),
  );
  const marked = match[2].trim();
  const modules = [...new Set([...marked.matchAll(MODULE)].map((m) => m[1] ?? ''))];
  // Read whole, the markers vanish: the text the model reads is the prompt as written, every module in.
  const body = marked.replace(MODULE, '$2');
  if (MODULE_MARK.test(body)) throw new Error(`prompt ${name}: a module marker is not closed or is nested`);
  return {
    name,
    header: PromptHeaderSchema.parse(fields),
    hash: createHash('sha256').update(source).digest('hex'),
    body,
    variables: variablesOf(body),
    modules,
    marked,
  };
}

/**
 * The prompt with only the modules its turn needs (prompt by phase): every other module's text left out, the rest
 * word for word. The core, outside any module, is always read. A module named here that the prompt lacks is an error:
 * a typo must not leave a rule out silently.
 */
export function selectModules(template: PromptTemplate, keep: ReadonlySet<string>): PromptTemplate {
  const unknown = [...keep].filter((name) => !template.modules.includes(name));
  if (unknown.length > 0) throw new Error(`prompt ${template.name}: unknown modules [${unknown.join(', ')}]`);
  const body = template.marked
    .replace(MODULE, (_, name: string, text: string) => (keep.has(name) ? text : ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { ...template, body, variables: variablesOf(body) };
}

/**
 * Renders a prompt cut to its modules (`selectModules`): a value given for a variable only a left-out module holds is
 * dropped, any other mismatch still throws (`renderPrompt`).
 */
export function renderSelected(
  whole: PromptTemplate,
  selected: PromptTemplate,
  values: Readonly<Record<string, string>>,
): string {
  const kept = Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => selected.variables.includes(key) || !whole.variables.includes(key),
    ),
  );
  return renderPrompt(selected, kept);
}

/** Strict template: every variable must be given, and no unknown one is accepted. */
export function renderPrompt(template: PromptTemplate, values: Readonly<Record<string, string>>): string {
  const missing = template.variables.filter((v) => !(v in values));
  const unknown = Object.keys(values).filter((v) => !template.variables.includes(v));
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(
      `prompt ${template.name}: missing [${missing.join(', ')}], unknown [${unknown.join(', ')}]`,
    );
  }
  return template.body.replace(VARIABLE, (_, key: string) => values[key] ?? '');
}

export function loadPrompt(role: 'voice' | 'brain' | 'sense' | 'judge', name = 'default'): PromptTemplate {
  const url = new URL(`../prompts/${role}/${name}.md`, import.meta.url);
  return parsePrompt(`${role}/${name}`, readFileSync(url, 'utf8'));
}
