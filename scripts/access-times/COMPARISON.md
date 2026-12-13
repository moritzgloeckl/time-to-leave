# POPTIS vs. OpenStreetMap access times

Exit → platform times estimated from the POPTIS route descriptions (`poptis.py`), compared
with the OpenStreetMap table (`build.py`) for the same exit (matched within 60 m) and platform.

- POPTIS exit → platform routes used: 710 for 210 platforms
- Compared with an OSM entrance: 625
- Difference POPTIS − OSM (walking on escalators): median +8 s, median absolute 17 s
- Within 20 s: 351 · within 30 s: 423 · within 60 s: 547 · more than 60 s apart: 78
- POPTIS exits with no OSM entrance within 60 m: 85
- Platforms only POPTIS covers (StopID): 4254 (exit Haltestelle Bus 86A Richtung Breitenlee Arnikaweg und Schienenersatzverkehr Richtung Praterstern), 4269 (exit Haltestelle Bus 86A Richtung Breitenlee Arnikaweg und Schienenersatzverkehr Richtung Praterstern)
- POPTIS platforms not matched to a StopID: 3 (Floridsdorf – U6 Ankunftsbahnsteig; Siebenhirten – U6 Richtung Siebenhirten Ankunftsbahnsteig; Simmering – U3 Richtung Simmering)

POPTIS is written for blind passengers: it follows tactile guide lines, prefers lifts and
starts the escalator route at the lift, so it tends to be somewhat longer than the direct
way a sighted person takes. Large differences are listed below as places to check.

## More than 60 s apart

