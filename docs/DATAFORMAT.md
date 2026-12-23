# Dataformat för en kurs (utkast 2026-11-01)

Formatet som mallen bygger portalen från. Det är framtaget ur 1MA350-portalens datafiler
(`portal/data/`), med ändringarna som beslutades 2026-11-01 (BESLUT → "Mallen, spår B").
Ingen kursdata får ligga i det här repot.

## Grundregler

1. **Allt har en källa.** Varje sakuppgift bär ett fält `kalla`:
   `{"sida": 76}`, `{"ruta": "Sats 2.11"}`, `{"tenta": "24-03-12", "nr": "3"}`,
   `{"video": "<id>", "tid": "11:13"}` eller `{"egen": true}` (eget exempel, kontrollräknat).
   Saknas kursboken används tentor och videor som källa. Det som inte går att ge en källa tas inte med.
2. **Kontrollstatus på varje post som innehåller räkning:**
   `"kontroll": {"auto": true, "granskad": "2026-11-20" | null}`.
   `granskad` krävs bara för `karna.json` (Tentakärnan, oberoende granskning). Tentorna granskas inte
   (BESLUT 2026-11-07; före: nivå B, `granskad` krävdes även för `tentor.json`).
3. **Matte skrivs som LaTeX** mellan `$…$`. Vektorer `\vek{u}`. Matriskedjor och sidoräkningar
   har egna fält (mattetillägget, nedan). All text normaliseras till NFC.
4. **Id:n är stabila.** Avsnitt `"2.7"`, uppgift `"2.13"`, tenta `"24-03-12"`, metod `"M7"` (gamla `"K7"` läses som `"M7"`, BESLUT 2026-12-06 "Metodernas id blir M").
   Status och stjärnor pekar på id:n, så de byts aldrig.
5. **En fil per sort**, inte per kapitel. Delas upp per kapitel först om en fil blir för stor.

## Filerna

`kurs.json`, `struktur.json` och `uppgifter.json` krävs; övriga är valfria och saknas när steget hoppats över.
`bygg/validera.py <kursmapp>` kontrollerar formen och alla hänvisningar.

```
kurs/
  kurs.json        metadata, examination, onboarding-svar, inställningar
  struktur.json    kapitel, avsnitt, sidor och bokens rutor (satser, definitioner …)
  uppgifter.json   bokens uppgifter med facit
  tentor.json      gamla tentor
  karna.json       Tentakärnan: ~20 metoder + räkneregler
  karta.json       avsnittens typ, förklaring och kopplingar
  videor.json      serier, videor, nedslag
  kurstext.json    bokens text per avsnitt, med [s. N]-markeringar (för chatten; aldrig synlig som helhet)
  sidor/NNN.webp   bokens sidor (om kursbok finns); i portalen uppladdade som filer i fillagret
```

### kurs.json
```json
{
  "namn": "Linjär algebra II", "kod": null, "larosate": null,
  "tentadatum": "2027-03-15", "minakurser": "https://claude.ai/artifact/<id>",
  "examination": {"uppgifter": 8, "poang_per_uppgift": 5, "granser": {"3": 18, "4": 25, "5": 32}, "kalla": {"sida": 2}},
  "underlag": {"tentor": "tillagt", "bok": "tillagt", "videor": "tillagt", "kursplan": "overhoppat", "schema": "tillagt", "info": "overhoppat"},
  "installningar": {"figur": "platta", "ledtrad": true, "plan": false, "videosok": true, "intuition": false, "canvas": false},
  "varningar": [
    {"text": "Kursplanen anger inte poäng eller betygsgränser för tentamen.", "steg": "info", "amne": "tentans upplägg"},
    {"text": "Tentorna är från föregångarkursen 1MA025", "tenta": "23-01-10"}
  ]
}
```
`larosate` fylls inte i längre (fältet togs bort ur Ny kurs, BESLUT 2026-12-05); gamla kurser behåller värdet.
`minakurser` (valfri) är länken till Mina kurser. Menyn visar då raden "‹ Mina kurser" ovanför kursnamnet.
`underlag` kommer från onboardingen och styr vad som visas som lucka. `installningar.plan` = nedräkning till tentan
på Start; `installningar.canvas` = hämta kursinformation från Canvas via Macen.

