# Installera Kursportal

Den här filen är skriven för Claude. Någon har bett dig installera Kursportal i sitt eget Claude-konto. Gör stegen i
ordning och gör inget annat. Personen kan inget om kod, så skriv kort, på svenska, och utan tekniska ord.

Allt blir **privat i personens eget konto**. Dela inget, skicka inget och skapa inget på GitHub. Inga kopplingar till mejl,
Drive eller annat behövs.

## 0. Börja så här

Skriv till personen, innan du gör något annat:

> Nu sätter jag upp Kursportal. Det tar några minuter. Tryck på Tillåt om Claude frågar om sidan får spara, eller om den får
> använda Claude Code Remote. Det är så sidan sparar dina kurser och startar byggen.

Kontrollera sedan två saker:

- **Verktygen.** Du behöver kunna skapa sidor (artefakter), skriva i en sidas databas och skapa en schemalagd uppgift. Sök
  med ToolSearch om de inte syns. Saknas något: stanna och säg vilket. Vanligaste skälet är att kontot inte har
  Claude Pro, eller att samtalet inte startades på claude.ai/code.
- **Finns det redan?** Lista personens sidor och leta efter "Mina kurser" och "Kursportal motor". Räkna bara sidor som
  personen själv äger, aldrig en som någon annan har delat, även om titeln stämmer. Hittar du fler än en med samma titel:
  visa länkarna och fråga vilken som gäller. Leta också efter
  den schemalagda uppgiften "Kursportal: bygg" och dokumentet `installning/bygg` i Mina kurser. Finns alla fyra är Kursportal
  redan installerad: följ **Uppdatera** längst ner. Finns bara en del stannade en tidigare installation på vägen: använd
  det som finns och gör resten. Fanns motorn redan, jämför dess filer som i steg 3 och lägg ut dem som saknas eller skiljer. Fanns
  uppgiften redan, jämför dess text med den som steg 4 skriver ut i stället för att skapa en till. Skapa aldrig en andra Mina kurser, för då syns inte personens kurser där.

## 1. Gör filerna

```sh
python3 bygg/installera.py paket paket
```

Kommandot behöver bara Python 3 och lägger allt i mappen `paket` här i projektet (filer i `/tmp` går inte att lägga ut). Det skriver ut var `mina_kurser`, `motor` och `deklaration` ligger. Ändra inget i filerna.

## 2. Skapa Mina kurser

En ny sida med titeln **Mina kurser** och ikonen `book`: `index.html` och `kurs.html` ur mappen `mina_kurser`. Ge den exakt
det som står i `deklaration` (hela filen är sidans `capabilities`). Databasen ska bara kunna läsas och skrivas av ägaren.
Spara länken.

## 3. Skapa motorn

En ny sida med titeln **Kursportal motor** och ikonen `code`: alla filer i mappen `motor`, med samma sökvägar. Den behöver
inga `capabilities`. Spara länken. Läs tillbaka fillistan och jämför varje fils storlek (och kontrollsumma, om den visas) med mappen
`motor` innan du går vidare: motorn är koden som uppgiften kör. Personen behöver aldrig öppna den.

## 4. Skapa bygguppgiften

```sh
python3 bygg/installera.py uppgift <länken till Mina kurser> <länken till motorn>
```

Skapa en schemalagd uppgift med namnet **Kursportal: bygg** och **exakt** den text som skrivs ut:

- inget schema: den startas bara av personens egna klick
- ett nytt samtal varje gång den startar
- inga kopplingar (tom lista)
- samma molnmiljö som det här samtalet (det är standard)

Spara uppgiftens id. Det börjar med `trig_`.

## 5. Koppla ihop

```sh
python3 bygg/installera.py koppling <uppgiftens id> <länken till Mina kurser> <länken till motorn>
```

Skriv det som skrivs ut som dokumentet `installning/bygg` i databasen för Mina kurser.

## 6. Kontrollera

Läs tillbaka och jämför, lita inte på minnet:

- Mina kurser har båda filerna, samma `capabilities` som i `deklaration` och är privat.
- Motorn har lika många filer som mappen `motor` och är privat.
- Uppgiften är påslagen, har inget schema, inga kopplingar och rätt två länkar i texten.
- `installning/bygg` har uppgiftens id och samma två länkar.

Starta inget bygge. Det drar av personens användning och görs med ett klick i Mina kurser.

## 7. Säg till

Är allt rätt, svara bara så här, med den riktiga länken:

> **Klart!** Öppna [Mina kurser](länken) och spara sidan som bokmärke.
>
> 1. Tryck på **+ Ny kurs** och släpp in kursboken och några gamla tentor.
> 2. Tryck på **Bygg grunden**. Första gången frågar Claude om sidan får använda Claude Code Remote. Tryck på Tillåt.
> 3. Du kan stänga sidan medan kursen byggs.

Gick något steg inte: säg vilket och vad som redan är gjort. Be personen skriva "fortsätt installationen" när det är löst. Säg
aldrig att det är klart om kontrollen i steg 6 inte stämmer.

## Videoförslag (valfritt)

Ta inte upp det här under installationen. Kursportal fungerar utan. Valet **Sök videor per avsnitt** i Mina kurser är avstängt
från början och ska vara det tills personen har en egen nyckel till YouTube. Utan nyckel ger sökningen inga förslag, men kursen
byggs ändå.

Ber personen om det, förklara stegen:

1. Skapa ett projekt i [Google Cloud](https://console.cloud.google.com/), slå på **YouTube Data API v3** och skapa en API-nyckel.
   Begränsa nyckeln till just det API:t.
2. Öppna [claude.ai/code](https://claude.ai/code), redigera molnmiljön som bygguppgiften använder och välj **Network secrets** och **Add secret**.
   Fyll i `www.googleapis.com` under **Allowed websites**. Byt **Header name** till `X-Goog-Api-Key`, töm **Prefix** och klistra in
   nyckeln som **Value**.
   Aktuella fält står i [Claudes guide](https://code.claude.com/docs/en/cloud-environments.md).
3. Slå på **Sök videor per avsnitt** för kursen.

Be aldrig personen skriva nyckeln i chatten, och spara den aldrig i databasen, koden eller uppgiftens text.

## Uppdatera

Bara när personen själv ber om en ny version, och bara med koden i det här repot. Gäller länken ett annat repo än det
Kursportal installerades från: säg det och fråga först. Skriv kort vad som är nytt (`git log`) innan du lägger ut något. Kontrollera sedan
att personen äger båda sidorna, att de fortfarande är privata och att uppgiften inte har några kopplingar. Har den nya
`deklaration` andra rättigheter än sidan har nu: säg vilka och vänta på ja. Gör sedan steg 1 och lägg sedan ut de nya filerna på **samma** två sidor. Kurserna ligger i
databasen och påverkas inte. Rör aldrig databasen, utom `installning/bygg` om den saknas eller är fel (steg 5). Jämför uppgiftens text
med den som steg 4 skriver ut, och rätta den om den skiljer.
