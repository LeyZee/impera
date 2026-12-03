# 2026-12-03 — OPS-25, la sauvegarde de la nuit ne vide que nos schémas — review
Fait : l'export échouait chaque nuit à l'étape « dump » depuis la mise en ligne (le rôle propriétaire ne lit pas les schémas de l'hébergeur). `export.sh` nomme nos trois schémas ; `restore-check.sh` crée `btree_gist` et saute « CREATE SCHEMA public » ; la CI vérifie qu'un schéma étranger reste hors de l'export. Avenant de l'ADR 0152 (§ 10 : Scaleway pour le stockage, connecteur gardé) et note du runbook de déploiement § 4.
Reste : relancer une sauvegarde après le déploiement de ce correctif ; la restauration d'essai.
Découvertes : `restore.md` § B et § C disent encore OVHcloud et Hetzner par endroits ; l'avenant du runbook § 4 les couvre.