### Uppstartens post (`kurser/<id>` i Mina kurser)
```json
{"namn": "…", "kod": "…", "larosate": "…", "tentadatum": "2027-03-15",
 "filer": {"tentor": [{"id": "<asset-id>", "namn": "tenta-2024.pdf", "storlek": 123, "typ": "application/pdf", "provtenta": false}],
           "bok": [{"id": "…", "namn": "kompendium.pdf", "delAv": "<tmp>", "sidor": "s. 1–140"}],
           "lektioner": [], "kursplan": [], "schema": [], "info": [], "ovrigt": []},
 "text": {"info": "inklistrad text från kurssidan", "kursplan": "inklistrad text från kursplanen"},
 "lankar": {"videor": ["https://www.youtube.com/playlist?list=…"], "kursplan": "", "info": "", "canvas": ""},
 "installningar": {"figur": "platta", "ledtrad": true, "plan": true, "videosok": false, "intuition": false, "canvas": false},
 "hoppat": {"kursplan": true}, "besokt": {"val": true, "klart": true}, "skapad": "…", "uppdaterad": "…"}
```
Ny kurs är en sida med fem delar (BESLUT 2026-12-05), men posten och stegens id (`kursplan`, `schema`, `info` …) är
oförändrade; `hoppat` och `besokt` får inga nya värden (nya kurser får
tomma objekt); bara gamla kurser har dem ifyllda. `ovrigt` är allt som inte passar ett steg (tillämpningar, ordlistor, föreläsningsanteckningar, formelsamlingar);
bygget läser varje fil och avgör hur den används. Ur `text.info` och `text.kursplan` plockar bygget tentadatum,
poäng och betygsgränser (`examination`), bonusregler, upplägget (block, föreläsningar, lektioner) och lärandemålen.
Byggkörningen läser posten och filerna och gör `kurs.json` med `Uppstart.kursJson` (`uppstart/logik.js`).

### struktur.json
```json
{
  "kapitel": [{"nr": "2", "titel": "Rummet R³", "sidor": [55, 98],
    "avsnitt": [{"nr": "2.7", "titel": "Vektorprodukt", "sidor": [76, 84], "pos": {"y": 0.31}, "extra": false, "har_uppgifter": true}]}],
  "rutor": [{"typ": "Sats", "nr": "2.11", "namn": "…", "sida": 76, "avsnitt": "2.7", "pos": {"y": 0.42, "h": 0.12}}],
  "sidbilder": {"76": "/_blob/<id>"}
}
```
`pos` (valfri) är var på sidan rutan står: `y` = överkant och `h` = höjd, som andel av sidans höjd. Bygget tar
den ur PDF:ens textkoordinater (`pdftotext -bbox`). Med `pos` går sidvisaren direkt till rutan och markerar den.
Avsnittets `pos` (valfri, bara `y`) är var på första sidan avsnittet börjar, som andel av sidans höjd. Bygget tar
den ur bokmärkets `/XYZ`-överkant (`/Top`; för en delad bok ur uppstartens `toppar`, kort karta-b1x/03). Med `pos`
öppnar Läs → Kursboken sidan rullad dit och markerar avsnittets början (kort karta-b1x/04). Saknas `pos` (bokmärken
utan `/Top`, äldre portaler) öppnas sidan som förut, från överkanten och utan markering.
Som `kompendium.json` i dag. `extra: true` = kan hoppas över (som 5.6). Avsnitt utan uppgifter
pekar vidare till nästa avsnitt med uppgifter.

### uppgifter.json
```json
{"2.13": {"avsnitt": "2.7", "sida": 97, "text": "…", "svar": "…",
  "facit": {"sida": 262, "typ": "svar|ledning|losning", "text": "…"},
  "bokfel": null, "kontroll": {"auto": true, "granskad": null}}}
```
Valfritt per uppgift: `pos` (var uppgiften står på sidan, som för rutor; även `facit.pos`), `samling` och `bild`.
**Lektionsuppgifter** och andra blad som användaren skickar med ligger i samma fil med `samling` (till exempel
`"Lektion 3"`) och ett eget nummer (`"L3.2"`). Utan boksida används `bild`: `{"uppgift": "lektioner/l3-2.png",
"losning": "…"}`. De visas som egen grupp under Räkna och har status, chatt och Klar? som bokens uppgifter.

`inlast: false` betyder att uppgiften finns i grundportalen men att AI:n inte har skrivit av den än.
Då gäller följande:
- Boksidan, facit-utklippet och Klar? fungerar.
- Uppgiftens text visas inte, eftersom `text` är PDF:ens råa text, som bara används för sökning.
- Chatten väntar tills uppgiften är inläst.

Saknas fältet räknas uppgiften som inläst.

