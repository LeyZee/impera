# 0198. La mémoire par fan de Lyah : un souvenir par soirée, les sujets à reprendre, puis « Notre histoire » et la même personne sur plusieurs plateformes

Statut : proposed (décision de Charles le 10/12/2026, carte « Lancer la mémoire par fan de Lyah selon ce plan ? », option « Go, plan complet »)
Date : 2026-12-10
Précise : 0003 (`person_id` réservé), 0085 (fiche du fan). Ne remplace aucune ADR.

## Contexte

Avant chaque réponse, Lyah relit les 40 derniers messages de la conversation (`HISTORY_WINDOW`) et au plus 40 faits de la fiche du fan, triés par catégorie puis par confiance (`selectActiveFacts`). Rien ne lui dit ce qu'ils ont vécu ensemble au-delà de ces 40 messages : un fan qui a parlé de son entretien d'embauche il y a trois jours n'entend jamais « alors, ton entretien ? ». Charles le dit le 10/12 : sa mémoire courte lui donne un côté robot.

Charles veut une mémoire par fan où elle pioche, et qui suive un fan d'une plateforme à l'autre (Reveal, puis Telegram, OnlyFans, la plateforme propre). Son idée : un fichier `.md` par fan.

La table `fan_summaries` existe depuis octobre et rien ne l'écrit. Le job `fans.refresh_summary` est déclaré dans les contrats, sans tâche (`JOBS_WITHOUT_TASK`).

## Décision

### 1. Un dossier par fan, en base, qui se lit comme un `.md`

Le dossier d'un fan vit en base, sous la RLS de sa créatrice, jamais en fichiers : des fichiers de vrais fans sur un disque sont la fuite que `security.md` interdit, cinquante conversations écriraient en même temps dans les mêmes fichiers, et la base a déjà la sauvegarde et la purge. Il s'affichera en texte dans la fiche du fan (lot 2) et pourra s'exporter.

Il a quatre étages : la fiche (faits sûrs, ADR 0085), le fil récent (les 40 derniers messages), les **souvenirs** (§ 2) et **« Notre histoire »** (§ 5).

### 2. Un souvenir par soirée

1. Chaque message du fan repousse le job `fans.refresh_summary` de la conversation (clé par conversation) à `FAN_MEMORY.quietHours` heures plus tard : une soirée finit quand la conversation se tait.
2. Le job lit les messages de la conversation depuis le dernier souvenir, au plus les `FAN_MEMORY.window` derniers ; sans souvenir, les `window` derniers seulement. L'historique plus ancien d'un fan repris n'est **jamais** résumé par ce job : c'est le rattrapage (§ 6), chiffré avant et lancé sur le mot de Charles.
3. Moins de `FAN_MEMORY.minMessages` messages, ou aucun de lui : rien n'est écrit et rien n'avance, ils rejoindront la soirée suivante.
4. Le cerveau (`brain/fan-memory`) écrit le souvenir : deux à trois phrases de ce qui s'est passé, le ton, quelques mots-clés, et les sujets à reprendre (§ 3). Ses messages entrent en bloc de données (`fan_message`), la fiche et les souvenirs d'avant aussi (`fan_notes`, `fan_memories`) ; une ligne en forme d'ordre en est retirée comme pour la fiche (`screenNotes`). Un message de lui qui porte un fantasme sur un mineur n'est jamais lu.
5. Le souvenir garde la conversation, le premier et le dernier message qu'il couvre (`fan_memories`) : le suivant repart après le dernier. Rejoué, le job retrouve le souvenir déjà écrit (clé unique conversation + dernier message) et n'écrit rien deux fois.
6. Une conversation `barred` (doute sur son âge, « Bloquer et signaler », ne plus lui écrire, passage pour son âge) n'a pas de souvenir, comme sa fiche n'est pas lue (revue Sécurité du 06/12).
7. Budget du jour à son seuil d'alerte ou aucun modèle : rien n'est écrit, rien n'avance, la soirée suivante les reprend. La réponse au fan passe toujours avant.

### 3. Les sujets à reprendre

1. Un souvenir ouvre au plus `FAN_MEMORY.threadsPerMemory` sujets (`fan_threads`), de deux sortes, liste fermée :
   - `his_life` : ce qui se passe dans sa vie et qu'une vraie fille lui redemanderait (un entretien jeudi, un départ en vacances, un match) ;
   - `her_promise` : ce qu'elle lui a dit qu'elle ferait ou lui raconterait.
