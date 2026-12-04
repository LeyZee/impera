# EQ-29 L'échantillon de la semaine dans « Mon bilan »
Statut : in_review (« ok maquette échantillon », Charles, 04/12/2026)
Phase : équipe (ADR 0170 § 33, méthode § 10.18)
Dépend de : EQ-28 (Mon bilan) ; le tirage et la lecture des conversations par le module `agent` (fil Agent)
Branche : claude/project-thread-cohhca-weekly-sample

## Objectif
Chaque semaine, le chatteur lit dans « Mon bilan » des conversations tirées au hasard, au nombre réglé par le propriétaire : ce qui est bien fait, ce qui est à revoir avec l'extrait et une autre façon de faire, la culpabilisation à part. Rien n'y compte comme une faute. Le propriétaire valide d'abord, ou retire un point avec une raison que le chatteur ne voit pas.

## À faire
- [x] Amendement de l'ADR 0170 (§ 33) et glossaire.
- [x] Contrat `weekly-sample` : réglage du tirage (bornes techniques seules), sortie de l'agent, vues, routes, codes d'erreur.
- [x] Réglage du tirage saisi par le propriétaire (`GET`, `PUT /v1/team/samples/settings`, réserve de Sécurité du 04/12, règle 8 bis) : absent, rien n'est tiré.
- [x] Migration 0312 (numéro provisoire, à donner par Bilan) : échantillons, conversations, points, retraits, raisons, réglage ; FORCE RLS, ajout seul, `REVOKE ALL`, `GRANT` explicites.
- [x] Service, store et routes `/v1/team/samples` : file à valider, « mes échantillons », retirer et remettre un point, valider ; expiration à l'arrivée du suivant.
- [x] Écrans : la file dans Rapports (propriétaire), la carte dans Aujourd'hui (chatteur), selon la maquette v2.
- [x] Tests : RLS, store, service, écran.
- [x] Plafond du rôle de service relevé de 2 pour `modules/team` : le job de la semaine écrit l'échantillon, ses conversations et les points de l'agent, que le rôle de l'application lit sans jamais les écrire, et lit le réglage du tirage de l'agence. À lire par Sécurité.
- [ ] Le champ du réglage dans Réglages (maquette et OK Design avant), avec le branchement du lecteur.
- [ ] Brancher le lecteur du module `agent` (`weeklySampleReader` : tirage et lecture) et le job `team.weekly_sample` (`jobs.prepareWeeklySample`), avec sa planification.
- [ ] Captures du vrai code, OK Design et Sécurité.

## Ensuite
Les écarts de vente tranchés par un manager, au seuil saisi par le propriétaire dans Réglages (PR séparée).
