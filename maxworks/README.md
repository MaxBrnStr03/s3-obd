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
- **Baugruppen:** Teile einfügen, ziehen, drehen, fixieren, kopieren; Verknüpfungen Deckungsgleich, Konzentrisch, Abstand, Parallel, Senkrecht, Winkel, Tangential; Teil in der Baugruppe bearbeiten, Kollisionsprüfung, Explosionsansicht, Stückliste (CSV)
- **Normteile:** Zylinderschraube ISO 4762, Mutter ISO 4032, Scheibe ISO 7089 (M3 bis M12), Rillenkugellager vereinfacht, Welle, Rechteckrohr, Winkelprofil; Gewinde nur als glatter Zylinder
- **Variablen und Konfigurationen:** Formeln in jedem Maß und Zahlenfeld, Varianten mit eigenen Werten und unterdrückten Features
- **Baum:** nachträglich bearbeiten, unterdrücken, umbenennen, verschieben, zurücksetzen
- **Auswerten:** Messen, Masseeigenschaften, Schnittansicht, A3-Zeichnung mit Hüllmaßen, Bohrungsdurchmessern und Stückliste (SVG)
- **Dateien:** `.maxworks.json`, STEP lesen und schreiben, STL schreiben, Text-STL lesen

Nicht enthalten: Unterbaugruppen, Blech, Schweißkonstruktionen, Simulation, SolidWorks-Dateien (`.sldprt`), modellierte Gewinde, frei bemaßte Zeichnungen. Übernommene Modellkanten folgen späteren Modelländerungen nicht.

## Code

| Datei | Aufgabe |
| --- | --- |
| `js/sketch.js` | Skizzenmodell, Solver, Trimmen, Profilerkennung |
| `js/topo.js`, `js/vars.js` | Vektoren und Flächensuche; Formeln, Variablen, Konfigurationen |
| `js/asm.js`, `js/parts.js` | Verknüpfungs-Solver für Baugruppen; Normteile |
| `js/kernel.js`, `js/worker.js` | Feature-Auswertung mit OpenCascade im Web Worker |
| `js/view.js` | 3D-Ansicht und Auswahl |
| `js/sketchui.js` | Skizzeneditor |
| `js/app.js` | Oberfläche, Befehle, Verlauf, Dateien |

Tests: `test/all.sh` startet alle parallel (Kernel und Oberfläche `a` bis `f`; braucht Playwright).

Bibliotheken in `vendor/`: three.js 0.188 (MIT), replicad 1.2.2 (MIT), replicad-opencascadejs 1.2.1 (LGPL-2.1, zwei Stellen geändert, siehe Dateikopf).

Schrift in `fonts/`: Inter (OFL 1.1).
