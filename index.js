const DEFAULT_BASE_URL = 'https://www.der-metronom.de';
const PRODUCT = 'metronom';

function normalizeName(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('de-DE').replace(/[^a-z0-9]/g, '');
}

/** Minimal client for the live station data used by der-metronom.de. */
export class MetronomApi {
  constructor({ baseUrl = DEFAULT_BASE_URL, timeoutMs = 10_000 } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.timeoutMs = timeoutMs;
    this.cookies = new Map();
    this.sessionReady = false;
    this.stationsCache = null;
  }

  _saveCookies(response) {
    for (const value of response.headers.getSetCookie?.() ?? []) {
      const pair = value.split(';', 1)[0];
      const separator = pair.indexOf('=');
      if (separator > 0) this.cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
  }

  async _request(path, query) {
    const url = new URL(path, `${this.baseUrl}/`);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value));

    const headers = {
      accept: 'application/json, text/javascript, */*; q=0.01',
      'user-agent': 'metronom-api/1.0 (Node.js)',
      referer: `${this.baseUrl}/`,
      'x-requested-with': 'XMLHttpRequest',
    };
    if (this.cookies.size) {
      headers.cookie = [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    }

    const response = await fetch(url, { headers, signal: AbortSignal.timeout(this.timeoutMs) });
    this._saveCookies(response);
    if (!response.ok) throw new Error(`metronom.de returned HTTP ${response.status} for ${url.pathname}`);

    const body = await response.text();
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(`Unexpected response from metronom.de: ${body.slice(0, 160)}`);
    }
    if (typeof data === 'string') throw new Error(`metronom.de rejected the request: ${data}`);
    return data;
  }

  async _ensureSession() {
    if (this.sessionReady) return;
    const response = await fetch(`${this.baseUrl}/`, {
      headers: { 'user-agent': 'metronom-api/1.0 (Node.js)' },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this._saveCookies(response);
    if (!response.ok) throw new Error(`Could not open metronom.de (HTTP ${response.status})`);
    this.sessionReady = true;
  }

  async _api(query) {
    await this._ensureSession();
    return this._request('/livedata/etc', query);
  }

  async getStations() {
    if (this.stationsCache) return this.stationsCache;
    const data = await this._api({ type: 'stationen', product: PRODUCT });
    if (!Array.isArray(data.bhf)) throw new Error('Unexpected station list returned by metronom.de');
    this.stationsCache = data.bhf;
    return this.stationsCache;
  }

  async findStation(name) {
    const stations = await this.getStations();
    const needle = normalizeName(name);
    const exact = stations.find((station) =>
      normalizeName(station.name) === needle || station.id.toLocaleLowerCase('de-DE') === needle);
    if (exact) return exact;
    const matches = stations.filter((station) => normalizeName(station.name).includes(needle));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) throw new Error(`Station name is ambiguous: ${matches.map((s) => s.name).join(', ')}`);
    throw new Error(`Station not found: ${name}`);
  }

  /** Get live departures for a station name or station ID (for example "AH"). */
  async getDepartures(station = 'Hamburg Hbf') {
    const selected = typeof station === 'string' ? await this.findStation(station) : station;
    if (!selected?.id) throw new TypeError('Pass a station name or a station object with an id');
    return this._api({ type: 'stationsauskunft', bhf: selected.id, product: PRODUCT, api: false });
  }
}

export default MetronomApi;
