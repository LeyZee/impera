// @vitest-environment jsdom
import {
  CreateScriptStructureBodySchema,
  EXAMPLE_SCRIPT_STRUCTURE,
  ScriptCardPreviewBodySchema,
  ScriptStructureIdSchema,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Workshop } from './Workshop';

/* An invented structure id, and the repository's invented structure: no creator in it. */
const ID = ScriptStructureIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');

interface Calls {
  readonly previews: unknown[];
  readonly posts: unknown[];
  readonly marks: unknown[];
}

function serve(): Calls {
  const calls: Calls = { previews: [], posts: [], marks: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : 'null');
      if (url === '/v1/script-structures/cards/preview') {
        calls.previews.push(ScriptCardPreviewBodySchema.parse(body));
        return Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg"/>', { status: 200 }));
      }
      if (url === `/v1/script-structures/${ID}/starter`) {
        calls.marks.push(body);
        const starter =
          typeof body === 'object' && body !== null && 'starter' in body && body.starter === true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: ID,
              reservedCreatorId: null,
              starter,
              createdAt: '2026-11-03T10:00:00.000Z',
              current: {
                ...EXAMPLE_SCRIPT_STRUCTURE,
                id: '0192f3a0-0000-7000-8000-0000000000b1',
                version: 1,
                frozen: false,
                updatedAt: '2026-11-03T10:00:00.000Z',
              },
            }),
            { status: 200 },
          ),
        );
      }
      expect(url).toBe('/v1/script-structures');
      const sent = CreateScriptStructureBodySchema.parse(body);
      calls.posts.push(sent);
      const { id, reservedCreatorId, ...content } = sent;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id,
            reservedCreatorId,
            starter: false,
            createdAt: '2026-11-03T10:00:00.000Z',
            current: {
              ...content,
              id: '0192f3a0-0000-7000-8000-0000000000b1',
              version: 1,
              frozen: false,
              updatedAt: '2026-11-03T10:00:00.000Z',
            },
          }),
          { status: 201 },
        ),
      );
    }),
  );
  return calls;
}

function renderWorkshop(basedOnVersion: number | null = null): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Workshop
        start={{
          id: ID,
          basedOnVersion,
          frozen: false,
          starter: false,
          draft: { ...EXAMPLE_SCRIPT_STRUCTURE, reservedCreatorId: null },
        }}
        onClose={() => undefined}
        onDirty={() => undefined}
      />
    </QueryClientProvider>,
  );
}

