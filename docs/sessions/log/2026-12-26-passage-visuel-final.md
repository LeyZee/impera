# 2026-12-26 — Dernier passage visuel avant la mise en ligne — review
Fait : tous les écrans des cinq comptes de la démo inventée ouverts sur `main` c6769ca6 (178 pages, 712 visites, PC et téléphone, Nuit et Jour, sous la CSP du site), aucune page cassée. Vus de près : l'ouverture en réseau lent, la déconnexion (copies du service worker, stockage et cookies vidés), « Combien coûte une créatrice », le bilan d'une sortie chez le propriétaire, un manager et la créatrice, le néon. Trois défauts corrigés : après une connexion, le service worker redemandait les scripts mais pas la page, donc l'app ne se rouvrait pas sans réseau ; le logo manquait sur « Pas de réseau » ; sur « Mon bilan » au téléphone, la première carte s'étirait jusqu'en bas de l'écran quand il y avait peu à dire.
Pas fait : vrai iPhone, vrai Reveal, IA réelle ; le lot Lyah, à rejouer après ses évaluations.
Décisions : aucune.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests du service worker, types, lint ; les trois corrections revues sur la démo.
