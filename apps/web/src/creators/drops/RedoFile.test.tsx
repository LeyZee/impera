// @vitest-environment jsdom
import { ContentDropIdSchema, CreatorIdSchema, type ContentDrop } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DropsSection } from './DropsSection';
import { RedoFileButton, mayRedoFile } from './RedoFile';

import { reviewOf } from '@/creators/scripts/fixtures';
import { dropOf, fileOf, requestOf } from '@/screens/content/fixtures';

/* An invented creator, drop and media (ADR 0010). */
const CREATOR = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');
const PHOTO = fileOf();
const VIDEO = fileOf({ kind: 'video', mime: 'video/mp4' });
const LAST = fileOf();
const SEANCE = dropOf({
  id: ContentDropIdSchema.parse('0192f3a0-0000-7000-8000-000000000d01'),
  files: [PHOTO, VIDEO, LAST],
});
const PATH = `/v1/creators/${CREATOR}/drops/${SEANCE.id}/files/${VIDEO.id}/redo`;
const REDO = { sentence: 'Trop sombre', at: '2026-11-10T10:00:00.000Z' };

const asked = (drop: ContentDrop): ContentDrop => ({
  ...drop,
  files: drop.files.map((file) => (file.id === VIDEO.id ? { ...file, redo: REDO } : file)),
});

