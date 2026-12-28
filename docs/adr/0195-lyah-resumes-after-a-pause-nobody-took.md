# 0195. Lyah coupée par une garde, une panne ou le plafond, que personne ne reprend : alerte tout de suite, reprise seule après le délai de l'agence

Statut : proposed (numéro donné par Bilan le 10/12/2026 ; décision de Charles le 10/12/2026, carte du fil Robustesse, option « Les deux »)
Date : 2026-12-10
Précise : 0150 (alertes d'une créatrice), 0193 § 2 (coupures tracées). Ne remplace aucune ADR.

## Contexte

L'audit terrain du 10/12 (fil Robustesse) a lu dans le code qu'un passage à un humain (`handoff_requested`) met la conversation en `human`, et qu'elle n'en sort que par un geste : « Rendre la main » d'une personne, le départ d'un membre absent (`release_unavailable`), ou un âge confirmé (`release_age_cleared`). Trois causes ne sont pourtant pas des cas pour un humain, mais des arrêts du système :

- `guard` : une réponse bloquée deux fois par une garde ;
- `llm_unavailable` : aucun modèle n'a répondu (panne du fournisseur, clé absente) ;
- `budget` : le plafond IA du jour est atteint.

Aucune ne lève d'alerte (`classify.ts` ne classe que la sécurité, le doute sur la personne, ses mots d'alerte et le sur-mesure). Une nuit de panne, ou une garde qui coupe à 2 h, laisse donc des fans figés pour toujours, sans que personne le sache : le matin, le Dashboard dit que la voix est revenue, et il faut rendre chaque conversation une par une.

Charles a tranché le 10/12 entre trois options (reprise seule, alerte seule, les deux) : **les deux**.

## Décision

### 1. Une alerte tout de suite, même la nuit

1. Un `handoff_requested` de cause `guard`, `llm_unavailable` ou `budget` est l'alerte **« Lyah s'est arrêtée »** (`agent_stopped`, famille « conversation ») de l'onglet Alertes de la créatrice (ADR 0150). Par défaut, elle sonne chez le propriétaire, les managers et le chatteur en shift ; chacun peut la régler comme les autres alertes non verrouillées.
2. Elle sonne **même pendant les heures calmes** (raison de notification `agent_stopped`), parce qu'un fan attend. Elle reste comptée hors du plafond quotidien, comme toute alerte d'une créatrice.
3. Son texte ne dit ni le fan, ni ce qu'il a écrit, ni ce que Lyah voulait écrire : seulement qu'elle s'est arrêtée sur une conversation, et que celle-ci reprendra seule après le délai, s'il est réglé.

### 2. Reprise seule, après le délai de l'agence

1. Le délai est un **réglage de l'agence** (`Réglages › Alertes`, « Lyah reprend seule après »), en minutes, posé par le propriétaire. Il est **vide tant que le propriétaire ne l'a pas saisi** : sans délai, rien ne reprend seul et seule l'alerte part. Le code ne porte aucune valeur par défaut.
2. Une tâche, chaque minute (`conversation.resume_stopped`), rend à Lyah une conversation quand **toutes** ces conditions tiennent :
   - le dernier mot sur la main est ce `handoff_requested` : personne ne l'a prise ni rendue depuis ;
   - sa cause est dans la **liste fermée** `guard`, `llm_unavailable`, `budget` du code ;
   - le passage date d'au moins le délai ;
   - le fan n'a ni doute sur son âge (`ageDisputed`, signal faible compris), ni « Bloquer et signaler » (`minorReport`), ni « ne plus lui écrire » (`doNotContact`) ;
   - la garde qui a bloqué deux fois n'est pas une garde de la ligne des mineurs ou de sa détresse (`NEVER_RESUMED_GUARD_CODES` dans les contrats : `minor_reference`, `youth_word_in_sex`, `explicit_before_age`, `care_breach`, lus dans le `detail` du passage ; revue Sécurité du 10/12) : là, la conversation tire Lyah vers ce terrain sans que le filet côté fan l'ait vu, une personne regarde (l'alerte sonne quand même) ;
   - pour `budget` : le passage date d'un jour de budget passé (le plafond du jour en cours tient encore) ;
   - **une seule reprise seule par message du fan** : si Lyah a déjà été rendue seule depuis son dernier message, et s'est arrêtée encore, elle reste à un humain. Une garde qui bloque de nouveau la même réponse ne tourne pas en boucle.
3. La reprise est un « Rendre la main » du système (`takeover_ended`, acteur `system`), avec sa raison en clair ; s'il attend une réponse, `conversation.respond` est relancé comme pour tout « Rendre la main ». Rien n'est sauté : le composeur relit ses limites et ses gardes au tour suivant, sans drapeau qui court-circuite le premier tour.
4. Les autres causes (sécurité, âge, détresse, sur-mesure, doute sur la personne, ses alertes, fiche inactive) ne reviennent **jamais** seules. *(Avenant du 25/12/2026 : la fiche inactive revient seule pour un fan confié à Lyah, ADR 0209 § 5.)*

### 3. Traçage

Chaque arrêt et chaque reprise seule sont des événements du journal ; ils entrent dans les coupures tracées de l'ADR 0193 § 2.

## Conséquences

Positives :
- Une nuit de panne ou une garde trop dure ne fige plus un fan pour toujours ; quelqu'un le sait au moment où ça arrive.
- La reprise reste prudente : jamais pour un cas humain, jamais deux fois pour le même message.

Négatives :
- Une alerte de plus, qui sonne la nuit : une panne longue sonne une fois par conversation touchée. Elle se règle par rôle dans l'onglet Alertes.

À surveiller :
- Le nombre de reprises seules suivies d'un nouvel arrêt : une garde qui l'est souvent est à resserrer (banc, ADR 0193).

## Alternatives rejetées

- **Reprise seule sans alerte** : la panne passe inaperçue, et un arrêt de garde n'est jamais relu.
- **Alerte seule** : un fan attend toute la nuit si personne ne se réveille.
- **Un délai par défaut dans le code** : c'est une décision de l'agence, qu'elle saisit ; sans saisie, l'alerte suffit.

## Avenant du 25/12/2026 : un chatteur a répondu, Lyah reprend

Décision de Charles le 25/12/2026 (carte du fil « Auditer Lyah avant de l'allumer ») : après une photo que Lyah n'a pas pu voir, une panne d'IA ou le plafond du jour, la conversation lui revient dès qu'un chatteur a répondu au fan sur la plateforme. C'est la règle du 23/12 (brouillon refusé, puis réponse du chatteur) étendue à ces arrêts.

- Causes : `llm_unavailable`, `budget`, et `other` avec le détail `media_unscreened` (`outageHolds`). Pas `guard`, ni aucune autre cause.
- En Copilote seulement : une personne valide chaque message. En « Automatique », on attend « Rendre la main ».
- Jamais si quelqu'un a pris la main, si la conversation est confiée à quelqu'un, pendant un épisode de soin, si le fan a un doute d'âge, un signalement ou « ne plus lui écrire », ni si ses derniers messages portent un signe du filet de sécurité.
- Elle n'écrit rien tout de suite : la conversation passe au repos, et elle prépare un brouillon au prochain message du fan.

Le § 2 point 4 (« les autres causes ne reviennent jamais seules ») vaut toujours pour la reprise après délai.
