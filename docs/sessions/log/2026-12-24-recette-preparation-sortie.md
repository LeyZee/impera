# 2026-12-24 — Recette de la préparation automatique d'une sortie (ADR 0205 § 7)

**Quoi** : la préparation automatique rejouée dans la démo inventée, IA simulée : réglage par rôle, textes refusés deux fois, sortie préparée, validée, séance retirée par la créatrice puis par l'agence, avis au propriétaire (un seul par retrait).

**Défauts corrigés** :

- Une panne de l'IA comptait comme un essai : deux pannes laissaient la séance à préparer à la main pour de bon. Quand aucun modèle n'a répondu et que rien n'a été facturé, l'essai est rendu et la séance revient au passage suivant. Un essai dont le premier appel a été payé reste compté.
- Une séance retirée par l'agence affichait « Retirée par » la créatrice sous chaque partie. La carte dit maintenant « Retirée avec la séance ».

**Preuves** : tests de `releases` (API et CRM), écrans relus dans la démo.

**Reste** : rien sur ce lot.

**Découvertes** : aucune.
