import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById("app");

let aufgaben = [];   // [{nr, frage, ergebnis, punkte, nummer}]
let aktuell = 0;     // Index in aufgaben

const ENDGUELTIG = ["richtig", "richtig_korrigiert", "falsch", "unbekannt"];

// ---------------------------------------------------------------- Hilfen
function zeige(vorlage) {
  const knoten = document.getElementById(vorlage).content.cloneNode(true);
  app.replaceChildren(knoten);
  return app;
}
const feld = (name) => app.querySelector(`[data-feld="${name}"]`);
const aktion = (name) => app.querySelector(`[data-aktion="${name}"]`);

function heuteText() {
  return new Intl.DateTimeFormat("de-AT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Vienna" })
    .format(new Date());
}

function seltenheitName(punkte) {
  if (punkte >= 9) return "Legendär";
  if (punkte >= 7) return "Sehr selten";
  if (punkte >= 5) return "Selten";
  if (punkte >= 3) return "Bekannt";
  return "Offensichtlich";
}

function summe() {
  return aufgaben.reduce((s, a) => s + (a.punkte || 0), 0);
}

function fehler(text) {
  app.innerHTML = "";
  const p = document.createElement("p");
  p.className = "hinweis";
  p.textContent = text;
  app.append(p);
}

// ---------------------------------------------------------------- Anmeldung
async function anmelden() {
  const { data } = await db.auth.getSession();
  if (data.session) return;
  const { error } = await db.auth.signInAnonymously();
  if (error) throw error;
}

async function ladeAufgaben() {
  const { data, error } = await db.rpc("heutige_aufgaben");
  if (error) throw error;
  aufgaben = data || [];
}

// ---------------------------------------------------------------- Startseite
function startseite() {
  zeige("t-start");
  feld("datum").textContent = heuteText();
  if (!aufgaben.length) {
    feld("runde").textContent = "Heute keine Runde";
    aktion("spielen").disabled = true;
    return;
  }
  feld("runde").textContent = `Runde Nr. ${aufgaben[0].nummer}`;
  const offen = aufgaben.findIndex((a) => !ENDGUELTIG.includes(a.ergebnis));
  if (offen === -1) {
    feld("knopf").textContent = "Ergebnis ansehen";
  } else if (offen > 0) {
    feld("knopf").textContent = "Weiterspielen";
  }
  aktion("spielen").addEventListener("click", () => {
    if (offen === -1) return endseite();
    aktuell = offen;
    frageseite();
  });
}

// ---------------------------------------------------------------- Aufgabe
function frageseite() {
  const a = aufgaben[aktuell];
  zeige("t-frage");
  feld("schritt").textContent = `Aufgabe ${aktuell + 1} von ${aufgaben.length}`;
  feld("gesamt").textContent = `${summe()} Punkte`;
  feld("frage").textContent = a.frage;

  const balken = feld("balken");
  aufgaben.forEach((_, i) => {
    const s = document.createElement("span");
    if (i <= aktuell) s.className = "an";
    balken.append(s);
  });

  aktion("beenden").addEventListener("click", startseite);

  const form = aktion("abgeben");
  const input = form.querySelector("input");
  input.focus();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const knopf = feld("senden");
    knopf.disabled = true;
    feld("meldung").hidden = true;

    const { data, error } = await db.rpc("antwort_abgeben", { p_position: a.nr, p_eingabe: text });
    knopf.disabled = false;

    if (error) {
      if ((error.message || "").includes("schon beantwortet")) {
        await ladeAufgaben();
        return weiter();
      }
      zeigeMeldung("Das hat nicht geklappt. Bitte versuch es nochmal.");
      return;
    }

    if (!data.endgueltig) {
      zeigeMeldung(data.ergebnis === "mehrdeutig"
        ? "Das passt zu mehreren. Bitte genauer, z. B. mit Vornamen oder Nummer."
        : data.ergebnis === "unklar"
          ? "Das ist nicht eindeutig. Bitte genauer schreiben."
          : "Bitte gib eine Antwort ein.");
      input.select();
      return;
    }

    a.ergebnis = data.ergebnis;
    a.punkte = data.punkte;
    zeigeErgebnis(data);
  });
}

function zeigeMeldung(text) {
  const m = feld("meldung");
  m.textContent = text;
  m.hidden = false;
}

function zeigeErgebnis(data) {
  const input = app.querySelector("input");
  input.readOnly = true;
  feld("senden").hidden = true;
  feld("gesamt").textContent = `${summe()} Punkte`;

  const richtig = data.ergebnis.startsWith("richtig");
  feld("plus").textContent = `+${data.punkte}`;

  if (richtig) {
    feld("seltenheit-text").textContent = seltenheitName(data.punkte);
    const s = feld("seltenheit");
    for (let i = 1; i <= 10; i++) {
      const span = document.createElement("span");
      if (i <= data.punkte) span.className = "an";
      s.append(span);
    }
  } else {
    feld("seltenheit-box").hidden = true;
  }

  const h = feld("haeufigste");
  h.textContent = richtig ? "Häufigste Antwort: " : "Leider falsch. Häufigste Antwort: ";
  const b = document.createElement("b");
  b.textContent = data.haeufigste || "–";
  h.append(b);

  feld("ergebnis").hidden = false;
  const w = feld("weiter");
  const letzte = aktuell === aufgaben.length - 1;
  w.textContent = letzte ? "Ergebnis ansehen" : "Nächste Aufgabe";
  w.hidden = false;
  w.addEventListener("click", weiter);
  w.focus();
}

function weiter() {
  const offen = aufgaben.findIndex((a) => !ENDGUELTIG.includes(a.ergebnis));
  if (offen === -1) return endseite();
  aktuell = offen;
  frageseite();
}

// ---------------------------------------------------------------- Ende
function endseite() {
  zeige("t-ende");
  feld("datum").textContent = heuteText();
  feld("summe").textContent = summe();
  const liste = feld("liste");
  for (const a of aufgaben) {
    const li = document.createElement("li");
    li.textContent = `${a.frage.replace(/\.$/, "")}: `;
    const b = document.createElement("b");
    b.textContent = `${a.punkte || 0} Punkte`;
    li.append(b);
    liste.append(li);
  }
}

// ---------------------------------------------------------------- Start
(async () => {
  try {
    await anmelden();
    await ladeAufgaben();
    startseite();
  } catch (e) {
    console.error(e);
    fehler("Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.");
  }
})();
