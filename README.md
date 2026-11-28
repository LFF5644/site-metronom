# metronom-api

Node.js-Modul und kleine Live-Fahrplan-Seite für metronom. Die Seite benutzt
[lui](https://github.com/L3P3/lui) im Browser und läuft auf
[rtjscomp](https://github.com/L3P3/rtjscomp). Der Server hält die Verbindung
zur metronom-Webseite und liefert Stationsliste und Abfahrten über einen
EventStream an den Browser. Die Seite lädt derzeit `lui.dev.js` aus LUI `@2.3`, wie im
[SquareNumber-Workaround zu LUI #68](https://github.com/LFF5644/site-SquareNumber/commit/23216284651cd67fee466e126ee64ba3d5a5b5a3).

## Fahrplan-Seite starten

Voraussetzung: Node.js 18 oder neuer. Im Projektverzeichnis:

```sh
npx --yes rtjscomp@latest
```

Dann die lokale rtjscomp-Adresse öffnen. Die Startseite liegt in
`public/index.html`. `rtjscomp.json` lädt den Service
`public/web/metronom/service.service.js` und aktiviert dynamische `.api`- sowie
`.events`-Dateien. Beim Einbau in eine bestehende rtjscomp-Seite gehören die
Dateien aus `public/web/metronom/` in den entsprechenden `public/`-Pfad und
`metronom.cjs` ins Arbeitsverzeichnis, aus dem rtjscomp gestartet wird. Der
Service-Eintrag muss in der vorhandenen `rtjscomp.json` ergänzt werden. Die
Kompression ist in diesem Beispiel deaktiviert, damit SSE-Ereignisse sofort
statt gebündelt übertragen werden.

Der Browser hört auf `/web/metronom/get.events`. Der EventStream liefert
`init-id`, `set-stations`, `set-station`, `set-departures` und `set-error`.
Bei der Stationswahl sendet der Browser `set_station` an
`/web/metronom/post.api`. Wie beim Player wird der Client über seine zufällige
ID dem EventStream zugeordnet. Die Abfahrten werden alle drei Minuten
aktualisiert; dieselbe Haltestelle wird für verbundene Clients gemeinsam aus
dem Cache bedient.

## Modul direkt benutzen

Das Modul braucht keine npm-Abhängigkeiten:

```js
import MetronomApi from './index.js';

const metronom = new MetronomApi();
const stations = await metronom.getStations();
console.log(stations);

const hamburg = await metronom.getDepartures('Hamburg Hbf');
console.log(hamburg.abfahrt);
```

`getDepartures()` akzeptiert einen Stationsnamen, eine Stations-ID oder ein
Stationsobjekt aus `getStations()`. Hamburg Hbf hat aktuell die ID `AH`.
Zum Ausprobieren des Moduls:

```sh
npm start
```

Die Antwort enthält `name`, `stand` und `abfahrt`; einzelne Abfahrten enthalten
unter anderem Zeit, Linie, Zugnummer, Ziel und Prognose. Das Modul verwendet
den öffentlichen, aber undokumentierten Website-Endpunkt
`https://www.der-metronom.de/livedata/etc`. Der Anbieter kann ihn ändern.
