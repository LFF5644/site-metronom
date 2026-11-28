import MetronomApi from './index.js';

const metronom = new MetronomApi();
const departures = await metronom.getDepartures('Hamburg Hbf');

console.log(`Abfahrten ab ${departures.name} (Stand ${departures.stand}):`);
for (const train of departures.abfahrt ?? []) {
  console.log(`${train.zeit}  ${train.linie} ${train.zug} → ${train.ziel} (${train.prognose})`);
}
