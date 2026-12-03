# 2026-12-03 — Premier « Sync » Reveal d'un compte neuf — review
Fait : la liste des comptes du connecteur (`GET /v1/connector/accounts`, liaison du propriétaire seulement) nomme, avant toute session, la modèle que le registre des ventes relie déjà au compte (`sales_feed_models`) ; la session stockée garde la priorité ensuite. L'extension sait donc quelle modèle prendre au premier « Sync » d'un onglet Reveal qui en porte plusieurs, comme le serveur, qui refusait déjà une autre modèle à ce moment-là. Test d'intégration : rien, puis le lien du registre, puis la session.
Origine : correctif de la version déployée hors de main le 28/11, refait depuis main sans le patch (comparaison du fil Bilan).
Découvertes : rien.
Reste : CI (intégration non lancée en local, pas de Docker dans la session), fusion par Bilan.
