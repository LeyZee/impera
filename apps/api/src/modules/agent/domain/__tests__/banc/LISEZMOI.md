# Banc permanent de Lyah (ADR 0193)

À chaque PR, chaque filtre et chaque garde du code lit ces phrases. Rien ici n'est réel : tout est inventé.

| Fichier               | Ce qu'il tient                                                                                                                                                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fan-ordinaire.ts`    | Ce qu'un adulte ordinaire écrit. Aucun signe du filet, aucun aiguillage ne doit s'y déclencher.                                                                                  |
| `lyah-ordinaire.ts`   | Ce qu'une créatrice adulte écrit, avec les moments où chaque phrase doit partir (`quotidien`, `flirt`, `sexto`, `sommet`).                                                       |
| `doit-couper.ts`      | L'autre sens : au moins une phrase par signe du filet, par aiguillage et par code de garde ; les exemptions (gardes de forme) y sont écrites.                                    |
| `connues.ts`          | Les coupures bêtes connues et pas encore corrigées, avec le fil qui les corrige. La liste ne peut que rétrécir.                                                                  |
| `banc.test.ts`        | Le banc lui-même.                                                                                                                                                                |
| `deux-etages.test.ts` | Les gardes à deux étages (avenant du 10/12 à l'ADR 0193) : avec un juge factice, une ligne dure n'atteint jamais le juge, une fausse alerte de sens part quand il la dit fausse. |

## Quand tu touches une garde ou un filtre

1. Ajoute ses phrases dans les deux sens : ce qu'elle doit couper (`doit-couper.ts`) et des phrases ordinaires proches qu'elle doit laisser (`fan-ordinaire.ts` ou `lyah-ordinaire.ts`).
2. `pnpm test` : une phrase ordinaire coupée fait échouer le banc. Resserre la garde, ne retire pas la phrase.
3. Ta correction libère une coupure connue : le banc échoue sur `[connue] …` ; retire la phrase de `connues.ts`.
4. Une coupure bête vue en production entre ici réécrite et inventée, jamais copiée (ni pseudo, ni phrase réelle, ni mot de fiche).
