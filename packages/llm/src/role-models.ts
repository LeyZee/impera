import { acceptsInput } from './catalog';
import type { LlmConfig, LlmRole, LlmRoleConfig, ProviderId } from './config';

/**
 * The model the owner chose for a provider in Réglages › Modèles IA, read before each call like the keys
 * (`ApiKeySource`, ADR 0016): today Google's vision model, saved when its key is checked. Undefined when none.
 */
export type SavedModelSource = (provider: ProviderId) => string | undefined;

/**
 * A role as the gateway calls it now: `sense` on the vision model the owner saved for its provider, when the catalog
 * knows that model and it reads images (its cost then counts in the day's cap); the config's model otherwise. The
 * fallback, the room and the patience stay the role's.
 */
export function effectiveRoleConfig(
  config: LlmConfig,
  role: LlmRole,
  saved: SavedModelSource | undefined,
): LlmRoleConfig {
  const roleConfig = config.roles[role];
  if (role !== 'sense' || saved === undefined) return roleConfig;
  const model = saved(roleConfig.provider);
  if (model === undefined || model === roleConfig.model) return roleConfig;
  if (!acceptsInput({ provider: roleConfig.provider, model }, 'image')) return roleConfig;
  return { ...roleConfig, model };
}

/** Every role through `effectiveRoleConfig`: what the health report and the « Essai réel » read. */
export function effectiveConfig(config: LlmConfig, saved: SavedModelSource | undefined): LlmConfig {
  if (saved === undefined) return config;
  return {
    ...config,
    roles: {
      voice: effectiveRoleConfig(config, 'voice', saved),
      brain: effectiveRoleConfig(config, 'brain', saved),
      sense: effectiveRoleConfig(config, 'sense', saved),
      judge: effectiveRoleConfig(config, 'judge', saved),
    },
  };
}
