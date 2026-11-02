# Kursportal-mall

Bygger en kursportal ur en kurs material: gamla tentor, kursbok eller kompendium, videor,
kursplan och schema. Portalen kokar ner kursen till det viktigaste och hjälper en att lägga upp
plugget. Första versionen är gjord för mattekurser.

Portalen är en Claude-artefakt. En uppstartssida ("Mina kurser") samlar materialet steg för
steg, och bygget körs i molnet en del i taget.

## Läget

Under uppbyggnad. Se `docs/PLAN.md` för vad som är klart och `docs/BESLUT.md` för varför.

## Innehåll

| Mapp | Vad |
|---|---|
| `docs/` | Beslut, byggplan och dataformat |
| `kontroll/` | Kontrollskript för matte: radoperationer, matrisräkning, stegformat (sympy) |
| `sida/` | Portalens sida. `vendor/katex` är KaTeX 0.16.47 (MIT) |

## Regler

- Ingen kursdata i det här repot: inga kursböcker, tentor, sidbilder eller utdrag ur dem.
  Det som har committats ligger kvar i historiken för alltid.
- Kör `gitleaks` innan repot någonsin görs publikt.

## Tester

    pip install -r requirements.txt
    python3 -m unittest discover -s kontroll -v
