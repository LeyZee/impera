# 2026-12-24 — Graphiques du Dashboard, la période sur celle d'avant — done

Fait : maquette « façon Reveal » validée par Charles, codée. Serveur : `trend` dans la réponse de l'agence (cinq mesures par jour, période comparée en entier, moyenne, projection, moyenne sur sept jours, objectif). Écran : grand graphique cumulé ou par jour, quatre cartes à petite courbe qui se dessinent en grand, anneau « D'où vient l'argent », créatrices sur quatorze jours, « Où vont ».
Pas fait : les courbes des autres mesures en vue Jour (le registre des statistiques n'a pas les heures).
Décisions : ADR 0092, avenant du 24/12/2026 ; `docs/design/nuit-pro.md`, « Le grand graphique d'une période ».
Découvertes : le 1er du mois était lu comme une journée, sans objectif ni mois ; corrigé avant l'envoi, avec son test. À 360 × 740, « Ouvrir les messages » passe sous la barre du bas : la recherche et le choix de la créatrice prennent la place en haut, hors de cette PR.
Candidats à suppression : aucun.
Vérifié : pnpm check, tests unitaires, captures du vrai écran avec des chiffres inventés (Nuit, Jour, PC, tablette, téléphone).
