// Reine Rechenlogik ohne DOM und ohne Speicher, damit sie testbar bleibt.
//
// Zutaten mit `einheit` werden in Mengen gezählt. Zutaten ohne Einheit haben im
// Vorrat einen Status: 'da', 'wenig' oder nichts (= fehlt). `inhalt` sagt, wie
// viel g oder ml in einer gezählten Einheit stecken.

export const VERSION = 5;
const GANZE = ['Stück', 'Packung', 'Dose']; // nur ganz kaufbar

export function neuerZustand(daten) {
  const zustand = {
    version: VERSION,
    zutaten: structuredClone(daten.zutaten),
    rezepte: structuredClone(daten.rezepte),
    plan: {},
    vorrat: {},
    abgehakt: {},
    kalender: [], // { id, rezept, tag: 0–6, zeit: 0–2, reste, erledigt }
  };
  for (const rezept of zustand.rezepte) {
    if (rezept.art === 'regelmaessig') zustand.plan[rezept.id] = rezept.proWoche;
  }
  zustand.aufgaben = standardAufgaben(daten);
  // Selbst verwaltete Artikel starten als vorhanden, nicht als Einkauf.
  for (const [id, zutat] of Object.entries(zustand.zutaten)) {
    if (zutat.eigen) zustand.vorrat[id] = 'da';
  }
  return zustand;
}

const runden = (zahl) => Math.round(zahl * 100) / 100;

/** Rechnet eine Rezeptzeile in die Einheit der Zutat um. `null` = keine Menge. */
export function inBasisMenge(zutat, zeile) {
  if (!zutat.einheit || zeile.menge == null) return null;
  if (!zeile.einheit || zeile.einheit === zutat.einheit) return zeile.menge;
  const inhalt = zutat.inhalt?.[zeile.einheit];
  return inhalt ? zeile.menge / inhalt : null;
}

/**
 * Wie oft wird ein Rezept noch zubereitet? Gerichte zählen nur im Kalender,
 * Zwischendurch-Rezepte mindestens so oft wie ihr Wochenbedarf.
 */
export function anzahlGeplant(zustand, rezept) {
  const imKalender = zustand.kalender
    .filter((e) => e.rezept === rezept.id && !e.reste && !e.erledigt).length;
  if (rezept.art === 'gericht') return imKalender;
  return Math.max(zustand.plan[rezept.id] || 0, imKalender);
}

export function einplanen(zustand, rezeptId, tag, zeit) {
  zustand.kalender.push({ id: crypto.randomUUID(), rezept: rezeptId, tag, zeit, reste: false, erledigt: false });
}

/**
 * Dasselbe Gekochte an einem weiteren Termin essen. Alle Termine teilen sich
 * eine `gruppe`; eingekauft wird nur für den ersten.
 */
export function weitereMahlzeit(zustand, eintragId, tag, zeit) {
  const quelle = zustand.kalender.find((e) => e.id === eintragId);
  quelle.gruppe ??= quelle.id;
  zustand.kalender.push({
    id: crypto.randomUUID(), rezept: quelle.rezept, gruppe: quelle.gruppe, tag, zeit, reste: true, erledigt: false,
  });
}

/** Entfernt einen Termin. War es der zum Kochen, übernimmt der nächste derselben Gruppe. */
export function entfernen(zustand, eintragId) {
  const weg = zustand.kalender.find((e) => e.id === eintragId);
  if (!weg) return;
  zustand.kalender = zustand.kalender.filter((e) => e !== weg);
  if (weg.reste || weg.erledigt || !weg.gruppe) return;
  const nachfolger = zustand.kalender.find((e) => e.gruppe === weg.gruppe && !e.erledigt);
  if (nachfolger) nachfolger.reste = false;
}

/**
 * Übernimmt den am PC gespeicherten Stand. Vorrat, Essensplan und die Tage der
 * Aufgaben werden ersetzt; Artikel und Aufgaben, die der PC nicht kennt, bleiben.
 */
