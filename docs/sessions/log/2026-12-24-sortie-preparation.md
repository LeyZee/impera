# 2026-12-24 — Une sortie, story, post et Mass DM : la préparation automatique — en cours
Fait : les tâches `releases.prepare` et `releases.watch`. La première fait d'une séance décrite et validée une sortie à relire, avec les textes de l'IA (prompt `voice/release`). La seconde retire les parties d'une séance retirée et prévient le propriétaire d'un retrait que personne n'a fait. Réglage des jours et des heures par l'API (`release-settings`). Tables `release_settings` et `release_attempts` (migration 0353 provisoire), motif de retrait `media_gone`. ADR 0205 § 4 et § 7.
Pas fait : l'écran du réglage (maquette d'abord), donc rien n'est préparé en production. L'essai des vrais textes : le quota d'IA des tests est vide jusqu'au 29/12, aucun texte n'a encore été écrit par le vrai modèle. Le choix « pour tout le monde » au dépôt.
Décisions : textes écrits par l'IA (Charles, carte du 24/12). Le code choisit les médias, le jour et l'accroche ; le modèle n'écrit que les textes. Deux essais de deux appels au plus par séance. Une séance plus que suggestive n'est jamais préparée. Le retrait passe par une tâche chaque minute plutôt que par un branchement dans `content-drops` : tous les chemins de retrait sont couverts.
Découvertes : un média d'une séance marqué « À refaire » alors que sa sortie est déjà programmée ne la fait pas retirer ; l'agence qui l'a demandé doit le faire à la main.
Candidats à suppression : aucun.

## Relectures du 24/12

- Design : dès qu'une partie est retirée avec sa séance, la carte parle de la séance, jamais d'un geste de la créatrice ;
  chez elle, « il reste à la supprimer dans Reveal ».
- Sécurité : le mot « rendez-vous » ne fait plus refuser un Mass DM ; le titre écrit par l'IA n'entre plus dans la
  notification « à supprimer ».
- `main` ramené par fusion, extension en 0.1.66.