| Station | StopID | Exit (POPTIS) | POPTIS | OSM | Entrance (OSM) |
| --- | --- | --- | --- | --- | --- |
| Hausfeldstraße | 4279 | Haltestelle Schienenersatzverkehr | 201 / 201 s | 32 / 48 s | Oberes Hausfeld |
| Hausfeldstraße | 4274 | Haltestelle Schienenersatzverkehr | 200 / 200 s | 32 / 48 s | Oberes Hausfeld |
| Hausfeldstraße | 4279 | Haltestelle Straßenbahn 26 Richtung Hausfeldstraße sowie Busse 97A Aspernstraße U Bahn 95B Hirschstetten Ort 85A Hausfeldstraße | 185 / 185 s | 33 / 50 s | Hausfeldstraße |
| Hausfeldstraße | 4274 | Haltestelle Straßenbahn 26 Richtung Hausfeldstraße sowie Busse 97A Aspernstraße U Bahn 95B Hirschstetten Ort 85A Hausfeldstraße | 184 / 184 s | 33 / 50 s | Hausfeldstraße |
| Karlsplatz | 4202 | Oper | 306 / 333 s | 201 / 261 s | Oper |
| Mitte-Landstraße | 4904 | Gigergasse 5 | 181 / 181 s | 76 / 93 s | Landstraßer Hauptstraße |
| Aspernstraße | 4272 | Haltestelle Bus 26A Richtung Kagran | 106 / 106 s | 1 / 1 s | Erzherzog-Karl-Straße |
| Michelbeuern-AKH | 4605 | Anton Baumann Park | 172 / 172 s | 69 / 69 s | Äußerer Währinger Gürtel |
| Karlsplatz | 4202 | Resselpark neben Wiedner Hauptstraße | 206 / 224 s | 109 / 127 s | Karlsplatz |
| Johnstraße | 4925 | Sturzgasse | 178 / 187 s | 81 / 119 s | Sturzgasse |
| Simmering | 4938 | Haltestelle Straßenbahn 11 Richtung Otto Probst Platz und 71 Schottenring sowie N71 Alserstraße Skodagasse und Schienenersatzverkehr Richtung Schlachthausgasse | 143 / 161 s | 47 / 83 s | Simmeringer Hauptstraße |
| Schottenring | 4429 | Herminengasse | 349 / 349 s | 258 / 291 s | Herminengasse |
| Schottentor | 4212 | Haltestelle Straßenbahn 1 Richtung Stefan Fadinger Platz und 71 Richtung Kaiserebersdorf Zinnergasse sowie Linie D Richtung Absberggasse | 229 / 234 s | 138 / 169 s | Universitätsring |
| Schottentor | 4203 | Haltestelle Straßenbahn 1 Richtung Stefan Fadinger Platz und 71 Richtung Kaiserebersdorf Zinnergasse sowie Linie D Richtung Absberggasse | 229 / 234 s | 138 / 169 s | Universitätsring |
| Mitte-Landstraße | 4904 | Landstraßer Hauptstraße | 165 / 165 s | 76 / 93 s | Landstraßer Hauptstraße |
| Simmering | 4938 | Haltestelle Bus 72A Richtung Gasometer | 138 / 156 s | 49 / 85 s | Hasenleitengasse |
| Johnstraße | 4926 | Leopold-Mistinger-Platz | 139 / 139 s | 51 / 99 s | Wasserwelt |
| Johnstraße | 4926 | Kröllgasse | 139 / 139 s | 51 / 99 s | Kröllgasse |
| Zippererstraße | 4935 | Hyblerpark | 115 / 115 s | 27 / 27 s | Hyblerpark |
| Karlsplatz | 4202 | Wiedner Hauptstraße | 228 / 246 s | 143 / 161 s | Wiedner Hauptstraße |
| Zippererstraße | 4940 | Hyblerpark | 111 / 111 s | 27 / 27 s | Hyblerpark |
| Schottentor | 4212 | Haltestelle Straßenbahn 43 Richtung Neuwaldegg und 44 Richtung Maroltinergasse | 212 / 216 s | 128 / 158 s | Universitätsring |
| Schottentor | 4203 | Haltestelle Straßenbahn 43 Richtung Neuwaldegg und 44 Richtung Maroltinergasse | 212 / 216 s | 128 / 158 s | Universitätsring |
| Michelbeuern-AKH | 4624 | Anton Baumann Park | 150 / 150 s | 69 / 69 s | Äußerer Währinger Gürtel |
| Aspernstraße | 4272 | Haltestelle Bus 93A Richtung Kagran | 80 / 80 s | 1 / 1 s | Erzherzog-Karl-Straße |
| Mitte-Landstraße | 4913 | Gigergasse 5 | 154 / 154 s | 76 / 93 s | Landstraßer Hauptstraße |
| Aspernstraße | 4272 | Haltestelle Regionalbus 550 Richtung Hainburg Donau | 111 / 120 s | 33 / 46 s | Aspernstraße |
| Zippererstraße | 4935 | Hyblerpark Eisteichstraße | 150 / 150 s | 73 / 73 s | Eisteichstraße |
| Westbahnhof | 4610 | Gerstnerstraße | 237 / 246 s | 161 / 161 s | Gerstnerstraße |
| Volkstheater | 4909 | Artur Schnitzler Platz | 189 / 189 s | 115 / 153 s | Burggasse |
| Volkstheater | 4908 | Artur Schnitzler Platz | 189 / 189 s | 115 / 153 s | Burggasse |
| Westbahnhof | 4619 | Gerstnerstraße | 234 / 243 s | 161 / 161 s | Gerstnerstraße |
| Zippererstraße | 4940 | Hyblerpark Eisteichstraße | 146 / 146 s | 73 / 73 s | Eisteichstraße |
| Aspernstraße | 4251 | Haltestelle Regionalbus 550 Richtung Hainburg Donau | 106 / 115 s | 33 / 46 s | Aspernstraße |
| Stadion | 4257 | Stadion Center | 122 / 122 s | 50 / 50 s | Olympiaplatz |
| Spittelau | 4627 | Josef Holaubek Platz beim Spittelauer Steg | 104 / 104 s | 32 / 32 s | Josef-Holaubek-Platz |
| Bhf. Meidling | 4615 | Wilhelmstraße | 158 / 176 s | 86 / 113 s | Wilhelmstraße |
| Michelbeuern-AKH | 4605 | Äußerer Währinger Gürtel und Kreuzgasse | 141 / 141 s | 69 / 69 s | Äußerer Währinger Gürtel |
| Neue Donau | 4644 | Strandbäder | 85 / 85 s | 13 / 13 s | Strandbäder |
| Alterlaa | 4631 | Haltestelle Bus 64B Richtung Hetzendorf | 102 / 120 s | 30 / 35 s | Erlaaer Schleife |
| Alterlaa | 4638 | Haltestelle Bus 64B Richtung Hetzendorf | 102 / 120 s | 30 / 35 s | Erlaaer Schleife |
| Karlsplatz | 4421 | Akademiehof Zugang Marktgasse und Schillerplatz | 294 / 330 s | 223 / 229 s | Akademiehof |
| Simmering | 4938 | Haltestelle Bus 72A Richtung Hasenleiten | 120 / 138 s | 49 / 85 s | Hasenleitengasse |
| Karlsplatz | 4416 | Akademiehof Zugang Marktgasse und Schillerplatz | 293 / 329 s | 223 / 229 s | Akademiehof |
| Karlsplatz | 4202 | Karlsplatz - Opernpassage | 113 / 131 s | 183 / 235 s | Kärntner Ring |
| Praterstern | 4112 | Venediger Au und Ausstellungsstraße | 224 / 224 s | 294 / 322 s | Venediger Au |
| Donaustadtbrücke | 4267 | Gehsteig Am Kaisermühlendamm | 111 / 111 s | 41 / 41 s | Effenbergplatz |
| Bhf. Meidling | 4614 | Wilhelmstraße | 156 / 174 s | 86 / 113 s | Wilhelmstraße |
| Karlsplatz | 4202 | Resselpark | 211 / 242 s | 142 / 142 s | Resselpark |
| Praterstern | 4117 | Venediger Au und Ausstellungsstraße | 210 / 210 s | 279 / 302 s | Venediger Au |
| Neulaa | 4135 | Bahnlände und Weidelstraße | 58 / 58 s | 126 / 126 s | Weidelstraße |
| Schottenring | 4408 | Herminengasse | 326 / 326 s | 258 / 291 s | Herminengasse |
| Neulaa | 4132 | Bahnlände und Weidelstraße | 59 / 59 s | 126 / 126 s | Weidelstraße |
| Karlsplatz | 4202 | Akademiehof Zugang Marktgasse und Schillerplatz | 293 / 311 s | 226 / 226 s | Akademiehof |
| Museumsquartier | 4204 | Mariahilferstraße Ecke Getreidemarkt | 147 / 147 s | 80 / 83 s | Mariahilfer Straße |
| Stadion | 4266 | Stadion Center | 127 / 127 s | 60 / 60 s | Olympiaplatz |
| Lina-Loos-Platz | 4273 | Franz-Wels-Gasse | 111 / 111 s | 44 / 44 s | Franz-Wels-Gasse |
| Aspernstraße | 4272 | Haltestelle Bus 22A Richtung Kagran | 102 / 111 s | 35 / 45 s | Aspernstraße |
| Bhf. Meidling | 4615 | Meidlinger Hauptstraße | 150 / 168 s | 85 / 112 s | Meidlinger Hauptstraße |
| Mitte-Landstraße | 4412 | Gigergasse 5 | 76 / 76 s | 12 / 12 s | Landstraßer Hauptstraße |
| Mitte-Landstraße | 4425 | Gigergasse 5 | 76 / 76 s | 12 / 12 s | Landstraßer Hauptstraße |
| Pilgramgasse | 4420 | Rosa Janku Park | 10 / 10 s | 74 / 74 s | Ramperstorffergasse |
| Floridsdorf | 4646 | Franklinstraße und Schloßhofer Straße | 75 / 75 s | 11 / 11 s |  |
| Aspernstraße | 4251 | Haltestelle Bus 26A Richtung Kagran | 109 / 109 s | 45 / 45 s | Erzherzog-Karl-Straße |
| Lina-Loos-Platz | 4273 | im Süd-Westen | 110 / 110 s | 47 / 47 s |  |
| Seestadt | 4277 | Lina-Bo-Bardi-Platz | 118 / 118 s | 55 / 55 s | Lina-Bo-Bardi-Platz |
| Stephansplatz | 4118 | Stephansplatz | 144 / 171 s | 82 / 110 s | Stephansplatz |
| Stadion | 4257 | Krieau | 118 / 118 s | 56 / 56 s | Krieau |
| Lina-Loos-Platz | 4280 | Franz-Wels-Gasse | 106 / 106 s | 44 / 44 s | Franz-Wels-Gasse |
| Seestadt | 4277 | See Promenade | 117 / 117 s | 55 / 55 s | Seestadt Promenade |
| Bhf. Meidling | 4614 | Meidlinger Hauptstraße | 147 / 165 s | 85 / 112 s | Meidlinger Hauptstraße |
| Aspernstraße | 4272 | Haltestelle Bus 84A Richtung Seestadt | 95 / 104 s | 33 / 46 s | Aspernstraße |
| Aspernstraße | 4251 | Haltestelle Bus 22A Richtung Kagran | 97 / 106 s | 35 / 48 s | Aspernstraße |
| Donaumarina | 4268 | Marina Wien Schiffsanlegestation | 116 / 116 s | 55 / 55 s | Donaumarina |
| Mitte-Landstraße | 4913 | Landstraßer Hauptstraße | 137 / 137 s | 76 / 93 s | Landstraßer Hauptstraße |
| Aspernstraße | 4272 | Haltestelle Bus 98A Richtung Eßling Schippanisiedlung | 62 / 62 s | 1 / 1 s | Erzherzog-Karl-Straße |
| Alterlaa | 4631 | Haltestelle Bus 67AB Richtung Alaudagasse | 91 / 109 s | 30 / 35 s | Erlaaer Schleife |
| Alterlaa | 4638 | Haltestelle Bus 67AB Richtung Alaudagasse | 91 / 109 s | 30 / 35 s | Erlaaer Schleife |

