# 2026-12-23 · Un seul recadrage, puis ses envies

**Fil** : Agent. **Branche** : `claude/project-thread-e0j3ow-reframe` (sur la PR de l'âge, #1340).

## Fait

- Trop tôt dans la relation, elle le recadre légèrement une seule fois par conversation, sans question sur lui. S'il insiste, elle le suit et apprend à le connaître par ses envies (`TASTES_KYC_HINT`). Le délai `min_hours_before_following` n'est plus une porte.
- Le recadrage est gardé sur la conversation (`fan_availability.reframedAt`), seulement une fois écrit par la voix.
- « Doucement » seulement sur une avance sexuelle : un frein sur un fan qui ne va pas vers l'intime est `unwarranted_brake`, lu même quand elle pourrait ouvrir elle-même, et réécrit une fois.
- `askedHisAge` retiré : elle ne demande plus son âge pour ralentir.
- Libellés du playground : « doute sur son âge », « elle le recadre une fois ».

## Pas fait

- Ton enjoué par défaut, playground (catalogue d'essai, « il se tait ») : PR suivantes.

## Décisions

- Sans délai réglé sur la fiche, elle ne suit jamais tôt (fermé par défaut).
- Un doute sur son âge passe toujours avant : jamais de suite tôt sous doute.

## Découvertes

- Aucune.

## Candidats à suppression

- Aucun.

## Vérifié

- `vitest` de `apps/api/src/modules`, `tsc`.