function serve(first: ContentDrop, refuse?: { status: number; code: string }): { body: unknown }[] {
  let drop = first;
  const sent: { body: unknown }[] = [];
  const review = { ...reviewOf(drop.id, [PHOTO.id, VIDEO.id, LAST.id]), steps: [], summary: null };
  const json = (status: number, body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/content')) return json(200, { requests: [], drops: [drop], redone: [] });
      if (url.endsWith('/descriptions')) return json(200, review);
      if (url.endsWith('/descriptions/validate')) {
        sent.push({ body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
        return json(200, review);
      }
      if (url !== PATH || init?.method !== 'POST') return json(404, {});
      if (refuse !== undefined)
        return json(refuse.status, {
          error: { code: refuse.code, message: 'Refusé', details: {}, requestId: 'r1' },
        });
      sent.push({ body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
      drop = asked(drop);
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
  return sent;
}

const wrap = (node: React.JSX.Element): void => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {node}
    </QueryClientProvider>,
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« À refaire » on one medium (trou 7 du 21/11)', () => {
  it('asks one medium again from its row: its sentence shown, its archive gone, the others untouched', async () => {
    const sent = serve(SEANCE);
    wrap(<DropsSection creatorId={CREATOR} creatorName="Lina" timezone="Europe/Paris" />);
    const card = await screen.findByRole('listitem', { name: 'Feed · Séance boudoir' });
    expect(within(card).getByRole('link', { name: 'Télécharger l’archive' })).toBeDefined();
    fireEvent.click(within(card).getByRole('button', { name: 'Relire les descriptions' }));
    fireEvent.click(await within(card).findByRole('button', { name: 'À refaire : vidéo seule' }));
    const dialog = await screen.findByRole('dialog', { name: 'À refaire ?' });
    expect(within(dialog).getByText('Vidéo · ce média seulement')).toBeDefined();
    // The drop stays: nothing is erased, so nothing is warned of.
    expect(within(dialog).queryByText(/partent dans l’heure/u)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Ce qu’elle doit refaire'), {
      target: { value: ' Trop sombre ' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lui demander de refaire' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(sent).toEqual([{ body: { sentence: 'Trop sombre' } }]);
    expect(await within(card).findByText(/« Trop sombre »/u)).toBeDefined();
    expect(within(card).queryByRole('button', { name: 'À refaire : vidéo seule' })).toBeNull();
    expect(within(card).getAllByRole('button', { name: 'À refaire : photo seule' })).toHaveLength(2);
    // The server refuses the archive meanwhile: neither it nor « Publié » is offered.
    expect(within(card).getByText(/Un média est à refaire/u)).toBeDefined();
    expect(within(card).queryByRole('link', { name: 'Télécharger l’archive' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Publié sur Reveal' })).toBeNull();
  });

  it('leaves a medium asked again out of what is validated: « Tout valider » sends the others only', async () => {
    const sent = serve(asked(SEANCE));
    wrap(<DropsSection creatorId={CREATOR} creatorName="Lina" timezone="Europe/Paris" />);
    const card = await screen.findByRole('listitem', { name: 'Feed · Séance boudoir' });
    fireEvent.click(within(card).getByRole('button', { name: 'Relire les descriptions' }));
    expect(await within(card).findByText('2 descriptions à valider')).toBeDefined();
    // Its own row says so in place of « À valider », with nothing to correct.
    expect(within(card).getAllByText('À valider')).toHaveLength(2);
    expect(within(card).getAllByRole('button', { name: 'Corriger' })).toHaveLength(2);
    fireEvent.click(within(card).getByRole('button', { name: 'Tout valider' }));
    const media = reviewOf(SEANCE.id, [PHOTO.id, VIDEO.id, LAST.id]).media;
    const idOf = (fileId: string) => media.find((one) => one.fileId === fileId)?.description?.id;
    await waitFor(() => {
      expect(sent).toEqual([{ body: { descriptionIds: [idOf(PHOTO.id), idOf(LAST.id)] } }]);
    });
  });

  it('starts the sentence of a voice note with what one hears', async () => {
    const vocal = fileOf({ kind: 'audio', mime: 'audio/mp4' });
    serve({ ...SEANCE, files: [vocal] });
    wrap(<RedoFileButton creatorId={CREATOR} dropId={SEANCE.id} fileId={vocal.id} />);
    fireEvent.click(await screen.findByRole('button', { name: /^À refaire/u }));
    const dialog = await screen.findByRole('dialog', { name: 'À refaire ?' });
    expect(within(dialog).getByRole('button', { name: /du bruit/u })).toBeDefined();
    expect(within(dialog).queryByRole('button', { name: /lumière/u })).toBeNull();
  });

  it('says why it was refused, the dialog kept open', async () => {
    serve(SEANCE, { status: 409, code: 'content_drop_file_settled_conflict' });
    wrap(<RedoFileButton creatorId={CREATOR} dropId={SEANCE.id} fileId={VIDEO.id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'À refaire : vidéo seule' }));
    const dialog = await screen.findByRole('dialog', { name: 'À refaire ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ça bouge trop, pose ton téléphone' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lui demander de refaire' }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/pas encore arrivé/u);
  });

  it('warns that a script already copied is to copy again', async () => {
    serve({
      ...SEANCE,
      category: 'script',
      scriptNumber: 1,
      requestId: requestOf({ category: 'script' }).id,
      exportedAt: '2026-11-11T09:00:00.000Z',
    });
    wrap(<RedoFileButton creatorId={CREATOR} dropId={SEANCE.id} fileId={VIDEO.id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'À refaire : vidéo seule' }));
    expect(await screen.findByText(/il sera à recopier une fois le média remplacé/u)).toBeDefined();
  });

  it('is offered only where the server takes it', () => {
    const out = { ...SEANCE, exportedAt: '2026-11-11T09:00:00.000Z' };
    expect(mayRedoFile(SEANCE, VIDEO)).toBe(true);
    expect(mayRedoFile({ ...SEANCE, state: 'blocked' }, { ...VIDEO, state: 'refused' })).toBe(true);
    expect(mayRedoFile(out, VIDEO)).toBe(false);
    expect(mayRedoFile({ ...out, category: 'script' }, VIDEO)).toBe(true);
    expect(mayRedoFile({ ...SEANCE, state: 'scheduled' }, VIDEO)).toBe(false);
    expect(mayRedoFile(SEANCE, { ...VIDEO, state: 'received' })).toBe(false);
    expect(mayRedoFile(SEANCE, { ...VIDEO, redo: REDO })).toBe(false);
  });
});
