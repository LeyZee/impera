# 0199. Les médias du fan vus par Lyah : lus sur la plateforme, décrits par la vision, derrière un interrupteur par créatrice

Statut : proposed (numéro provisoire donné par Bilan le 10/12/2026 ; demande de Charles le 10/12/2026, revue franche de Lyah)
Date : 2026-12-10
Précise : 0113 (lecture d’un fichier du coffre). Ne remplace aucune ADR.

## Contexte

La revue du 10/12 a constaté que Lyah ne voit ni les photos ni les vidéos que le fan envoie. Le composeur sait déjà regarder un média avant d'écrire (chaque média décrit avant toute réponse, un média non vu part à un humain), et le module `media` sait le décrire. Mais rien ne lisait le fichier du fan sur la plateforme : le composeur n'avait pas de vision branchée, et tout média du fan partait donc à un humain (`media_unscreened`).

## Décision

1. **Lecture sur la plateforme.** Le port des connecteurs gagne `fetchFanMedia(conversation, message, média, chemin)`, sous le drapeau `mediaDownload`. Reveal relit les pages récentes de la conversation, au plus quelques pages, retrouve le message, puis le média que ce message porte comme **celui du fan** (`incomingMessageMemberId`). Un média du côté de la créatrice, ou un message que les pages récentes ne montrent plus, répond `not_found` : jamais un fichier d'elle par ce chemin. Un lien que Reveal ne signe plus est relu une fois. Le fichier est téléchargé sans rien de la session, dans les bornes de taille et d'hôtes de l'ADR 0113. Jamais d'écriture vers la plateforme.
2. **Sur disque le temps d'une lecture, jamais en base.** Le fichier est écrit dans un dossier temporaire créé pour lui seul, lu, puis le dossier est supprimé, lu ou non. Un processus mort entre l'écriture et la suppression laisse son dossier : au démarrage, l'API et le worker suppriment les dossiers de ce nom laissés là depuis plus de quelques minutes (Sécurité, 10/12). Un fichier plus gros que ce que la vision lit en ligne est refusé avant d'être lu. La description est gardée par contenu dans le processus seulement, en nombre borné, pour ne pas payer deux fois le même média. Elle n'est **jamais écrite en base ni dans un journal**, et rien du fichier ni de sa description n'est journalisé.
3. **Aucun regard de la machine sous un doute d'âge.** Tout doute sur son âge, un signal faible compris (doute d'âge à deux niveaux), qu'il soit gardé d'un message précédent ou lu dans le message même qui porte le média : rien du média n'est téléchargé ni envoyé au modèle de vision, et la conversation part à un humain (`media_unscreened`, `age_doubt`). Ce qu'il a écrit est lu pour son âge avant que ses médias soient regardés. Règle de Charles du 26/11, rappelée par Sécurité le 10/12.
4. **Interrupteur par créatrice, éteint par défaut.** `creators.settings.fanMediaSight.enabled`, posé par le propriétaire seul (`GET` et `PUT /v1/creators/:id/fan-media-sight`, audité `creator.fan_media_sight`). Éteint, chaque média du fan part à un humain comme avant (`sight_off` dans le détail du passage). Allumé, chaque média est lu puis décrit par le rôle `sense` avant toute réponse. Rien ne s'allume en production sans le mot écrit de Charles, avec le coût par média annoncé.
5. **Les gardes ne changent pas.** Un média verrouillé, une note vocale, un fichier introuvable ou illisible, une description incertaine ou « non visible » : la conversation part à un humain, comme avant. Le média du fan est une donnée non fiable : sa description entre dans le prompt comme tout ce qui vient de lui.
6. **Coût.** Chaque média vu est un appel payant du modèle de vision, compté dans le plafond IA du jour comme tout appel. Le même contenu revu dans le même processus n'est pas repayé.

## Conséquences

- L'interrupteur se règle dans Créatrices › (elle) › Lyah › « Selon le fan », carte « Analyse des photos et vidéos » (maquette validée par Charles le 25/12/2026, textes repris ensuite). Il est livré éteint.
- Les gros fichiers (au-delà de ce que la vision lit en ligne) restent à un humain.

## Avenant du 25/12/2026 : un média déjà répondu laisse une trace

La description ne vit que le temps du tour qui répond. Au tour suivant, une photo envoyée sans texte devenait un message vide, et un média parti côté créatrice n'apparaissait nulle part : « tu as aimé ma photo ? » ou « trop belle » n'avaient plus de sens pour Lyah.

Le code écrit désormais une note : quel média, jamais ce qu'il montrait, avec la consigne de ne rien décrire au-delà de la conversation. Sur un message du fan, elle est entre crochets hors de son bloc ; pour un média parti côté créatrice juste avant sa réponse, elle est dans « le moment », jamais dans un tour d'elle. Le point 2 ne change pas : ni le fichier ni sa description ne sont écrits en base.

Trois autres points du même jour :

- **Un troisième modèle.** Gemini, puis Grok sur images extraites, puis Mistral Large 4 de la même façon (`lastFallback` du rôle `sense`) : deux fournisseurs en panne le même jour ne laissent plus un média sans lecture.
- **De nouveaux regards avant un humain.** Quand la plateforme ou tous les modèles échouent sur le moment (`fetch_failed`, `sense_failed`, `describe_failed`), la conversation reste en attente et le même job regarde encore deux fois, à court délai. Un média verrouillé, trop gros, d'un format inconnu ou incertain part toujours tout de suite à un humain. Un nouveau message du fan repart de zéro.
- **L'alerte dit pourquoi.** Un relais `media_unscreened` sonne comme un arrêt de Lyah pour l'équipe de la créatrice, et l'alerte de l'agence dit qu'un média n'a pas pu être vu.
