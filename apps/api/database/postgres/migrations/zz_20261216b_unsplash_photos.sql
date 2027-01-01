-- Unsplash-Fotos auf Websites (services/unsplash/unsplashPhotos.ts).
-- Unsplash verbietet Kopien: eine Website bindet das Foto von images.unsplash.com ein und nennt
-- die Fotograf*in direkt am Bild. Der Nachweis steht nicht in der Website, sondern hier, je
-- Fotopfad (`photo-…` der URL), gelesen beim Auswählen aus der Unsplash-API, nicht vom Client.
CREATE TABLE IF NOT EXISTS unsplash_photos (
    path          TEXT PRIMARY KEY,
    photo_id      TEXT NOT NULL,
    photographer  TEXT NOT NULL,
    username      TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
