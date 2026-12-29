// Reine Rechenlogik ohne DOM und ohne Speicher, damit sie testbar bleibt.
//
// Zutaten mit `einheit` werden in Mengen gezählt. Zutaten ohne Einheit kennen
// im Vorrat nur "da" oder "fehlt".

export function neuerZustand(daten) {
  const zustand = {
    version: 1,
    zutaten: structuredClone(daten.zutaten),
    rezepte: structuredClone(daten.rezepte),
    plan: {},
    vorrat: {},
    abgehakt: {},
  };
  for (const rezept of zustand.rezepte) {
    if (rezept.art === 'regelmaessig') zustand.plan[rezept.id] = rezept.proWoche;
  }
  return zustand;
}

const runden = (zahl) => Math.round(zahl * 100) / 100;

/** Rechnet eine Rezeptzeile in die Einheit der Zutat um. `null` = keine Menge. */
export function inBasisMenge(zutat, zeile) {
  if (!zutat.einheit || zeile.menge == null) return null;
  if (!zeile.einheit || zeile.einheit === zutat.einheit) return zeile.menge;
  if (zeile.einheit === 'Stück' && zutat.einheit === 'g' && zutat.stueckGramm) {
    return zeile.menge * zutat.stueckGramm;
  }
  return null;
}

/** Summiert den Bedarf aller geplanten Rezepte je Zutat. */
export function bedarf(zustand) {
  const summe = new Map();
  for (const rezept of zustand.rezepte) {
    const anzahl = zustand.plan[rezept.id] || 0;
    if (anzahl <= 0) continue;
    for (const zeile of rezept.zutaten) {
      const zutat = zustand.zutaten[zeile.zutat];
      if (!summe.has(zeile.zutat)) {
        summe.set(zeile.zutat, { menge: 0, ohneMenge: false, fuer: new Set() });
      }
      const eintrag = summe.get(zeile.zutat);
      const menge = inBasisMenge(zutat, zeile);
      if (menge == null) eintrag.ohneMenge = true;
      else eintrag.menge = runden(eintrag.menge + menge * anzahl);
      eintrag.fuer.add(rezept.name);
    }
  }
  return summe;
}

/** Was fehlt, um alles Geplante zu kochen? `fehlt: null` = ohne Mengenangabe. */
export function einkaufsliste(zustand) {
  const liste = [];
  for (const [id, eintrag] of bedarf(zustand)) {
    const zutat = zustand.zutaten[id];
    const da = zustand.vorrat[id];
    let fehlt = null;
    if (zutat.einheit && eintrag.menge > 0) {
      fehlt = runden(eintrag.menge - (da || 0));
      if (fehlt <= 0) continue;
    } else if (da) {
      continue;
    }
    liste.push({
      id,
      name: zutat.name,
      einheit: zutat.einheit,
      kategorie: zutat.kategorie,
      fehlt,
      zusaetzlich: fehlt != null && eintrag.ohneMenge,
      fuer: [...eintrag.fuer],
    });
  }
  return liste.sort(
    (a, b) => a.kategorie.localeCompare(b.kategorie, 'de') || a.name.localeCompare(b.name, 'de'),
  );
}

/** Bucht abgehakte Artikel in den Vorrat ein. */
export function einkaufUebernehmen(zustand) {
  for (const [id, menge] of Object.entries(zustand.abgehakt)) {
    const zutat = zustand.zutaten[id];
    if (!zutat) continue;
    if (!zutat.einheit) zustand.vorrat[id] = true;
    else if (menge > 0) zustand.vorrat[id] = runden((zustand.vorrat[id] || 0) + menge);
  }
  zustand.abgehakt = {};
}

/**
 * Zieht ein gekochtes Rezept vom Vorrat ab. Gerichte verschwinden aus dem Plan,
 * regelmäßige Artikel bleiben als Wochenbedarf stehen.
 */
export function kochen(zustand, rezeptId) {
  const rezept = zustand.rezepte.find((r) => r.id === rezeptId);
  for (const zeile of rezept.zutaten) {
    const menge = inBasisMenge(zustand.zutaten[zeile.zutat], zeile);
    if (menge == null) continue;
    zustand.vorrat[zeile.zutat] = Math.max(0, runden((zustand.vorrat[zeile.zutat] || 0) - menge));
  }
  if (rezept.art === 'gericht' && zustand.plan[rezeptId] > 0) zustand.plan[rezeptId] -= 1;
}

export function zahl(wert) {
  return wert.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

export function mengenText(zutat, menge) {
  if (menge == null) return '';
  let text = `${zahl(menge)} ${zutat.einheit}`;
  if (zutat.stueckGramm) text += ` (≈ ${zahl(Math.round((menge / zutat.stueckGramm) * 10) / 10)} Stück)`;
  return text;
}
