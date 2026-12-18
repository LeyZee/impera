# 2026-12-10 — Un émoji, un sens, sur ses catégories — design
Fait : relecture de tous les émojis de catégorie (Contenu, tâches de l'agenda, « Qui répond », moments, désir). La story Reveal passe de ✨ (le signe de Lyah) à ⭕, l'anneau d'une story. Le vocal du bip passe de 🎙️ (déjà pris par le vocal « bien réelle ») à 📞, le répondeur. Pour les tâches, la publication passe de 🖼️ (déjà « Photo Insta ») à 📤, « Réseaux » passe de 💬 (qui se lisait comme les messages des fans) à 🌐, et le rendez-vous passe de 📅 (toute ligne de l'agenda est une date) à 📍. Un test (`emoji-vocabulary.test.ts`) refuse qu'un émoji serve à deux sortes de choses et que le signe de Lyah soit pris par une catégorie. Le popup de l'extension prend le buste de Créatrices (#1203).
Pas fait : la PR transverse de l'audit des icônes (dictionnaire, doubles sens des icônes d'écran, « L'essentiel est fait ✨ »).
Décisions : Charles a dit « ok » à ⭕ le 10/12 et a demandé que chaque émoji soit le plus adapté. Les autres changements sont proposés dans le fil.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : tests de `screens/content`, du flux d'agenda et de l'extension, typecheck web et extension, eslint et prettier des fichiers touchés, `design:drift`.
