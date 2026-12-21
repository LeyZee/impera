# 2026-12-21 · Audit des dashboards : les corrections qui ne demandent pas de maquette

- **Fil** : « Auditer chaque dashboard et la navigation » (Charles, 21/12 : corriger tous les constats).
- **Fait** :
  - **Ventes de Lyah, une seule source** (choix de Charles) : la carte « Lyah aujourd'hui », Lyah › Aperçu et « Ta semaine »
    lisent le registre de la plateforme, comme « Qui a vendu » (`supervision/infra/views/register-sales.ts`). La paie ne change pas.
  - **Session Reveal** : la fiche dit « Jamais reliée », « Bientôt expirée » ou « Expirée » au lieu de « Session à jour » (`revealSession`).
  - **Entonnoir** : les barres se mesurent à la plus grande étape, plus de plafond qui les rendait égales.
  - **« Ta semaine »** : une ligne permanente au pied de l'Aperçu y mène (avenant ADR 0194).
  - **« Aller à… »** : trouve les sous-onglets, les réglages, les parties de la fiche, et d'autres mots (avenant ADR 0187).
  - **À relire** : le lien « Juger » ouvre la créatrice annoncée, un seul filtre de créatrice.
  - **Navigation** : le badge d'Équipe ouvre Rapports quand des rapports attendent ; les notifications non lues se comptent
    sur « Plus » au téléphone, manager compris ; Moi s'ouvre sur Dossier quand il bloque quelque chose ; « Pas à pas »
    devient le « ? » de l'en-tête (nuit-pro.md) ; dans À répondre, un fan à qui personne ne répond passe avant les autres.
  - « Où vont les … » dit de quoi sont ses pourcentages (du chiffre d'affaires), les tuiles parlant « du net » ; des montants
    lus côte à côte disent tous leurs centimes, ou aucun.
- **Tests** : unitaires web et API de chaque point, intégration `dashboard-lyah` et `creators-overview`.
- **Reste** : « Meilleurs fans » d'une créatrice lit encore les achats vus dans les conversations, dont la part de Lyah : le
  bloc est redessiné avec la page unique Dashboard + fiche (maquette à venir). Maquette du Dashboard du manager.
- **Découvertes** : si le compte de Lyah n'est relié à aucun vendeur de la plateforme, ses ventes se lisent 0 : c'est
  Réglages › Ventes qui le relie.
