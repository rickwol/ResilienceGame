# Veerkrachtige Buurt: serious game over energieveerkracht

In dit klassikale spel ontwerpen spelers samen een buurt die crises moet doorstaan. Iedere speler krijgt op zijn telefoon een rol. Het grote scherm toont de buurtkaart, de veerkrachtmeters en de stresstests.

- **7 rollen:** bewoners, woningcorporatie, gemeente, netbeheerder, energiecoöperatie, ondernemer en zorginstelling. Elke rol heeft een eigen budget, een eigen belang en een verborgen doel.
- **4 rondes (2026 → 2040)** van 5 fasen: onderhandelen, investeren, stresstest, score en reflectie.
- **24 maatregelen.** Spelers doen voorstellen op hun telefoon. Een maatregel wordt gebouwd zodra de toezeggingen de kosten dekken en de eigenaar akkoord geeft.
- **Korte versie:** 2 rondes (2030 en 2040) met dubbel budget per ronde, zodat het totale budget gelijk blijft.
- **Nederlands en Engels:** de NL/EN-schakelaar staat bovenaan elk scherm. Iedere speler kiest een eigen taal.
- **Docentenhandleiding** (NL/EN): `handleiding.html`.
- **7 crisiskaarten**, die zwaarder worden naarmate het spel vordert (`SEV` in `model.js`), uur voor uur doorgerekend. De score is functieverlies × duur (de resilience triangle), verdeeld over vier functies: zorg, kwetsbare bewoners, huishoudens en mobiliteit.
- Spelers hebben **geen account** nodig: ze scannen een QR-code en vullen een naam in.

## Installatie

Het spel kan hetzelfde Firebase-project gebruiken als Stroombeurs (`energy-trading-game`). Spellen staan in de database onder eigen sleutels (`vbOwners` en `vbGames`), dus ze zitten Stroombeurs niet in de weg.

1. **Regels samenvoegen.** Open in de Firebase-console **Realtime Database → Regels**. Vervang de inhoud door die van `database.rules.json` en klik **Publiceren**. Dit bestand bevat de Stroombeurs-regels ongewijzigd, plus de regels voor dit spel.
2. **Config.** `config.js` bevat al de config van het Stroombeurs-project. Voor een eigen project plak je daar de eigen `firebaseConfig`, inclusief `databaseURL`. Anoniem inloggen moet aanstaan.
3. **GitHub Pages.**
   1. Deze repository: `rickwol/ResilienceGame`. Het spel komt dan op <https://rickwol.github.io/ResilienceGame/>.
   2. Upload `index.html`, `handleiding.html`, `lang.js`, `app.js`, `model.js`, `config.js`, `database.rules.json` en `README.md`.
   3. Kies **Settings → Pages → Deploy from a branch → main / (root)**.
   4. Het domein `rickwol.github.io` is al toegestaan in Firebase vanwege Stroombeurs. Gebruik je een ander domein, voeg dat dan toe onder **Authentication → Settings → Authorized domains**.

Lokaal testen: draai `python3 -m http.server` in deze map en open <http://localhost:8000>.

## In de les

1. Open de site op de laptop aan de beamer en klik **Nieuw spel starten**. Gebruik steeds dezelfde browser, want die herkent je als spelleider.
2. Spelers scannen de QR-code en vullen een naam in.
3. Kies hoe de rollen worden verdeeld:
   - **Automatisch:** nieuwe spelers gaan naar de rol met de minste spelers.
   - **Spelers kiezen zelf:** maximaal ⌈aantal spelers / 7⌉ per rol.
   - **Ik verdeel zelf:** tik op de rol bij een naam om die te wisselen. Dat kan in elke modus.
4. Klik **Start het spel**. Spelers die later binnenkomen, beheer je onderaan het scherm via **Spelers en rollen**.
5. **Investeren:**
   - Een speler kiest een maatregel en vult in hoeveel zijn rol zelf inlegt.
   - Andere rollen zeggen op hun telefoon een eigen bedrag toe. Dat kan elk bedrag zijn, van 0 tot hun hele budget.
   - De maatregel wordt gebouwd zodra twee dingen kloppen: de toezeggingen dekken de kosten, en de eigenaar van de maatregel geeft akkoord. De eigenaar mag zelf ook 0 inleggen.
   - Wijst de eigenaar af, dan vervalt het voorstel. Rollen zonder spelers hoeven niet akkoord te geven.
   - Wordt er meer toegezegd dan nodig, dan wordt het bedrag naar verhouding verlaagd.
   - Als spelleider kun je zelf kopen met een vrije verdeling per rol, of een voorstel direct uitvoeren.
6. **Rollen rouleren** schuift iedereen één rol door. Dit werkt goed na ronde 2: spelers moeten dan verder bouwen op de keuzes van een ander.
7. **Timer:** zet onder de buurtkaart 3, 5 of 10 minuten. Spelers zien de tijd op hun telefoon. De timer stopt bij een nieuwe fase, maar zet het spel niet zelf door.
8. Geen telefoons beschikbaar? Kies op de startpagina onder **Zonder telefoons, op één scherm** voor 4 of 2 rondes.

## Aanpassen

Rollen, budgetten, maatregelen, crises en het rekenmodel staan in `model.js` (`ACTORS`, `A`, `CR` en `M`). Het model is bewust eenvoudig gehouden:
- 300 huishoudens en twee middenspanningsruimtes van 400 kW;
- de groei van EV's en warmtepompen per ronde staat in `EV` en `HP`;
- bij eilandbedrijf blijft 600 kWh van de buurtbatterij gereserveerd voor kritieke zorg, en 200 kWh van de V2G-bussen (`CARE`, `CAREV2G`);
- de lesvormen staan in `FORMATS`.

De Engelse namen en teksten van rollen, maatregelen en crises staan in `lang.js`. Pas je in `model.js` een tekst aan, wijzig hem dan daar ook.

De getallen zijn indicatief en bedoeld voor het gesprek, niet als netberekening.

## Onderhoud

Je eigen spellen wis je op de startpagina, onder **Mijn spellen in deze browser**. Andere oude spellen verwijder je in de Firebase-console onder `vbGames` en `vbOwners`.

Met hetzelfde Firebase-project delen dit spel en Stroombeurs de limiet van 100 gelijktijdige verbindingen in het gratis abonnement (https://firebase.google.com/pricing).
