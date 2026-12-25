# 0209. Lyah ne répond qu'aux fans qu'on lui confie, choisis par les listes de Reveal

Statut : accepted (Charles, 24/12/2026 : le principe à 13 h 45 UTC, « ok maquette » à 14 h 57 UTC)
Date : 2026-12-24
Précise : ADR 0019 (les modes de Lyah), 0021 (elle reste en personnage), 0148 (son interrupteur), 0124 (la liste des fans).

## Contexte

Allumer Lyah, c'était l'allumer pour tous les fans d'une créatrice à la fois. L'agence veut commencer petit, choisir pour qui, et garder certains fans à ses chatteurs. La créatrice range déjà ses fans dans des listes sur Reveal, à la main ou par conditions : les refaire dans Impera créerait un second rangement à tenir à jour.

## Décision

### 1. Les groupes sont les listes de Reveal

- Impera lit les listes et leurs membres avec la session de la créatrice, et n'écrit jamais dedans. Il n'invente aucune liste. Un seul groupe s'ajoute : « Dans aucune liste », où tombent d'abord les nouveaux abonnés.
- La lecture suit le relevé habituel, espacée, et « Relire » la demande tout de suite. Une lecture ratée ou vide garde la dernière : une panne ne déplace jamais les fans.
- Des listes où aucun fan connu ne figure ne sont pas crues : leurs membres portent sans doute un autre identifiant, et tous les fans passeraient pour « Dans aucune liste ». La lecture d'avant reste si elle en reconnaît un ; sinon les listes comptent comme jamais lues, et l'écran le dit.
- « Dans aucune liste » ne confie personne tant que les listes n'ont pas été lues.
- Une liste cochée qui disparaît de Reveal rend ses fans aux chatteurs, et l'écran le dit jusqu'au prochain choix.

### 2. Personne tant que rien n'est coché

- Sans choix enregistré, Lyah ne répond à personne. C'est vrai aussi le jour où cette version arrive : c'est voulu.
- Un fan est confié si l'une de ses listes est cochée, même si une autre ne l'est pas. « Tout le monde » les prend tous, futurs abonnés compris.
- « Jamais avec eux » gagne toujours, liste cochée ou « Tout le monde ».
- « Commencer par quelques-uns » confie les fans qui ont écrit le plus récemment. La liste est figée au moment du choix : personne n'entre seul ensuite, jusqu'à « Confier le reste ».
- Donner ou retirer des fans est au propriétaire seul, avec une connexion récente pour les groupes.

### 3. Ce que le code en fait

- La règle est dans le domaine (`fans/domain/audience.ts`), relue à chaque réponse, relance, message d'après-vente et suite de script. Jamais dans un prompt.
- Un fan qui sort de ses listes au milieu d'un échange tenu par Lyah : elle finit cet échange, puis les chatteurs prennent la suite. Retiré à la main, elle s'arrête tout de suite.
- Le message d'un fan non confié reste en attente et se lit « Personne ne répond » avec « pas confié à Lyah » dans « À répondre », « Pas confié à Lyah » dans la liste des fans, jamais « Lyah s'en occupe ».
- Un fan qui entre et vient d'écrire reçoit sa réponse, espacée comme à une reprise. Un message ancien attend le prochain.

### 4. Elle s'arrête seule si on la repère

- Le propriétaire saisit combien de fans, le même jour, peuvent lui dire « c'est plus toi » avant l'arrêt. À ce nombre, son interrupteur se coupe pour toute la créatrice, comme « Couper ». Rien de saisi : jamais d'elle-même.
- Seule compte la lecture du code (l'alerte de doute sur l'identité), jamais l'avis d'un modèle. Le même fan ne compte qu'une fois. Cette alerte éteinte, l'arrêt ne peut pas compter.

### 5. Elle reprend les conversations qu'une fiche absente avait laissées à un humain

- Décision de Charles, 25/12/2026 (carte « Oui, sur les listes que tu coches »). Sans fiche active, Lyah passe la main (`persona_inactive`) : ces conversations restaient à un humain pour toujours, sans que personne les ait prises.
- La tâche de l'ADR 0195 (`conversation.resume_stopped`) les lui rend, sans attendre le délai de l'agence, quand tout ceci tient : ce passage est le dernier mot sur la main, la créatrice a une fiche active, le fan est confié, et chaque réponse est un brouillon à valider (Copilote).
- Jamais si une personne a pris la main depuis, ni pour un doute d'âge (même faible), un signalement, « ne plus lui écrire » ou le mode soin. Jamais deux fois pour le même message.
- Quelques-unes par minute, les fans qui ont écrit le plus récemment d'abord. S'il attend une réponse, elle lui prépare un brouillon, même si son message est ancien : c'est la personne qui valide qui juge. C'est l'exception au dernier point du § 3.
- L'ADR 0195 § 2.4 ne vaut donc plus pour la fiche inactive ; les autres causes ne reviennent toujours pas seules.

## Conséquences

- « Qui répond » dit « un chatteur » pour un fan non confié, sauf si un brouillon de Lyah attend encore son oui.
- Session expirée : les listes gardent leur dernière lecture et l'écran le dit.
- À vérifier à la première vraie lecture : que l'identifiant d'un membre de liste est celui du fan dans ses conversations. S'il différait, la lecture ne serait pas crue (§ 1). Un compte sans aucun fan connu n'a rien à comparer : sa première lecture est crue, la suivante la vérifie.
- L'envoi sans validation n'est pas ouvert ici.

## Alternatives rejetées

- **Des listes propres à Impera** : un second rangement à tenir à jour.
- **Confier par palier de dépense** : le palier dit comment lui parler, la liste dit à qui.
- **Tout le monde par défaut** : un oubli ferait parler Lyah à tous.
