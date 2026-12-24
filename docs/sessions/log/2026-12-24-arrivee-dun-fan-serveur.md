# 2026-12-24 — L'arrivée d'un fan, lot 1 (serveur) — review
Fait : le module `fan-arrival` et sa table `arrival_texts` (migration 0338, numéro provisoire). Il garde chaque texte qu'un nouvel abonné reçoit, collé à la main dans la plateforme, calcule la part des nouveaux abonnés qui écrivent sous 48 h et compare deux semaines avant et après un changement. La relève reconnaît aussi les deuxième et troisième messages de bienvenue, une fois leurs textes dits à Impera : la plateforme ne donne que le premier.
Pas fait : les écrans (fiche de la créatrice et son espace), après les écrans Créatrices du chantier d'harmonisation ; « Vu dans Reveal » sur un texte relu par la relève ; les messages de bienvenue déjà gardés comme humains ne sont pas reclassés.
Décisions : aucune ADR. Les 48 h, les deux semaines et le seuil du verdict sont des fenêtres de mesure, les mêmes pour toutes, pas des réglages de la méthode.
Découvertes :
- Un message de bienvenue sans texte (un vocal seul) ne peut pas être reconnu : la relève compare les textes.
Candidats à suppression : aucun.
Vérifié : voir la PR.
