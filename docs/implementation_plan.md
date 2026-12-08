# Online-Karriere Multiplayer – Umsetzungsplan

## Ziel

Die gemeinsame Karriere soll Tageswechsel, Aktionen, Ergebnisse und Postfachmeldungen für alle Browser-Clients synchron halten. Die Änderungen bleiben auf dem lokalen Super-League-Projekt; es wird kein externer Server oder ein FIFA-Mod installiert.

## Ausgangsbefund

- Die Sync-Engine, Endpunkte, Headerleiste und Inbox sind in diesem Projekt bereits vorhanden.
- Die wörtliche alte Schaltfläche „6h weiter“ ist entfernt.
- Der Testlauf zeigt 20 Fehler. Davon sind mehrere alte Erwartungswerte, einige echte Defekte und mehrere Tests mit unvollständigen Saison-Fixtures.
- Der Auto-Timer wird im Test gleichzeitig manuell und per Intervall ausgelöst.
- Alte Dashboard- und Kalender-Schaltflächen können am Sync-Tagessystem vorbei simulieren.
- Der Webserver lauscht standardmäßig auf allen Netzwerkschnittstellen, obwohl die README Loopback nennt; State- und Rollen-Endpunkte haben keine Anmeldung.

## Arbeitsschritte

1. **Sync-Pfade abdichten:** die noch sichtbaren Direkt-Simulationsaktionen bei aktiver Mehrspieler-Liga über die Sync-Engine führen oder deaktivieren; den Host-Default auf Loopback setzen. Bestehende Fähigkeiten im Einzelspieler-Modus beibehalten.
2. **Timer-Race reproduzierbar beheben:** die Auto-Timer-Integration separat vom manuellen Timer-Helper testen; atomare Server-Mutation bleibt die Quelle des tatsächlichen Zustands.
3. **Echte Fehler korrigieren:** CSV-Auswahl vor Rating-Clamp sortieren; bei Player-Development die dokumentierte Ein-Saison-GOAT-Regel mit der tatsächlichen Freischaltung in Einklang bringen.
4. **Veraltete Erwartungen aktualisieren:** Test-Fixtures vervollständigen, wo die aktuelle Regel absichtlich Tier-1-K.-o.-Phase und beide Unterligen verlangt; Kadergröße, Scoreboard-Vertrag und Trophy-Hall-Filter an den aktuellen Produktvertrag anpassen.
5. **Verifizieren:** gezielte Sync-/UI-Tests, danach den vollständigen Node-Testlauf; den lokalen Browserfluss mit einem temporären Spielstand prüfen, ohne `runtime-data` des Nutzers zu überschreiben.

## Sicherheitsgrenze

Die aktuelle JSON-Server-API authentifiziert keine Manager-Identität. Der lokale Standard bleibt Loopback. Eine Freigabe über LAN/Internet ist erst nach Authentifizierung und Rollenprüfung serverseitig geeignet.
