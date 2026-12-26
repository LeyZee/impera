# Roadmap

> Avenant du 25/12/2026, relu le 26/12 : où en est chaque phase, relu dans le code. Le tableau d'origine reste plus bas, tel qu'écrit le 17/10.
>
> | Phase | Où elle en est |
> |---|---|
> | **0** Fondations | Faite |
> | **1** Spike Reveal | Faite |
> | **2** Connecteur Reveal | En production depuis le 04/12/2026. L'envoi reste fermé par défaut, compte par compte |
> | **3** Moteur IA en copilote, vente comprise | Codé. Lyah n'est pas encore allumée sur les vraies conversations |
> | **4** Supervision | Faite : Dashboard, Messages, panneau de l'extension, budget d'IA, alertes, notifications |
> | **5** Mode auto progressif et PWA | L'appli de la créatrice et l'éditeur de persona sont codés ; le mode Automatique existe, verrouillé (ADR 0019) |
> | **6** Commerce avancé | Codé pour l'essentiel : coffre décrit, commandes de fans, ventes par vendeur, message groupé d'une sortie et son bilan (ADR 0205) |
> | **7** Instagram | Commencé : lecture seule des chiffres, idées et légendes. Le serveur sait publier par l'API officielle, mais rien ne l'appelle et aucun compte n'est branché en écriture. Même état pour X (ADR 0177) |
> | **8** Plateforme propre | Pas commencée |
> | **Autres agences** (demande de Charles, 26/12/2026) | Prévu après la mise en ligne, rien n'est codé : par abonnement et sur invitation dans un premier temps, chaque agence créera son espace, guidée pas à pas |
>
> L'équipe et la paie, prévues en parallèle, sont en service. L'état court et à jour est dans le [README](../README.md), section « Où on en est ».

Dernière revue : 2026-10-17 (vente avancée en phase 3, Grok 4.7, plus d'Inbox). Chaque phase a un critère d'acceptation vérifiable ; on ne passe pas à la suivante sans. Les fiches de tâches sont dans `sessions/tasks/`.

> Avenant du 04/12/2026 (audit des guides) : ce tableau dit l'ordre d'origine, pas l'état. Le produit est codé bien au-delà de la phase 3 (copilote, équipe et paie, espace de la créatrice, coffre, publication Telegram, stories Reveal, protection des mineurs) et tourne en ligne depuis le 04/12/2026. L'état réel de chaque fiche : `docs/sessions/etat-des-fiches.md`. La section « Ce qui dépend de Charles » ci-dessous est périmée ; ce qui reste à lui est suivi hors du dépôt.

| Phase | Nom | Critère d'acceptation | Fiches |
|---|---|---|---|
| **0** | Fondations | `pnpm check` et `pnpm test` verts en CI sur un squelette où chaque module existe ; un message injecté via `FakeConnector` produit un événement `message_received` et un draft vide ; RLS prouvée par un test | P0-01 → P0-07b |
| **1** | Spike Reveal | `reveal-api-observed.md` répond aux 14 questions ; FakeReveal reproduit les endpoints ; décision B/C écrite (ADR 0008 confirmée ou nouvelle ADR) | P1-01 → P1-03 |
| **2** | Connecteur Reveal en production, lecture seule puis envoi manuel | Les conversations Reveal s'affichent dans le dashboard en temps quasi réel (p95 < 60 s) ; un envoi manuel depuis le dashboard est vérifié ; session chiffrée ; kill switch ; réconciliation ; runbooks testés | P2-xx |
| **3** | Moteur IA en copilote, vente comprise | Chaque message entrant produit un draft avec brief, politique et gardes tracés ; le premier agent vend déjà : scripts Reveal déroulés, jamais deux fois le même script au même fan, prix fixes sans négociation, aftercare (`/mnt/project-files/chatting/methode-chatting.md`) ; test express et évals `smoke` verts ; Grok 4.7 vs Mistral comparés ; notes fan alimentées ; playground (P3-01) | P3-01 → P3-xx |
| **4** | Supervision | Dashboard (stats façon Reveal), Entraîner (Playground, Corrections, Tests, Comparer), Suivi (« Envoyées sans retouche »), panneau « Modèles IA » (santé, coûts, budget), validation des propositions dans le panneau latéral de l'extension, prise en main, notifications | P4-xx |
| **5** | Mode auto progressif + PWA | Catégories auto-approuvées, horaires de vie, relances ; PWA mobile pour la créatrice (notifications de ventes et à-faire) ; éditeur de persona | P5-xx |
| **6** | Commerce avancé | Catalogue de médias décrits par `sense`, customs, pourboires, envois de masse, attribution bot/chatteurs, reporting des ventes. La vente de base est en phase 3 | P6-xx |
| **7** | Instagram | Agent de veille et d'idées de reels avec apprentissage accepter/refuser ; réponses aux commentaires ; publication | P7-xx |
| **8** | Plateforme propre | `apps/platform`, `ImperaPlatformConnector` in-process, paiements, conformité ; voir `architecture/own-platform.md` | P8-xx |

Équipe (ADR 0023 et 0024, acceptées le 27/10) : la gestion de l'équipe reprise d'Imperium, avec ses règles inchangées, avance en parallèle des phases, car elle n'attend ni les clés ni la capture Reveal : membres et shell par rôle → connexion des chatteurs → planning, annonces et notifications → rapports de fin de shift, paie, factures des prestataires → journal, double authentification, départ, accès borné au shift, « Voir comme » → mise en service de la paie (sauvegardes, comptable, paie à blanc) ; l'entraînement des recrues attend les clés comme le playground ; l'import de l'historique d'Imperium est facultatif (pas de base) ; le mode hybride (passage à l'humain pour vendre) suit la capture, avec les chatteurs seuls à vendre au lancement ; la PWA de la créatrice est la phase 5, en second temps, comme les scripts.

Transversal : sessions d'hygiène `H-xx` toutes les ~10 tâches ; revue du modèle de menaces à chaque phase ; test de restauration trimestriel ; rotation des secrets semestrielle.

## Ce qui dépend de Charles

> Liste d'origine, périmée. Avenant du 25/12/2026 : le dépôt s'appelle `LeyZee/impera` (ADR 0062) et il est public ; l'hébergement est un serveur Hostinger avec une base Supabase (ADR 0152), ni Neon ni Hetzner.

- Accès créatrice Reveal (phase 1).
- Lecture des CGU Reveal sur l'automatisation (phase 1, décision B/C).
- Dépôt GitHub privé `LeyZee/nirvana` créé le 16/10/2026 ; rotation des secrets Imperium en attente de Charles.
- Clés API xAI, Mistral (phase 3).
- Persona réelle de la créatrice hors dépôt (phase 3).
- Compte Neon, VPS Hetzner, Cloudflare (phase 2).
