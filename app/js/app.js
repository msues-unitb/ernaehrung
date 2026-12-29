import * as L from './logic.js';

const SCHLUESSEL = 'einkauf-app';
const EINHEITEN = ['', 'g', 'ml', 'Stück', 'Dose', 'Packung', 'TL', 'EL'];
const KATEGORIEN = ['Obst & Gemüse', 'Kühlregal', 'Tiefkühl', 'Konserven & Gläser', 'Brot & Nudeln', 'Vorratsschrank', 'Zwischendurch', 'Tee & Getränke', 'Drogerie & Kosmetik', 'Supplemente', 'Haushalt', 'Sonstiges'];
const ARTIKEL_KATEGORIEN = ['Zwischendurch', 'Tee & Getränke', 'Drogerie & Kosmetik', 'Supplemente', 'Haushalt', 'Vorratsschrank', 'Sonstiges'];
const TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const ZEITEN = ['morgens', 'mittags', 'abends'];
const TITEL = { einkauf: 'Einkauf', planen: 'Planen', vorrat: 'Vorrat', rezepte: 'Rezepte', aufgaben: 'Aufgaben' };

let zustand;
let tab = 'einkauf';
let bearbeitet = null; // Rezept-ID, 'neu' oder null
let gewaehlt = null; // { rezept }, { eintrag } oder { weitere }: angetippt im Kalender
let standard; // Inhalt von data/rezepte.json
let uebertragung = null; // am PC gespeicherter Vorrat, falls vorhanden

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

/** Bietet den am PC gespeicherten Vorrat an, bis er einmal übernommen wurde. */
function uebertragungsHinweis() {
  if (!uebertragung || zustand.uebernommen === uebertragung.stand) return null;
  return el('button', {
    className: 'haupt-knopf breit',
    onclick: () => mitRueckgaengig('Stand vom PC übernommen', () => L.uebertragungUebernehmen(zustand, uebertragung)),
  }, 'Stand vom PC übernehmen (ersetzt Vorrat und Planung)');
}

function ansichtEinkauf() {
  const liste = L.einkaufsliste(zustand);
  if (!liste.length) {
    return [uebertragungsHinweis(), el('p', { className: 'leer' }, 'Nichts einzukaufen. Unter „Planen“ wählst du Gerichte aus.')].filter(Boolean);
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
  return [uebertragungsHinweis(), ...teile].filter(Boolean);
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
  return [
    ...kalenderAnsicht(),
    el('h2', {}, 'Zwischendurch'),
    el('div', { className: 'karte' },
      artikelListe().filter((z) => z.kategorie === 'Zwischendurch').map(vorratsZeile),
    ),
    artikelFormular('Zwischendurch'),
  ];
}

/** Legt das Gewählte bzw. Gezogene in ein Feld des Kalenders. */
function ablegen(was, tag, zeit) {
  aendern(() => {
    if (was.aufgabe) {
      const aufgabe = zustand.aufgaben.find((x) => x.id === was.aufgabe);
      L.aufgabeLegen(aufgabe, tag, heute(), was.von);
      gewaehlt = null;
      return;
    }
    if (was.weitere) {
      L.weitereMahlzeit(zustand, was.weitere, tag, zeit); // bleibt aktiv für weitere Felder
      return;
    }
    if (was.rezept) L.einplanen(zustand, was.rezept, tag, zeit);
    else Object.assign(zustand.kalender.find((e) => e.id === was.eintrag) ?? {}, { tag, zeit });
    gewaehlt = null;
  });
}

/**
 * Macht einen Knopf antippbar und ziehbar. Eigene Pointer-Events, weil das
 * HTML-Drag-and-Drop auf Android nicht mit dem Finger funktioniert.
 */
function ziehbar(knopf, was) {
  let start = null;
  let schatten = null;
  let gezogen = false;
  const zielUnter = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-tag]');
  const markieren = (ziel) => {
    for (const feld of document.querySelectorAll('[data-tag]')) feld.classList.toggle('ziel', feld === ziel);
  };
  const beenden = () => {
    schatten?.remove();
    schatten = null;
    start = null;
    markieren(null);
  };
  knopf.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY };
    gezogen = false;
    knopf.setPointerCapture(e.pointerId);
  });
  knopf.addEventListener('pointermove', (e) => {
    if (!start) return;
    if (!schatten) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
      gezogen = true;
      schatten = el('div', { className: 'schatten' }, knopf.textContent);
      document.body.append(schatten);
    }
    schatten.style.left = `${e.clientX}px`;
    schatten.style.top = `${e.clientY}px`;
    // Am Rand mitscrollen, falls der Kalender nicht ganz sichtbar ist.
    if (e.clientY < 60) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 12);
    markieren(zielUnter(e));
  });
  knopf.addEventListener('pointerup', (e) => {
    const ziel = schatten && zielUnter(e);
    beenden();
    if (ziel) ablegen(was, Number(ziel.dataset.tag), Number(ziel.dataset.zeit ?? 0));
  });
  knopf.addEventListener('pointercancel', beenden);
  knopf.addEventListener('click', (e) => {
    e.stopPropagation();
    if (gezogen) return;
    const schonGewaehlt = gewaehlt && ['rezept', 'eintrag', 'aufgabe', 'von'].every((k) => gewaehlt[k] === was[k]);
    gewaehlt = schonGewaehlt ? null : was;
    zeichnen();
  });
  return knopf;
}

