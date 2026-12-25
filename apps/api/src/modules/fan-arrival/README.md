# Module `fan-arrival` : l'arrivée d'un fan (Charles, 24/12/2026)

Ce qu'un nouvel abonné reçoit, dans l'ordre, et combien écrivent. L'agence colle chaque texte à la main dans la plateforme et le dit ici : ce module n'envoie rien.

- **Le taux** : les abonnés arrivés sur des jours complets (chacun a eu ses 48 h), et la part qui a écrit de ses propres mots. Une phrase toute faite touchée est comptée à part, avec ceux à qui quelqu'un a répondu. La base est le compte de la plateforme quand elle a tous les jours, sinon les fans vus.
- **L'arrivée** : le premier message connu de sa conversation. Un fan suivi avant Impera, ou qui avait déjà acheté, n'arrive pas.
- **Vu dans Reveal** : la relève lit, avec la bio, les phrases au choix et le premier message de bienvenue (`platform_accounts.arrival_seen`), les seuls que la plateforme donne. L'écran les croit plutôt que ce que l'agence dit avoir collé.
- **L'essai** : le dernier collage qui change quelque chose l'ouvre ; deux semaines avant, deux semaines après, le jour du collage ne compte pour aucun côté. Le verdict dit seulement si l'écart dépasse le hasard, jamais pourquoi.
- **Peut dépendre de** : `scheduling` (les jours dans son fuseau, par `pure.ts`).
- **Elle relit** : dans son espace, la dernière version de chacun de ses messages de bienvenue, sans aucun chiffre ; « J'ai relu » vaut pour la version lue, un texte changé redemande.
- **Tables** : `arrival_texts`, une ligne par version, et `arrival_reads`, les versions qu'elle a relues ; jamais modifiées ni effacées, FORCE RLS.
- **Routes** : `GET /v1/creators/:creatorId/arrival`, `POST /v1/creators/:creatorId/arrival/texts` (propriétaire, manager actif qui l'a dans sa liste) ; `GET /v1/creator-space/arrival`, `POST /v1/creator-space/arrival/read` (elle).
- **Lu par** : la relève (`connectors`, branché par la racine de composition), qui reconnaît ainsi les deuxième et troisième messages de bienvenue.