export function uebertragungUebernehmen(zustand, daten) {
  const ziel = {}; // ID am PC -> ID hier (gleicher Name, aber separat angelegt)
  for (const [id, artikel] of Object.entries(daten.artikel)) {
    const vorhanden = Object.keys(zustand.zutaten)
      .find((k) => k === id || zustand.zutaten[k].name.toLowerCase() === artikel.name.toLowerCase());
    ziel[id] = vorhanden ?? id;
    if (!vorhanden) zustand.zutaten[id] = { ...artikel, einheit: null, immer: true, eigen: true };
  }
  const neu = {};
  for (const [id, wert] of Object.entries(daten.vorrat)) {
    if (zustand.zutaten[ziel[id] ?? id]) neu[ziel[id] ?? id] = wert;
  }
  const bekannt = new Set(Object.values(ziel));
  for (const [id, wert] of Object.entries(zustand.vorrat)) {
    if (zustand.zutaten[id]?.eigen && !bekannt.has(id)) neu[id] = wert;
  }
  zustand.vorrat = neu;
  zustand.abgehakt = {};
  if (daten.plan) zustand.plan = { ...daten.plan };
  if (daten.kalender) zustand.kalender = structuredClone(daten.kalender);
  for (const [name, tage] of Object.entries(daten.aufgaben ?? {})) {
    let aufgabe = zustand.aufgaben.find((a) => !a.einmalig && a.name === name);
    if (!aufgabe) {
      aufgabe = { id: crypto.randomUUID(), name, einmalig: false, tage: [], erledigt: [] };
      zustand.aufgaben.push(aufgabe);
    }
    aufgabe.tage = [...tage];
  }
  zustand.uebernommen = daten.stand;
}

/** Hakt einen Kalendereintrag ab. Reste verbrauchen keine Zutaten. */
export function eintragKochen(zustand, eintragId) {
  const eintrag = zustand.kalender.find((e) => e.id === eintragId);
  if (!eintrag || eintrag.erledigt) return;
  if (!eintrag.reste) kochen(zustand, eintrag.rezept);
  eintrag.erledigt = true;
}

