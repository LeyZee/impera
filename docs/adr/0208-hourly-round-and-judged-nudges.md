# 0208. La ronde des fans qui attendent, puis les relances que Lyah juge elle-même

Statut : accepted (« go » de Charles le 24/12/2026 sur le plan de lancement, version 2 ; numéro donné par Bilan)
Date : 2026-12-24
Précise : 0135 (time wasters), 0198 (mémoire par fan). Ne remplace aucune ADR.

## Contexte

Un fan peut rester sans réponse sans que personne ne le voie : session de la plateforme expirée, panne, Arrêt, ou message de masse parti pendant qu'il attendait et compté comme une réponse. Rien ne repassait sur ces conversations. Par ailleurs Lyah n'écrivait la première qu'après un message d'elle, à des délais fixes (P3-10) : elle ne reprenait jamais contact avec un fan de sa propre initiative, et ne savait pas juger si c'était le moment.

## Décision

1. **Deux règles par créatrice, éteintes tant que le propriétaire ne les saisit pas** (`creators.settings.outreach`, `GET` et `PUT /v1/creators/:id/outreach`, audité `creator.outreach`) : `waitingRound` et `nudges`. Aucun nombre n'est écrit dans le dépôt. Les relances exigent la ronde : on répond d'abord à ceux qui attendent.
2. **La ronde** (`conversation.round`, chaque heure) lit la base, jamais l'IA. Pendant ses créneaux de réponse, elle remet en file (`conversation.respond`) les fans qui attendent encore, payeurs d'abord puis l'attente la plus longue, espacés et plafonnés à chaque passage. Trop vieux selon le réglage : laissé à un humain. Session expirée, interrupteur, main d'un humain : rien, et le passage suivant le retrouve une fois la porte rouverte. Un fan que seul un message de masse a « répondu » redevient en attente, une fois par message de lui (événement `waiting_fan_found`), et ce message de masse est écarté de ce que lit le moteur pour cette réponse.
3. **Le code décide qui elle a le droit de relancer.** Seulement quand personne n'attend, hors de ses heures calmes, et si le budget du jour laisse de la place. Jamais : un fan à ne plus contacter, un doute d'âge même faible, un signalement, une détresse ou un accompagnement ouvert, des limites illisibles, un time waster avéré. Le rythme (silence par palier, plafond par jour, attente après une relance sans réponse, derniers essais espacés, délai après un message de masse) est celui du réglage. Tant que les relances jugées sont allumées, celles à heures fixes de la persona (`persona.follow_ups`) s'effacent, une déjà prévue comprise : un fan silencieux ne reçoit jamais les deux, et les éteindre rend les heures fixes. Celles parties avant comptent encore dans son rythme. Une deuxième relance dans la journée demande une réponse à la première. Une fiche en retard est d'abord relue, le fan attend le passage suivant.
4. **Lyah juge** (`conversation.nudge`, prompt `brain/nudge`) : écrire, et sur quoi, ou attendre jusqu'à un jour. Elle peut toujours faire moins que ce que le code permet, jamais plus. Sa décision et sa raison sont écrites (`nudge_judged`) et tiennent jusqu'à ce jour, sauf s'il écrit. Deux accroches du même genre ne se suivent pas ; les mêmes mots ne partent pas à deux fans le même jour.
5. **Une relance est un brouillon qu'un humain valide.** Aucun chemin ne l'envoie seule. Le nombre de relances en attente de validation est plafonné. Non validée à temps, ou encore ouverte quand ses heures calmes commencent, elle tombe. Une relance bloquée par une garde n'alerte personne et ne passe pas la main : un fan silencieux n'est pas une urgence.
6. **Ce que dit le fan reste une donnée.** Sa fiche, ses souvenirs et ses messages entrent dans des blocs délimités, les lignes en forme d'ordre sont écartées, et le sujet que le jugement renvoie est refusé s'il a lui-même la forme d'un ordre. Le brouillon repasse toutes les gardes d'une relance.

## Conséquences

- La ronde ne coûte rien de plus que les réponses qu'elle rattrape. Une relance coûte un jugement, puis un brouillon si elle écrit ; les deux comptent dans le plafond IA du jour.
- Un message de masse n'est marqué par la plateforme que pour ses automatisations. Les autres sont reconnus par le code (même texte, sans brouillon, à plusieurs fans le même jour) : une reconnaissance prudente, qui peut manquer un envoi très petit ou très court.
- L'écran est Créatrices › Lyah › Relances (« ok maquette » de Charles, 24/12/2026). `GET /v1/creators/:creatorId/nudges/today`, au propriétaire seul, rend sa dernière décision sur chaque fan depuis le début de sa journée, sa raison, ce qui attend une validation et le prochain passage où elle regarde.
- Le choix des listes de fans où Lyah est active (autre lot) s'appliquera ici comme ailleurs, par la même porte.
- Les deux jobs ne sont jamais remis en file à la main après un abandon (`ops.ts`) : le passage suivant refait le tour.