function kalenderAnsicht() {
  const rezeptVon = (id) => zustand.rezepte.find((r) => r.id === id);
  const heute = (new Date().getDay() + 6) % 7;

  const vorlagen = el('div', { className: 'vorlagen' }, zustand.rezepte.map((r) => ziehbar(el('button', {
    className: `chip ${r.art}${gewaehlt?.rezept === r.id ? ' an' : ''}`,
  }, r.name), { rezept: r.id })));

  const aktiv = zustand.kalender.find((e) => e.id === (gewaehlt?.eintrag ?? gewaehlt?.weitere));
  const eintragKnopf = (e) => ziehbar(el('button', {
    className: `chip ${rezeptVon(e.rezept).art}${gewaehlt?.eintrag === e.id ? ' an' : ''}`
      + `${aktiv?.gruppe && e.gruppe === aktiv.gruppe ? ' verwandt' : ''}${e.erledigt ? ' fertig' : ''}`,
  }, `${e.reste ? '↻ ' : ''}${rezeptVon(e.rezept).name}`), { eintrag: e.id });

  const raster = el('div', { className: 'karte kalender' },
    el('span'),
    ZEITEN.map((z) => el('span', { className: 'kopf' }, z)),
    TAGE.flatMap((name, tag) => [
      el('strong', { className: tag === heute ? 'heute' : '' }, name),
      ...ZEITEN.map((zeitName, zeit) => el('div', {
        className: 'feld-zeit',
        'data-tag': String(tag),
        'data-zeit': String(zeit),
        'aria-label': `${name} ${zeitName}`,
        onclick: () => { if (gewaehlt) ablegen(gewaehlt, tag, zeit); },
      }, zustand.kalender.filter((e) => e.tag === tag && e.zeit === zeit).map(eintragKnopf))),
    ]),
  );

  let hinweis = 'In ein Feld ziehen, oder antippen und dann das Feld antippen.';
  if (gewaehlt) hinweis = 'Jetzt ein Feld im Kalender antippen.';
  if (gewaehlt?.weitere) hinweis = 'Tippe alle Felder an, in denen du noch davon isst, dann „Fertig“.';
  const teile = [vorlagen, el('p', { className: 'klein' }, hinweis), raster];

  if (gewaehlt?.weitere) {
    teile.push(el('button', { className: 'haupt-knopf breit', onclick: () => { gewaehlt = null; zeichnen(); } }, 'Fertig'));
  }
  const eintrag = zustand.kalender.find((e) => e.id === gewaehlt?.eintrag);
  if (eintrag) {
    const name = rezeptVon(eintrag.rezept).name;
    teile.push(el('div', { className: 'knoepfe' },
      el('strong', { className: 'ganz' }, `${name}, ${TAGE[eintrag.tag]} ${ZEITEN[eintrag.zeit]}`),
      el('button', {
        className: 'haupt-knopf',
        onclick: () => { gewaehlt = { weitere: eintrag.id }; zeichnen(); },
      }, '+ Weitere Mahlzeit'),
      !eintrag.erledigt && el('button', {
        onclick: () => mitRueckgaengig(eintrag.reste ? `${name} gegessen` : `${name}: Zutaten abgezogen`, () => {
          L.eintragKochen(zustand, eintrag.id);
          gewaehlt = null;
        }),
      }, eintrag.reste ? 'Gegessen' : 'Gekocht'),
      el('button', {
        onclick: () => aendern(() => {
          L.entfernen(zustand, eintrag.id);
          gewaehlt = null;
        }),
      }, 'Entfernen'),
    ));
  }
  if (zustand.kalender.length) {
    teile.push(el('button', {
      className: 'breit',
      onclick: () => mitRueckgaengig('Woche geleert', () => { zustand.kalender = []; gewaehlt = null; }),
    }, 'Woche leeren'));
  }
  return teile;
}

