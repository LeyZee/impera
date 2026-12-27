# 2026-12-25 — Recette de « Pour lui seul » (photo, vidéo ou cam demandée par un chatteur) — done

**Fait.** Rejeu de bout en bout de l'ADR 0211 sur la démo inventée, sans IA payante : photo, vidéo et cam demandées, limites relues case par case, info manquante, oui, non, autre heure, retrait, paiement, cam dans sa semaine, alerte de l'agence. Défauts corrigés :

- Une heure comme « 21 h 15 » ne pouvait pas être tapée en entier dans un champ d'heure, et « Une autre heure » proposait alors une autre heure que celle écrite.
- Son oui à une autre heure laissait l'ancienne sur la carte de l'agence.
- Sa limite de réponse pouvait tomber après la cam demandée, et courait pendant qu'elle attendait une info.
- Hors de son shift, l'« Aujourd'hui » d'un chatteur demandait ses tickets et se faisait refuser à chaque minute.
- Une heure passée laissait « Proposer » éteint sans dire pourquoi ; un prix vide disait « Il paie à la livraison ».
- La carte de l'agence disait « payés d'avance » avant le paiement ; « Rien n'est bloqué dans ton agenda » était faux pour une cam.
- Deux boutons rouges quand « Demander » est ouvert ; une majuscule après une virgule ; un champ de jour sans nom pour un lecteur d'écran.

**Vérifié sans défaut.** Deux fans ne tiennent jamais la même heure, une seule demande attend par fan, l'agence est prévenue sans réponse. Toutes les pages des quatre rôles, nuit et jour, sans erreur.

**Non testé.** La sonnerie sur un vrai téléphone.

**Découvertes.** Quand elle dit oui à une autre heure et que le fan refuse, le chatteur ne peut pas retirer la demande : seul le propriétaire l'annule, et le fan ne peut rien redemander d'ici là (règle écrite de l'ADR 0211).

**Candidats à suppression.** Aucun.
