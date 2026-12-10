# Byggkörningen: provkörningar

Läs den här filen bara om indata har något av fälten `urval`, `metod` (annat än `"bild"`),
`agenter: "per_del"` eller `stoppa_efter`. Annars gäller docs/BYGGKORNING.md som den står.

## Fälten
- `urval`: `{"kapitel": ["1"], "tentor": 2, "blad": 0}`. Bara de kapitel som står med, och så
  många tentor och blad (de nyaste först). Bland tentorna tas minst en vars lösning saknar
  textlager (`losning_textlager: false`), om en sådan finns. `null` = allt.
- `metod`: hur bokens uppgifter skrivs av (steg 6–8).
  - `"bild"`: bara bilden. Det är standard.
  - `"text_bild"`: bilden och PDF:ens text.
  - `"jamfor"`: båda, med mätning.
- `agenter: "per_del"`: en underagent per kapitel, en skrivare per tenta (före 2026-11-07 också en granskare), och en per blad
  (det äldre sättet, som provkursen jämför med).
- `stoppa_efter`: id för ett steg. När steget är klart slutar körningen direkt, utan att skriva
  något mer, som vid ett avbrott. Används för att pröva att en ny körning fortsätter där den förra
  slutade.

## Metoder för bokens uppgifter
- `bild` (standard): som i BYGGKORNING-AGENTER.md, avsnittet `bokuppgifter` (före 2026-12-05: A). Underagenten får gruppens data **utan**
  fälten `text_ra` och `facit_ra`, så att den inte ser PDF:ens text.
- `text_bild`: utgå från `text_ra` och `facit_ra`, som är PDF:ens text, och rätta dem mot
  bilderna. Texten ger säkra ord och siffror. Bilden avgör strukturen: matriser, bråk, index och
  exponenter, där texten ofta faller isär. Vid motsägelse gäller bilden. Säg det till underagenten
  när den får avsnittet `bokuppgifter`.
- `jamfor` (provkörning): gör samma grupp med båda metoderna, i varsin underagent, och mät dem
  enligt Mätningen nedan. Portalen får den med minst fel. Vid lika får den snabbare.

## Mätning med `jamfor`
En tredje underagent läser båda resultaten för kapitlet mot bilderna, utan att veta vilket som
kommer från vilken metod (kalla dem A och B). Den räknar fel per uppgift: fel siffra, fel tecken,
fel index, saknad del, fel struktur i matris eller bråk. Den ger `fel` per metod och en lista med
exempel. Skriv en sammanfattning i loggen ("bild 6,5 min 2 fel · text_bild 4,1 min 1 fel").
