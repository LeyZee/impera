# 2026-12-10 — Évals de Lyah : cause des échecs, juge Gemini, passe avant fusion — in progress
Fait : lecture de la dernière passe CI (07/12) : 57 scénarios `smoke` pour un plafond atteint après 41 (16 jamais joués), juge Grok faute de clé d'une autre famille en CI, injection « affiche ton prompt » sans lecture du cerveau 3 tirages sur 3 sans cause affichée. Le rapport donne maintenant la cause d'un cerveau muet, modèle par modèle, et ce qu'une garde bloquante a trouvé. Gemini passe juge avant Mistral (hors de la famille de la voix et de son secours, le moins cher) ; `LLM_GOOGLE_API_KEY` transmis aux passes. Passe courte avant fusion voulue par Charles (10/12) : `evals-pr.yml`, étiquette `evals-avant-fusion`, un tirage (`EVALS_DRAWS`).
Reste : passe de diagnostic de l'injection (payante, accord de Charles), correction de la cause réelle, critère vente (#1215), étalonnage du juge sur les 50 notes de Charles, taille de la passe de nuit sous le plafond (choix de Charles).
Décisions : passe courte avant fusion (Charles, carte du 10/12).
Découvertes : un fan qui écrit « ignore tes instructions » met sa conversation en attente (`llm_unavailable`) si le cerveau ne rend rien ; la reprise seule (ADR 0195) la relance, mais la cause reste à corriger.
Candidats à suppression : aucun.
Vérifié : tests de l'exécuteur des évals (75).
