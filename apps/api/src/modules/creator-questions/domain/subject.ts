import { sameWord, subjectWords } from '@impera/contracts';

/** A question falls under a subject she closed when it holds every word of it: « ta sœur » closes « Ta sœur a quel âge ? ». */
export function underClosed(question: string, closed: readonly string[]): boolean {
  const asked = subjectWords(question);
  return closed.some((subject) => {
    const words = subjectWords(subject);
    return words.length > 0 && words.every((word) => asked.some((one) => sameWord(word, one)));
  });
}
