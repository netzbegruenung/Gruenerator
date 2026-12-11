# KI-Kennzeichnung (Art. 50 KI-VO)

## Was gekennzeichnet wird

**Maschinenlesbar (Art. 50 Abs. 2, Pflicht des Anbieters, also unsere):** jedes Bild, dessen Pixel ein Bildmodell gemalt hat. Das ist ein XMP-Paket mit `Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia` (`apps/api/services/media/aiContentCredentials.ts`). Kein signiertes C2PA-Manifest: dafür bräuchte es ein Zertifikat einer CA aus der C2PA-Trust-List. Meta (Instagram „AI info“), Google und LinkedIn lesen die IPTC-Angabe auch so.

**Nicht gekennzeichnet:**

- Templates mit eigenem Text und eigenen oder Stock-Fotos. Das ist kein KI-System, die Pflicht entsteht gar nicht.
- Freisteller (`sharepicCreator/cutOut.ts`), Zuschnitt, Größe ändern. Das ist Standardbearbeitung, und Abs. 2 nimmt sie aus. Achtung: `upload_source = 'ai_generated'` steht auch auf Freistellern und taugt deshalb nicht als Signal „KI-Bild“.

**Sichtbar:** das Label „KI-Generiert“ (Wasserzeichen `applyKiLabel`, Composer-Element `kiLabel`) lässt sich abwählen bzw. im Editor löschen. Ob es sichtbar sein muss (Deepfake nach Abs. 4, KI-Text ohne redaktionelle Verantwortung), entscheidet die veröffentlichende Person, nicht der Grünerator. Die maschinenlesbare Kennzeichnung hängt daran nicht: sie wird auch bei `kiLabel: 'none'` geschrieben.

## Wo geschrieben wird

An der Quelle, damit jeder Weg dahinter sie erbt (Chat, Studio, Sharepic-Creator, Mediathek, Explainables):

- `FluxImageService.download` und `MeliousImageService.storeImage`: Datei **und** `base64` tragen das Paket.
- Danach verliert jedes `sharp(...)` und jeder Canvas die Metadaten. Wer ein KI-Bild so weiterverarbeitet, bettet neu ein: `applyKiLabel` (Wasserzeichen) und die Infografik-Illustrationen (`cutOutFlat`) tun das.
- PNG und JPEG bekommen das Paket byteweise eingesetzt (kein Neukodieren, ein vorhandenes Paket wird ersetzt); andere Formate gehen über `sharp().withXmp()`.
- Die Mediathek speichert das Original unverändert; nur die WebP-Vorschauen sind ohne Metadaten.

## Bekannte Lücke

Ein KI-Bild, das im Canvas-Editor in ein Sharepic eingebaut und exportiert wird, verliert die Kennzeichnung: Der Export (`toDataURL` in `@ggraphic/editor`) schreibt keine Metadaten. Richtig wäre dort `compositeWithTrainedAlgorithmicMedia`, aber nur, wenn ein Bildelement auf ein gekennzeichnetes Original zeigt. Ein Template ohne KI-Bild bleibt ohne Paket. Issue #6554.
