import * as L from './logic.js';

const SCHLUESSEL = 'einkauf-app';
const EINHEITEN = ['', 'g', 'ml', 'Stück', 'Dose', 'Packung', 'TL', 'EL'];
const KATEGORIEN = ['Obst & Gemüse', 'Kühlregal', 'Tiefkühl', 'Konserven & Gläser', 'Brot & Nudeln', 'Vorratsschrank', 'Sonstiges'];
const TITEL = { einkauf: 'Einkauf', planen: 'Planen', vorrat: 'Vorrat', rezepte: 'Rezepte' };

let zustand;
let tab = 'einkauf';
let bearbeitet = null; // Rezept-ID, 'neu' oder null

const inhalt = document.getElementById('inhalt');

function el(tag, eigenschaften = {}, ...kinder) {
  const knoten = document.createElement(tag);
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (name.startsWith('on')) knoten.addEventListener(name.slice(2), wert);
    else if (name in knoten && name !== 'list') knoten[name] = wert;
    else knoten.setAttribute(name, wert);
  }
  knoten.append(...kinder.flat().filter((k) => k != null && k !== false));
  return knoten;
}

function speichern() {
  localStorage.setItem(SCHLUESSEL, JSON.stringify(zustand));
}

function aendern(fn) {
  fn();
  speichern();
  zeichnen();
}

let meldungsTimer;
function melden(text, rueckgaengig) {
  const box = document.getElementById('meldung');
  const schliessen = () => { box.hidden = true; };
  box.replaceChildren(el('span', {}, text));
  if (rueckgaengig) {
    box.append(el('button', { onclick: () => { schliessen(); rueckgaengig(); } }, 'Rückgängig'));
  }
  box.hidden = false;
  clearTimeout(meldungsTimer);
  meldungsTimer = setTimeout(schliessen, 6000);
}

/** Führt eine Änderung aus, die sich per Meldung zurücknehmen lässt. */
function mitRueckgaengig(text, fn) {
  const vorher = structuredClone(zustand);
  aendern(fn);
  melden(text, () => aendern(() => { zustand = vorher; }));
}

const nachKategorie = (eintraege) => {
  const gruppen = new Map();
  for (const eintrag of eintraege) {
    if (!gruppen.has(eintrag.kategorie)) gruppen.set(eintrag.kategorie, []);
    gruppen.get(eintrag.kategorie).push(eintrag);
  }
  const rang = (k) => (KATEGORIEN.indexOf(k) + 1) || KATEGORIEN.length;
  return [...gruppen].sort((a, b) => rang(a[0]) - rang(b[0]));
};

// ---------- Einkauf ----------

function ansichtEinkauf() {
  const liste = L.einkaufsliste(zustand);
  if (!liste.length) {
    return [el('p', { className: 'leer' }, 'Nichts einzukaufen. Unter „Planen“ wählst du Gerichte aus.')];
  }
  const teile = nachKategorie(liste).flatMap(([kategorie, posten]) => [
    el('h2', {}, kategorie),
    el('div', { className: 'karte' }, posten.map(einkaufsZeile)),
  ]);
  const anzahl = liste.filter((p) => p.id in zustand.abgehakt).length;
  if (anzahl) {
    teile.push(el('button', {
      className: 'haupt-knopf breit',
      onclick: () => mitRueckgaengig(`${anzahl} Artikel in den Vorrat gebucht`, () => L.einkaufUebernehmen(zustand)),
    }, `${anzahl} Artikel in den Vorrat buchen`));
  }
  return teile;
}

