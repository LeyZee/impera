# 2026-12-24 — Créer nos scripts dans Reveal avec la clé, partie serveur — en cours
Fait : client de la clé pour les scripts (créer tout ou rien, lister, supprimer) et recherche des scripts après une réponse perdue ; découpe d'un script préparé en un script Reveal par branche ; scripts dans FakeReveal ; appels communs de la clé sortis dans `infra/reveal-crm/client.ts`.
Pas fait : tables, routes et écran (maquette à valider par Charles) ; envoi d'une étape hors séquence (après la PR sur la vente de bout en bout). Aucun appel réel, rien ne se sert encore du client.
Décisions : ADR 0161 §§ 9 à 11, proposés.
Découvertes : une étape accepte chez nous plus de médias qu'un script créé par la clé ; Reveal refuse alors l'étape, à dire dans l'éditeur avec l'écran.
Candidats à suppression : la recopie à la main et la reconnaissance, quand la création aura fait ses preuves.
Vérifié : tests unitaires et `pnpm check` ✓.
