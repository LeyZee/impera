# 2026-12-24 — Le tournage annoncé avant une étape payante — agent
Fait : la durée des vidéos du coffre remonte jusqu'au catalogue de l'agent (somme par étape, seulement quand toutes sont connues) ; avec `SHOOT_NARRATION=on`, avant une étape payante dont la vidéo a une durée connue, la voix reçoit une ligne « Tournage » (elle s'y met maintenant et raconte ce qu'elle filme), `waiting_bubble` et `stock_media_made_his` ne sont pas lues sur ce tour, et le job d'envoi envoie ses bulles puis se replanifie pour n'envoyer l'étape qu'une fois la durée passée.
Pas fait : le bac à sable ne joue pas le tournage (il compose sans l'interrupteur) ; aucun écran.
Décisions : avenant du 24/12/2026 à l'ADR 0098 ; terme « Tournage annoncé » au glossaire.
Découvertes : un message du fan pendant le tournage fait expirer le brouillon, et le tour suivant peut annoncer un nouveau tournage de la même étape ; à regarder sur les vraies conversations une fois allumé.
Candidats à suppression : aucun.
Vérifié : tests unitaires ciblés (domaine, voix, catalogue, compositeur, envoi) ; `pnpm check` et `pnpm test` par le hook avant envoi.
