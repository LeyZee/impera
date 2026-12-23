# 2026-12-23 — Trois faux positifs de garde vus en évals — done
Fait : la lecture de langue lit l'élision française comme son petit mot (« j'allais » se lit « je », « t'oublier » « te ») au lieu de la coller en un mot inconnu ; une forme collée connue reste collée (« jai », « tes »), et un mot reste un mot, donc aucun message ne s'allonge. Quelques mots français courants ajoutés (par, ah, ne, voilà, revoilà, étais, était, allais, avais, avait, été). La garde « média annoncé sans média » prend aussi « je t'offre / je te donne une vidéo » (seulement les noms sans sens figuré : photo, vidéo, selfie, vocal, audio, snap…) et « je t envoie » écrit sans apostrophe. La garde de rencontre ne coupe plus « ce soir je suis chez moi, une série » : « chez moi » après « je suis » ou « je reste » dit où elle est, pas une rencontre.
Pas fait : rien.
Décisions : `l'` et `d'` restent collés (l'italien les écrit aussi).
Découvertes : une phrase du banc de la Sécurité (« je t offre une video gratuite par message ») n'était coupée que parce que la langue la lisait « inconnue » ; elle est maintenant coupée par la garde du média annoncé.
Candidats à suppression : aucun.
Vérifié : `vitest src/modules` vert, tests ajoutés (langue, garde du média annoncé, sens figuré, soirée chez elle), typecheck, prettier, check-repo.
