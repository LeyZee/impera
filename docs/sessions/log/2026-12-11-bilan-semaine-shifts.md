# 2026-12-11 — Le bilan de la semaine : les shifts des chatteurs (lot c) — review
Fait : lot c de l'ADR 0194, `scheduling.reads.weekShifts` : par chatteur, ses shifts finis de la semaine, ses minutes, ses retards de prise de poste (et leurs minutes) et ses shifts jamais pris, lus par le propriétaire seul. Premier contrat du bilan, `packages/contracts/src/owner-weekly-review.ts`.
Pas fait : les lignes rouges (la relecture des chatteurs ne produit encore aucune remarque) et le manque à gagner (bilan du chatteur, ADR 0170 § 44), qui seront « pas encore mesurés » dans le bilan ; lots b3, e, f.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : test unitaire du domaine ; typecheck, eslint, prettier, knip ; test d'intégration ajouté à `payroll-sale-signals` (le shift de Théo jamais pris), lancé par la CI.