function einkaufsZeile(posten) {
  const zutat = zustand.zutaten[posten.id];
  const an = posten.id in zustand.abgehakt;
  const menge = [L.mengenText(zutat, posten.fehlt) + (posten.zusaetzlich ? ' + etwas mehr' : ''), posten.wenig && 'wird knapp']
    .filter(Boolean).join(' · ');
  return el('label', { className: `zeile${an ? ' erledigt' : ''}` },
    el('input', {
      type: 'checkbox',
      checked: an,
      onchange: (e) => aendern(() => {
        if (e.target.checked) zustand.abgehakt[posten.id] = posten.fehlt;
        else delete zustand.abgehakt[posten.id];
      }),
    }),
    el('span', { className: 'haupt' },
      el('strong', {}, posten.name),
      menge && el('span', {}, ` · ${menge}`),
      el('span', { className: 'klein' }, posten.fuer.join(', ') || (posten.wenig ? '' : 'immer vorrätig')),
    ),
    // Gekaufte Menge anpassen, z. B. weil die Packung größer ist als der Bedarf.
    an && posten.einheit && el('input', {
      type: 'number', min: 0, step: 'any', inputMode: 'decimal',
      value: zustand.abgehakt[posten.id] ?? '',
      placeholder: posten.einheit,
      'aria-label': `Gekaufte Menge ${posten.name} in ${posten.einheit}`,
      onchange: (e) => { zustand.abgehakt[posten.id] = Number(e.target.value) || 0; speichern(); },
    }),
  );
}

// ---------- Planen ----------

function ansichtPlanen() {
  const gruppe = (art, titel) => [
    el('h2', {}, titel),
    el('div', { className: 'karte' }, zustand.rezepte.filter((r) => r.art === art).map(planZeile)),
  ];
  return [...gruppe('gericht', 'Gerichte'), ...gruppe('regelmaessig', 'Zwischendurch (pro Woche)')];
}

function planZeile(rezept) {
  const anzahl = zustand.plan[rezept.id] || 0;
  const setzen = (n) => aendern(() => { zustand.plan[rezept.id] = Math.max(0, n); });
  return el('div', { className: 'zeile' },
    el('div', { className: 'haupt' },
      el('strong', {}, rezept.name),
      rezept.portionen && el('span', { className: 'klein' }, `${rezept.portionen} Portionen je Mal`),
      el('div', { className: 'knoepfe' },
        el('button', {
          onclick: () => mitRueckgaengig(`${rezept.name}: Zutaten abgezogen`, () => L.kochen(zustand, rezept.id)),
        }, rezept.art === 'gericht' ? 'Gekocht' : 'Gemacht'),
      ),
    ),
    el('div', { className: 'zaehler' },
      el('button', { onclick: () => setzen(anzahl - 1), 'aria-label': `${rezept.name} weniger` }, '−'),
      el('output', {}, String(anzahl)),
      el('button', { onclick: () => setzen(anzahl + 1), 'aria-label': `${rezept.name} mehr` }, '+'),
    ),
  );
}

// ---------- Vorrat ----------

