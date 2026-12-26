# 2026-12-24 — Le tournage annoncé avant une étape payante — agent
Fait : (relectures Sécurité et Vidéo prises : borne technique, seule la famille « tournée pour toi » passe, tournage en cours sans seconde annonce, heure de fin gardée après une reprise, moment fort gardé pour l'achat) la durée des vidéos du coffre remonte jusqu'au catalogue de l'agent (somme par étape, seulement quand toutes sont connues) ; avec `SHOOT_NARRATION=on`, avant une étape payante dont la vidéo a une durée connue, la voix reçoit une ligne « Tournage » (elle s'y met maintenant et raconte ce qu'elle filme), `waiting_bubble` et `stock_media_made_his` ne sont pas lues sur ce tour, et le job d'envoi envoie ses bulles puis se replanifie pour n'envoyer l'étape qu'une fois la durée passée.
Pas fait : le bac à sable ne joue pas le tournage (il compose sans l'interrupteur) ; aucun écran.
Décisions : avenant du 24/12/2026 à l'ADR 0098 ; terme « Tournage annoncé » au glossaire.
Découvertes : la fin du premier tournage, après un message du fan, se compte depuis le moment où l'étape a été décidée, pas depuis la dernière bulle partie (quelques secondes de frappe d'écart) ; `lastSentAtForDraft` n'a pas de test d'intégration propre.
Candidats à suppression : aucun.
Vérifié : tests unitaires ciblés (domaine, voix, catalogue, compositeur, envoi) ; `pnpm check` et `pnpm test` par le hook avant envoi.
