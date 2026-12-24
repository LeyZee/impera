# Module `everyday-media` : les photos du quotidien (ADR 0203)

Ce que les fans aimeraient voir d'elle, habillée et dans la vie de tous les jours, rangé par sujet. Le tour de Lyah note le sujet (une fois par fan), la créatrice répond oui ou non, l'agence lit les mêmes demandes avec les fans qui en ont parlé.

- **Peut dépendre de** : rien (feuille). `conversations` reçoit son magasin par la forme, dans la transaction du tour.
- **Tables** : `everyday_subjects`, `everyday_mentions`, `everyday_settings` (migration 0346, numéro provisoire), FORCE RLS ; la deuxième est fermée à la créatrice, la troisième n'est écrite que par le propriétaire.
- **Dossier** : chaque photo est un dépôt de `content-drops` (catégorie `everyday`, un seul fichier), lu par `everydayFolderIn` que la composition branche.
- **Envoi** : `photos` dit à `conversations` quels médias peuvent partir à un fan (`domain/sending.ts` : l'interrupteur et les limites du propriétaire), rend le fichier et note ce qui est parti. Rien n'est proposé tant que la plateforme n'accepte pas d'import (ADR 0203 § 10).
- **Routes** : `GET` et `POST /v1/creator-space/everyday-subjects`, `POST …/:id/answer` (elle) ; `GET /v1/creators/:creatorId/everyday-subjects` (propriétaire, manager de sa liste) ; `GET` et `PUT /v1/creators/:creatorId/everyday-settings` (propriétaire seul).
