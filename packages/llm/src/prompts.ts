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
  readonly header: PromptHeader;
  /** sha256 of the whole file: stored with each call so a draft says which prompt wrote it. */
  readonly hash: string;
  readonly body: string;
  readonly variables: readonly string[];
}

const VARIABLE = /\{\{(\w+)\}\}/g;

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
  const body = match[2].trim();
  return {
    name,
    header: PromptHeaderSchema.parse(fields),
    hash: createHash('sha256').update(source).digest('hex'),
    body,
    variables: [...new Set([...body.matchAll(VARIABLE)].map((m) => m[1] ?? ''))],
  };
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

/** A passage of a prompt that only serves a turn the code leads (a sale, a script, a sexual turn): `<!-- led -->`. */
const LED_PASSAGE = /<!-- led -->\n([\s\S]*?)<!-- \/led -->\n/g;

/**
 * The prompt as this turn reads it: the passages for a led turn kept, their marks removed, or left out when she answers
 * by herself (`VOICE_LEADS`) or on plain talk (`PLAIN_TALK_PROMPT`). Same name, version and hash: the file is one.
 */
export function withLedPassages(template: PromptTemplate, kept: boolean): PromptTemplate {
  return {
    ...template,
    body: template.body.replace(LED_PASSAGE, kept ? '$1' : '').replace(/\n{3,}/g, '\n\n'),
  };
}

/** General ways of answering, for a creator none of whose real exchanges are shown: `<!-- general -->`. */
const GENERAL_PASSAGE = /<!-- general -->\n([\s\S]*?)<!-- \/general -->\n/g;

/**
 * The prompt with its general, invented examples kept, or left out once her own real exchanges are shown (Charles,
 * 25/12/2026): hers say how she does it, a catalogue beside them only had her tick a trick off. Same name, version and hash.
 */
export function withGeneralPassages(template: PromptTemplate, kept: boolean): PromptTemplate {
  return {
    ...template,
    body: template.body.replace(GENERAL_PASSAGE, kept ? '$1' : '').replace(/\n{3,}/g, '\n\n'),
  };
}

export function loadPrompt(role: 'voice' | 'brain' | 'sense' | 'judge', name = 'default'): PromptTemplate {
  const url = new URL(`../prompts/${role}/${name}.md`, import.meta.url);
  return parsePrompt(`${role}/${name}`, readFileSync(url, 'utf8'));
}
