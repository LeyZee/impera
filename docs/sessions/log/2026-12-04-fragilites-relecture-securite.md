# 2026-12-04 — Grande recette, volet fragilités : suites de la relecture Sécurité — review
Fait : le travail gardé après une session expirée (rapport de fin de shift en cours, coches hors ligne) attend son compte trois jours au plus ; passé ce délai, l'appareil l'oublie à la prochaine fin de session ou connexion, même pour le même compte (`impera.device-kept-at`) ; une reconnexion du même compte dans le délai le rend et remet le délai à zéro à la fin de session suivante. Un test du job d'envoi montre qu'une tentative morte juste après que la plateforme a pris la bulle est rejouée sous la même clé d'idempotence, sans second envoi (la plateforme répond la première bulle, spec § 5).
Pas fait : une dernière tentative morte après l'acceptation par la plateforme clôt l'envoi en échec alors que la bulle est partie (la lecture la retrouve ensuite) ; reste dans les constats L09.
Décisions : délai de trois jours, borne de sécurité de l'appareil, pas un réglage de la méthode.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : unitaires web (pwa/device), api (send-last-attempt), eslint.