function wochenZeile(rezept) {
  const anzahl = zustand.plan[rezept.id] || 0;
  const setzen = (n) => aendern(() => { zustand.plan[rezept.id] = Math.max(0, n); });
  return el('div', { className: 'zeile' },
    el('div', { className: 'haupt' },
      el('strong', {}, rezept.name),
      el('div', { className: 'knoepfe' },
        el('button', {
          onclick: () => mitRueckgaengig(`${rezept.name}: Zutaten abgezogen`, () => L.kochen(zustand, rezept.id)),
        }, 'Gemacht'),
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

const artikelListe = () => Object.entries(zustand.zutaten)
  .map(([id, z]) => ({ id, ...z }))
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));

function ansichtVorrat() {
  return [
    uebertragungsHinweis(),
    artikelFormular('Tee & Getränke'),
    ...nachKategorie(artikelListe()).flatMap(([kategorie, eintraege]) => [
      el('h2', {}, kategorie),
      el('div', { className: 'karte' }, eintraege.map(vorratsZeile)),
    ]),
  ].filter(Boolean);
}

/** Artikel ohne Rezept, z. B. Knabberzeug, Tee oder Kosmetik. */
function artikelFormular(vorauswahl) {
  const name = el('input', { placeholder: 'Neuer Artikel', required: true, 'aria-label': 'Name des Artikels' });
  const kategorie = auswahl(ARTIKEL_KATEGORIEN.map((k) => [k, k]), vorauswahl, { 'aria-label': 'Kategorie' });
  return el('form', {
    className: 'artikelform',
    onsubmit: (e) => {
      e.preventDefault();
      const text = name.value.trim();
      if (!text) return;
      if (Object.values(zustand.zutaten).some((z) => z.name.toLowerCase() === text.toLowerCase())) {
        melden(`${text} gibt es schon.`);
        return;
      }
      aendern(() => {
        const id = crypto.randomUUID();
        zustand.zutaten[id] = { name: text, einheit: null, kategorie: kategorie.value, immer: true, eigen: true };
        zustand.vorrat[id] = 'da';
      });
    },
  }, name, kategorie, el('button', { type: 'submit', className: 'haupt-knopf' }, 'Hinzufügen'));
}

function artikelLoeschen(artikel) {
  mitRueckgaengig(`${artikel.name} gelöscht`, () => {
    delete zustand.zutaten[artikel.id];
    delete zustand.vorrat[artikel.id];
    delete zustand.abgehakt[artikel.id];
  });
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
  const loeschbar = zutat.eigen
    && !zustand.rezepte.some((r) => r.zutaten.some((z) => z.zutat === zutat.id));
  return el('div', { className: 'zeile' },
    el('span', { className: 'haupt' }, zutat.name),
    feld,
    loeschbar && el('button', { className: 'weg', 'aria-label': `${zutat.name} löschen`, onclick: () => artikelLoeschen(zutat) }, '×'),
  );
}

// ---------- Aufgaben ----------

const heute = () => L.isoDatum(new Date());
const kurzDatum = (datum) => new Date(`${datum}T12:00`)
  .toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });

function hakenZeile(aufgabe, datum, zusatz, ...rechts) {
  const fertig = L.istErledigt(aufgabe, datum);
  return el('div', { className: `zeile${fertig ? ' erledigt' : ''}` },
    el('label', { className: 'haupt haken' },
      el('input', { type: 'checkbox', checked: fertig, onchange: () => aendern(() => L.abhaken(aufgabe, datum)) }),
      el('span', {}, el('strong', {}, aufgabe.name), zusatz && el('span', { className: 'klein' }, zusatz)),
    ),
    rechts,
  );
}