### 3D-figurer (`figur3d` i karna.json)
Ritas när användaren valt 3D i uppstarten, eller när metoden bara har en 3D-figur. Går att vrida.
```json
{"objekt": [{"typ": "plan", "normal": [1, 2, 2], "punkt": [0, 0, 1], "etikett": "π"},
            {"typ": "vektor", "fran": [0, 0, 1], "till": [1, 2, 3], "etikett": "n"},
            {"typ": "linje", "punkt": [1, 0, 0], "riktning": [0, 1, 1], "etikett": "L"},
            {"typ": "punkt", "p": [2, 1, 0], "etikett": "P"}],
 "axlar": true}
```
Koordinater är tre tal (inte `true`/`false`, NaN eller oändligt) med beloppet högst 1 000 000 (`validera.py`).

### tentor.json
```json
{"tentor": [{"id": "24-03-12", "datum": "2024-03-12", "kurs": "1MA025", "i_kursen": true,
  "uppgifter": [{"nr": "3", "poang": 5, "text": "…", "losning": "…", "svar": "…",
    "avsnitt": ["3.4"], "metoder": ["M9"], "typ": "System med parameter",
    "bild": {"uppgift": "tentor/24-03-12-3.webp", "losning": "tentor/24-03-12-3-l.webp"},
    "kontroll": {"auto": true, "granskad": "…"}}]}],
 "provtentor": ["25-08-28"]}
```
Varje tentauppgift kan ha `orig` och `losning_orig`: `{"sida": 2, "pos": {"y": 0.31, "h": 0.22}}`.
`sida` är sidan i tentans `original.uppgift` respektive `original.losning`, där 1 är första sidan. `pos`
anger var uppgiften står på den sidan. Portalen visar sidan med uppgiften markerad, på samma sätt som en
bokuppgift (DESIGN.md 2). Utan position visas texten.

Varje tenta kan ha `original`: `{"uppgift": [sidbilder], "losning": [sidbilder]}`. Det är hela
PDF:en sida för sida, och den visas med "Visa originalet". En tenta med `inlast: false` har bara
`id`, `datum`, `original` och `uppgifter: []`. Uppgifterna kommer när AI:n har delat upp tentan.

Ändring mot 1MA350: metodkorten ersätts av Tentakärnans metoder; `metoder` på en tentauppgift är id:n på
metoderna där den används (sätts av sammanställningen ur `tentor` i karna.json). `kurs` visar
om tentan kommer från en annan kurs. `kurs` är bara koden som står tryckt på tentan, annars `null`
(sammanställningen tar bort en kod som saknas i tentans textlager, BESLUT 2026-11-07). `provtentor` får aldrig förekomma i exempel.

### karna.json
```json
{"grupper": [{"rubrik": "Vektorer, linjer och plan", "metoder": ["M1", "M2"]}],
 "metoder": [{"id": "M19", "namn": "Determinant: nolla under diagonalen …",
   "avsnitt": ["7.2", "7.3"], "nar": "…", "givet": "…", "sokt": "…",
   "steg": ["…"], "varfor": {"text": "…", "kalla": {"ruta": "Sats 7.8"}},
   "fallgrop": "…", "fallor_fran_dig": [],
   "exempel": {"uppgift": "…", "steg": [ "<steg, se mattetillägget>" ], "svar": "…", "kalla": {"egen": true}},
   "ova": ["7.5", "7.9"], "tentor": [{"tenta": "24-03-12", "nr": "6"}],
   "videor": [{"video": "<id>", "tid": "3:20"}], "figur": "<svg>…", "figur3d": {"objekt": […]},
   "kontroll": {"auto": true, "granskad": "…"}}],
 "regler": [{"grupp": "Determinanter", "regel": "$\\det(AB) = \\det A \\det B$", "karna": true, "kalla": {"ruta": "Sats 7.10"},
   "anvands_i": ["M19", "M20"]}]}
```
En post i `metoder` är en metod (`docs/GLOSSARY.md`). **Gamla namnet:** före BESLUT 2026-12-06 hette listorna
`operationer`, både i karna.json (också i grupperna och i granskningarnas filer) och på tentauppgifterna. Bygget och
portalen läser det gamla namnet som `metoder` (`metoder` gäller om båda finns); allt som skrivs nu har `metoder`.
Räknarna i `karna-kontroll.json` och `karna-kapitel-kontroll.json` heter också `metoder` (gamla filer: `operationer`).

