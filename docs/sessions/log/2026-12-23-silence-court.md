# 2026-12-23 — Silence court après un manque de respect — agent

**Fait**
- Domaine `agent/domain/short-silence.ts` : `shortSilenceUntil` décide si le silence commence (lecture `insult` du cerveau, réglages de la fiche, jamais avec un fan protégé, une détresse, un signe de minorité, une menace, un budget nul ou juste après un achat, écart minimum entre deux silences) ; `silenceEnd` dit s'il tient encore (excuse, achat, signe de sécurité ou soin ouvert, fin de durée).
- Réglages de fiche `behavior.short_silence_hours` et `behavior.short_silence_gap_hours` (contrats + onglet Comportement de la fiche) ; l'un des deux vide, éteint. Ils ne vont jamais dans le prompt.
- Composer : consigne « elle dit une fois ce qui l'a vexée », puis `shortSilenceUntil` sur le brouillon seulement si la voix a écrit ; consigne de retour « courte, sur la réserve, jamais d'argent » sur son premier mot après.
- `conversation.respond` : le début est journalisé (`reply_deferred`, raison `short_silence`, `since`) ; pendant le silence, ses messages attendent la fin sans appel à l'IA, et chacun est relu (excuse, achat, détresse). `conversation.follow_up` n'envoie aucune relance pendant le silence. Les mots d'alerte et l'âge restent lus par leurs propres tâches.
- Tests : unitaires du domaine, composer (début, refus, retour), onglet de la fiche, intégration Postgres (attente, fin à la durée, fin sur excuse ou détresse).

**Pas fait**
- Son retour quand il n'a rien écrit pendant le silence : rien ne part d'elle-même à la fin ; les relances reprennent ensuite selon leur calendrier.
- Le déclenchement par un marchandage : écarté par Charles (23/12).
- Le silence plus long propre à l'insulte franche (plusieurs répliques puis long silence) : non codé ; le cerveau ne sépare pas l'insulte de la moquerie.

**Décisions**
- Pas de nouveau type d'événement (donc pas de migration) : le silence est un `reply_deferred` de raison `short_silence`, avec `since`.
- Déclencheur = la lecture `insult` du cerveau seule ; `harassment` reste une menace qui passe à un humain.

**Découvertes**
- Le cerveau lit dans un seul risque `insult` l'insulte, le mépris et la moquerie : séparer la moquerie de l'insulte franche demanderait un champ de plus et une passe d'évals.
- Un brouillon « vexée » refusé en copilote laisse quand même le silence commencer (le début est journalisé à la création du brouillon).

**Candidats à suppression**
- Aucun.

**Vérifié**
- `npx tsc --noEmit` (api, web), vitest agent + conversations + fiche, intégration `short-silence`, `deferred-respond`, `conversations-composer`, `follow-ups` verts.
