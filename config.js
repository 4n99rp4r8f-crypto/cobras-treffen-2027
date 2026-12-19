// Einstellungen der Umfrage. Hier kannst du Texte ändern.
window.CONFIG = {
  TITEL: "Cobras-Treffen 2027",
  TITEL_ZUSATZ: "Lüneburg / Lüneburger Heide",
  UNTERTITEL: "Trag ein, wann du kannst und worauf du Lust hast. Alle sehen live, was für die Gruppe passt. Gereist wird mit dem Auto, geflogen wird nicht.",
  // Nur Tage in diesem Zeitraum sind im Kalender wählbar (Format JJJJ-MM-TT).
  ZEITRAUM_VON: "2027-01-01",
  ZEITRAUM_BIS: "2027-03-31",

  // true = Abstimmung läuft. false = Abstimmung beendet: Formular, Bearbeiten und Löschen sind weg, die Seite zeigt nur noch das Ergebnis.
  ABSTIMMUNG_OFFEN: true,

  // Nur wichtig, wenn die Abstimmung beendet ist:
  // Text unter dem Titel, z. B. "Der Termin steht: 4. bis 7. März 2027 in Lüneburg."
  ERGEBNIS_TEXT: "",
  // Dateiname der Ergebnis-Präsentation, z. B. "ergebnis.html" (leer lassen, solange es keine gibt)
  ERGEBNIS_SEITE: "",

  // Optional: bis wann sollen alle eingetragen haben? (leer lassen für keine Frist)
  FRIST: "",

  // Daten aus deinem eigenen Supabase-Projekt.
  // Solange beides leer ist, läuft die Seite im Demo-Modus (Daten nur in deinem Browser).
  SUPABASE_URL: "https://tetziqpymvjfuvbajhlg.supabase.co",
  SUPABASE_KEY: "sb_publishable_zXtnggrzxp_jIW7qVAPJ2w_gQhrDJFs"
};
