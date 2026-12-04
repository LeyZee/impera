# 2026-12-04 — Visage de Lyah (mascotte animée) — done
Fait : la tête de Lyah validée par Charles (Galet, chignon danseuse, marbre rosé, couronne de laurier ouverte devant) en SVG + CSS dans `apps/web/src/agent/mascot/` ; six humeurs animées (regard, tête qui penche, clignements, sourire, z, pastille), immobiles sous « réduire les animations » ; `moodOf` pur et testé ; dans la pastille de la barre à la place du point, derrière l'interrupteur « Visage de Lyah » de Moi › Préférences, éteint par défaut (choix de ce navigateur, comme Nuit et Jour).
Pas fait : l'extension Chrome (même composant à brancher plus tard).
Décisions : l'humeur ne dit que ce que le serveur sait : un relevé de Reveal la fait réfléchir 4 s, une nouvelle vente du jour la fait sourire 9 s, un rouge ou un ambre l'appelle, un Arrêt ou ses heures finies l'endorment.
Découvertes : « écrit » attend un signal du serveur (Lyah en train de rédiger une réponse) ; tant qu'il n'existe pas, la barre ne l'affiche jamais.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓, tests du module et de la pastille ✓.
