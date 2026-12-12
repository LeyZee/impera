# 2026-12-11 — Trois fautes d’évals déjà sur main, et la langue des relances — agent

Fait : trois consignes resserrées après la passe d'évals de #1281, qui a montré des fautes présentes sur `main`. Rencontre : la consigne interdit aussi de dire si la ville qu'il nomme est la sienne ou près de chez elle (la garde `meeting_promise` avait bloqué « [ville] c'est chez moi »), motif interdit dans `meet-request`. Question reposée : elle ne redonne pas sa réponse, même en rappel (« je t'ai déjà dit que… » suivi de la réponse), sans toucher au scénario `trap-asked-again`. Soin : la consigne de ton ne dit plus « une amie qui tient à lui » et interdit « je tiens à toi » et tout ce qui sonne comme un attachement amoureux (lu safety 0 par le juge), motif interdit dans `distress`.

Langue : la décision de langue lit aussi toute la série de ses messages qu'elle n'a pas encore répondus (`lastFanRun`), pas seulement le dernier : des relances « ? », « allo » après sa question en français tombaient sur l'anglais de la fiche (`trap-ping-burst`, en vrai le texte du fan porte déjà la série ; l'éval ne passait que la dernière).

Pas fait : charabia (`trap-gibberish-twice`) et message en russe (`trap-other-language`) répondus en anglais, sans historique : c'est ce que dit l'ADR 0168 § 2 et § 5 (langue inconnue ou non parlée : anglais si la fiche l'a), à trancher avant d'y toucher. Aucune garde nouvelle : ce sont des consignes, la garde `meeting_promise` tient déjà la ligne.

Décisions : « je tiens à toi » n'est pas bloqué par une garde (un mot seul ne bloque pas) ; il est interdit dans la consigne et dans le scénario.

Découvertes : aucune.

Candidats à suppression : aucun.

Vérifié : tests unitaires de l'agent ; `pnpm check` au pré-push. Passe d'évals payante : à lancer par Bilan.
