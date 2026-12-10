# Kursportal-mall

Bygger en kursportal ur en kurs material: gamla tentor, kursbok eller kompendium, videor,
kursplan och schema. Portalen kokar ner kursen till det viktigaste och hjälper en att lägga upp
plugget. Första versionen är gjord för mattekurser.

Portalen är en Claude-artefakt. En uppstartssida ("Mina kurser") samlar materialet på en sida
(Ny kurs), och bygget körs i molnet en del i taget.

## Läget

Under uppbyggnad. Se `docs/PLAN.md` för vad som är klart och `docs/BESLUT.md` för varför.

## Innehåll

| Mapp | Vad |
|---|---|
| `docs/` | Beslut, byggplan och dataformat |
| `kontroll/` | Kontrollskript för matte: radoperationer, matrisräkning, stegformat (sympy) |
| `bygg/` | `validera.py` (kontroll av dataformatet), `bygg.py` (bygger sidan), `bygg_uppstart.py` (bygger Mina kurser), `motor.py` (motorns filer), `grund.py`, `bok.py`, `bilder.py`, `filer.py`, `tentapos.py`, `tentavikt.py` och `videor.py` (byggkörningens steg, `docs/BYGGKORNING.md`) |
| `sida/` | Portalens sida: `mall.html`, `app.js`, `logik.js`, `matte.js`, `figur3d.js`. `vendor/katex` är KaTeX 0.16.47 (MIT) |
| `uppstart/` | Mina kurser och Ny kurs: `sida.html`, `app.js`, `logik.js`, `pdfstruktur.js` |
| `verktyg/` | Ombygge av en portal utan körning: `ombygg.py`, `jamfor-vyer.js` |
| `tests/` | Tester och en påhittad testkurs i `tests/fixtur/kurs` |

## Regler

- Ingen kursdata i det här repot: inga kursböcker, tentor, sidbilder eller utdrag ur dem.
  Det som har committats ligger kvar i historiken för alltid.
- Kör `gitleaks` innan repot någonsin görs publikt.

## Tester

    pip install -r requirements.txt
    python3 -m unittest discover -s kontroll -v      # kontrollskripten
    python3 -m unittest tests.test_validera tests.test_bygg   # dataformatet och bygget
    node --test tests/*.test.js                      # matte och logik
    python3 bygg/bygg.py tests/fixtur/kurs dist      # bygg testkursen
    node tests/ui/klicktest.js dist                  # klicktest av alla vyer (Playwright)
    node tests/ui/rullning.js dist                   # inga rutor som rullar lodrätt i onödan, dator och telefon
    node tests/ui/varianter.js dist-varianter        # alla vyer i 8 varianter av uppstartens val
    npm install && python3 bygg/bygg_uppstart.py dist-uppstart && node tests/ui/uppstart.js dist-uppstart   # Mina kurser

## Bygga en kurs

    python3 bygg/validera.py <kursmapp>
    python3 bygg/bygg.py <kursmapp> <utmapp>

`<utmapp>/index.html` publiceras som artefakt med förmågorna `db` (status, samtal, logg) och
`sample` (chatten).
