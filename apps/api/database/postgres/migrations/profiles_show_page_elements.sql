-- „Seitenelemente“ im Canvas-Editor (Einstellungen → Allgemein → Bedienungshilfen), standardmäßig aus
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS show_page_elements BOOLEAN NOT NULL DEFAULT FALSE;
