import { asPersonaV2, normalise, type StoredPersona } from '@impera/contracts';

/**
 * How she may open her line: « Plus de… », « Je ne fais plus… », « Fini les… ». Read under `never_do`, « Plus de
 * lingerie » would say the opposite of what she means: only the thing itself is kept.
 */
const OPENING =
  /^(?:(?:je|on)\s+(?:ne\s+|n['’])?(?:veux|fais|ferai|accepte)\s+plus(?:\s+faire)?|ne\s+plus(?:\s+faire)?|plus(?:\s+jamais)?|fini(?:e|es|s)?|stop)\s+/iu;
/** The article left before the thing: « de lingerie », « les pieds ». */
const ARTICLE = /^(?:de\s+la\s+|de\s+l['’]\s*|des?\s+|du\s+|d['’]\s*|les?\s+|la\s+|l['’]\s*)/iu;

/** The thing she stopped, in her words; her whole line when nothing would be left of it. */
export function whatSheStopped(line: string): string {
  const thing = line.trim().replace(OPENING, '').replace(ARTICLE, '').trim();
  return thing === '' ? line.trim() : thing;
}

/**
 * Her persona with what she said she no longer does (« Je ne fais plus quelque chose », Charles 24/12/2026: her limit
 * holds from the moment she writes it, not from the day her sheet is updated). Added to what she never does, for
 * whoever writes in her name; the version stored in the base never changes.
 */
export function withStopped(stored: StoredPersona, lines: readonly string[]): StoredPersona {
  if (lines.length === 0) return stored;
  const persona = asPersonaV2(stored);
  const known = new Set(persona.agent.rules.never_do.map(normalise));
  const added = lines.map(whatSheStopped).filter((thing) => {
    const key = normalise(thing);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
  if (added.length === 0) return stored;
  return {
    ...persona,
    agent: {
      ...persona.agent,
      rules: { ...persona.agent.rules, never_do: [...persona.agent.rules.never_do, ...added] },
    },
  };
}