## POPTIS exits without an OSM entrance nearby

| Station | StopID | Exit | POPTIS |
| --- | --- | --- | --- |
| ? | 4254 | Haltestelle Bus 86A Richtung Breitenlee Arnikaweg und Schienenersatzverkehr Richtung Praterstern | 48 / 48 s |
| ? | 4254 | Haltestelle Bus 94A Richtung Kagran | 105 / 105 s |
| ? | 4254 | Haltestelle Bus 87A Richtung Hermann Gebauer Straße | 110 / 110 s |
| ? | 4269 | Haltestelle Bus 86A Richtung Breitenlee Arnikaweg und Schienenersatzverkehr Richtung Praterstern | 48 / 48 s |
| ? | 4269 | Haltestelle Bus 94A Richtung Kagran | 105 / 105 s |
| ? | 4269 | Haltestelle Bus 87A Richtung Hermann Gebauer Straße | 110 / 110 s |
| Aderklaaer Straße | 4183 | City Gate | 94 / 94 s |
| Aderklaaer Straße | 4188 | City Gate | 94 / 94 s |
| Aspern Nord | 4275 | Haltestelle Bus 95A Richtung Großer Biberhaufen | 222 / 222 s |
| Aspern Nord | 4278 | Haltestelle Bus 95A Richtung Großer Biberhaufen | 222 / 222 s |
| Braunschweiggasse | 4407 | Hörbücherei BSVÖ | 263 / 263 s |
| Braunschweiggasse | 4430 | Hörbücherei BSVÖ | 263 / 263 s |
| Erdberg | 4900 | Kundenzentrum der Wiener Linien | 128 / 128 s |
| Erdberg | 4917 | Kundenzentrum der Wiener Linien | 128 / 128 s |
| Floridsdorf | 4646 | Franz-Jonas-Platz | 135 / 135 s |
| Floridsdorf | 4646 | VIDEBIS Kompetenzzentrum | 403 / 403 s |
| Floridsdorf | 4646 | Hilfsgemeinschaft der Blinden und Sehschwachen Österreichs | 411 / 411 s |
| Friedensbrücke | 4404 | Hilfsgemeinschaft per Straßenbahn | 92 / 92 s |
| Friedensbrücke | 4404 | Hilfsgemeinschaft per Fußweg | 453 / 453 s |
| Friedensbrücke | 4433 | Hilfsgemeinschaft per Straßenbahn | 84 / 84 s |
| Friedensbrücke | 4433 | Hilfsgemeinschaft per Fußweg | 445 / 445 s |
| Hardeggasse | 4253 | Haltestelle Bus 95A Richtung Großer Biberhaufen und N26 Richtung Eßling sowie Schienenersatzverkehr Richtung Aspern Nord | 176 / 176 s |
| Hardeggasse | 4253 | Haltestelle Straßenbahn 25 Richtung Floridsdorf | 181 / 181 s |
| Hardeggasse | 4253 | Haltestelle Straßenbahn 25 Richtung Aspern Oberdorfstraße | 194 / 194 s |
| Hardeggasse | 4253 | Haltestelle Bus 95A Richtung Aspern Nord und N26 Richtung Kagran sowie Schienenersatzverkehr Richtung Praterstern | 202 / 202 s |
| Hardeggasse | 4270 | Haltestelle Bus 95A Richtung Großer Biberhaufen und N26 Richtung Eßling sowie Schienenersatzverkehr Richtung Aspern Nord | 176 / 176 s |
| Hardeggasse | 4270 | Haltestelle Straßenbahn 25 Richtung Floridsdorf | 181 / 181 s |
| Hardeggasse | 4270 | Haltestelle Straßenbahn 25 Richtung Aspern Oberdorfstraße | 194 / 194 s |
| Hardeggasse | 4270 | Haltestelle Bus 95A Richtung Aspern Nord und N26 Richtung Kagran sowie Schienenersatzverkehr Richtung Praterstern | 202 / 202 s |
| Hauptbahnhof | 4105 | Favoritenstraße | 160 / 173 s |
| Hauptbahnhof | 4105 | Laxenburger Straße | 201 / 214 s |
| Hauptbahnhof | 4105 | Favoritenstraße und Südtiroler Platz | 327 / 354 s |
| Hauptbahnhof | 4105 | Canettistraße und Gertrude Fröhlich Sandner Straße | 343 / 370 s |
| Hauptbahnhof | 4105 | Sonnwendgasse und Favoritenstraße | 393 / 420 s |
| Hauptbahnhof | 4124 | Favoritenstraße | 163 / 177 s |
| Hauptbahnhof | 4124 | Laxenburger Straße | 204 / 217 s |
| Hauptbahnhof | 4124 | Favoritenstraße und Südtiroler Platz | 331 / 358 s |
| Hauptbahnhof | 4124 | Canettistraße und Gertrude Fröhlich Sandner Straße | 347 / 374 s |
| Hauptbahnhof | 4124 | Sonnwendgasse und Favoritenstraße | 396 / 423 s |
| Hausfeldstraße | 4274 | Haltestelle Straßenbahn 26 Richtung Strebersdorf Edmund Hawranek Platz | 235 / 235 s |
| Hausfeldstraße | 4274 | Haltestelle Bus 85A Richtung Breitenlee Rautenweg und 95B Richtung Hirschstetten Ort sowie 97A Richtung Breitenlee Schule und N23 Richtung Kagraner Platz | 235 / 235 s |
| Hausfeldstraße | 4279 | Haltestelle Straßenbahn 26 Richtung Strebersdorf Edmund Hawranek Platz | 236 / 236 s |
| Hausfeldstraße | 4279 | Haltestelle Bus 85A Richtung Breitenlee Rautenweg und 95B Richtung Hirschstetten Ort sowie 97A Richtung Breitenlee Schule und N23 Richtung Kagraner Platz | 236 / 236 s |
| Hütteldorfer Straße | 4928 | Louis-Braille-Haus | 287 / 287 s |
| Hütteldorfer Straße | 4933 | Louis-Braille-Haus | 288 / 288 s |
| Jägerstraße | 4641 | Hilfsgemeinschaft per Fußweg | 74 / 74 s |
| Jägerstraße | 4641 | Hilfsgemeinschaft per Straßenbahn | 108 / 108 s |
| Jägerstraße | 4641 | Hilfsgemeinschaft per Bus | 113 / 113 s |
| Jägerstraße | 4650 | Hilfsgemeinschaft per Fußweg | 67 / 67 s |
| Jägerstraße | 4650 | Hilfsgemeinschaft per Straßenbahn | 102 / 102 s |
| Jägerstraße | 4650 | Hilfsgemeinschaft per Bus | 107 / 107 s |
| Kagraner Platz | 4181 | Haltestelle Bus 22A Richtung Kagran | 106 / 106 s |
| Kagraner Platz | 4181 | Haltestelle Bus 22A Richtung Aspernstraße und Schienenersatzverkehr Richtung Leopoldau | 146 / 146 s |
| Kagraner Platz | 4186 | Haltestelle Bus 22A Richtung Kagran | 108 / 108 s |
| Kagraner Platz | 4186 | Haltestelle Bus 22A Richtung Aspernstraße und Schienenersatzverkehr Richtung Leopoldau | 148 / 148 s |
| Krieau | 4258 | Messe Wien Halle D | 110 / 119 s |
| Krieau | 4258 | Trabrennstraße Richtung WU Wien | 120 / 129 s |
| Krieau | 4265 | Messe Wien Halle D | 109 / 118 s |
| Krieau | 4265 | Trabrennstraße Richtung WU Wien | 118 / 127 s |
| Messe-Prater | 4259 | Messe Wien | 174 / 174 s |
| Messe-Prater | 4264 | Messe Wien | 177 / 177 s |
| Ober St. Veit | 4403 | Johann Wilhelm Klein Haus | 354 / 354 s |
| Ober St. Veit | 4434 | Johann Wilhelm Klein Haus | 368 / 368 s |
| Pilgramgasse | 4417 | Pilgramgasse | 28 / 28 s |
| Pilgramgasse | 4420 | Pilgramgasse | 26 / 26 s |
| Schottentor | 4203 | Haltestelle Bus 1A Richtung Stephansplatz sowie N41 Richtung Pötzleinsdorf und N43 Richtung Neuwaldegg | 235 / 235 s |
| Schottentor | 4212 | Haltestelle Bus 1A Richtung Stephansplatz sowie N41 Richtung Pötzleinsdorf und N43 Richtung Neuwaldegg | 235 / 235 s |
| Simmering | 4938 | Haltestelle Regionalbus 272 Richtung Bruck Leitha Bahnhof | 107 / 125 s |
| Simmering | 4938 | Haltestelle Bus Ausstiegsstelle Wien Simmering | 124 / 142 s |
| Spittelau | 4439 | Servicetreff der Wiener Linien | 102 / 111 s |
| Spittelau | 4439 | Guneschgasse | 254 / 254 s |
| Spittelau | 4440 | Servicetreff der Wiener Linien | 107 / 116 s |
| Spittelau | 4440 | Guneschgasse | 252 / 252 s |
| Spittelau | 4627 | Guneschgasse | 223 / 232 s |
| Spittelau | 4627 | Servicetreff der Wiener Linien | 325 / 325 s |
| Spittelau | 4651 | Guneschgasse | 235 / 244 s |
| Spittelau | 4651 | Servicetreff der Wiener Linien | 331 / 331 s |
| Volkstheater | 4206 | Burggasse | 157 / 166 s |
| Volkstheater | 4206 | Artur Schnitzler Platz | 214 / 214 s |
| Volkstheater | 4206 | Weghuber Park | 292 / 292 s |
| Volkstheater | 4209 | Bellariastraße | 195 / 195 s |
| Volkstheater | 4209 | Volksgartenstraße | 292 / 292 s |
| Volkstheater | 4209 | Volksgarten | 306 / 306 s |
| Volkstheater | 4209 | Dr Karl Renner Ring | 306 / 306 s |
| Volkstheater | 4209 | Burgring | 326 / 326 s |
