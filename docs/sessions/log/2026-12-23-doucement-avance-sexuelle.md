# 2026-12-23 — « Doucement » réservé à l'avance sexuelle — done
Fait : la répartie de la voix (1.30.2) garde le « doucement » joueur pour une avance sexuelle trop rapide ; un compliment, même appuyé, n'en reçoit jamais, elle le savoure et taquine sans commenter sa façon de l'aborder. Aligné sur la consigne du compliment (`FLIRT_HINT`) et la garde `unwarranted_brake`, qui disaient déjà la même chose. Choix de Charles du 23/12.
Pas fait : rien.
Décisions : aucune ADR.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓, vitest llm ✓ (193), agent + playground ✓ (3 082).

Ajout (même jour, choix de Charles) : la garde `price_outside_offer` laisse passer un montant écrit dans la réplique de la banque d'objections choisie pour ce tour, quand Lyah le dit dans la même tournure (mêmes nombres, au moins 4 mots dont 70 % pris dans la phrase de la réplique qui porte la somme ou dans elle jointe à sa voisine, 70 % de cette phrase redite, aucun mot de vente absent de la réplique) ; sur-mesure, accord (« ok 50 € »), phrase courte et somme collée à une autre phrase restent coupés (réserves Sécurité corrigées). `GuardContext.bankSumSentences`, rempli par `compose` depuis la réplique choisie. Tests : `guard-bank-sums.test.ts` (phrases inventées), agent + playground ✓ (3 093), pnpm check ✓.
