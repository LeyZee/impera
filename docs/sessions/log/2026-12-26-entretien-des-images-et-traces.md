# 2026-12-26 — Entretien des images, des dépendances et du journal d'audit — review
Fait : Node 22.24.0 et nginx 1.30.9 (image officielle, sans root) dans les images ; images de base écrites dans le `FROM`, suivies par Dependabot et vérifiées par `check-repo` ; conteneurs sans capacité ni gain de privilège ; `hono`, `@hono/node-server`, `express-rate-limit`, `encodeurl`, `minimatch` et `semver` montés, `postcss` libéré ; téléchargement de tous les médias d'un dépôt écrit dans le journal d'audit, et précédé du mot de passe et du code (avenant de l'ADR 0046) ; lien d'extension d'une créatrice archivée fermé comme son compte ; aucune redirection suivie avec une clé de fournisseur IA ni avec le jeton du bot Telegram.
Pas fait : `read_only` sur les conteneurs (dossiers temporaires à recenser) ; les mises à jour groupées de Dependabot (#1416), relues à part.
Décisions : Charles, 26/12, « Oui, redemander » avant une archive.
Découvertes : aucune ici ; le compte rendu est remis à Charles.
Candidats à suppression : aucun.
Vérifié : tests unitaires et d'intégration des modules touchés ; image nginx démarrée sans privilège, avec un corps mis en tampon ; la pile complète est construite par la CI.
