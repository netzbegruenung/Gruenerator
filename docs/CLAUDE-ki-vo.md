# KI-Kennzeichnung (Art. 50 KI-VO)

## Was gekennzeichnet wird

**Maschinenlesbar (Art. 50 Abs. 2, Pflicht des Anbieters, also unsere):** jedes Bild, dessen Pixel ein Bildmodell gemalt hat. Das ist ein XMP-Paket mit `Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia` (`packages/contracts/src/media/aiMarker.ts`, für den Server `apps/api/services/media/aiContentCredentials.ts`). Kein signiertes C2PA-Manifest: dafür bräuchte es ein Zertifikat einer CA aus der C2PA-Trust-List. Meta (Instagram „AI info“), Google und LinkedIn lesen die IPTC-Angabe auch so.

**Nicht gekennzeichnet:**

- Templates mit eigenem Text und eigenen oder Stock-Fotos. Das ist kein KI-System, die Pflicht entsteht gar nicht.
- Freisteller (`sharepicCreator/cutOut.ts`), Zuschnitt, Größe ändern. Das ist Standardbearbeitung, und Abs. 2 nimmt sie aus. Achtung: `upload_source = 'ai_generated'` steht auch auf Freistellern und taugt deshalb nicht als Signal „KI-Bild“.

**Sichtbar:** das Label „KI-Generiert“ (Wasserzeichen `applyKiLabel`, Composer-Element `kiLabel`) lässt sich abwählen bzw. im Editor löschen. Ob es sichtbar sein muss (Deepfake nach Abs. 4, KI-Text ohne redaktionelle Verantwortung), entscheidet die veröffentlichende Person, nicht der Grünerator. Die maschinenlesbare Kennzeichnung hängt daran nicht: sie wird auch bei `kiLabel: 'none'` geschrieben.

## Wo geschrieben wird

An der Quelle, damit jeder Weg dahinter sie erbt (Chat, Studio, Sharepic-Creator, Mediathek, Explainables):

- `FluxImageService.download` und `MeliousImageService.storeImage`: Datei **und** `base64` tragen das Paket.
- Danach verliert jedes `sharp(...)` und jeder Canvas die Metadaten. Wer ein KI-Bild so weiterverarbeitet, bettet neu ein: `applyKiLabel` (Wasserzeichen) und die Infografik-Illustrationen (`cutOutFlat`) tun das.
- PNG, JPEG und WebP bekommen das Paket byteweise eingesetzt (kein Neukodieren, ein vorhandenes Paket wird ersetzt); andere Formate gehen über `sharp().withXmp()`.
- Die Mediathek speichert das Original unverändert; nur die WebP-Vorschauen sind ohne Metadaten.

## Canvas-Export

Der Canvas kodiert neu und verliert dabei die Angaben der eingebauten Bilder. Deshalb setzt `markAiExport` (`apps/web/src/features/image-studio/markAiExport.ts`) in jedes fertige Seitenbild `compositeWithTrainedAlgorithmicMedia` ein, **aber nur, wenn die Seite ein KI-Bild zeigt**. Ob ein Bild eines ist, steht im Original selbst: Die Funktion lädt die Mediathek-Bilder des Seitenzustands über `/api/share/<token>/preview` ohne `w` (die WebP-Stufe trägt keine Metadaten) und sucht dort den Marker. Ein Template ohne KI-Bild bleibt ohne Paket, sonst zeigt Instagram dort „AI info“.

- **Editor:** über den Host-Dienst `finishPageImage` von `@ggraphic/editor`; er sitzt an jedem Bild-Ausgang (Download, ZIP, Teilen, Galerie).
- **Chat, App, Galerie:** in `renderSharepicToImage` für `full` und `app`, nicht für die Vorschau.
- **Ist ein Original nicht lesbar,** geht der Export ohne Marker hinaus (Warnung in der Konsole): Ein Download darf daran nicht scheitern.
- **Ohne Marker bleiben** PDF, PPTX und SVG.
