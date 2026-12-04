# 0185. Les consignes de méthode de Lyah en base, avec le style de base de l'agence

Statut : proposed (demande de Sécurité du 04/12/2026, périmètre et frontière validés par Sécurité, numéro donné par Bilan)
Date : 2026-12-04
Précise : 0173 (style de base de l'agence). Ne remplace rien.

## Contexte

1. Le dépôt est public (CLAUDE.md, règle 8 bis) et le code y reste ; la méthode de l'agence n'y entre pas.
2. Plusieurs consignes de voix (`turn-texts.ts`) disent comment elle s'y prend dans un moment donné : la séquence, l'angle émotionnel, les leviers. C'est la méthode.
3. Le style de base de l'agence (ADR 0173) est déjà en base : versionné, propriétaire seul, lu par l'agent à chaque brouillon.

## Décision

1. **Frontière.** Relève de la méthode ce qui dit *comment* elle joue un moment. Reste dans le code *quand* un moment vient (lecture du cerveau, faits lus en code) et ce qui y reste *interdit* (jamais avouer, rien de promis, pas de prix, pas de date). Un texte en base ne retire jamais un interdit : le code l'ajoute après lui, comme après le repli.
2. **Rangement.** Une colonne `hints` (jsonb, objet) sur `agency_styles` : mêmes politiques, même versionnement, même activation, même journal (numéro de version, jamais les textes), même lecture par le rôle de service, par la lecture du style existante (aucun accès de plus).
3. **Clés en liste fermée** (`AGENCY_HINT_KEYS`, contracts), au nom neutre : elles nomment un moment, jamais la façon d'y répondre (`bot_question.first`, `refusal_alt.1`…). Chaque texte est borné (1 200 caractères), relu clé par clé : une clé retirée ou un texte illisible vaut absence.
4. **Repli neutre.** Sans texte en base pour une clé, le code dit une consigne neutre d'une ligne (« elle répond avec naturel »), suivie des mêmes interdits. Un repli n'est jamais plus permissif que le texte qu'il remplace.
5. **Écriture.** `PUT /v1/agency/style` prend `hints` ; absent, la nouvelle version garde ceux de la version active, pour qu'un style enregistré sans eux ne les perde jamais en silence. Pas d'écran dans ce lot (choix de Charles, 04/12) : Bilan saisit par l'API, sur le mot de Charles.
6. **Les gardes ne lisent que la réponse écrite**, jamais la consigne : une consigne hostile en base ne fait passer aucun aveu (test `draft-composer`).
7. **Évals.** Avec les seuls replis, elles mesurent les replis. `pnpm evals -- --agency-hints <fichier>` (hors du dépôt, ou dans `.scratch/`) ou `--agency-hints-from-crm` (la version active, connexion en lecture seule) donnent la vraie voix ; seules les clés sont affichées.
8. **Deux lots.** Lot 1 : `bot_question.*` (ex-`ASKS_IF_BOT_HINT`, `ASKS_IF_BOT_AGAIN_HINT`), et les clés prévues pour le doute à la place de l'insistance (`refusal_alt.*`) et l'après-sexto (`after_script.*`, `in_action`), branchées par leurs PR. Lot 2 : le reste de `turn-texts.ts`, avec un écran.

## Conséquences

- Changer une consigne ne demande ni commit, ni déploiement, et se retrouve dans le journal.
- La bascule change la voix tant que les textes ne sont pas ressaisis : fusion après le test du 8/12, puis ressaisie en prod par Bilan sur le mot de Charles, depuis l'historique git, jamais recopiés dans le dépôt.
- L'historique git garde les anciens textes jusqu'au passage du dépôt en privé (15/12).
- La migration est la 0307 (`0307_agency_hints`, numéro donné par Bilan), générée de nouveau sur `main` une fois 0304, 0305 et 0306 fusionnées, pour que son `when` les suive.
