# 2026-12-23 — Photos du quotidien : le dossier et la demande à la créatrice — partial
Fait : le cerveau relève un sujet du quotidien, habillé, que le fan demande à voir ou dont il parle (`everydaySubject`, version 1.34.0) ; le code écarte le nu, les contacts et ce que sa fiche refuse, et ne relève rien pour un fan en difficulté ou un message à risque. Module `everyday-media` : un sujet n'est demandé qu'une fois quel que soit le nombre de fans, elle répond oui ou non dans son app, son équipe lit les mêmes demandes avec les fans qui en ont parlé. Une notification par sujet, générique (ADR 0203, migration 0346, numéros provisoires).
Le dossier : une photo par dépôt, rangée sous son sujet, retirée une par une par elle. Les réglages du propriétaire, le choix du média par le code et son envoi avec le brouillon, contre FakeReveal.
Pas fait : les écrans (après la refonte en cours ; la notification à la créatrice s'allume avec eux), dont le média montré à la personne qui approuve ; l'ouverture de l'envoi, qui attend l'hôte et la clé d'import observés (ADR 0203 § 10). `REVEAL_UPLOAD_HOSTS` est vide : rien ne peut partir.
Décisions : ADR 0203, qui amende l'ADR 0018 sur le mot de Charles du 24/12.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests unitaires de `contracts`, `llm` et `api`, intégration sur Postgres (RLS, rôle de service, tour complet, notification), typecheck, lint, prettier, check-repo.