/** Summiert den Bedarf aller geplanten Rezepte je Zutat. */
export function bedarf(zustand) {
  const summe = new Map();
  for (const rezept of zustand.rezepte) {
    const anzahl = anzahlGeplant(zustand, rezept);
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

/**
 * Was muss gekauft werden? `fehlt: null` = ohne Mengenangabe. Status-Zutaten
 * mit 'wenig' stehen immer auf der Liste, solche mit `immer` auch ungeplant.
 */
export function einkaufsliste(zustand) {
  const geplant = bedarf(zustand);
  const ids = new Set(geplant.keys());
  for (const [id, zutat] of Object.entries(zustand.zutaten)) {
    if (!zutat.einheit && (zutat.immer || zustand.vorrat[id] === 'wenig')) ids.add(id);
  }
  const liste = [];
  for (const id of ids) {
    const zutat = zustand.zutaten[id];
    const eintrag = geplant.get(id) ?? { menge: 0, ohneMenge: false, fuer: new Set() };
    const da = zustand.vorrat[id];
    let fehlt = null;
    if (!zutat.einheit) {
      if (da === 'da') continue;
    } else if (eintrag.menge > 0) {
      fehlt = runden(eintrag.menge - (da || 0));
      if (fehlt <= 0) continue;
      if (GANZE.includes(zutat.einheit)) fehlt = Math.ceil(fehlt);
    } else {
      if (da) continue;
      if (GANZE.includes(zutat.einheit)) fehlt = 1;
    }
    liste.push({
      id,
      name: zutat.name,
      einheit: zutat.einheit,
      kategorie: zutat.kategorie,
      fehlt,
      wenig: da === 'wenig',
      zusaetzlich: fehlt != null && eintrag.menge > 0 && eintrag.ohneMenge,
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
    if (!zutat.einheit) zustand.vorrat[id] = 'da';
    else if (menge > 0) zustand.vorrat[id] = runden((zustand.vorrat[id] || 0) + menge);
  }
  zustand.abgehakt = {};
}

/** Zieht die Zutaten eines zubereiteten Rezepts vom Vorrat ab. */
export function kochen(zustand, rezeptId) {
  const rezept = zustand.rezepte.find((r) => r.id === rezeptId);
  for (const zeile of rezept.zutaten) {
    const menge = inBasisMenge(zustand.zutaten[zeile.zutat], zeile);
    if (menge == null) continue;
    zustand.vorrat[zeile.zutat] = Math.max(0, runden((zustand.vorrat[zeile.zutat] || 0) - menge));
  }
}

export function zahl(wert) {
  return wert.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

export function mengenText(zutat, menge) {
  if (menge == null) return '';
  const mehrzahl = { Packung: 'Packungen', Dose: 'Dosen' };
  return `${zahl(menge)} ${(menge !== 1 && mehrzahl[zutat.einheit]) || zutat.einheit}`;
}

/** Hebt gespeicherte Daten auf den aktuellen Stand, ohne Vorrat und Plan zu verlieren. */
export function migrieren(alt, daten) {
  if (alt.version >= VERSION) return alt;
  const z = structuredClone(alt);
  if (z.version < 2) aufVersion2(z);
  if (z.version < 3) aufVersion3(z);
  if (z.version < 4) aufVersion4(z, daten);
  aufVersion5(z, daten);
  return z;
}

/** Legt eine Zutat aus den Standarddaten an, falls es den Namen noch nicht gibt. */
function zutatErgaenzen(z, daten, id) {
  const neu = daten.zutaten[id];
  const vorhanden = Object.keys(z.zutaten)
    .find((k) => k === id || z.zutaten[k].name.toLowerCase() === neu.name.toLowerCase());
  if (vorhanden) return { id: vorhanden, neu: false };
  z.zutaten[id] = structuredClone(neu);
  return { id, neu: true };
}

/** Käse im Raclette und die ersten Supplemente. */
function aufVersion5(z, daten) {
  const kaese = zutatErgaenzen(z, daten, 'kaese').id;
  for (const rezept of z.rezepte.filter((r) => r.name.toLowerCase() === 'raclette')) {
    if (!rezept.zutaten.some((zeile) => zeile.zutat === kaese)) {
      rezept.zutaten.push({ zutat: kaese, menge: 1, einheit: 'Packung' });
    }
  }
  for (const id of ['vitamin-d', 'vitamin-b12', 'omega-3']) {
    const zutat = zutatErgaenzen(z, daten, id);
    if (zutat.neu) z.vorrat[zutat.id] = 'da';
  }
  z.version = 5;
}

/** Raclette und Haushaltsaufgaben. */
function aufVersion4(z, daten) {
  const rezept = structuredClone(daten.rezepte.find((r) => r.id === 'raclette'));
  if (!z.rezepte.some((r) => r.name.toLowerCase() === 'raclette')) {
    for (const zeile of rezept.zutaten) zeile.zutat = zutatErgaenzen(z, daten, zeile.zutat).id;
    z.rezepte.push(rezept);
  }
  z.aufgaben = standardAufgaben(daten);
  z.version = 4;
}

/** Kalender statt Zähler: Bereits geplante Gerichte landen ab Montag abends. */
function aufVersion3(z) {
  z.kalender = [];
  let tag = 0;
  for (const rezept of z.rezepte.filter((r) => r.art === 'gericht')) {
    for (let nr = 0; nr < (z.plan[rezept.id] || 0); nr++) einplanen(z, rezept.id, tag++ % 7, 2);
    delete z.plan[rezept.id];
  }
  z.version = 3;
}

/** Stück und Packungen, drei Status, Sonnenblumenöl. */
function aufVersion2(z) {
  const gezaehlt = {
    brokkoli: { einheit: 'Stück', inhalt: { g: 400 } },
    moehren: { einheit: 'Stück', inhalt: { g: 100 } },
    sojamilch: { einheit: 'Packung', inhalt: { ml: 1000 } },
    hummus: { einheit: 'Packung' },
    vleisch: { einheit: 'Packung' },
    fladen: { einheit: 'Packung' },
    pesto: { einheit: 'Packung' },
  };
  const teiler = { brokkoli: 400, moehren: 100, sojamilch: 1000 };
  for (const [id, neu] of Object.entries(gezaehlt)) {
    if (!z.zutaten[id]) continue;
    delete z.zutaten[id].stueckGramm;
    Object.assign(z.zutaten[id], neu);
    if (z.vorrat[id] === true) z.vorrat[id] = 1;
    else if (z.vorrat[id] && teiler[id]) z.vorrat[id] = runden(z.vorrat[id] / teiler[id]);
  }
  for (const id of ['haferflocken', 'beeren']) {
    if (z.zutaten[id]) z.zutaten[id].einheit = null;
  }
  for (const [id, zutat] of Object.entries(z.zutaten)) {
    if (zutat.einheit) continue;
    if (z.vorrat[id]) z.vorrat[id] = 'da';
    else delete z.vorrat[id];
  }
  const oel = Object.values(z.zutaten).find((i) => i.name.toLowerCase() === 'sonnenblumenöl');
  if (oel) oel.immer = true;
  else {
    z.zutaten.sonnenblumenoel = { name: 'Sonnenblumenöl', einheit: null, immer: true, kategorie: 'Vorratsschrank' };
  }
  for (const rezept of z.rezepte) {
    for (const zeile of rezept.zutaten) {
      if (zeile.menge == null && ['hummus', 'vleisch', 'fladen', 'pesto'].includes(zeile.zutat)) {
        Object.assign(zeile, { menge: 1, einheit: 'Packung' });
      }
    }
  }
  z.abgehakt = {}; // gemerkte Mengen wären noch in den alten Einheiten
  z.version = 2;
}

// ---------- Aufgaben ----------
// Wiederkehrend: { id, name, einmalig: false, tage: [0–6], erledigt: [Datum] }
// Einmalig:      { id, name, einmalig: true, datum: '' | Datum, erledigt: bool }
// Datum ist immer 'JJJJ-MM-TT' in Ortszeit.

const standardAufgaben = (daten) => daten.aufgaben.map((name, nr) => (
  { id: `aufgabe-${nr}`, name, einmalig: false, tage: [], erledigt: [] }));

export function isoDatum(d) {
  const zwei = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

/** 0 = Montag. */
export const wochentag = (datum) => (new Date(`${datum}T12:00`).getDay() + 6) % 7;

/** Das Datum eines Wochentags in der Woche von `heute`. */
export function datumInWoche(heute, tag) {
  const d = new Date(`${heute}T12:00`);
  d.setDate(d.getDate() - wochentag(heute) + tag);
  return isoDatum(d);
}

export function aufgabenAm(zustand, datum) {
  return zustand.aufgaben.filter((a) => (a.einmalig ? a.datum === datum : a.tage.includes(wochentag(datum))));
}

export const istErledigt = (aufgabe, datum) => (
  aufgabe.einmalig ? aufgabe.erledigt : aufgabe.erledigt.includes(datum));

/** Hakt ab oder nimmt den Haken zurück. Wiederkehrendes ist nächste Woche wieder offen. */
export function abhaken(aufgabe, datum) {
  if (aufgabe.einmalig) aufgabe.erledigt = !aufgabe.erledigt;
  else if (aufgabe.erledigt.includes(datum)) aufgabe.erledigt = aufgabe.erledigt.filter((d) => d !== datum);
  else aufgabe.erledigt = [...aufgabe.erledigt, datum].slice(-30);
}

/** Legt eine Aufgabe auf einen Wochentag; `von` ist der bisherige beim Verschieben. */
export function aufgabeLegen(aufgabe, tag, heute, von) {
  if (aufgabe.einmalig) aufgabe.datum = datumInWoche(heute, tag);
  else aufgabe.tage = [...new Set([...aufgabe.tage.filter((t) => t !== von), tag])].sort();
}

export function aufgabeVomTag(aufgabe, tag) {
  if (aufgabe.einmalig) aufgabe.datum = '';
  else aufgabe.tage = aufgabe.tage.filter((t) => t !== tag);
}

/** Heute fällig, dazu überfällige einmalige Aufgaben. */
export function heuteFaellig(zustand, heute) {
  const ueberfaellig = zustand.aufgaben.filter((a) => a.einmalig && !a.erledigt && a.datum && a.datum < heute);
  return [...ueberfaellig, ...aufgabenAm(zustand, heute)];
}
