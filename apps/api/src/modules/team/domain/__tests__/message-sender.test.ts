import { TeamMemberIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  attributionOf,
  senderOf,
  type LabelLinks,
  type MessageSender,
  type SenderMessage,
} from '../message-sender';

const alpha = TeamMemberIdSchema.parse('0193a0b0-0000-7000-8000-00000000000a');
const beta = TeamMemberIdSchema.parse('0193a0b0-0000-7000-8000-00000000000b');

const human = (over: Partial<SenderMessage> = {}): SenderMessage => ({
  direction: 'outbound',
  author: 'human',
  origin: null,
  senderLabel: 'Membre Alpha',
  ...over,
});

describe('attributionOf (ADR 0170 § 7)', () => {
  it('names the author only when exactly one link names the name', () => {
    expect(attributionOf([{ kind: 'member', memberId: alpha }])).toEqual({
      kind: 'chatter',
      memberId: alpha,
    });
    expect(attributionOf([{ kind: 'agent' }])).toEqual({ kind: 'agent' });
  });

  it('leaves a name nobody linked, or linked to two, unattributed', () => {
    expect(attributionOf([])).toEqual({ kind: 'unattributed', reason: 'unknown_label' });
    const twice: LabelLinks = [
      { kind: 'member', memberId: alpha },
      { kind: 'member', memberId: beta },
    ];
    expect(attributionOf(twice)).toEqual({ kind: 'unattributed', reason: 'ambiguous_label' });
    expect(attributionOf([{ kind: 'member', memberId: alpha }, { kind: 'agent' }])).toEqual({
      kind: 'unattributed',
      reason: 'ambiguous_label',
    });
  });

  it('names nobody once set aside, and lets any other link win', () => {
    expect(attributionOf([{ kind: 'none' }])).toEqual({ kind: 'unattributed', reason: 'set_aside' });
    expect(attributionOf([{ kind: 'none' }, { kind: 'member', memberId: alpha }])).toEqual({
      kind: 'chatter',
      memberId: alpha,
    });
  });
});

describe('senderOf: the four origins (ADR 0170 § 40)', () => {
  it('reads the fan', () => {
    expect(senderOf({ direction: 'inbound', author: 'fan', origin: 'hook', senderLabel: null }, [])).toEqual({
      kind: 'fan',
    });
  });

  it('reads the agent from our own sends, whatever the name says', () => {
    const sender: MessageSender = senderOf(human({ author: 'ai' }), [{ kind: 'member', memberId: alpha }]);
    expect(sender).toEqual({ kind: 'agent', by: 'impera' });
  });

  it('reads the agent from the owner link of a name the connector did not recognise', () => {
    expect(senderOf(human(), [{ kind: 'agent' }])).toEqual({ kind: 'agent', by: 'link' });
  });

  it('reads her welcome and her reminder as the platform automation, even under a linked name', () => {
    const links: LabelLinks = [{ kind: 'member', memberId: alpha }];
    expect(senderOf(human({ origin: 'welcome' }), links)).toEqual({ kind: 'automation', origin: 'welcome' });
    expect(senderOf(human({ origin: 'expiration_reminder' }), links)).toEqual({
      kind: 'automation',
      origin: 'expiration_reminder',
    });
  });

  it('gives a human message to the chatter its one link names, the mass question left unknown', () => {
    expect(senderOf(human(), [{ kind: 'member', memberId: alpha }])).toEqual({
      kind: 'chatter',
      memberId: alpha,
      mass: 'unknown',
    });
  });

  it('never deduces an author: no name, an unknown name or a shared one stay unattributed', () => {
    expect(senderOf(human({ senderLabel: null }), [{ kind: 'member', memberId: alpha }])).toEqual({
      kind: 'unattributed',
      reason: 'no_label',
      mass: 'unknown',
    });
    expect(senderOf(human(), [])).toEqual({ kind: 'unattributed', reason: 'unknown_label', mass: 'unknown' });
    expect(
      senderOf(human(), [
        { kind: 'member', memberId: alpha },
        { kind: 'member', memberId: beta },
      ]),
    ).toEqual({ kind: 'unattributed', reason: 'ambiguous_label', mass: 'unknown' });
  });
});