En regel i `regler`: `grupp` (ämnet), `regel` (formeln), `karna` (en regel att kunna), `kalla` och det valfria
`anvands_i`: id:n på metoderna regeln används i (pluggvy 06, BESLUT 2026-12-06). Bygget tar bort id:n som inte finns
bland `metoder`, dubbletter och fältet om det blir tomt; regler utan fältet går igenom oförändrade och visas utan
raden "Används i". Inget uppdrag i körningen skriver regler i dag (LA2:s är gjorda i chatt).
Räknereglernas vy (pluggvy 11) visar bara formeln, ingen mening om vad regeln säger (Adam 2026-12-07). Gamla `K<n>`
i `anvands_i` läses som `M<n>` i bygget och på sidan.

Ett steg i `steg` är en text, eller ett objekt `{"text": "…", "varfor": "…", "fallgrop": "…"}` där `varfor` och
`fallgrop` är valfria (pluggvy 08). Pluggvyn visar dem vid steget i tidslinjen; text-steg visas som förut. Ett
objektsteg utan `text` hoppas över. Metodens `fallgrop` (vanligaste misstaget) och `varfor` gäller hela metoden.
Körningens kontroll av kapitlet (`karna_kapitel_kontroll` i `bygg/grund.py`) släpper igenom objektsteg (förslaget
`docs/forslag/metodtext.md`; före: bara textsteg, ett objektsteg togs bort): ett steg utan `text` tas bort, tomma
`varfor` och `fallgrop` likaså, okända nycklar tas bort.

Ersätter både metodboken och tentakarna.json. `ova` = bokens uppgifter för fliken Öva,
`tentor` = fliken Tenta, `videor` = fliken Titta, avsnitten = fliken Läs.

### karta.json
```json
{"avsnitt": {"5.2": {"typ": "ny|sam|knyt", "forklaring": "…"}},
 "kopplingar": [{"fran": "5.2", "till": "5.3", "sort": "boken|samma_ide", "kalla": {"sida": 166}}]}
```
Bara `sort: "boken"` räknas som fakta och kontrolleras mot bokens text. Kapitelsidan visar en rad per avsnitt
(typprick, titel, `forklaring` på högst ~110 tecken); ett `knyt`-avsnitt visar "knyter ihop" + kopplingarna in.
Avsnittssidans huvudkort visar "Bygger på" (kopplingar med `till` = avsnittet) och "Används i" (`fran` = avsnittet).
Utan karta för kapitlet: bara listan (BESLUT 2026-12-05, B1x). Fälten `viktigt` och filen `begrepp.json` är borttagna
(samma beslut; en gammal `begrepp.json` ignoreras).

### videor.json
```json
{"serier": [{"id": "mansson", "namn": "Jonas Månsson – Linjär algebra", "roll": "kurs|intuition|delkapitel", "url": "…"}],
 "videor": [{"id": "<youtube-id>", "serie": "mansson", "titel": "…", "langd": "17:01", "avsnitt": ["2.7"],
   "nedslag": [{"tid": "11:13", "etikett": "Minnesregel", "avsnitt": "2.7", "verifierad": true}],
   "utanfor_kursen": false}]}
```
`roll` läses varken av sidan eller av `validera.py` i dag. `roll: "delkapitel"` var tänkt för videor från
videosökningen; videosökets förslag ligger i stället i `innehall/videor-kap<N>` (Videoförslag, nedan).
Tidsstämplar visas bara om `verifierad`. Valfritt `bild`: YouTubes miniatyr som `data:image/jpeg;base64,…`
(160×90, `bygg/videor.py bilder`). Utan bild visar portalen en grå ruta.