function ansichtAufgaben() {
  const jetzt = heute();
  const faellig = L.heuteFaellig(zustand, jetzt);
  const einmalige = zustand.aufgaben.filter((a) => a.einmalig)
    .sort((a, b) => a.erledigt - b.erledigt || (a.datum || '9').localeCompare(b.datum || '9'));
  const loeschen = (aufgabe) => el('button', {
    className: 'weg',
    'aria-label': `${aufgabe.name} löschen`,
    onclick: () => mitRueckgaengig(`${aufgabe.name} gelöscht`, () => {
      zustand.aufgaben = zustand.aufgaben.filter((x) => x.id !== aufgabe.id);
      gewaehlt = null;
    }),
  }, '×');

  const vorlage = (a) => ziehbar(el('button', {
    className: `chip${a.einmalig ? ' regelmaessig' : ''}${gewaehlt?.aufgabe === a.id && gewaehlt.von === undefined ? ' an' : ''}`,
  }, a.name), { aufgabe: a.id });

  const eintrag = (a, tag, datum) => ziehbar(el('button', {
    className: `chip${a.einmalig ? ' regelmaessig' : ''}${L.istErledigt(a, datum) ? ' fertig' : ''}`
      + `${gewaehlt?.aufgabe === a.id && gewaehlt.von === tag ? ' an' : ''}`,
  }, a.name), { aufgabe: a.id, von: tag });

  // Oben steht nur, was noch keinen Platz hat.
  const offen = zustand.aufgaben.filter((a) => (a.einmalig ? !a.erledigt && !a.datum : !a.tage.length));

  const woche = el('div', { className: 'karte woche' }, TAGE.flatMap((name, tag) => {
    const datum = L.datumInWoche(jetzt, tag);
    return [
      el('strong', { className: datum === jetzt ? 'heute' : '' }, name),
      el('div', {
        className: 'feld-zeit reihe',
        'data-tag': String(tag),
        'aria-label': `Aufgaben ${name}`,
        onclick: () => { if (gewaehlt?.aufgabe) ablegen(gewaehlt, tag); },
      }, L.aufgabenAm(zustand, datum).map((a) => eintrag(a, tag, datum))),
    ];
  }));

  const teile = [
    el('h2', {}, 'Heute'),
    faellig.length
      ? el('div', { className: 'karte' }, faellig.map((a) => hakenZeile(a, a.einmalig ? a.datum : jetzt,
        a.einmalig && a.datum < jetzt ? `überfällig seit ${kurzDatum(a.datum)}` : null)))
      : el('p', { className: 'klein' }, 'Für heute ist nichts eingeplant.'),
    el('h2', {}, 'Diese Woche'),
    el('div', { className: 'vorlagen' }, offen.map(vorlage)),
    !offen.length && el('p', { className: 'klein' }, 'Alles eingeplant.'),
    el('p', { className: 'klein' }, gewaehlt?.aufgabe ? 'Jetzt einen Tag antippen.' : 'Auf einen Tag ziehen, oder antippen und dann den Tag antippen.'),
    woche,
  ];

  const gewaehlte = gewaehlt?.von !== undefined && zustand.aufgaben.find((a) => a.id === gewaehlt.aufgabe);
  if (gewaehlte) {
    const tag = gewaehlt.von;
    const datum = L.datumInWoche(jetzt, tag);
    teile.push(el('div', { className: 'knoepfe' },
      el('strong', { className: 'ganz' }, `${gewaehlte.name}, ${TAGE[tag]}`),
      el('button', {
        className: 'haupt-knopf',
        onclick: () => aendern(() => { L.abhaken(gewaehlte, datum); gewaehlt = null; }),
      }, L.istErledigt(gewaehlte, datum) ? 'Doch offen' : 'Erledigt'),
      el('button', {
        onclick: () => aendern(() => { L.aufgabeVomTag(gewaehlte, tag); gewaehlt = null; }),
      }, 'Vom Tag entfernen'),
      !gewaehlte.einmalig && el('button', {
        onclick: () => { gewaehlt = { aufgabe: gewaehlte.id }; zeichnen(); },
      }, '+ Weiterer Tag'),
      !gewaehlte.einmalig && loeschen(gewaehlte),
    ));
  }

  teile.push(
    el('h2', {}, 'Einmalig'),
    einmalige.length > 0 && el('div', { className: 'karte' }, einmalige.map((a) => hakenZeile(a, a.datum, null,
      el('input', {
        type: 'date', value: a.datum, 'aria-label': `Datum ${a.name}`,
        onchange: (e) => aendern(() => { a.datum = e.target.value; }),
      }),
      loeschen(a),
    ))),
    aufgabenFormular(),
  );
  return teile.filter(Boolean);
}

