# Super League — Setup (Bruder-PC / jede neue Maschine)

Dieser Ordner (`D:\SuperLeague`) enthält alles, was für die Super League nötig ist:

| Inhalt | Zweck |
|---|---|
| `SuperLeagueLauncher.exe` | **Start-Punkt.** Doppelklick → Launcher-Fenster (Version prüfen → Server starten → Sync → Bereit) → „SUPER LEAGUE ÖFFNEN" |
| `webapp\` | Web-App + Launcher-Quellen (Server-Code, UI, Mod-Dateien unter `webapp\fifa16-broadcast-mod\`) |
| `FIFA 16\` | Das Spiel (optional — nur für das Spielen selbst nötig) |
| `Setup-SuperLeague.cmd` | Einmal-Richtungs-Setup: Broadcast-Mod ins Spiel installieren + Verknüpfung anlegen |

## Ersteinrichtung (auf dem neuen PC)

1. **Diesen Ordner komplett kopieren** (z. B. nach `D:\SuperLeague\`) — die EXE ist
   self-contained: Sie bringt den Server und die Web-App mit. Kein Node.js, kein Repo
   und keine Abhängigkeiten nötig.
2. **`Setup-SuperLeague.cmd`** doppelklicken (falls FIFA 16 installiert ist):
   installiert das Super-League-Broadcast-HUD-Mod ins Spiel und legt eine
   Desktop-Verknüpfung an.
3. **`SuperLeagueLauncher.exe`** doppelklicken:
   - Stage „Version": prüft Git-Stand (nur wenn ein Repo vorhanden ist — sonst übersprungen)
   - Stage „Server": startet die Web-App auf Port 3000 (im Launcher-Prozess)
   - Stage „Sync": stößt den FIFA-16-Daten-Sync an (nur wenn ein FIFA-Verzeichnis existiert)
   - Stage „Bereit": registriert das `superleague://`-Protokoll (Lobby-Deep-Links)
4. **„SUPER LEAGUE ÖFFNEN"** klicken → die Web-App öffnet sich in einem eigenen Fenster.

## Mehrere PCs / Liga-Netzwerc

- **Ein Host** startet den Launcher (Server + Sync). Die übrigen PCs verbinden sich
  über die im Launcher angezeigte LAN-/VPN-Adresse (NordLynx/LAN) zur Web-App des Hosts.
- Auf den Gast-PCs muss **nichts** installiert werden: Launcher-EXE kopieren,
  im Launcher unter „Einstellungen" die **Webapp-URL des Hosts** eintragen
  (z. B. `http://192.168.0.193:3000`) — der Server-Stage erkennt dann den fremden
  Host und startet nichts lokal.
- Das Spiel-Mod (`Setup-SuperLeague.cmd`) ist nur auf dem PC nötig, der FIFA 16 nutzt.

## Häufige Fragen

**EXE startet nicht?** Temp-Entpack-Ordner löschen (`%TEMP%`-Ordner mit der App-Inhalte)
und erneut doppelklicken. Virenscanner können die erste Entpackung blockieren —
Freigeben und erneut versuchen.

**Port 3000 belegt?** Der Launcher meldet „Server läuft bereits" — dann läuft schon
ein Server (z. B. ein anderer Launcher oder ein Dev-Server). Nichts tun, oder den
Altdienst beenden.

**Fenster schließen ≠ Server stoppen:** Auf dem Host-PC bleibt der Server beim
Schließen des Fensters im Tray-Lauf („Launcher öffnen" zum Zurückholen, „Beenden
(stoppt Server)" für das komplette Aus). So bleibt die Liga erreichbar, während das
Fenster nicht im Weg ist.

**Firewall-Frage beim ersten Start:** Windows kann nachfragen, weil der Server auf
0.0.0.0 lauscht (für LAN/VPN-Mitspieler nötig). Erlauben („Privilegierte networks"),
sonst sehen Gast-PCs die Web-App nicht.

**FIFA-Sync:** Läuft jetzt nur noch, wenn sich die Liga-Daten seit dem letzten Sync
geändert haben (Fingerprint) — kein Full-Rebuild bei jedem Launcher-Start mehr.

**FIFA-Sync schlägt fehl?** Der Sync braucht die originale Spiel-DB-Backup unter
`webapp\fifa16-broadcast-mod\originals\db-backup\` (fifa_ng_db.db + Metas + Lang-DBs +
locale.big). Fehlt etwas, meldet der Sync-Status die fehlende Datei.