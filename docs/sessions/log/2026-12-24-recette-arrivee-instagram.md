# 2026-12-24 — Recette : « L'arrivée d'un fan » et Instagram en lecture seule

- **Fait** : écrans de #1393 et #1385 rejoués dans la démo inventée (propriétaire, manager, chatteur, modèle ; PC et téléphone). Trois défauts corrigés.
  - Une fenêtre dont le premier bouton est grisé laissait le clavier sur la page de derrière : Échap et Tab n'y faisaient rien. Elle prend maintenant le premier champ ou bouton utilisable (`shell/Dialog.tsx`, donc toutes les fenêtres).
  - « Premier message » : les deux boutons restaient gris sans raison dite tant que le délai était vide. La fenêtre dit « Il manque son délai. »
  - Avant un changement, le taux comptait comme muets des abonnés qui avaient encore le temps d'écrire, et s'affichait même sous « Pas encore de chiffre ». Il suit maintenant les mêmes bornes que le taux d'après (`fan-arrival/application/view.ts`). Le verdict final ne change pas.
- **Tests** : un par défaut (`Dialog.test.tsx`, `ArrivalPage.test.tsx`, `view.test.ts`).
- **Pas testé** : le branchement réel d'un compte chez Meta, et l'enregistrement de l'application au-delà de la confirmation du mot de passe.
- **Découvertes** : aucune.
