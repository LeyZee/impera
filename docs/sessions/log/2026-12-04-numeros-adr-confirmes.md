# 2026-12-04 — numéros d'ADR confirmés (0178, 0181) — chore
Fait : retiré la mention « numéro à confirmer par Bilan » de l'ADR 0178, de l'ADR 0181 et de l'index : les deux numéros sont confirmés. Numéros attribués le même jour : 0179 refonte Nuit pro, 0180 retrait du prénom, 0181 Publications, 0182 prompt par phase, 0183 corrections du propriétaire ; migrations 0304 (Sécurité, à générer après 0305) et 0305 (structure de départ).
Pas fait : rien.
Décisions : aucune.
Découvertes : une migration dont l'horodatage du journal est antérieur à la dernière appliquée est sautée par Drizzle ; 0304 doit donc être générée après la fusion de 0305.
Candidats à suppression : aucun.
Vérifié : check-repo et prettier sur les fichiers touchés.
