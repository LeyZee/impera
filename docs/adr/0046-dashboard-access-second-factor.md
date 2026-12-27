# 0046. Accès au dashboard : deuxième facteur, connexions bornées, alertes de sécurité

<!-- bandeau-rangement-2026-11-27 -->
> **Changée en partie depuis.** Le texte ci-dessous est d’origine et reste valable, sauf pour les passages qu’une décision plus récente remplace. Ce qu’elle dit remplacer, avec ses propres mots :
>
> - [0160 · Durée des sessions selon le rôle : le propriétaire 48 heures sans activité, la créatrice 7 jours, les autres 12 heures](0160-session-length-by-role.md) : Amende : l'ADR 0046 § 6 (« 12 heures sans activité » et 7 jours au plus, pour tous). La limite de 7 jours reste celle de tous les rôles sauf la créatrice.
>
> Toutes les décisions du même sujet : [`docs/regles/acces-et-agents.md`](../regles/acces-et-agents.md).
<!-- /bandeau-rangement-2026-11-27 -->

Statut : accepted (Charles, 2026-11-02 17h08, « ok 0046 »)
Date : 2026-11-02
Amendée le 27/11/2026 par l'ADR 0176 (Telegram ne sert plus qu'aux canaux des créatrices), proposée.

## Contexte

`docs/conventions/security.md` §1 prévoyait un dashboard jamais exposé directement sur Internet (Cloudflare Access ou Tailscale). L'ADR 0027 l'a publié derrière le proxy de Coolify, sans rien devant : c'est la bonne forme pour une PWA que les chatteurs ouvrent depuis leur téléphone (ADR 0042, 0043), mais la seule barrière est désormais le mot de passe. Or un compte ouvre des conversations intimes (chatteurs), la persona et le mode de l'agent (propriétaire, créatrice), la paie et les factures (propriétaire).

L'audit de sécurité du 02/11/2026 (rapport gardé hors du dépôt public) relève quatre points liés, que Charles a demandé de traiter (« oui », 02/11 17h00) :

1. Un mot de passe deviné, réutilisé ou volé suffit à entrer, avec tous les droits du compte.
2. La limite de connexion par compte compte toutes les adresses ensemble : elle protège le mot de passe, mais peut aussi empêcher le titulaire de se connecter.
3. Une session utilisée régulièrement n'expire jamais (12 h glissantes, sans durée absolue).
4. Aucune alerte ne prévient d'une connexion inhabituelle ni d'un changement sensible (security.md §7 les promettait).

## Décision

1. **Deuxième facteur obligatoire pour tous les comptes.** Un code à 6 chiffres d'une application d'authentification (TOTP, RFC 6238), par le plugin `two-factor` de Better Auth, déjà dans le paquet installé : aucune dépendance nouvelle côté serveur. À la première connexion après la mise en service, chaque compte l'active avant d'ouvrir quoi que ce soit (le QR code, la clé à recopier, puis un code pour vérifier). Le QR code est dessiné par une petite bibliothèque sans dépendance, soumise à la quarantaine de 14 jours ; d'ici là, la clé se recopie à la main.
2. **Codes de secours.** Dix codes à usage unique, montrés une seule fois à l'activation, gardés chiffrés comme le secret du code, jamais en clair. Un membre qui perd son téléphone reçoit du propriétaire un lien de réinitialisation (EQ-10), qui remet aussi son deuxième facteur à zéro. Le propriétaire qui perd le sien et ses codes le remet à zéro depuis le serveur (une commande d’exploitation créée par SEC-02, auditée), jamais depuis le dashboard.
3. **Appareil de confiance, 30 jours.** Après un code juste, la personne peut cocher « Se souvenir de cet appareil » : le code n'est plus demandé à la connexion depuis cet appareil pendant 30 jours (cookie signé, `HttpOnly`). Les actions sensibles (clés IA, Telegram, sauvegardes, persona, fuseau, heures, test à l'aveugle, liens d'invitation, accès d'agent MCP) redemandent toujours le mot de passe **et** le code, appareil de confiance ou non.
4. **Mot de passe connu des fuites refusé** à sa création (plugin `haveibeenpwned` de Better Auth, k-anonymat : seuls 5 caractères d'une empreinte SHA-1 partent, jamais le mot de passe).
5. **Limites de connexion par compte et par adresse.** 10 essais par quart d'heure pour un même compte depuis une même adresse ; un plafond par compte toutes adresses confondues, beaucoup plus haut (100 par quart d'heure), contre une attaque distribuée ; une connexion depuis un appareil de confiance ne compte pas dans ce plafond. Les limites refusent toujours quand les compteurs sont hors d'atteinte (security.md §6).
6. **Durée absolue des sessions : 7 jours.** En plus des 12 heures sans activité, une session ouverte depuis plus de 7 jours est refusée à la requête suivante, relue à partir de sa date de création, quel que soit l'usage.
7. **Réglages › Sécurité.** Chaque personne voit ses sessions ouvertes (appareil, pays approximatif, dernière activité) et peut les fermer une à une ou toutes sauf celle-ci. Le propriétaire voit en plus, par membre, si le deuxième facteur est actif, et peut fermer toutes les sessions d'un membre.
8. **Alertes de sécurité** dans le groupe Telegram urgent (ADR 0020), sans nom de fan, sans contenu, sans adresse IP complète : connexion du propriétaire depuis un appareil nouveau ; 5 refus de connexion ou de code sur un même compte en 15 minutes ; deuxième facteur remis à zéro ; version de la persona activée ; mode Automatique allumé ; session Reveal remplacée. Chaque événement est d'abord une ligne d'`audit_log`.
9. **security.md §1 est amendé** : le dashboard est public et protégé par le deuxième facteur ; Cloudflare Access reste possible côté exploitation, en plus, sans code.

