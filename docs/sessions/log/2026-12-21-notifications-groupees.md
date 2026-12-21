# 2026-12-21 · Notifications : « Agence » à part, lignes identiques regroupées

- **Fil** : audit UI avant déploiement (suite, points A1 et A2 validés par Charles le 21/12).
- **Fait** :
  - « Tes notifications » : ce que l'agence lève (Lyah attend un humain, plafond IA, sauvegarde…) forme une famille
    « Agence » (ambre), à part des « Alertes », qui ne comptent plus que les alertes de ses créatrices, celles que liste
    Messages › Alertes. Les deux écrans disent la même chose.
  - Une journée dit une seule fois les notifications de même titre, avec « N fois » ; la ligne garde l'heure et la place
    de la plus récente et ouvre sa page (sans la conversation quand elles en ouvrent plusieurs).
- **Tests** : `apps/web/src/pwa/inbox.test.ts` (famille Agence, regroupement, lien commun).
- **Décisions** : regroupement par jour sur la raison + le titre, rien côté serveur ; le total « N cette semaine » compte
  toujours chaque envoi.
- **Reste** : « Urgent · Sécurité » reste vague tant que la ligne ne montre pas le corps de la notification (contrat à
  étendre, à décider).
- **Découvertes** : aucune.
