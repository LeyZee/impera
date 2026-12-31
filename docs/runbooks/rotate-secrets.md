# Rotation des secrets

Secrets du système (liste de référence dans `.env.example`) : clés LLM par fournisseur (dev seulement : en production elles sont dans le dashboard), `CREDENTIALS_ENCRYPTION_KEYS`, `DATABASE_URL` (rôle app) et rôle admin, `SESSION_ENCRYPTION_KEYS` (AES-256-GCM des sessions plateforme, clés versionnées), secret Better Auth, clés VAPID, DSN Sentry, clés Langfuse, jeton d'appareil de l'extension, identifiants S3, jeton Cloudflare Access (hors `.env` : il vit dans Cloudflare, pas sur le serveur).

## Procédure générale

1. **Générer** le nouveau secret chez le fournisseur (ou `openssl rand -base64 32` pour les clés internes).
2. **Déployer** le nouveau secret dans Coolify (variables d'environnement) ; pour les clés internes, période de double validité si le code la supporte (voir ci-dessous).
3. **Redémarrer** api et worker (`/ready` vert).
4. **Révoquer** l'ancien secret chez le fournisseur.
5. **Vérifier** : un appel LLM de test, un envoi de test, une connexion dashboard.
6. **Tracer** : entrée LOG (Incidents ou Opérations), sans la valeur du secret.

## Cas particuliers

- **`SESSION_ENCRYPTION_KEYS`** : les sessions plateforme en base sont chiffrées avec l'ancienne clé. Le code supporte `SESSION_ENCRYPTION_KEYS="v2:<nouvelle>,v1:<ancienne>"` (déchiffre avec les deux, chiffre avec la première). Déployer, lancer `pnpm ops:reencrypt-sessions` (en production, dans le service `ops` : `deploy.md` § 5), puis retirer `v1`.
- **`CREDENTIALS_ENCRYPTION_KEYS`** (clés des services IA, ADR 0016, clés d'agence Reveal, celle qui lit et celle d'envoi, ADR 0213 § 24, et jetons des bots Telegram, ADR 0020) : même format. Mettre `v2:<nouvelle>,v1:<ancienne>`, déployer (api et worker), puis lancer `pnpm ops:reencrypt-credentials` (en production, dans le service `ops`) : chaque clé est rescellée avec `v2` (colonne `key_version`), une ligne `provider_key.reencrypted` entre dans `audit_log`. La commande dit combien de clés elle a rechiffrées ; si elle en signale une illisible, ne pas retirer `v1` (remettre l'ancienne clé, relancer). Quand elle a fini sans erreur, retirer `v1` et redéployer. « Vérifier maintenant » ne rechiffre rien. Une clé de chiffrement retirée trop tôt rend les services « à reconnecter » ; remettre l'ancienne clé les récupère, tant qu'aucune nouvelle clé de service n'a été collée par-dessus. La même commande rescelle les jetons des bots Telegram (`telegram_bots`, ligne `telegram_token.reencrypted`) et les compte avec les clés : un jeton illisible bloque aussi le retrait de `v1`. L'API et le worker les rescellent déjà à leur démarrage, et journalisent en erreur un jeton qu'aucune clé n'ouvre. Elle rescelle de même les clés de lecture des ventes (API CRM Reveal, ADR 0050, table `sales_feed_credentials`, ligne `sales_feed_key.reencrypted`) ; une clé illisible y bloque aussi le retrait de `v1`, et se lit dans Réglages comme une clé à reconnecter. Elle rescelle aussi le secret de leur webhook (`sales_feed_webhooks`, compté avec elles, nommé « reveal (webhook) » s'il est illisible) ; un secret illisible fait refuser chaque livraison (401) jusqu'à ce que le webhook soit inscrit de nouveau, la lecture par curseur continuant, et bloque lui aussi le retrait de `v1`. La même commande rescelle la clé du service de redirection (`link_service_credentials`, ligne `link_service_key.reencrypted`), ainsi que le secret de l'application Meta et les jetons Instagram (`instagram_apps`, `instagram_accounts`, ligne `instagram_secrets.reencrypted`).
- **Après chaque rotation de ces deux clés** : mettre à jour la copie gardée avec la clé privée des sauvegardes (ADR 0028 § 7), puis la vérifier avec `pnpm ops:check-keys` (`deploy.md` § 4.2).
- **Secret de Better Auth** (`AUTH_SECRET`) : il signe les cookies de session et d'appareil de confiance, et chiffre le secret du deuxième facteur et les codes de secours de chaque compte (ADR 0046). Le changer déconnecte tout le monde et rend illisibles tous les deuxièmes facteurs : chaque compte doit le réactiver. Ne le changer que sur compromission. Ensuite, pour chaque compte : `pnpm ops:reset-second-factor --email <e-mail>` (en production : `node dist/scripts/ops-reset-second-factor.js` dans le service `ops`, `deploy.md` § 5), qui remet son code à zéro, ferme ses sessions et ses appareils de confiance, et l'écrit dans `audit_log` (`auth.second_factor_reset`). À sa prochaine connexion, le compte réactive son code et note dix nouveaux codes de secours.
- **Clé d'un service IA** (Grok, Gemini, ElevenLabs) : la révoquer dans la console du fournisseur, en créer une, la coller dans Réglages › Modèles IA. L'ancienne reste en service jusqu'à ce que la nouvelle soit vérifiée.
- **Rôle Postgres** : créer un nouveau mot de passe via Neon, mettre à jour `DATABASE_URL`, redémarrer, puis seulement révoquer. Pas l'inverse.
- **Jeton d'appareil extension** : régénérer depuis le dashboard, le coller dans l'extension (popup → Paramètres). L'ancien est invalidé immédiatement.
- **Clé LLM fuitée** : révoquer **d'abord** (le coût d'un abus est immédiat), puis régénérer ; le coupe-circuit budget limite les dégâts entre-temps.
- **Secret commité par erreur** : `gitleaks` l'a normalement bloqué. S'il est passé : considérer le secret compromis, le révoquer, puis purger l'historique (`git filter-repo`) et forcer la mise à jour de tous les clones. Noter l'incident.

## Calendrier

Rotation planifiée tous les 6 mois pour les clés internes ; sur événement pour le reste. Rappel dans `docs/roadmap.md` (maintenance).
