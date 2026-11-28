# metronom-api

Kleines Node.js-Modul für die Live-Abfahrten der metronom-Webseite.
Es verwendet den öffentlichen, aber undokumentierten Website-Endpunkt
`/livedata/etc` und braucht keine npm-Abhängigkeiten. Der Anbieter kann den
Endpunkt jederzeit ändern.

## Benutzung

Voraussetzung: Node.js 18 oder neuer.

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

Zum Ausprobieren:

```sh
npm start
```

Die Antwort enthält `name`, `stand` und `abfahrt`. Abfahrten enthalten unter
anderem Zeit, Linie, Zugnummer, Ziel und Prognose. Die Live-Daten können sich
zwischen Aufrufen ändern; das Modul speichert nur die Stationsliste während
der Lebensdauer der Instanz.
