import { describe, expect, it } from 'vitest';

import { DEFAULT_LLM_CONFIG } from './config';
import { effectiveConfig, effectiveRoleConfig, type SavedModelSource } from './role-models';

const saving =
  (model: string): SavedModelSource =>
  (provider) =>
    provider === 'google' ? model : undefined;

describe('the owner saved vision model', () => {
  it('moves sense onto it when the catalog knows it and it reads images, fallback and patience kept', () => {
    const sense = effectiveRoleConfig(DEFAULT_LLM_CONFIG, 'sense', saving('gemini-4-hydrogen'));
    const configured = DEFAULT_LLM_CONFIG.roles.sense;
    expect(sense).toEqual({ ...configured, model: 'gemini-4-hydrogen' });
    expect(sense.fallback).toEqual(configured.fallback);
  });

  it('keeps the config default for an unknown model, a model of the wrong provider, or none saved', () => {
    const configured = DEFAULT_LLM_CONFIG.roles.sense;
    expect(effectiveRoleConfig(DEFAULT_LLM_CONFIG, 'sense', saving('gemini-9-unknown'))).toBe(configured);
    // A dated variant the catalog does not list: its cost would be a guess, so not called.
    expect(
      effectiveRoleConfig(DEFAULT_LLM_CONFIG, 'sense', saving('gemini-4-hydrogen-preview-12-2026')),
    ).toBe(configured);
    // Known to the catalog, but under another provider than the role's.
    const grok: SavedModelSource = () => 'grok-4.7';
    expect(effectiveRoleConfig(DEFAULT_LLM_CONFIG, 'sense', grok)).toBe(configured);
    expect(effectiveRoleConfig(DEFAULT_LLM_CONFIG, 'sense', () => undefined)).toBe(configured);
    expect(effectiveRoleConfig(DEFAULT_LLM_CONFIG, 'sense', undefined)).toBe(configured);
  });

  it('never moves another role, even onto a model of its provider', () => {
    const config = effectiveConfig(DEFAULT_LLM_CONFIG, () => 'grok-4.3');
    expect(config.roles.voice).toBe(DEFAULT_LLM_CONFIG.roles.voice);
    expect(config.roles.brain).toBe(DEFAULT_LLM_CONFIG.roles.brain);
    expect(config.roles.judge).toBe(DEFAULT_LLM_CONFIG.roles.judge);
  });
});
