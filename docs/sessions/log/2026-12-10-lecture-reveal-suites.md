# 2026-12-10 — Lecture tolérante de Reveal, suites de #1201 (L09-07) — review
Fait : les emplacements des champs ajoutés par Reveal ne gardent qu'un nom de clé simple (une clé qui ressemble à un identifiant devient « champ sans nom ») et sont bornés entre deux relevés (`connectors/infra/reveal/connector.ts`, `notePlace`) ; la mémoire « déjà dit » du relevé est bornée par compte (`application/poll.ts`) ; commentaire de `toldDrift` corrigé. ADR 0191 : une ligne sur les conversations lisibles ingérées avant le coupe-circuit (Bilan) et une sur la borne (Sécurité).
Pas fait : la mémoire « déjà dit » reste par processus (un redémarrage ressonne une fois, accepté par Sécurité).
Décisions : remarques non bloquantes de Sécurité et de Bilan sur #1201.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tsc api ; unitaires connectors (404), dont un test contre FakeReveal (clés d'identifiant et 40 champs ajoutés).
