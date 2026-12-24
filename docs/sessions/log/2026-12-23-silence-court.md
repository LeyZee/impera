# 2026-12-23 — Silence court après un manque de respect — agent

**Fait**
- Domaine `agent/domain/short-silence.ts` : `shortSilenceUntil` décide si le silence commence (lecture `insult` du cerveau, réglages de la fiche, jamais avec un fan protégé, une détresse, un signe de minorité, une menace, un budget nul ou juste après un achat, écart minimum entre deux silences) ; `silenceEnd` dit s'il tient encore (excuse, achat, signe de sécurité ou soin ouvert, fin de durée).
- Réglages de fiche `behavior.short_silence_hours` et `behavior.short_silence_gap_hours` (contrats + onglet Comportement de la fiche) ; l'un des deux vide, éteint. Ils ne vont jamais dans le prompt.
- Composer : consigne « elle dit une fois ce qui l'a vexée », puis `shortSilenceUntil` sur le brouillon seulement si la voix a écrit ; consigne de retour « courte, sur la réserve, jamais d'argent » sur son premier mot après.
- `conversation.respond` : le début est journalisé (`reply_deferred`, raison `short_silence`, `since`) ; pendant le silence, chacun de ses messages est relu par le code (excuse, achat, mots de détresse) puis par le cerveau seul, sans la voix (relecture Sécurité) : détresse, idées noires, signe de minorité, abus réel, demande dangereuse ou menace y mettent fin et le tour normal reprend ; sinon le message attend la fin. Cerveau indisponible : la lecture par mots seule décide, le silence tient. `conversation.follow_up` n'envoie aucune relance pendant le silence. Les mots d'alerte et l'âge restent lus par leurs propres tâches.
- Lectures « Sans réponse » (Dashboard), « fans qui attendent » (Lyah aujourd'hui) et « À qui parler » : un fan dont le silence tient encore après son dernier message n'y figure pas, il revient dès la fin (relecture Design).
- Excuses reconnues en plus : « dsl », « désolée », « mes excuses », « excuse(s) moi », « j'ai merdé », « j'aurais pas dû dire ça » ; « je m'excuse pas » n'en est plus une.
- Tests : unitaires du domaine, composer (début, refus, retour), onglet de la fiche, intégration Postgres (attente lue par le cerveau, fin à la durée, fin sur excuse, sur mots de détresse ou sur une détresse que seul le cerveau lit ; Dashboard, Lyah aujourd'hui et À qui parler).

**Pas fait**
- Son retour quand il n'a rien écrit pendant le silence : rien ne part d'elle-même à la fin ; les relances reprennent ensuite selon leur calendrier.
- Le déclenchement par un marchandage : écarté par Charles (23/12).
- Le silence plus long propre à l'insulte franche (plusieurs répliques puis long silence) : non codé ; le cerveau ne sépare pas l'insulte de la moquerie.

**Décisions**
- Pas de nouveau type d'événement (donc pas de migration) : le silence est un `reply_deferred` de raison `short_silence`, avec `since`.
- Déclencheur = la lecture `insult` du cerveau seule ; `harassment` reste une menace qui passe à un humain.

**Découvertes**
- Le cerveau lit dans un seul risque `insult` l'insulte, le mépris et la moquerie : séparer la moquerie de l'insulte franche demanderait un champ de plus et une passe d'évals.
- L'attente d'un time waster (`deferForTimeWaster`) fait sans doute le même faux « Sans réponse » que le silence corrigé ici (relevé par Design) ; non traité dans cette PR.
- Pendant le silence, chaque message du fan coûte un appel au cerveau (pas de voix).
- « pardon ? t'es sérieuse » est lu comme une excuse : le silence s'arrête à tort, sans risque.
- Un brouillon « vexée » refusé en copilote laisse quand même le silence commencer (le début est journalisé à la création du brouillon).

**Candidats à suppression**
- Aucun.

**Vérifié**
- `npx tsc --noEmit` (api, web), vitest agent + conversations + fiche, supervision, intégration `short-silence`, `deferred-respond`, `conversations-composer`, `follow-ups`, `dashboard`, `dashboard-lyah`, `to-talk` verts.
