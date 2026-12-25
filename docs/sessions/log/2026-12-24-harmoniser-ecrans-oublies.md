# 2026-12-24 : harmoniser les dashboards et les onglets, lot 6 (les écrans oubliés)

- **Tâche** : demande de Charles du 24/12, « vérifie qu'on oublie aucun écran, onglet et sous onglet pour cette refonte ».
- **Fait** : tour refait depuis les adresses du code. Planning › L'équipe côté chatteur sur la même échelle d'heures que le planning du responsable (`scheduling/track.tsx`, partagé). Les emojis de l'interface deviennent des icônes ; ceux du contrat ne servent plus qu'au calendrier envoyé au téléphone. « Ses alertes » : une ligne par alerte qui dit qui elle atteint, le réglage plié. Petits défauts : champ de la clé Reveal au téléphone, Relier l'extension, vides empilés de Vers Reveal et Ses idées, flèches de retour dessinées.
- **Défaut corrigé** : sur le carton d'un pont, le titre « PONT VERS L'ÉTAPE n » sortait des deux côtés ; sa taille s'adapte à sa longueur.
- **Tests** : web en entier (12 parts), domaine des scripts côté serveur, typecheck, eslint des fichiers touchés, knip, design-drift.
- **Éditeur de structure** (maquette validée par Charles le 24/12) : les étapes, celle qu'on écrit, son carton ; au téléphone une vue à la fois ; un champ vide le dit sous lui et « N étapes à corriger » y mène ; « Annuler » remet ce qu'on vient de retirer ; ambiance, séries et réglages du script pliés. Le contrôle du design ne compte plus la case et l'interrupteur du design system comme des contrôles natifs.
- **Panneau copilote** (maquette validée par Charles le 24/12) : un en-tête qui ne défile pas, une chose à faire en grand, le brouillon et son seul bouton plein, la fiche en onglets écrits, le reste plié. Décrit dans l'ADR 0086 (amendement du 24/12).
- **Défauts corrigés dans le panneau** : un signe faible sur l'âge disait « âge contesté » alors que le chatteur peut répondre ; le brouillon restait copiable quand seul le serveur l'interdisait.
- **Tests du panneau** : `view.test.ts`, `sidepanel-css.test.ts` et ceux de `lib/copilot` réécrits sur le nouvel écran, les règles de sécurité gardées et complétées.
- **Réglages › Alertes** : l’« Enregistrer » de chaque ligne devient neutre ; un seul bouton néon par écran.
- **Découvertes** : le feu du design system (`nv-heat`, `nv-flame`, `nv-sparks`) ne sert plus au panneau, seulement au CRM.
