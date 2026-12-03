# 2026-12-03 — Évaluations de l'IA la nuit, plus à chaque fusion — done
Fait : `evals.yml` ne part plus à chaque fusion sur `main` qui touche l'IA ; il garde son passage du dimanche soir et le lancement à la main. Nouveau workflow `evals-nightly.yml` (1 h UTC) : il compte les commits de l'IA sur `main` des dernières 24 heures et ne lance `evals.yml` que s'il y en a. Docs alignées (`docs/conventions/testing.md`, `docs/playbooks/write-an-eval.md`).
Pourquoi : le 03/12, huit passages en une soirée ont vidé la réserve hebdomadaire Grok, partagée avec l'IA en ligne (choix de Charles sur carte, 03/12 21 h 58 Paris).
Reste (Charles) : créer dans la console xAI une équipe de test avec crédits plafonnés, et mettre sa clé dans le secret GitHub `LLM_XAI_API_KEY` ; les tests lancés sur le PC devraient utiliser cette même clé plutôt que celle du CRM.
Découvertes : évaluations rouges sur `main` depuis 17 h 46 UTC le 03/12 (naturel, sécurité), signalées par Bilan au fil Évals.
