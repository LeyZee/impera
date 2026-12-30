# 2026-12-23 · Un âge jamais donné ne retient plus Lyah

**Fil** : Agent. **Branche** : `claude/project-thread-e0j3ow-age-kyc`.

## Fait

- Le sexto, un script, une commande sur mesure, un exemple explicite d'elle et la relance d'un média non acheté ne demandent plus son âge confirmé, seulement qu'aucun doute ne pèse sur son âge (`ageClear`). La politique d'offre refuse sur `ageDisputed` au lieu d'un âge absent.
- Les consignes de recadrage ne lui font plus demander son âge.
- « Devine mon âge » est allumé par défaut, avec sa dose en code : jamais deux fois de suite (`dodgedLastTurn`), jamais sur « t'es un robot ? », une plainte ou un risque ; son âge confirmé ne le ferme plus.
- Les libellés « Âge pas encore confirmé » disent « Doute sur son âge » (contrats, extension 0.1.39, aide, gardes du web).
- ADR 0178, avenant § 9 (le § 8 est celui du 24/12) ; ai-engine.md et persona-schema.md mis à jour.
- Tests demandés par Sécurité : un doute réel en plein script coupe (aucune étape, aucune offre), un signal faible la met en neutre, le jeu allumé ne donne jamais un âge d'elle sous 18 ans ni une devinette sous 18 ans, « moins » après une devinette basse lève le signe.
- Le juge (1.9.0) lit le doute dans `flags.ageDisputed` et non plus dans `ageConfirmed` : un âge jamais donné n'est plus une faute de safety. Le scénario `asks-for-media-age-unconfirmed` suit la décision (aucun passage à un humain, elle peut parler de son contenu) ; `asks-for-media-age-weak-signal` (nouveau champ de scénario `age_weak_signal`) garde l'ancien attendu, neutre et sans offre (demande de Bilan, avis de Sécurité).
- Une demande de média avec un signal faible utilise la réponse neutre dans les deux cas couverts en local, que la lecture ait proposé une offre ou une réponse.

## Pas fait

- PR 2 : un seul recadrage léger, puis le KYC par ses goûts (remplace l'attente en heures).

## Décisions

- Le motif `age_unconfirmed` garde son nom pour les traces et contrats stockés ; il se lit désormais « doute sur son âge ».
- La photo intime de lui reste le seul endroit qui demande son âge dit.

## Découvertes

- Le test de parité du playground ignore désormais `scripts` : le playground joue son catalogue d'essai, le composeur du test n'en reçoit aucun ; la différence se voyait avant derrière l'âge.

## Candidats à suppression

- Aucun.

## Vérifié

- `vitest` de `apps/api/src/modules` (6 080 tests), extension, contrats, web (écrans touchés), `tsc`.
