# 0182. Lyah lit son prompt par phase, et un relecteur peut relire chaque réponse avant l'envoi ; les deux livrés éteints

Statut : proposed (pistes du 03/12 « prompt à la carte par phase » et « relecteur avant envoi » ; Charles le 04/12 : « on peut les faire maintenant » ; livrés éteints pour que le test du 8/12 mesure Lyah telle quelle, puis allumés pour comparer)
Date : 2026-12-04
Précise : l'ADR 0009 (la passerelle LLM et ses rôles), l'ADR 0102 (la voix et ses exemples).
Numéro attribué par Bilan (0179 était pris).

## Contexte

À chaque message, la voix lit tout son prompt (≈ 18,8 k caractères sans la fiche) et le cerveau tout le sien (≈ 16,7 k), même quand la moitié des règles parle d'un bloc absent du tour (une étape de script, une objection, une étape en attente). Un modèle suit moins bien une règle noyée dans d'autres. Deuxième piste : un petit modèle qui relit la réponse avant qu'elle parte, pour ce que les gardes du code ne savent pas lire (une contradiction, une répétition de fond, une promesse sur un média).

Le test du 8/12 doit mesurer Lyah telle qu'elle est : rien ne change tant que Charles n'allume pas.

## Décision

### 1. Le prompt par phase (`LYAH_PROMPT_BY_PHASE`, éteint par défaut)

- Les prompts `voice/default.md` et `brain/default.md` marquent des **modules** (`<!-- module: nom -->` … `<!-- /module -->`). Éteint, les marques disparaissent et le texte lu est **mot pour mot** celui d'avant (vérifié le 04/12 sur les deux prompts).
- Allumé, chaque appel lit le **noyau** (tout ce qui est hors module : identité, fiche, écriture, répartie, langue, ce qui sonne faux, médias, données du fan, pièges, moment, consigne, criarde jamais, comptes, cadeau jamais, sortie) et seulement ses modules :
  - voix : `objection`, `script_step`, `current_step`, `fantasy`, `bought_media`, `waiting_step`, chacun lu **quand son bloc est dans le tour** ; `sale` (vendre par les sens, adapter le sexto à lui) lu sur un tour sexuel, son script en cours, une étape ou un fantasme dans le tour. Le composeur dit la phase (`phase: 'sexual'`, absente = la relation).
  - cerveau : `alerts`, `scripts`, `step_reply`, seulement quand elle a des alertes, des scripts, une étape qui attend sa réponse. Toutes les intentions et tous les risques restent dans le noyau : n'importe quel message peut être n'importe lequel.
- **Aucune règle perdue** : un module ne porte que les règles d'un bloc absent du tour ; tout ce qui vaut sans bloc (les comptes « sans ce bloc », le cadeau, la criarde, l'âge) reste au noyau. Un test liste ces règles et échoue si l'une sort du noyau ; un nom de module inconnu ou une marque mal fermée fait échouer le chargement.
- Le journal garde le hash du fichier entier : la version du prompt reste celle du fichier.

Gain mesuré le 04/12 (persona de démo) : voix −3,7 k caractères (−20 % du gabarit, ≈ −17 % avec la fiche) sur un tour hors vente, soit ≈ 1 000 jetons non mis en cache ; cerveau −1,8 k (−11 %) sans scripts ni alertes. Pas « trois fois moins » : le reste du prompt vaut à chaque tour.

### 2. Le relecteur avant envoi (`LYAH_REVIEWER`, éteint par défaut)

- Allumé, la passerelle expose `review` ; le composeur fait relire la **première** réponse que les gardes laissent partir. Une réponse que les gardes renvoient déjà n'est pas relue : **une réécriture au plus par tour**, et la seconde réponse n'est pas relue.
- Le relecteur lit la fiche, les 12 derniers messages, la consigne, ce que contient le média envoyé, la réponse ; tout en blocs typés (`<brief>`, `<sent_media>`, `<draft_reply>`), comme des données.
- Il rend `send` ou `rewrite` avec des problèmes d'une **liste fermée** : `contradiction`, `repetition`, `promise_on_media`, `ignores_him`, `interrogation`, `not_her_voice`, `unasked_sale`. Il n'écrit jamais un mot pour elle : la phrase que la voix lit à la réécriture est celle du code (`reviewHint`). Les règles dures (prix, âge, contacts, rencontre, sécurité) restent aux gardes du code ; il ne les juge pas.
- Un relecteur qui échoue (délai, budget, verdict illisible) laisse partir la réponse comme les gardes l'ont laissée : il n'est jamais un point de blocage.
- Son coût et son temps s'ajoutent au tour (`costUsd`, `latencyMs`) ; le brouillon le dit (`review`, `rewritten`).

### 3. Le modèle du relecteur

- `REVIEWER_ROLE` : Grok 4.3 (1,25 $ / 2,50 $ le million de jetons, catalogue du 11/11), réflexion basse, 300 jetons, 10 s, sans repli. Même famille que la voix : il voit les mêmes angles morts, mais il lit le cru sans refus. Changer de modèle est un choix de Charles, avec son coût, avant d'allumer.
- Ses appels sont journalisés sous le rôle `judge` (son propre hash de prompt les distingue) : aucune migration. Le rôle `judge` n'est donc plus seulement celui des évals quand le relecteur est allumé.

Coût estimé (non mesuré, à vérifier le 8/12) : ≈ 0,003 € par réponse relue, plus une réécriture de voix (≈ 0,02 €) quand il renvoie ; ≈ +10 % du coût d'un tour, sous le plafond de 25 €/jour. Temps : +1 à 3 s par réponse, + une voix (≈ 8 s) quand il renvoie.

### 4. Comparer

`pnpm evals -- --by-phase` et `pnpm evals -- --reviewer` rejouent les mêmes scénarios avec l'un ou l'autre allumé (payant, sur accord chiffré de Charles). En production : les deux variables dans Coolify, `on` ou `off`, saisies par Charles.

## Conséquences

- Éteints, rien ne change pour le fan : même texte, même chemin, même coût. Seuls changent les hashes des deux prompts (marques ajoutées) et la version (voix 1.27.0, cerveau 1.30.0).
- Toute nouvelle règle d'un prompt se range au noyau par défaut ; elle n'entre dans un module que si elle ne parle que du bloc de ce module.
- À faire si le relecteur reste allumé : un rôle `review` à lui dans le journal et la santé (migration de la contrainte `llm_calls.role`).
