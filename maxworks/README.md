# MaxWorks

Parametrisches 3D-CAD für den PC, im Browser. Aufbau wie bei SolidWorks: Befehlsleiste oben, Feature-Baum links, Modell in der Mitte.

## Starten

Die Dateien müssen über einen Webserver laufen (ein Doppelklick auf `index.html` reicht nicht):

```
cd maxworks
python -m http.server 8000
```

Dann http://localhost:8000 öffnen. Der Geometriekern (23 MB) lädt beim Start.

## Umfang

- **Skizze:** Linie, Mittellinie, Rechtecke, Kreis, Bögen, Vieleck, Langloch, Punkt, Spline, Trimmen, Offset, Ecke runden, Spiegeln, Modellkanten übernehmen; Beziehungen und Bemaßung mit Solver und Anzeige der Freiheitsgrade
- **Features:** Austragen, Rotieren, Pfad, Ausformen (Aufsatz und Schnitt), Bohrungsassistent M3 bis M12, Verrundung, Fase, Wandung, lineares Muster, Kreismuster, Spiegeln, Referenzebene, Formschräge, Text (erhaben oder graviert), Skalieren; Austragen auch dünnwandig, mit Formschräge und bis zu einer Fläche
- **Baugruppen:** Teile einfügen, ziehen, drehen, fixieren, kopieren; Verknüpfungen Deckungsgleich, Konzentrisch, Abstand, Parallel, Senkrecht, Winkel, Tangential, Zahnrad; Bewegung mit Antrieb und Kollisionsprüfung über eine Umdrehung; Teil in der Baugruppe bearbeiten, Kollisionsprüfung, Explosionsansicht, Stückliste (CSV)
- **Normteile:** Zylinderschraube ISO 4762, Mutter ISO 4032, Scheibe ISO 7089 (M3 bis M12), Rillenkugellager vereinfacht, Welle, Rechteckrohr, Winkelprofil, Zahnrad; Schrauben und Muttern wahlweise mit echtem Gewinde
- **Blech und Mechanik:** Evolventen-Zahnrad (auch schräg verzahnt), echtes Innen- und Außengewinde, Basisblech mit Laschen und Abwicklung, Rahmen aus Profilen mit Gehrung und Zuschnittliste, Flächenkontur als DXF
- **Variablen und Konfigurationen:** Formeln in jedem Maß und Zahlenfeld, Varianten mit eigenen Werten und unterdrückten Features
- **Baum:** nachträglich bearbeiten, unterdrücken, umbenennen, verschieben, zurücksetzen
- **Auswerten:** Messen, Masseeigenschaften, Schnittansicht, Druckprüfung (Überhang, Wandstärke, Druckbett, beste Lage), Belastungstest (grobe Finite-Elemente-Rechnung), Foto-Ansicht mit PNG
- **Zeichnung:** A3 mit automatischen und eigenen Maßen, Toleranzen, Schnitt A-A, Einzelheit, Stückliste; PDF, DXF, SVG
- **Per Text:** Beschreibung wird zu normalen Features, auf der Claude-Seite mit Claude, sonst mit einer einfachen Texterkennung
- **Bedienung:** Befehlsring beim Ziehen mit rechts, 3D-Maus über WebHID (ohne Gerät getestet)
- **Dateien:** `.maxworks.json`, STEP lesen und schreiben, STL und 3MF schreiben, Text-STL lesen

Nicht enthalten: Unterbaugruppen, SolidWorks-Dateien (`.sldprt`). Der Belastungstest ersetzt keinen Festigkeitsnachweis. Bohrungen, die über eine Biegung laufen, kann die Abwicklung nicht darstellen. Eigene Zeichnungsmaße hängen an Koordinaten und werden nach Änderungen am Modell gegebenenfalls als „Bezug fehlt“ markiert. Übernommene Modellkanten folgen späteren Modelländerungen nicht.

## Code

| Datei | Aufgabe |
| --- | --- |
| `js/sketch.js` | Skizzenmodell, Solver, Trimmen, Profilerkennung |
| `js/topo.js`, `js/vars.js` | Vektoren und Flächensuche; Formeln, Variablen, Konfigurationen |
| `js/asm.js`, `js/parts.js` | Verknüpfungs-Solver für Baugruppen; Normteile |
| `js/kernel.js`, `js/worker.js` | Feature-Auswertung mit OpenCascade im Web Worker |
| `js/special.js` | Zahnrad, Gewinde, Blech, Abwicklung, Rahmen |
| `js/print.js`, `js/fem.js` | Druckprüfung, Belastungstest |
| `js/drawing.js`, `js/files.js` | Zeichnungsblatt; 3MF, PDF, DXF, SVG |
| `js/recipe.js` | Text zu Features |
| `js/tools.js` | Panels dieser Werkzeuge, Mausgesten, 3D-Maus |
| `js/view.js` | 3D-Ansicht und Auswahl |
| `js/sketchui.js` | Skizzeneditor |
| `js/app.js` | Oberfläche, Befehle, Verlauf, Dateien |

Tests: `test/all.sh` startet alle, je vier gleichzeitig (Kernel, `v3.test.mjs`, Oberfläche `a` bis `i`; braucht Playwright).

Bibliotheken in `vendor/`: three.js 0.188 (MIT), replicad 1.2.2 (MIT), replicad-opencascadejs 1.2.1 (LGPL-2.1, zwei Stellen geändert, siehe Dateikopf).

Schrift in `fonts/`: Inter (OFL 1.1).

## Windows-Programm

`node desktop/build.mjs <arbeitsordner>` baut `MaxWorks-Setup-<version>.exe` (Electron und NSIS). Im Arbeitsordner müssen `electron-v45.8.2-win32-x64.zip` und `node_modules` mit `resedit` liegen, dazu braucht es `unzip`, `makensis` und Playwright. Mit `linux` als zweitem Argument entsteht die Linux-Fassung zum Testen. Der Installer braucht keine Administratorrechte, richtet Startmenü, Desktop-Symbol und die Endung `.maxworks` ein und ist nicht signiert.