/* jsdom lays nothing out: a view that goes to its top has nowhere to scroll. */
Element.prototype.scrollIntoView = vi.fn();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the workshop of a structure', () => {
  it('draws the card of the stage picked, and of its series', async () => {
    const calls = serve();
    renderWorkshop();
    await waitFor(() => {
      expect(calls.previews).toContainEqual(
        expect.objectContaining({ segmentKey: 'premiere', format: 'card' }),
      );
    });
    expect(await screen.findByAltText('Carton de Étape 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voir le carton de la série B' }));
    await waitFor(() => {
      expect(calls.previews).toContainEqual(
        expect.objectContaining({ segmentKey: 'premiere', variant: 'B' }),
      );
    });
  });

  it('grows a sentence with its text, no control of the system (ADM-16)', async () => {
    serve();
    renderWorkshop();
    expect(await screen.findByLabelText('Ce que l’étape fait comprendre au fan')).toHaveProperty(
      'className',
      expect.stringContaining('grow-area'),
    );
  });

  it('says how many stages are to correct, and leads to the first empty field', () => {
    serve();
    renderWorkshop();
    const intention = screen.getByLabelText('Ce que l’étape fait comprendre au fan');
    fireEvent.change(intention, { target: { value: ' ' } });
    expect(screen.getByText('Écris ce que l’étape fait comprendre.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Étape 2/ }));
    fireEvent.click(screen.getByRole('button', { name: '1 étape à corriger' }));
    expect(screen.getByLabelText('Ce que l’étape fait comprendre au fan')).toBe(document.activeElement);
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
  });

  it('puts a removed stage back with « Annuler », until the next change', () => {
    serve();
    renderWorkshop();
    const rows = (): (string | null)[] =>
      screen.getAllByRole('button', { name: /^(Étape|Pont vers l’étape) \d/ }).map((row) => row.textContent);
    const before = rows();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Étape 1' }));
    expect(rows().length).toBeLessThan(before.length);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(rows()).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Étape 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une étape' }));
    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull();
  });

  it('shows a phone the stack, then the stage picked, then its card', () => {
    serve();
    renderWorkshop();
    const page = screen.getByRole('region', { name: 'Atelier de la structure' });
    expect(page.getAttribute('data-phone')).toBe('stack');
    fireEvent.click(screen.getByRole('button', { name: /^Étape 2/ }));
    expect(page.getAttribute('data-phone')).toBe('stage');
    fireEvent.click(screen.getByRole('button', { name: 'Son carton' }));
    expect(page.getAttribute('data-phone')).toBe('card');
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toutes les étapes' }));
    expect(page.getAttribute('data-phone')).toBe('stack');
  });

  it('opens the free tones on « Couleur libre » and shuts them on a ready-made colour', () => {
    serve();
    renderWorkshop();
    const free = screen.getByRole('button', { name: 'Couleur libre' });
    if (free.getAttribute('aria-pressed') === 'false') fireEvent.click(free);
    expect(screen.getByRole('button', { name: 'Couleur unie' })).toBeTruthy();
    const [first] = screen.getAllByRole('radio').filter((radio) => radio.className === 'stw-swatch');
    if (first === undefined) throw new Error('a swatch');
    fireEvent.click(first);
    expect(screen.queryByRole('button', { name: 'Couleur unie' })).toBeNull();
  });

  it('walks the ready-made colours with the arrows, one stop for the tab key', () => {
    serve();
    renderWorkshop();
    const swatches = screen.getAllByRole('radio').filter((radio) => radio.className === 'stw-swatch');
    const [first, second] = swatches;
    const last = swatches.at(-1);
    if (first === undefined || second === undefined || last === undefined) throw new Error('swatches');
    fireEvent.click(first);
    expect(swatches.filter((one) => one.tabIndex === 0)).toEqual([first]);
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute('aria-checked')).toBe('true');
    expect(swatches.filter((one) => one.tabIndex === 0)).toEqual([second]);
    fireEvent.keyDown(second, { key: 'ArrowLeft' });
    fireEvent.keyDown(first, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(last);
  });

  it('names the empty field, and leads « Enregistrer » to it rather than shut (recette COUV-10)', () => {
    const calls = serve();
    renderWorkshop();
    const name = screen.getByLabelText('Nom de la structure');
    fireEvent.change(name, { target: { value: '' } });
    expect(screen.getByText('Donne un nom à la structure.')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    expect(save).toHaveProperty('disabled', false);
    fireEvent.click(save);
    expect(document.activeElement).toBe(name);
    expect(calls.posts).toHaveLength(0);
  });

  it('writes a new structure under its id, with the stage added', async () => {
    const calls = serve();
    renderWorkshop();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une étape' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Enregistrée, version 1.');
    expect(calls.posts).toHaveLength(1);
    expect(calls.posts[0]).toMatchObject({ id: ID });
    const sent = CreateScriptStructureBodySchema.parse(calls.posts[0]);
    expect(sent.segments.at(-1)).toMatchObject({ kind: 'stage', name: 'Nouvelle étape' });
  });

  it('says a refused save beside « Enregistrer », on a phone’s stage too, until the next change (recette du 25/12)', async () => {
    serve();
    renderWorkshop();
    fireEvent.click(screen.getByRole('button', { name: /^Étape 1/u }));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{}', { status: 500 }))),
    );
    const go = screen.getByRole('button', { name: 'Enregistrer' });
    fireEvent.click(go);
    const said = await screen.findByRole('alert');
    expect(said.textContent).toContain('rien n’est perdu');
    // The one zone a phone keeps on every view: `.stw-notes` leaves with the stack.
    expect(said.closest('.stw-save')).toBe(go.closest('.stw-save'));
    fireEvent.change(screen.getByLabelText('Nom de l’étape'), { target: { value: 'Un autre nom' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('marks a saved structure as a structure de départ at once, never a structure not yet written (ADR 0180)', async () => {
    serve();
    renderWorkshop();
    expect(screen.queryByRole('switch', { name: /Structure de départ/u })).toBeNull();
    cleanup();
    const calls = serve();
    renderWorkshop(1);
    const toggle = screen.getByRole('switch', { name: 'Structure de départ : non proposée' });
    fireEvent.click(toggle);
    await screen.findByText('Proposée pour démarrer une structure');
    expect(calls.marks).toEqual([{ starter: true }]);
    expect(
      screen.getByRole('switch', { name: 'Structure de départ : proposée pour démarrer' }),
    ).toHaveProperty('checked', true);
    expect(calls.posts).toHaveLength(0);
  });

  it('moves a stage with Alt and the arrows, and drops the bridge it leaves', () => {
    serve();
    renderWorkshop();
    const bridges = (): number => screen.getAllByRole('button', { name: /^Pont vers l’étape \d :/ }).length;
    const before = bridges();
    const second = screen.getByRole('button', { name: /^Étape 2/ });
    fireEvent.keyDown(second, { key: 'ArrowUp', altKey: true });
    expect(bridges()).toBe(before - 1);
  });
});
