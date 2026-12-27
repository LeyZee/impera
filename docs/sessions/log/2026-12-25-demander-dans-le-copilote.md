# 2026-12-25 — « Demander » dans le copilote — done

**Fait.** Le panneau de l'extension a le bouton « Demander », toujours dans son en-tête (touche D), maquette validée par Charles le 24/12. Le volet prend la place du panneau : la recherche et les réponses du CRM (`findHer`, `herSheetGroups`), la question, puis où elle en est. Sa réponse se pose au-dessus du brouillon avec son histoire, « Copier » et « Je lui ai dit ». Lire passe par la session du CRM, agir par le lien de l'extension : `infra/http/extension-routes.ts` du module `creator-questions`, mêmes droits et mêmes refus que le CRM. Posé sur la version fusionnée de « Demander » : ses limites se lisent une par une, une réponse dit si elle ne vaut que cette semaine. ADR 0086 amendée, aucune migration.

**Vérifié.** Tests du panneau, de ses lectures et des deux portes (lien faux, rôle, créatrice d'un autre). Captures à 360 px, Nuit et Jour, et à 320 px avec un prénom long.

**Reste.** Photo, vidéo et cam ne se demandent pas encore depuis le panneau : le chatteur ouvre la conversation dans le CRM.

**Candidats à suppression.** Aucun.
