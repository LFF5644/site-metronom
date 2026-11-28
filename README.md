# Metronom Live-Fahrplan

Willst selber diese coole Seite bei dir Hosten, dann geh in einen Ordner deiner Wahl beispielsweise '~'
```sh
mkdir rtjscomp && cd rtjscomp
mkdir public/p && cd public/p
git clone git@github.com:LFF5644/site-metronom.git && mv site-metronom metronom
cd ../..
```
Damit exestiert dieses schöne project schonmal, jetzt noch schnell eine beispielhafte rtjscomp configuration:
```sh
nano rtjscomp.json
```
```json
{
	"compress": false,
	"type_dynamics": ["api"],
	"path_aliases": {"":"/p/metronom/index.html"},
	"port_http": 8080,
	"services": ["p/metronom/service"],
	"port_https": 0
}
```
Am ende Fehlt nur noch eine Abhängigkeit die selbst geschriebene `metronom-api` (ist auf [npmjs](//npmjs.com/metronom-api)).
```sh
npm init -y
npm i metronom-api
```

Zum starten des Webservers:
```sh
npx --yes rtjscomp@latest
```