Livraison en trois lots, dans cet ordre : (a) deuxième facteur, codes de secours, appareil de confiance, mot de passe connu des fuites, avec la ou les migrations dont Bilan attribue les numéros ; (b) limites par compte et adresse, durée absolue ; (c) Réglages › Sécurité et alertes.

## Conséquences

- Une personne qui a un mot de passe ne suffit plus : il faut aussi son téléphone.
- Les chatteurs installent une application d'authentification (Google Authenticator, Microsoft Authenticator, 2FAS…) une fois, et tapent un code au plus une fois par mois et par appareil.
- Une session volée meurt au plus tard 7 jours après son ouverture ; chacun peut fermer les siennes à distance.
- Le titulaire d'un compte n'est plus bloqué par les essais d'un autre : seuls les essais de la même adresse comptent contre lui.
- Le reset du deuxième facteur du propriétaire passe par le serveur : perdre à la fois son téléphone et ses codes coûte une intervention technique, c'est voulu.
- Deux sorties vers l'extérieur de plus, toutes deux sans donnée personnelle : la vérification des fuites (5 caractères d'empreinte) et Telegram, déjà là.

## Alternatives rejetées

- **Cloudflare Access ou Tailscale devant le dashboard, seuls** : un compte de plus pour chaque chatteur, une PWA qui se reconnecte mal hors ligne et un appel de l'extension à exempter ; reste possible en plus, côté exploitation.
- **Deuxième facteur seulement pour le propriétaire** : les comptes de chatteurs lisent les conversations intimes des fans, l'actif le plus grave du modèle de menaces (A1).
- **Code par e-mail ou SMS** : un e-mail se pirate avec le même mot de passe, un SMS se détourne ; aucun envoi d'e-mail n'existe dans Nirvana.
- **Passkeys seules** (Face ID, empreinte) : la meilleure protection, mais l'appareil du chatteur n'en a pas toujours, et le plugin demande une dépendance de plus. Elles viendront en option dans un second temps (l'ADR 0042 prévoit Face ID pour la créatrice).
- **Garder le verrouillage par compte toutes adresses confondues** : il protège le mot de passe au prix de la disponibilité du compte ; le deuxième facteur rend ce prix inutile.

## Amendement du 27/11/2026 : les alertes de sécurité par notification (ADR 0176)

Le § 8 n'envoie plus rien dans le groupe Telegram urgent : chaque alerte de sécurité sonne en notification Impera chez chaque propriétaire, motif `agency_urgent` (passe les heures calmes et le plafond du jour), avec les mêmes mots et les mêmes limites (ni nom, ni contenu, ni adresse IP complète). La sortie vers Telegram des Conséquences disparaît.

## Avenant du 27/11/2026 : la première connexion survit à un rechargement

Constat de la recette du 27/11 : au téléphone, la page se recharge souvent pendant l'activation (on part ouvrir l'application d'authentification). Chaque rechargement fabriquait une nouvelle clé, celle déjà ajoutée dans l'application ne marchait plus ; un rechargement sur les codes de secours les faisait perdre et sautait l'accueil.

- **§ 1, la clé.** L'activation en attente est gardée par le serveur et rendue telle quelle jusqu'au premier code juste : même clé, mêmes codes de secours. Rien n'est gardé dans le navigateur, sauf une marque « activation commencée » sans valeur.
- **§ 1, le mot de passe.** Il n'est pas redemandé tant que la session vient de le prouver : une session ouverte depuis moins de 10 minutes sur un compte sans code actif l'a forcément été par le mot de passe (connexion ou lien), aucune clé d'accès n'existe avant le code. Passé ce délai, il est redemandé, et la clé reste la même.
- **§ 2, les codes de secours.** « Montrés une seule fois » devient : montrés à l'activation, et encore tant qu'ils n'ont pas été dits notés, sur la session qui vient de donner le mot de passe et le code, 10 minutes au plus. Ensuite ils ne sont plus jamais lus : on en refait dans Sécurité. Chaque réaffichage laisse une ligne d'audit (Charles, 27/11/2026 : « Oui, pendant 10 minutes »).
- **Deux marqueurs sur le compte** (`user.backup_codes_kept_at`, `user.welcomed_at`) : les codes dits notés, l'accueil vu. L'accueil de première connexion s'affiche tant qu'il n'a pas été vu, quel que soit l'appareil.

## Avenant du 26/12/2026 : l'archive d'un dépôt est une action sensible

Télécharger d'un coup tous les médias d'un dépôt (`GET /v1/creators/:creatorId/drops/:id/export` et `…/script-export`) redemande le mot de passe **et** le code s'ils n'ont pas été donnés depuis moins de 10 minutes sur la session (§ 3 ; Charles, 26/12/2026 : « Oui, redemander »). Le CRM le demande au clic, avant que le navigateur ne lance le téléchargement. Chaque archive laisse une ligne d'audit (`content_drop.archive_opened`). Ouvrir un média seul ne change pas.
