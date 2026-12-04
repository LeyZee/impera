import { describe, expect, it } from 'vitest';

import { viewAsRefusal, type ViewAsFacts } from './view-as';

const chatter: ViewAsFacts['target'] = {
  userId: 'u-theo',
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  creatorIds: ['c-alba'],
};
const manager: ViewAsFacts['target'] = {
  userId: 'u-mona',
  role: 'operator',
  team: { role: 'manager', status: 'active' },
  creatorIds: ['c-alba', 'c-brune'],
};
const owner = { userId: 'u-owner', scope: 'owner', creatorIds: [] } as const;

describe('viewAsRefusal (EQ-19)', () => {
  it('lets the owner see any member of the team, never himself, an owner or a creator’s account', () => {
    expect(viewAsRefusal({ viewer: owner, target: chatter })).toBeNull();
    expect(viewAsRefusal({ viewer: owner, target: manager })).toBeNull();
    // Away or suspended, a member still has a screen: what he sees then is the question asked.
    expect(
      viewAsRefusal({
        viewer: owner,
        target: { ...chatter, team: { role: 'chatter', status: 'suspended' } },
      }),
    ).toBeNull();
    expect(viewAsRefusal({ viewer: owner, target: { ...chatter, userId: owner.userId } })).toBe('self');
    expect(
      viewAsRefusal({
        viewer: owner,
        target: { userId: 'u-two', role: 'owner', team: null, creatorIds: [] },
      }),
    ).toBe('not_a_member');
    expect(
      viewAsRefusal({
        viewer: owner,
        target: { userId: 'u-lina', role: 'creator', team: null, creatorIds: [] },
      }),
    ).toBe('not_a_member');
    expect(
      viewAsRefusal({ viewer: owner, target: { ...chatter, team: { role: 'chatter', status: 'left' } } }),
    ).toBe('not_a_member');
  });

  it('lets an active manager see a chatter only; anyone else sees no one', () => {
    const active = { userId: 'u-mona', scope: 'agency', creatorIds: ['c-alba', 'c-brune'] } as const;
    expect(viewAsRefusal({ viewer: active, target: chatter })).toBeNull();
    expect(viewAsRefusal({ viewer: active, target: { ...manager, userId: 'u-noa' } })).toBe('not_a_chatter');
    expect(
      viewAsRefusal({
        viewer: active,
        target: { userId: 'u-owner', role: 'owner', team: null, creatorIds: [] },
      }),
    ).toBe('not_a_member');
    // A manager who is not active, a chatter: the scope `self`.
    expect(
      viewAsRefusal({ viewer: { userId: 'u-mona', scope: 'self', creatorIds: [] }, target: chatter }),
    ).toBe('not_allowed');
  });

  it('refuses a manager a chatter who holds a creator he does not, rather than narrowing the view', () => {
    const active = { userId: 'u-mona', scope: 'agency', creatorIds: ['c-alba'] } as const;
    expect(viewAsRefusal({ viewer: active, target: chatter })).toBeNull();
    expect(viewAsRefusal({ viewer: active, target: { ...chatter, creatorIds: ['c-alba', 'c-cyan'] } })).toBe(
      'outside_creators',
    );
    // A chatter with no creator opens nothing the manager does not hold.
    expect(viewAsRefusal({ viewer: active, target: { ...chatter, creatorIds: [] } })).toBeNull();
    // The owner holds them all.
    expect(viewAsRefusal({ viewer: owner, target: { ...chatter, creatorIds: ['c-cyan'] } })).toBeNull();
  });
});