### Videoförslag (PLAN 6.3, BESLUT 2026-11-24)
Portalens databas, samling `innehall`, dokument `videor-kap<N>` (skrivs av körningen, aldrig av portalen):
```json
{"typ": "videor", "kapitel": "3", "sokt": "<ISO>", "tomma": ["3.5"], "tomma_skal": {"3.5": "Ingen video om …"},
 "videor": [{"id": "<youtube-id>", "titel": "…", "kanal": "…", "avsnitt": ["3.2"], "skal": "…",
             "langd": "12:40", "kalla": "katalog|kurs|intuition|webb", "foreslagen": "<ISO>", "kontrollerad": true,
             "bild": "data:image/jpeg;base64,…"}]}
```
Portalens dokument `portal/videor` (skrivs av portalen, läses av körningen):
`{"beslut": {"<id>": {"lage": "godkand|borttagen|forslag", "t": "<ISO>"}}, "sok": {"3": "<ISO>"}}`.
Förslag visas bara på avsnittssidan tills de är godkända; ett id som en gång föreslagits föreslås aldrig igen.
`tomma_skal` = ett skäl (högst 200 tecken) per tomt avsnitt, bara för avsnitt som verkligen blev tomma; ersätts
helt vid varje sökning, som `tomma`. `kontrollerad: true` = titel, kanal och längd hämtade från YouTube-API:t.
`kanal_osaker: true` (och ingen `kontrollerad`) = reservläge, API:t svarade inte; agentens värden behölls.
Mellanresultat i Mina kurser: `videor-kap<N>`, `videologg` (träffar, missar, sökningar) och `videokatalog`:
```json
{"hamtad": "<ISO>", "kallor": [{"url": "https://www.youtube.com/@namn", "antal": 27}],
 "videor": [{"id": "<youtube-id>", "titel": "…", "kanal": "…", "langd": "10:15"}]}
```
`videokatalog` = kursens egna videor (spellista eller kanal ur `lankar.videor`), hämtade av `videor.py katalog`
och omhämtade när de är äldre än 30 dagar. Den ligger inte i kursdatan och inte i portalen.
`videounderlag` (skrivs av `videor.py kor`, BESLUT 2026-11-29) = det videosöket behöver ur kursen, så att en körning
med `del: videor` slipper filerna: `{"kurs": {"namn", "installningar"}, "lankar": {"videor": […]},
"struktur": {"kapitel": [{"nr", "avsnitt": [{"nr", "titel"}]}]}, "inbyggda": [{"id", "avsnitt"}]}`.
`videologg.sokord` = `{"<avsnitt>": "<engelska begrepp>"}`, skrivna en gång av körningen.

## Mattetillägget

Fält som bara finns i mattekurser och som har egen rendering:

- `steg[].gor` (en mening), `kedja` (matriskedja `[[…]]{r2 − 2r1} ∼ [[…]]`),
  `rakning` (`[{"etikett", "v", "h"}]`, uppradat vid =), `varning`, `varfor` (hopfällt).
- `fall` (fallanalys, ett kort per fall) och `svar_fall` (svarstabellen, krävs när ett exempel har fall).
- Exemplen räknas om i sympy av bygget (`karna_sympy` i `bygg/grund.py`).

## Status (artefaktens databas, inte filer)

| Nyckel | Innehåll |
|---|---|
| `avsnitt` | `{ "2.7": {"s": "osaker"|"kan", "datum"} }`, satt av användaren |
| `losta` | `{ "2.13" | "t-24-03-12-3": {"hjalp": bool, "datum"} }` |
| `stjarnor` | `{"<nyckel>": {"d": "<datum>"}}`, nyckel som `uppgift:2.13` eller `op:M3` (gamla `op:K3` läses som `op:M3`) |
| `aktuellt` | senast öppnade vy |
| `samtal/<id>` | chatt per uppgift |
| `logg` | **ny:** `[{"vy", "datum"}]`, vilka vyer som öppnas, för nästa genomgång |

Borttaget mot 1MA350: `kontroller`, `hjalp` (ersatt av `losta.hjalp`), `typer`, `metoder`.

## Påfyllning under bygget (portalens databas)

Grundportalen publiceras innan AI-stegen. Avskrifterna läggs sedan i portalens egen databas,
samlingen `innehall`, och portalen lägger dem över den inbyggda datan utan omladdning. Det sker i
`logik.fyllPa`.

- `innehall/uppgifter-kap<N>` (och `uppgifter-blad-<nyckel>`):
  `{"typ": "uppgifter", "uppgifter": {"<nr>": {…som i uppgifter.json…}}}`.
- `innehall/tenta-<id>`: `{"typ": "tenta", "tenta": {…en tenta som i tentor.json…}}`.
- `innehall/status`: `{"klar": false, "kapitel": [klara, totalt], "tentor": [klara, totalt], "blad": [klara, totalt],
  "kapitel_lista": [{"nr", "klar"}], "avsnitt": ["2.3"]}`. `avsnitt` = inlästa avsnitt i kapitel som inte är klara
  (bygge per avsnitt, BESLUT 2026-11-30; saknas när inget sådant finns). Raden överst i portalen byggs ur den
  (`logik.byggrad`) och försvinner när `klar` är `true`. Vad som är inläst: `logik.inlasta`.
