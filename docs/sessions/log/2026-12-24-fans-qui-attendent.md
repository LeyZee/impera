# 2026-12-24 — L'arrivée d'un fan, « X fans attendent une réponse » — review
Fait : sur « L'arrivée d'un fan », une ligne dit combien de nouveaux abonnés ont touché une phrase toute faite sans que personne ne leur ait répondu, et mène à « À répondre » réduit à eux (`/suivi?chez=…&filtre=phrase`). Dans Messages, un filtre « Phrase touchée » et la créatrice, qui s'enlève d'un toucher ; chez le chatteur, un intertitre sous ceux qui ont vraiment écrit. Un message automatique de la plateforme n'est plus pris pour une réponse à ces fans (`apps/api/src/modules/fans/infra/touched.ts`), testé dans les deux sens.
Pas fait : un fan qui a écrit de ses mots et n'a reçu qu'un message automatique passe encore pour répondu ; la règle des autres fans n'a pas changé.
Décisions : aucune ADR. Le nombre est celui que Messages liste, un seul compte pour les deux écrans.
Découvertes :
- « À répondre » liste au plus `FAN_WAITING_PER_CREATOR_MAX` fans par créatrice ; au-delà l'écran le dit.
Candidats à suppression : `touchedAnswered` de `ArrivalRateSchema`, qu'aucun écran ne lit plus.
Vérifié : voir la PR.
