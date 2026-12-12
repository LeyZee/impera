# 0181. Publications : un écran pour tous les réseaux, une source par réseau

Statut : accepted (Charles, 10/12/2026 : « Accepter les décisions écrites déjà codées mais restées proposées. Oui, en bloc » ; maquette Publications validée par Charles le 03/12/2026)
Date : 2026-12-04
Précise : l'ADR 0057 (publication sur les réseaux), l'ADR 0162 (la semaine du canal Telegram), l'ADR 0177 (X).

## Contexte

Ce qui part en public sous le nom d'une créatrice se relit aujourd'hui réseau par réseau, dans sa fiche : le canal Telegram dans Compte › Telegram, les stories Reveal ailleurs, Instagram et X pas encore. Charles a validé le 03/12 un écran unique, « Publications », qui montre tout au même endroit : ce qui attend une relecture, et la semaine par réseau. Seul le canal Telegram publie vraiment aujourd'hui ; le feed et les stories de Reveal (CR-08), Instagram (PUB-02) et X (ADR 0177) arriveront chacun à son tour.

## Décision

### 1. Un module `publications`, feuille, qui ne connaît aucun réseau

- Le module lit, pour chaque créatrice non archivée, les semaines que lui donnent ses **sources** (`PublicationsSource`, une par réseau) et en tire deux vues : « À faire » (`GET /v1/publications`) et « Semaine » (`GET /v1/publications/week?week=`). Propriétaire seul.
- Il n'importe aucun module : chaque source est branchée par le composition root (`wiring/publications.ts`), qui traduit les données du réseau dans la forme commune (`Publication`, `packages/contracts/src/publications.ts`).
- Il ne possède aucune table et n'écrit rien. Le geste « Valider » passe par la porte du réseau (aujourd'hui le geste `validate` de la semaine du canal, ADR 0162 § 3), jamais par ce module.

### 2. La forme commune

- Réseau (`reveal`, `instagram`, `x`, `telegram`), type de contenu, heure, jour de la créatrice, état (`to_review`, `reviewed`, `sent`, `removed`, `skipped`, `failed`), début du texte, vignette, repris (↺), qui l'a relu, raison d'un échec.
- La source garde son identité (`source`, union discriminée) pour que le geste reparte vers le bon réseau.

### 3. Ce que l'écran décide, et où

- Le verdict d'« À faire » est décidé par le serveur (règle pure, `domain/view.ts`) : une publication non relue qui part bientôt, puis un échec du jour, puis ce qui reste à relire d'ici demain soir, puis un jour sans départ, sinon tout est prêt. Les fenêtres (« bientôt », « d'ici demain soir ») sont des constantes d'affichage du contrat, pas une règle de vente.
- Un réseau sans source garde sa ligne, grisée « pas encore relié » : l'écran ne fait jamais croire qu'il publie.

### 4. Ce qui ne change pas

- Rien ne s'allume sur un réseau sans le mot de Charles ; il saisit lui-même clés et comptes.
- Instagram passe par l'API officielle de Meta seule ; stickers et stories avec lien se postent à la main. X n'envoie jamais un commentaire tout seul (ADR 0177). Le payant ne sort jamais de Reveal, rien d'explicite en public.

## Conséquences

- Brancher un réseau = écrire sa source dans `wiring/` et la passer à `wirePublications` ; l'écran n'a rien à changer.
- Les lots suivants (« Mon tableau » de la créatrice, la carte « Ses réseaux », X et Instagram) s'ajoutent sur ce module.
