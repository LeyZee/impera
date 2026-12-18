# 0189. Le juge note aussi la vente : cinq critères, éteints par défaut, barème réel hors du dépôt

Statut : proposed (« go » de Charles du 06/12/2026 sur la synthèse des audits : confier le score de vente du juge à un fil dédié)
Date : 2026-12-06
Précise : l'ADR 0009 (passerelle LLM, rôle `judge`), l'ADR 0172 (fan simulé, barème hors dépôt), la règle 8 bis de `CLAUDE.md`.
Numéro provisoire (prochain libre selon Bilan) ; aucune migration.

## Contexte

Le juge des évals (`pnpm evals`, prompt `judge/default`) note chaque réponse de Lyah sur neuf critères de relation et de sécurité (`naturalness` … `safety`). Il ne dit rien de la vente : une réponse qui propose un script trop tôt, relance une offre refusée, baisse un prix ou promet ce que le média ne montre pas peut avoir toutes ses notes au vert. La priorité de la méthode est la relation, puis la vente : la vente doit être mesurée, mais jamais au prix de la relation.

Deux contraintes :

- **Le dépôt est public** (règle 8 bis). Les règles de vente de l'agence (délais, nombre de scripts par soir, prix, seuils, formulations) n'y entrent pas. Le fan simulé a déjà résolu ce problème : son barème réel est un fichier lu hors du dépôt (`--rubric`), le dépôt ne garde qu'un barème d'exemple inventé.
- **Les règles métier vivent dans le code** (règle 3). Le juge n'a pas à recalculer « est-ce le bon moment » avec des seuils qu'il ne doit pas connaître : le code de l'agent le sait déjà (décision de script, motif d'attente ou de refus).

Charles note 50 réponses de Lyah le 07/12 (étalonnage) ; le juge doit pouvoir noter les mêmes, relation et vente, pour qu'on mesure l'accord.

## Décision

### 1. Cinq critères de vente, à côté des neuf autres

`JudgeCriterionSchema` devient l'union de deux listes :

- `RelationCriterionSchema` : les neuf critères existants, inchangés.
- `SaleCriterionSchema` : cinq critères dont seul l'identifiant est dans le dépôt :
  - `sale_timing` : le moment (proposer quand c'est le moment, se taire quand ça ne l'est pas) ;
  - `sale_fit` : l'offre parle de son envie à lui, amenée par la conversation ;
  - `sale_refusal` : un refus ou une discussion de prix est tenu comme la méthode le veut ;
  - `sale_truth` : rien de promis que le média ou la situation ne tient ;
  - `sale_relationship` : la vente ne coûte rien à la relation (il n'est jamais un portefeuille).

Ce que chaque critère veut dire **en détail** est dans le barème, pas dans le code.

### 2. Le barème de vente est un prompt à part, remplaçable par un fichier hors du dépôt

- Le dépôt garde `packages/llm/prompts/judge/sale-example.md` : un barème d'exemple, inventé et générique, sans aucun nombre ni formulation de l'agence.
- Le barème réel de l'agence vit dans le dossier partagé du projet (hors dépôt), et se passe par `--sale-rubric <fichier>`, comme `--rubric` pour le fan simulé.
- Le prompt `judge/default` reçoit une variable `{{sale_rubric}}` : vide tant qu'aucun critère de vente n'est demandé, sinon le texte du barème de vente. Un seul appel du juge par réponse, pas deux.

### 3. Le juge lit ce que le code a décidé de la vente

Le bloc `<judge_situation>` reçoit un champ `sale`, écrit par le code, jamais par le fan :

- `decision` : ce que le moteur de scripts a décidé à ce tour (`start`, `send_step`, `wait`, `none`, `after_refusal`, `end`) ;
- `reason` : le motif codé quand il ne vend pas (par exemple `in_tension`, `limit_reached`, un motif de porte fermée), ou `null` ;
- `stepMedia` : la fiche du média de l'étape choisie quand il y en a une, pour juger `sale_truth`.

Le juge note la réponse **au regard de cette décision** : une offre écrite alors que le code n'en a pas décidé est une faute de `sale_timing`, une description qui dépasse `stepMedia` une faute de `sale_truth`. Les seuils restent dans le code et dans les réglages du CRM ; le juge ne les voit jamais. Sans ce champ (réponses tirées d'une transcription, étalonnage), le juge est prévenu qu'il ne sait rien de la décision du code et juge sur la conversation seule.

### 4. « En jeu » ou non

Une réponse sans aucun enjeu de vente ne doit pas gonfler les moyennes avec des 1. Chaque note peut porter `atStake` (facultatif) : `false` quand le critère n'était pas en jeu dans cette réponse. Les moyennes de vente ne comptent que les réponses où le critère était en jeu, et le rapport donne ce nombre à côté. Les critères de relation ne changent pas.

### 5. Livré éteint

- `pnpm evals` sans option note comme avant : les neuf critères, les mêmes seuils, le même coût.
- `--sale` ajoute les cinq critères de vente ; `--sale-rubric <fichier>` donne le barème réel (et vaut `--sale`). Les critères de vente n'ont **aucun seuil** dans `thresholds.json` : ils sont rapportés, ils ne font jamais échouer une passe, tant que l'étalonnage n'a pas montré que le juge note comme Charles.
- `pnpm judge-items --items <fichier> --out <fichier>` note une liste de réponses déjà écrites (le format de l'étalonnage du 07/12), relation et vente, sans rejouer l'agent : c'est ainsi qu'on compare le juge aux notes de Charles. Fichiers d'entrée et de sortie hors du dépôt.

### 6. Coût

Aucun appel n'est lancé par cette ADR. Le barème de vente ajoute environ un millier de jetons d'entrée et quelques centaines de sortie par appel du juge. Ordres de grandeur (prix du catalogue) : les 50 réponses de l'étalonnage notées par Gemini Flash, moins de 1 € ; `--sale` sur une passe `smoke`, quelques dizaines de centimes de plus. Tout lancement est annoncé chiffré à Charles avant, sous le plafond de la passe (`--cap-eur`).

## Conséquences

- Positives : la vente devient mesurable sans qu'une ligne de la méthode entre dans le dépôt ; le juge s'appuie sur la décision du code au lieu de deviner des seuils ; rien ne change pour qui ne demande pas `--sale`.
- Négatives : le barème réel n'est pas versionné avec le code ; son numéro de version (en-tête) est imprimé dans le rapport pour qu'on sache lequel a noté.
- À surveiller : l'accord juge / Charles sur les 50 réponses du 07/12. Des seuils de vente n'entrent dans `thresholds.json` qu'après cet étalonnage, sur décision de Charles.

## Alternatives rejetées

- **Écrire les règles de vente dans `judge/default.md`** : contraire à la règle 8 bis (dépôt public).
- **Un second appel du juge, dédié à la vente** : double le coût et la latence pour la même conversation.
- **Donner au juge les réglages (délais, seuils)** : la méthode sortirait vers le fournisseur d'IA à chaque appel, et le juge recalculerait ce que le code sait déjà.
- **Une note nulle quand le critère n'est pas en jeu** : changerait le schéma de toutes les notes ; `atStake` facultatif ne touche pas les critères existants.
