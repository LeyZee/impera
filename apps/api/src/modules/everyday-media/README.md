# Module `everyday-media` : les photos du quotidien (ADR 0203)

Ce que les fans aimeraient voir d'elle, habillée et dans la vie de tous les jours, rangé par sujet. Le tour de Lyah note le sujet (une fois par fan), la créatrice répond oui ou non, l'agence lit les mêmes demandes avec les fans qui en ont parlé.

- **Peut dépendre de** : rien (feuille). `conversations` reçoit son magasin par la forme, dans la transaction du tour.
- **Tables** : `everyday_subjects`, `everyday_mentions` (migration 0339, numéro provisoire), FORCE RLS ; la seconde est fermée à la créatrice.
- **Dossier** : chaque photo est un dépôt de `content-drops` (catégorie `everyday`, un seul fichier), lu par `everydayFolderIn` que la composition branche.
- **Routes** : `GET` et `POST /v1/creator-space/everyday-subjects`, `POST …/:id/answer` (elle) ; `GET /v1/creators/:creatorId/everyday-subjects` (propriétaire, manager de sa liste).
