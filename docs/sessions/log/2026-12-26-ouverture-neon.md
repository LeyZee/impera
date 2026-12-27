# 2026-12-26 — L'ouverture néon d'Impera — review
Fait : le point au centre est remplacé par le buste du logo dont le laurier s'allume, écrit dans `index.html` au build (`apps/web/src/opening/`), donc visible avant le code de l'appli. La feuille de style de l'appli passe juste après cet écran dans la page : dans l'en-tête, elle retenait le premier affichage. L'écran s'efface dès que l'appli est prête, puis quitte la page ; la session et la vérification des codes de secours gardent le même. Phrase à 6 s, « Réessayer » à 12 s.
Pas fait : l'essai sur un vrai iPhone installé et un vrai PC, à faire avant la mise en ligne.
Décisions : règle « L'ouverture » dans `docs/design/nuit-pro.md` (l'onde boucle pour cette attente seulement) et dans `brand/README.md` (l'écran est la tuile). Pas d'ADR.
Découvertes : tout le code de l'appli tient dans un seul fichier, c'est lui qui fait l'essentiel de l'attente à la première ouverture ; `nginx.conf.template` n'active pas la compression.
Candidats à suppression : aucun.
Vérifié : tests du web ✓, types, lint, knip, dérive du design ✓. Sur le vrai build, dans Chromium : première image à 0,6 s sur un iPhone simulé en 4G (le point arrivait à 2 s), 33 images distinctes pendant 1,4 s de calcul bloquant, « Réessayer » garde l'adresse, rien ne bouge avec moins d'animations, aucune erreur sous la CSP du site.
