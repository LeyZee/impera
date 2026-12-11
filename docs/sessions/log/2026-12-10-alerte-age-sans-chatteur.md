# 2026-12-10 — Le relais d'âge ne sonne plus chez le chatteur en poste — alertes
Fait : `routeAlerts` ne sert plus le rôle chatteur en poste quand l'alerte est un relais pour son âge (`alert.minor`), quel que soit l'onglet de la créatrice, comme ses rappels (`remindSafety`) le faisaient déjà. Seuls le propriétaire et ses managers, qui tranchent, sont prévenus (ADR 0178 § 2, décision de Charles du 10/12). Les autres relais de sécurité (détresse) sonnent toujours chez le chatteur en poste.
Pas fait : rien.
Décisions : aucune nouvelle ; l'écart a été relevé par Sécurité en relisant main.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests du module `alerts` (91), dont `route.test.ts` (le relais d'âge ne touche plus le chatteur ; les tests de relais génériques passent sur un relais de détresse).