- `portal/byggko` (portalens egen samling, skrivs av portalen och körningen):
  `{"poster": [{"typ": "avsnitt"|"kapitel", "nr"}], "pagar": post|null, "pausad": false, "fel": post|null}`. `pagar` har också
  `startad` (ISO): efter 45 minuter räknar portalen bygget som dött och skriver det som `fel` (`logik.koTyst`, kort 6.6/09).
  En post kan ha `"om": true`: kapitlet görs om (BESLUT 2026-12-22).
  Ett bygge i taget; körningen startar nästa när den är klar, ett fel pausar kön (BYGGKORNING steg 11).

Id:n ändras aldrig: uppgifternas nummer kommer ur boken och tentornas id ur filnamnen. Därför
ligger status, stjärnor och samtal kvar när innehållet fylls på. När allt är klart publiceras
portalen om med allt inbyggt, och dokumenten i `innehall` får ligga kvar. Att lägga dem över
igen ändrar ingenting.


## Portalen i Mina kurser (BESLUT 2026-12-23)

Mina kurser är två filer: `index.html` (listan, uppstarten och bygget) och `kurs.html` (kurssidan utan data, samma mall som
en fristående portal). Kursen visas i en ram i samma fönster på `#p-<kurs>` och `#p-<kurs>/<vy>` (till exempel `#p-la2/a-2.3`).

- `portaler/<kurs>` = `{"data": "<id i fillagret>", "uppdaterad": "<ISO>"}`: filen är `kurs.json` ur `bygg.py`. En ny fil
  visas nästa gång kursen öppnas. Att dokumentet finns är det som gör att kursen öppnas här och inte som egen artefakt.
- `portaler/<kurs>/portal/…`, `/samtal/…`, `/innehall/…`, `/installning/bygg`: samma dokument som i en egen portals databas
  (nedan och ovan), med den här sökvägen framför. Kurssidan når bara sin egen del (`portalDb` i `uppstart/logik.js`).
- `portal` i `bygg/<kurs>` är `#p-<kurs>` här, och länken till artefakten för en portal byggd före 2026-12-23.
- "Ta bort kursen" tar också bort kursens del, datafilen och bilderna som dokumenten och datafilen pekar på.

## Kopplingen till byggkörningen (portalens databas och deklaration)

Portalens knappar "Bygg kapitel N nu" och "Hitta videor" startar byggkörningen med `fire_trigger`. De visas
bara när båda delarna nedan finns (`byggKnapp` och `videoSokRad` i `sida/app.js`). Saknas något syns inget fel,
knapparna finns bara inte.

- `installning/bygg`: `{"trigger": "trig_…", "sida": "<Mina kurser>", "kurs": "<kurs-id>", "motor": "<motorlänk>",
  "modell": "sonnet"}`. `trigger`, `sida` och `kurs` krävs. `modell` är skrivmodellen för "Bygg kapitel N nu".
- Deklarationen: `"mcp": {"servers": [{"server": "Claude Code Remote", "tools": ["fire_trigger"]}]}` utöver
  `db`, `sample` och `assets`.
- Databasens regler: `"db": {"rules": [{"path": "", "read": "owner", "write": "owner"}]}`. Bara ägaren läser och skriver,
  även om sidan delas. Saknas regler läggs de till vid nästa grundbygge; egna regler behålls.

Båda skrivs av byggkörningen (BYGGKORNING steg 4.6, `grund.py koppling`): det som saknas eller är fel
rättas vid varje grundbygge, och det som redan är rätt lämnas orört. Mina kurser har ett eget
`installning/bygg` med `trigger`, `sida` och `motor` men utan `kurs`.

### Varningar (kort 6.7/05, BESLUT 2026-12-02)

Varje post i `kurs.varningar` är ett objekt; ren text är fortfarande tillåten och visas som upplysning.

| Fält | Betydelse |
|---|---|
| `text` | Visas ordagrant. |
| `steg` | Steget i Mina kurser där det rättas: `schema`, `info`, `kursplan` eller `tentor`. Saknas = upplysning (räknas inte i raden på Start, visas under "Om kursen"). Andra värden behandlas som saknade. |
| `amne` | Kort ord i raden ("tentadatum", "tentans upplägg"). Saknas = stegets namn. |
| `tenta` | Bara upplysningar om en viss tenta; visas inte på Start (Gamla tentor märker tentan). |
| `tentadatum` | Bara varningen om tentadatumet: `{"schemat", "minakurser"}` (ÅÅÅÅ-MM-DD). Ger knapparna "Använd …" / "Behåll …" i portalen. |

