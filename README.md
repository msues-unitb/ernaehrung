# Einkauf & Kochen

PWA für das Handy: Gerichte planen, Vorrat pflegen, Einkaufsliste erhalten.
Reines HTML und JavaScript, kein Build-Schritt.

## Lokal starten

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

- App: http://localhost:8765/app/
- Tests: http://localhost:8765/tests/test.html

## Veröffentlichen

Jeder Push auf `main` veröffentlicht den Ordner `app/` über GitHub Pages
(`.github/workflows/pages.yml`). Einmalig im Repository unter
Settings → Pages → Source „GitHub Actions“ wählen.

## Daten

Alles liegt im Browser des Handys. Sicherung: Rezepte → „Daten exportieren“.

`app/data/rezepte.json` wird nur beim **allerersten** Start geladen. Spätere
Änderungen an der Datei erreichen eine schon benutzte App nicht; Rezepte dann in
der App bearbeiten.

`app/data/uebertragung.json` ist ein einmaliger Stand vom PC (Vorrat, Planung), den die
App zum Übernehmen anbietet. Für eine neue Übertragung `stand` ändern. Die Datei
ist öffentlich.

## Annahmen (in der JSON anpassbar)

- 1 Brokkoli = 400 g, 1 Möhre = 100 g, 1 Packung Sojamilch = 1000 ml
- Hummus, Vleisch, Fladen, Pesto: 1 Packung je Rezept
- Overnight Oats: 100 ml Sojamilch (aus „50–100 ml“)
- Zutaten ohne Einheit haben den Status „da“, „wenig“ oder „fehlt“

Ändert sich das Datenformat, `VERSION` und `migrieren` in `app/js/logic.js`
anpassen, damit installierte Apps ihren Vorrat behalten.
