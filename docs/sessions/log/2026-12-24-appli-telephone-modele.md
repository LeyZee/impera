# 2026-12-24 — L'appli de la modèle au téléphone — review
Fait : ses pages refaites sous 820 px (`apps/web/src/her-phone/`), d'après la maquette validée par Charles le 24/12 : barre Aujourd'hui, Semaine, « + », Gains, Moi ; « Pour toi » une carte à la fois ; la semaine en une seule vue ; ses gains avec une barre par jour ; Moi et Mes contenus ; pages et feuilles qui glissent ; premier lancement et guide d'installation, un geste par écran. Sur ordinateur, seul l'onglet Chiffres change de nom : Gains.
Pas fait : le bilan du matin et la page Notifications (fil des notifications) ; le ticket de cam (fil « Demander »), à brancher dans `her-phone/today/cards.ts` à sa fusion. Les questions de l'équipe (ADR 0210) et les commandes à faire y sont depuis le 25/12 ; le dépôt d'une commande (#1442) s'ouvre par-dessus sa page, depuis la carte et le « + ».
Décisions : ADR 0212 (numéro provisoire).
Découvertes : le serveur local d'essai répond 404 sur `/v1/creator-space/arrival` quand il est plus ancien que le web, sans effet à l'écran.
Candidats à suppression : aucun.
Vérifié : voir la PR.
