# 2026-12-26 — La clé Reveal plus robuste — review
Fait : ADR 0215 §§ 1 à 6. Un envoi à la réponse perdue est cherché par la clé quand la session est morte ; une clé remplacée reprend le webhook des ventes ; un webhook muet remet la lecture à chaque minute ; une clé refusée est réessayée seule ; le refus d'une clé remplacée ne touche pas la nouvelle ; aucune redirection suivie ; attente bornée à une heure.
Pas fait : l'envoi par la clé (ADR 0215 §§ 7 à 9), Reveal n'en a pas donné la documentation.
Décisions : ADR 0215.
Découvertes : la lecture des conversations par la clé attend jusqu'à une heure après un refus, même si la clé est remplacée entre-temps ; seulement quand la session est expirée aussi.
Candidats à suppression : aucun.
Vérifié : contre FakeReveal et Postgres de test ; rien essayé sur le vrai Reveal.
