# 2026-12-03 — Semaine du canal Telegram (ADR 0162) — review
Fait : semaine du canal planifiée le samedi, écrite, relue et envoyée à l'heure (table `telegram_channel_posts`, migration 0296, tâche `telegram_channel` sous `withTenantJob`) ; jobs `telegram.channel_week` (chaque heure) et `telegram.channel_send` (chaque minute) ; écran « La semaine du canal » sous « Son canal Telegram » (réponse d'abord, « Tout valider » avec confirmation, donut par type, sept jours, posts ouverts sur place avec vignette), captures validées par Charles le 27/11.
Fait aussi : aperçu avant un post non relu par une notification Impera aux propriétaires (`agency_alert`, une fois par post, seulement publication allumée) ; interrupteur « Publier sur son canal » (éteint par défaut) ; guide « Publier sur son canal Telegram » replié à côté de Réglages › Bots Telegram ; avenant daté à l'ADR 0162.
Fait aussi : la fusion de main après « Telegram pour les canaux seulement » : fuseau et nom lus sur la fiche du canal (aucun accès nouveau du rôle de service), `BotChannel.publish`.
Découvertes : rien.
Reste : re-OK Design (interrupteur et libellé de l'aperçu), Sécurité (aperçu par notification), fusion par Bilan.
