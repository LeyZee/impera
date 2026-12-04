# 2026-12-04 — migrate accepte le rôle de service par le pooler de Supabase (PR #1137) — review
Fait : `ensureServiceLogin` reconnaît le nom d'utilisateur `impera_service.<ref>` qu'impose le pooler partagé de Supabase, seulement en mode session (hôte `*.pooler.supabase.com`, port 5432) ; le mot de passe reste exigé et `alter role` vise toujours le rôle constant. Tests avec un hôte et une référence inventés. PR écrite hors des fils (ChatGPT), relue par Bilan et Sécurité ; la forme de la chaîne était déjà dans `docs/runbooks/deploy.md` § 1.1, étape 7.
Pas fait : la validation en production, au prochain déploiement autorisé.
Décisions : aucune.
Découvertes : sous Windows, un test HTTP existant (envoi volumineux) échoue en `ECONNRESET`, même seul ; la CI tourne sous Linux, sans effet. La PR citait l'identifiant OPS-25, déjà pris par la sauvegarde de la nuit.
Candidats à suppression : aucun.
Vérifié : CI verte sur 930f433f.