function ansichtVorrat() {
  const zutaten = Object.entries(zustand.zutaten)
    .map(([id, z]) => ({ id, ...z }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return nachKategorie(zutaten).flatMap(([kategorie, eintraege]) => [
    el('h2', {}, kategorie),
    el('div', { className: 'karte' }, eintraege.map(vorratsZeile)),
  ]);
}

function vorratsZeile(zutat) {
  const wert = zustand.vorrat[zutat.id];
  const feld = zutat.einheit
    ? [
        el('input', {
          type: 'number', min: 0, step: 'any', inputMode: 'decimal',
          value: wert || '', placeholder: '0',
          'aria-label': `Vorrat ${zutat.name} in ${zutat.einheit}`,
          // Kein Neuzeichnen, damit der Fokus beim Weitertippen erhalten bleibt.
          onchange: (e) => { zustand.vorrat[zutat.id] = Math.max(0, Number(e.target.value) || 0); speichern(); },
        }),
        el('span', { style: 'width:4.5em' }, zutat.einheit),
      ]
    : el('div', { className: 'status', role: 'group', 'aria-label': `Status ${zutat.name}` },
        [['da', 'Da'], ['wenig', 'Wenig'], [undefined, 'Fehlt']].map(([status, text]) => el('button', {
          className: wert === status ? 'an' : '',
          'aria-pressed': String(wert === status),
          onclick: () => aendern(() => {
            if (status) zustand.vorrat[zutat.id] = status;
            else delete zustand.vorrat[zutat.id];
          }),
        }, text)));
  return el('div', { className: 'zeile' }, el('span', { className: 'haupt' }, zutat.name), feld);
}

// ---------- Rezepte ----------

function ansichtRezepte() {
  if (bearbeitet) return [rezeptFormular()];
  const zeile = (rezept) => el('div', { className: 'zeile' },
    el('details', { className: 'haupt' },
      el('summary', {}, el('strong', {}, rezept.name)),
      el('ul', {}, rezept.zutaten.map((z) => el('li', {},
        [z.menge != null && L.zahl(z.menge), z.einheit, zustand.zutaten[z.zutat].name].filter(Boolean).join(' '),
      ))),
      el('div', { className: 'knoepfe' },
        el('button', { onclick: () => { bearbeitet = rezept.id; zeichnen(); } }, 'Bearbeiten'),
        el('button', {
          onclick: () => mitRueckgaengig(`${rezept.name} gelöscht`, () => {
            zustand.rezepte = zustand.rezepte.filter((r) => r.id !== rezept.id);
            delete zustand.plan[rezept.id];
          }),
        }, 'Löschen'),
      ),
    ),
  );
  return [
    el('div', { className: 'karte' }, zustand.rezepte.map(zeile)),
    el('button', { className: 'haupt-knopf breit', onclick: () => { bearbeitet = 'neu'; zeichnen(); } }, 'Neues Rezept'),
    el('h2', {}, 'Sicherung'),
    el('div', { className: 'knoepfe' },
      el('button', { onclick: exportieren }, 'Daten exportieren'),
      el('button', { onclick: () => document.getElementById('datei').click() }, 'Daten importieren'),
      el('input', { id: 'datei', type: 'file', accept: '.json,application/json', hidden: true, onchange: importieren }),
    ),
  ];
}

function auswahl(werte, gewaehlt, eigenschaften = {}) {
  return el('select', eigenschaften, werte.map(([wert, text]) =>
    el('option', { value: wert, selected: wert === gewaehlt }, text)));
}

function rezeptFormular() {
  const alt = zustand.rezepte.find((r) => r.id === bearbeitet);
  const name = el('input', { value: alt?.name ?? '', required: true });
  const art = auswahl([['gericht', 'Gericht'], ['regelmaessig', 'Zwischendurch']], alt?.art ?? 'gericht');
  const portionen = el('input', { type: 'number', min: 1, value: alt?.portionen ?? '' });
  const proWoche = el('input', { type: 'number', min: 0, value: alt?.proWoche || '' });
  const zeilenBox = el('div');

  const zutatZeile = (z) => {
    const zeile = el('div', { className: 'formzeile' },
      el('input', { list: 'zutatenliste', placeholder: 'Zutat', value: z ? zustand.zutaten[z.zutat].name : '', 'aria-label': 'Zutat' }),
      el('input', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', value: z?.menge ?? '', 'aria-label': 'Menge' }),
      auswahl(EINHEITEN.map((e) => [e, e || '–']), z?.einheit ?? '', { 'aria-label': 'Einheit' }),
      el('button', { type: 'button', 'aria-label': 'Zutat entfernen', onclick: () => zeile.remove() }, '×'),
    );
    return zeile;
  };
  zeilenBox.append(...(alt ? alt.zutaten : [null]).map(zutatZeile));

  const absenden = (e) => {
    e.preventDefault();
    const zutaten = structuredClone(zustand.zutaten);
    const zeilen = [];
    for (const zeile of zeilenBox.children) {
      const [zName, zMenge, zEinheit] = zeile.querySelectorAll('input, select');
      const text = zName.value.trim();
      if (!text) continue;
      const menge = zMenge.value === '' ? null : Number(zMenge.value);
      const einheit = zEinheit.value || null;
      let id = Object.keys(zutaten).find((k) => zutaten[k].name.toLowerCase() === text.toLowerCase());
      const zaehlbar = menge != null && einheit && einheit !== 'TL' && einheit !== 'EL';
      if (!id) {
        id = crypto.randomUUID();
        zutaten[id] = { name: text, einheit: zaehlbar ? einheit : null, kategorie: 'Sonstiges' };
      } else if (zutaten[id].einheit && menge != null && L.inBasisMenge(zutaten[id], { menge, einheit }) == null) {
        melden(`${zutaten[id].name} wird in ${zutaten[id].einheit} gezählt. Bitte diese Einheit verwenden.`);
        return;
      }
      zeilen.push({ zutat: id, menge, einheit });
    }
    const rezept = {
      id: alt?.id ?? crypto.randomUUID(),
      name: name.value.trim(),
      art: art.value,
      portionen: Number(portionen.value) || null,
      proWoche: art.value === 'regelmaessig' ? Number(proWoche.value) || 0 : 0,
      zutaten: zeilen,
    };
    bearbeitet = null;
    aendern(() => {
      zustand.zutaten = zutaten;
      if (alt) zustand.rezepte[zustand.rezepte.indexOf(alt)] = rezept;
      else zustand.rezepte.push(rezept);
      if (rezept.art === 'regelmaessig') zustand.plan[rezept.id] = rezept.proWoche;
    });
  };

  const feld = (text, eingabe) => el('label', { className: 'feld' }, text, eingabe);
  return el('form', { onsubmit: absenden },
    feld('Name', name),
    feld('Art', art),
    feld('Portionen (optional)', portionen),
    feld('Pro Woche (nur Zwischendurch)', proWoche),
    el('h2', {}, 'Zutaten'),
    zeilenBox,
    el('datalist', { id: 'zutatenliste' }, Object.values(zustand.zutaten).map((z) => el('option', { value: z.name }))),
    el('button', { type: 'button', onclick: () => zeilenBox.append(zutatZeile(null)) }, 'Zutat hinzufügen'),
    el('div', { className: 'knoepfe' },
      el('button', { type: 'submit', className: 'haupt-knopf' }, 'Speichern'),
      el('button', { type: 'button', onclick: () => { bearbeitet = null; zeichnen(); } }, 'Abbrechen'),
    ),
  );
}

function exportieren() {
  const blob = new Blob([JSON.stringify(zustand, null, 2)], { type: 'application/json' });
  const link = el('a', {
    href: URL.createObjectURL(blob),
    download: `einkauf-sicherung-${new Date().toISOString().slice(0, 10)}.json`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function importieren(e) {
  const datei = e.target.files[0];
  if (!datei) return;
  try {
    const neu = JSON.parse(await datei.text());
    pruefen(neu);
    mitRueckgaengig('Daten importiert', () => { zustand = L.migrieren(neu); });
  } catch {
    melden('Diese Datei ist keine gültige Sicherung.');
  }
}

/** Wirft, wenn die Daten nicht zur App passen. */
function pruefen(z) {
  const objekt = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const ok = [1, L.VERSION].includes(z?.version) && objekt(z.zutaten) && objekt(z.plan) && objekt(z.vorrat) && objekt(z.abgehakt)
    && Object.values(z.zutaten).every((i) => typeof i.name === 'string' && typeof i.kategorie === 'string')
    && Array.isArray(z.rezepte)
    && z.rezepte.every((r) => typeof r.name === 'string' && r.zutaten.every((i) => z.zutaten[i.zutat]));
  if (!ok) throw new Error('ungültig');
}

// ---------- Start ----------

function zeichnen() {
  const ansichten = { einkauf: ansichtEinkauf, planen: ansichtPlanen, vorrat: ansichtVorrat, rezepte: ansichtRezepte };
  document.getElementById('titel').textContent = TITEL[tab];
  // Aufgeklappte Rezepte und Scrollposition über das Neuzeichnen retten.
  const scroll = window.scrollY;
  inhalt.replaceChildren(...ansichten[tab]());
  window.scrollTo(0, scroll);
  for (const knopf of document.querySelectorAll('nav button')) {
    knopf.classList.toggle('an', knopf.dataset.tab === tab);
  }
}

async function start() {
  const gespeichert = localStorage.getItem(SCHLUESSEL);
  if (gespeichert) {
    zustand = L.migrieren(JSON.parse(gespeichert));
    speichern();
  } else {
    zustand = L.neuerZustand(await (await fetch('data/rezepte.json')).json());
    speichern();
  }
  for (const knopf of document.querySelectorAll('nav button')) {
    knopf.addEventListener('click', () => {
      tab = knopf.dataset.tab;
      bearbeitet = null;
      window.scrollTo(0, 0);
      zeichnen();
    });
  }
  zeichnen();
  navigator.storage?.persist?.();
  // Lokal ohne Service Worker, sonst zeigt der Cache alte Dateien.
  if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) navigator.serviceWorker.register('sw.js');
}

start();