function aufgabenFormular() {
  const name = el('input', { placeholder: 'Neue Aufgabe', required: true, 'aria-label': 'Name der Aufgabe' });
  const art = auswahl([['einmalig', 'Einmalig'], ['wieder', 'Wiederkehrend']], 'einmalig', { 'aria-label': 'Art' });
  const datum = el('input', { type: 'date', 'aria-label': 'Datum (nur einmalig)' });
  return el('form', {
    className: 'artikelform',
    onsubmit: (e) => {
      e.preventDefault();
      const text = name.value.trim();
      if (!text) return;
      const einmalig = art.value === 'einmalig';
      aendern(() => zustand.aufgaben.push({
        id: crypto.randomUUID(),
        name: text,
        einmalig,
        ...(einmalig ? { datum: datum.value, erledigt: false } : { tage: [], erledigt: [] }),
      }));
    },
  }, name, art, datum, el('button', { type: 'submit', className: 'haupt-knopf' }, 'Hinzufügen'));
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
            zustand.kalender = zustand.kalender.filter((e) => e.rezept !== rezept.id);
          }),
        }, 'Löschen'),
      ),
    ),
  );
  return [
    el('div', { className: 'karte' }, zustand.rezepte.map(zeile)),
    el('h2', {}, 'Immer genug da (pro Woche)'),
    el('div', { className: 'karte' }, zustand.rezepte.filter((r) => r.art === 'regelmaessig').map(wochenZeile)),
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
    mitRueckgaengig('Daten importiert', () => { zustand = L.migrieren(neu, standard); });
  } catch {
    melden('Diese Datei ist keine gültige Sicherung.');
  }
}

/** Wirft, wenn die Daten nicht zur App passen. */
function pruefen(z) {
  const objekt = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const ok = z?.version >= 1 && z.version <= L.VERSION && (z.version < 3 || Array.isArray(z.kalender))
    && (z.version < 4 || Array.isArray(z.aufgaben)) && objekt(z.zutaten) && objekt(z.plan) && objekt(z.vorrat) && objekt(z.abgehakt)
    && Object.values(z.zutaten).every((i) => typeof i.name === 'string' && typeof i.kategorie === 'string')
    && Array.isArray(z.rezepte)
    && z.rezepte.every((r) => typeof r.name === 'string' && r.zutaten.every((i) => z.zutaten[i.zutat]));
  if (!ok) throw new Error('ungültig');
}

// ---------- Start ----------

function zeichnen() {
  const ansichten = {
    einkauf: ansichtEinkauf, planen: ansichtPlanen, vorrat: ansichtVorrat, rezepte: ansichtRezepte, aufgaben: ansichtAufgaben,
  };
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
  standard = await (await fetch('data/rezepte.json')).json();
  const gespeichert = localStorage.getItem(SCHLUESSEL);
  zustand = gespeichert ? L.migrieren(JSON.parse(gespeichert), standard) : L.neuerZustand(standard);
  speichern();
  for (const knopf of document.querySelectorAll('nav button')) {
    knopf.addEventListener('click', () => {
      tab = knopf.dataset.tab;
      bearbeitet = null;
      gewaehlt = null;
      window.scrollTo(0, 0);
      zeichnen();
    });
  }
  zeichnen();
  try {
    uebertragung = await (await fetch('data/uebertragung.json')).json();
    zeichnen();
  } catch {
    // Ohne Datei gibt es nichts zu übernehmen.
  }
  navigator.storage?.persist?.();
  // Lokal ohne Service Worker, sonst zeigt der Cache alte Dateien.
  if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) navigator.serviceWorker.register('sw.js');
}

start();