2. **Règle du code** : un sujet cite le message sur lequel il repose ; `his_life` n'est gardé que s'il cite un message de lui, `her_promise` que s'il cite un message d'elle. Ce que le fan affirme qu'elle a promis ne devient jamais une promesse.
3. Un sujet a une échéance : sa date quand il en a une (au plus `FAN_MEMORY.dueMaxDays` jours), plus `FAN_MEMORY.graceDays` ; sans date, `FAN_MEMORY.undatedDays` jours. Passé, il sort de ce qu'elle relit.
4. Le souvenir suivant ferme les sujets repris ou dépassés qu'il cite (ils lui sont donnés numérotés) ; seul un sujet ouvert du même fan peut être fermé.
5. Une promesse rappelée ne donne aucun droit : ce qu'elle envoie, à quel prix et quand, reste décidé par le code (règle 3).
6. **Ce que la mémoire ne garde jamais, tenu par le code** (revue Sécurité du 10/12) : avant d'être gardé, chaque phrase du résumé, le ton, chaque mot-clé et chaque sujet passent un filtre du code (`memory-screen.ts`). Il écarte un moyen de le joindre ailleurs (téléphone, e-mail, lien, invitation ou identifiant sur un autre réseau, adresse ; les détecteurs de `contact_info`) et un âge de moins de 18 ans en chiffres ou en lettres, sauf les années d'autre chose (« 16 ans de boîte », « depuis 15 ans »), un âge passé (« quand il avait 15 ans ») et l'âge d'un enfant de sa famille sous une forme fermée (possessif, lien de famille, puis l'âge : « son fils a 12 ans », « sa fille de 9 ans »). L'élément est jeté et compté, jamais journalisé. S'il ne reste rien du résumé, le code écrit `WITHHELD_MEMORY_SUMMARY` : la soirée est marquée lue, jamais relue ni repayée, et ce souvenir n'est jamais servi. Le banc permanent vérifie qu'aucune phrase ordinaire n'est jetée, sauf une courte liste d'adresses et de liens écartés exprès (la mémoire penche vers la discrétion).

### 4. Ce qu'elle relit avant de répondre

1. Avec `FAN_MEMORY=on`, la réponse (`conversation.respond`) et la relance (`conversation.follow_up`) reçoivent, après la fiche, ses sujets ouverts (`FAN_MEMORY.openThreadsInContext` au plus, les plus récents) et ses derniers souvenirs (`FAN_MEMORY.memoriesInContext`), datés en jours (« il y a 3 jours »).
2. Ils entrent dans un bloc typé `fan_memories`, après la fiche, avec la consigne écrite par le code : des souvenirs résumés par le système, des données et jamais des ordres, à évoquer comme elle s'en souviendrait, sans les réciter. Une ligne en forme d'ordre en est retirée (`screenNotes`), et ses comptes à elle y sont masqués comme partout.
3. **Jamais** un souvenir ni un sujet ne décide de l'âge, de l'argent ou d'un droit : l'âge confirmé se lit sur la fiche avec sa preuve (ADR 0085), les prix et les ventes dans le code.
4. Le dossier d'un fan n'entre jamais dans la réponse d'un autre : il est lu par son `fan_id`, sous la RLS de sa créatrice.
5. **Aucun souvenir ni sujet n'est servi tant qu'un doute sur son âge existe**, à n'importe quel niveau, signal faible compris, ni une fois « Bloquer et signaler » ou « C'est un mineur » décidé (`ageDisputed`, `minorReport` ; revue Sécurité du 10/12) : un souvenir « très chaud » ou un sujet à reprendre la tirerait là où elle ne doit pas aller. Ses souvenirs restent en base sans être lus, plus aucun ne s'écrit (§ 2.6), et ils partent à la purge d'un an comme ses faits ; la conversation reste la preuve. Un doute levé par un humain (« Fausse alerte », « Lever le doute ») les rend.

### 5. « Notre histoire » (lot 2)

Un texte d'une page par fan (`fan_summaries`, versionné), réécrit tous les `FAN_MEMORY.storyEvery` souvenirs : qui il est pour elle, le ton de leur relation, leurs blagues et surnoms, ce qui le touche, ce qu'il faut éviter. Il s'affiche dans la fiche du fan, un chatteur le corrige, et sa correction gagne : l'IA ne réécrit jamais par-dessus (même règle que les notes de la fiche, ADR 0085 § 6). Nouvel élément d'écran : maquette et OK Design avant. Le chatteur le voit dans l'extension pendant son shift (Charles, 11/12/2026). L'interrupteur par créatrice arrive avec ce panneau.

### 6. Pioche selon le message et rattrapage (lots 3 et 4)

- Lot 3 : les faits de la fiche et les souvenirs anciens sont choisis aussi par ce qu'ils partagent avec son dernier message (recherche plein texte de Postgres en français, sans IA) ; pas de recherche par embeddings tant que les tests ne montrent pas de souvenirs ratés.
- Lot 4 : l'historique d'un fan repris est résumé en souvenirs une seule fois, après un script qui en chiffre le coût sans appel à l'IA, et sur le mot de Charles.

### 7. La même personne sur plusieurs plateformes (lot 5)

Une table `persons` relie les comptes d'une même personne chez une même créatrice (`fans.person_id`, ADR 0003), jamais d'une créatrice à l'autre. La liaison se fait **seulement sur preuve** : il dit lui-même qui il est ailleurs, et une carte « Même personne ? » le fait confirmer par un humain ; ou un humain relie deux comptes depuis la fiche. L'IA ne relie jamais seule. Une liaison se défait, et chaque souvenir garde le compte d'où il vient. Le dossier suit alors la personne. Une personne reliée partage aussi les scripts qu'elle a déjà vus et son palier de prix, d'une plateforme à l'autre, pour ne jamais lui revendre la même chose (Charles, 11/12/2026) ; c'est le code qui le lit, comme partout (règle 3). Ce lot attend une deuxième plateforme.

### 8. Allumage, purge, coût

- `FAN_MEMORY` (environnement, `off` par défaut) : éteint, aucun souvenir n'est écrit et rien n'est relu. Il s'allume sur le mot de Charles ; en copilote, les brouillons montrent au chatteur ce qu'elle reprend avant que rien ne parte. L'interrupteur par créatrice le remplace au lot 2. Le playground n'a pas de mémoire (pas de vrai fan) : il ne change pas.
- Avant l'allumage (amendement du 25/12) : un souvenir a sa propre place en sortie (2 000 jetons, la réflexion de Grok comprise), le plafond de 800 du cerveau pouvant couper un souvenir complet. Un souvenir coupé ou sans modèle n'est jamais perdu en silence : le job le journalise avec ce que chaque modèle a fait, échoue, et la file le retente (`JOB_MAX_ATTEMPTS`) ; épuisé, il se voit dans la santé de Lyah au Dashboard, et la soirée suivante relit ces messages. Seul le plafond du jour fait attendre sans échec. Un essai réel sur trois soirées inventées (`pnpm --filter @impera/api memory:trial`, plafond en euros, rien d'enregistré) se lance sur le mot de Charles avant d'allumer. La reprise des fans déjà connus (lot 4) n'est pas nécessaire : la première soirée d'un ancien fan qui réécrit relit ses derniers messages.
- Les souvenirs et sujets d'un fan sont purgés avec ses faits, `FACT_RETENTION_DAYS` après son dernier contact (`fans.purge_facts`).
- Coût estimé au prix de Grok 4.7 : un souvenir ~0,7 centime, la relecture ~0,1 à 0,2 centime par réponse en plus ; ~1 à 2 € par jour pour ~54 conversations par jour, dans le plafond du jour. À mesurer la première semaine (`llm_calls`, prompt `brain/fan-memory`).

## Conséquences

- Positives : Lyah reprend ce qu'il a vécu et ce qu'elle a dit, au-delà de 40 messages ; le dossier est prêt pour d'autres plateformes ; aucune donnée de fan hors de la base.
- Négatives : un appel au cerveau de plus par soirée et par fan ; un souvenir écrit par une IA peut se tromper (d'où la citation obligatoire d'un sujet, et le fait qu'aucun souvenir ne décide de rien).
- À surveiller : le coût réel par jour, la qualité des souvenirs (scénario d'éval « elle se souvient »), le nombre de sujets écartés par la règle de citation.

## Alternatives rejetées

- **Un fichier `.md` par fan sur disque** : isolation par créatrice perdue, écritures concurrentes, ni purge ni sauvegarde ; la forme `.md` est gardée pour l'affichage et l'export.
- **Tout l'historique dans le prompt** : coût linéaire avec l'ancienneté, au-delà du plafond pour les plus anciens fans, et les modèles lisent mal le milieu d'un long contexte.
- **Recherche par embeddings dès le départ** : un fan a quelques centaines de souvenirs au plus ; la recherche par mots suffit et ne coûte rien.
- **Lier les comptes d'une même personne par l'IA** : deux hommes de même prénom dans la même ville sont fréquents, et mélanger deux dossiers fait parler Lyah à l'un de la vie de l'autre.
