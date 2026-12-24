# Kursportal

[English](README.md) · [Så fungerar det](docs/ARCHITECTURE.md) (engelska) · [Utveckling](docs/DEVELOPMENT.md) (engelska)

**Kursportal gör om en mattekurs till en studiesida.** Man laddar upp kursboken, gamla tentor och övningsblad.
Kursportal tar reda på vilka metoder tentorna faktiskt testar och bygger en portal där man kan öva på dem.

![En kort visning av en studieportal: tentametoderna, en metod steg för steg, en tentauppgift och sidan med framsteg](docs/media/kort-en.gif)

*Kursen är påhittad och chattsvaret är ett skrivet exempel.
[Hela videon (58 s)](docs/media/kursportal-sv.mp4) visar också hur en kurs läggs in och byggs, snabbspolat.*

Jag byggde den för att jag behövde den: den började som en studiesida för min egen kurs i linjär algebra, och jag
använder den i kurserna jag läser nu.

## Vad den gör

| | |
|---|---|
| ![Listan med tentametoder, tyngst först](docs/media/karna.png) | **Plugga på det tentorna testar.** Gamla tentor kokas ner till en kort lista med metoder, ordnade efter hur ofta och hur nyligen de kommit. |
| ![En metodsida med 3D-figur](docs/media/metod.png) | **Lär dig varje metod steg för steg.** Alla metoder har steg, vanliga misstag, ett genomräknat exempel och en figur. |
| ![En tentauppgift med chatten bredvid](docs/media/tentauppgift.png) | **Öva på originalet.** Varje uppgift visas på sin egen sida ur tentan eller boken. Chatten kan ge en ledtråd utan att avslöja svaret. |
| ![Startsidan med läget för varje uppgift](docs/media/start.png) | **Se vad som är kvar.** Uppgifter som lösts med hjälp märks, så att man kan göra om dem själv före tentan. |

En kurs läggs in genom att släppa alla filer på ett ställe. Sedan byggs den ett kapitel i taget, när man kommer dit.

## Så fungerar det

1. **Du laddar upp** kursboken, gamla tentor och övningsblad.
2. **Skript förbereder** dem: delar boken och hittar varje uppgift på sidan.
3. **AI skriver** innehållet: skriver av uppgifterna och förklarar metoderna.
4. **Skript kontrollerar** det: granskar datan och räknar om svaren.
5. **Du pluggar** i en portal där bara kursdatan är ny.

Tre saker gör det pålitligt:

- **AI:n skriver innehåll, aldrig kod.** Alla portaler kör samma testade JavaScript. Ett bygge tar bara fram JSON i ett
  [dokumenterat format](docs/DATAFORMAT.md).
- **Det modellen skriver kontrolleras.** Skript kontrollerar strukturen, SymPy räknar om svaren i exemplen och en andra
  modell granskar tentametoderna.
- **Byggena mäts.** En genererad testkurs med känt facit rättar varje bygge. Hela körningen den
  1 december 2026 fick 176 av 176 kontroller rätt.

Valen bakom, och vad som gick fel på vägen, står i [Så fungerar det](docs/ARCHITECTURE.md).

**Byggt med:** vanlig JavaScript, Python, KaTeX, SymPy, Poppler och Playwright. Den ligger som Claude-artefakter, och
Claude-modeller sköter avskrivningen och chatten.

## Byggt med AI, med flit

Claude har skrivit nästan all kod, och det syns i commit-historiken. Min del är att bestämma vad som ska byggas och
varför, välja mellan prototyper, granska ändringar innan de publiceras och använda resultatet när jag pluggar.

Det fungerar bara om felen fångas, så en stor del av projektet är kontroller: enhetstester, klicktester av alla vyer i
en riktig webbläsare, ett test som lägger in fientligt innehåll i varje fält, och den rättade testkursen.

## Använd den för en egen kurs

Det kräver Claude Pro eller högre. Öppna [claude.ai/code](https://claude.ai/code) och klistra in:

> Installera Kursportal i mitt Claude-konto. Hämta https://github.com/AdamBergkvist1/kursportal och följ INSTALLERA.md.
> Skapa de två privata sidorna och den schemalagda uppgiften som beskrivs där. Uppgiften ska bara starta när jag själv
> trycker på Bygg. Dela inget med någon.

Claude sätter då upp privata sidor i det egna kontot enligt [INSTALLERA.md](INSTALLERA.md). Det här är nytt, och hela
vägen är inte provad på någon annans konto än. Byggen drar av den egna Claude-användningen, så börja med tre eller fyra
gamla tentor. Automatiska videoförslag är valfria och kräver en egen YouTube-nyckel.

## Prova på den egna datorn

Det här bygger den påhittade kurs som testerna använder. Det enda som behövs är Python 3, inte ens ett konto.

```sh
python3 bygg/bygg.py tests/fixtur/kurs dist
python3 -m http.server -d dist 8000   # öppna http://localhost:8000
```

Framsteg sparas inte och chatten är avstängd när den körs så här. Testerna beskrivs i
[Utveckling](docs/DEVELOPMENT.md).

## Läget

Den fungerar, och jag använder den i mina egna kurser. Nästa steg är att låta andra installera den.

Inget kursmaterial ingår. Kursböcker och tentor tillhör dem som skrivit dem, så allt i det här repot är påhittat för
testerna och demon.

## Licens

Copyright © 2026 Adam Bergkvist. Licens: [AGPL-3.0](LICENSE). Koden får användas, ändras och delas. Den som sprider en ändrad version, eller kör en som tjänst åt
andra, måste göra källkoden tillgänglig under samma licens. KaTeX och typsnitten i `sida/vendor/` har egna licenser, som
ligger bredvid dem.
