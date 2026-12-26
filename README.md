# HealthLog

Personlig helbredslog som PWA. Registrerer i dag mavesmerter (0–10). Statiske filer, ingen backend og intet build-trin.
Data ligger kun i browserens `localStorage` på enheden.

## Udgiv på GitHub Pages

1. Læg filerne i roden af et repository.
2. Vælg **Settings → Pages → Deploy from a branch → main / (root)**.
3. Åbn adressen i Chrome på telefonen, og tryk **Installér**.

Læg aldrig backupfiler i repositoryet. De indeholder helbredsoplysninger.

## Kør lokalt

```
python3 -m http.server 8000
```

Åbn <http://localhost:8000>. Appen virker ikke, hvis `index.html` åbnes direkte som fil.

## Kør tests

```
npm test
```

Kræver Node.js 22 eller nyere, men ingen `npm install`. GitHub kører også testene ved hvert pull request.

## Ved ændringer

- Hæv `VERSION` i `sw.js` ved hver udgivelse. Brugeren får så beskeden "En ny version er klar".
- Tilføj nye filer til `FILES` i `sw.js`, ellers virker de ikke offline.

## Filer

| Fil | Ansvar |
| --- | --- |
| `js/app.js` | Brugerflade og hændelser |
| `js/entries.js` | Validering, fletning, statistik og CSV |
| `js/storage.js` | Læsning og skrivning i `localStorage` |
| `js/pwa.js` | Installation og opdatering |
| `sw.js` | Offline-cache |
| `tests/` | Automatiske tests af `entries.js` og `storage.js` |
| `vendor/chart.umd.js` | Chart.js 4.4.1 |
