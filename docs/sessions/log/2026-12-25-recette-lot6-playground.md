# 2026-12-25 — Recette du lot 6 des écrans, du Playground et de l'audit des workflows — done

**Fait.** Rejeu sur la démo inventée, sans IA payante, de l'harmonisation lot 6 et du Playground remis au niveau de la vraie Lyah : 151 pages en quatre variantes, aucune erreur de l'app. Deux défauts corrigés :

- éditeur de structure, au téléphone : sur une étape ou sur son carton, un enregistrement refusé ne disait rien, son message restait avec la liste. Il s'affiche à côté d'« Enregistrer », et part à la modification suivante ;
- planning : le nom d'un shift trop court pour une ligne de texte était coupé en deux. Il devient une barre ; le nom reste dans son infobulle et son libellé.

Rejeu de l'audit des workflows (départ d'un membre, absences, limites, congés, échanges, shifts, rapports renvoyés, commandes de fans, notices de l'équipe) ; deux défauts corrigés :

- planning du chatteur : un shift commencé se lisait « En poste » alors que le poste n'était pas pris, quand Aujourd'hui et l'agence disaient le contraire. Il dit « Poste à prendre » ;
- « Accès Reveal à retirer » parlait d'un seul compte pour plusieurs départs.

Rejeu de la lecture par la clé quand la session Reveal expire (#1425), session expirée posée dans la démo : l'À toi et Mise en route disaient encore que Lyah ne lit plus rien. Ils disent, comme le Dashboard, qu'elle ne répond plus aux fans.

**Vérifié sans défaut.** Structures (pont, retrait et « Annuler », champs vides), L'équipe côté chatteur, « Ses alertes », Réglages › Alertes, proposer une tâche, demander un contenu, Ajouter. Playground : bouderie puis excuse, argent difficile, mot d'alerte, régénérer, rejouer d'un message. Panneau de l'extension face à un faux Reveal : brouillon, copie bulle par bulle, retouche, refus, file.

**Découvertes.** Tant qu'une version de structure n'est demandée à personne, l'enregistrement la réécrit sur place : deux écrans ouverts sur la même structure s'écrasent sans le dire. Non corrigé.
L'Aujourd'hui de la créatrice dit « … leur répond » dès l'heure du shift, poste pris ou non : c'est la règle écrite du contrat (`CreatorOnDutyListSchema`). Laissé.

**Candidats à suppression.** Aucun.
