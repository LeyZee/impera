# 2026-12-03 — CR-08 lot b1 : plan pur de la semaine Reveal et gardes des légendes — done
Fait : `content-drops/domain/reveal-plan.ts` (séances aux abonnés étalées, vidéo du feed vidéo et story du même jour publiques, décalage après un live, jours vides nommés, garde « jamais plus que suggestif en public ») et `reveal-caption.ts` (longueur, question, prix, lien, répétition, nudité en public, gardes du chatting passées par le câblage) ; tests unitaires ; ADR 0136 § 11 complété des réponses de Charles du 03/12 (story publique, rythme des vidéos).
Pas fait : construction du dimanche, modes de validation, marque « publié », bloc `<her_posts>`, mesure, écran (lot c) ; le connecteur (lot a) reste au fil Bilan.
Décisions : rythme, heures et longueurs de légende en réglages passés au code, jamais en dur (règle 8 bis) ; le fuseau entre par une fonction, `content-drops` ne dépend pas de `scheduling`.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tsc ✓, eslint des fichiers ✓, knip ✓, prettier ✓, vitest des deux fichiers ✓ (14 tests).
