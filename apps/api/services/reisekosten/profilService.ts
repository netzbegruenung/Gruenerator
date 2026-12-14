/**
 * The fixed details of a person's Reisekostenabrechnungen (Einstellungen →
 * Reisekosten): Funktion, Wahl/Beschluss, address and phone. One row per
 * person; a person without a row has the empty profile. Bank details are
 * deliberately not part of it — see the migration.
 */
import { type ReisekostenProfil } from '@gruenerator/contracts';
import { eq } from 'drizzle-orm';

import {
  reisekostenProfile,
  type ReisekostenProfilRow,
} from '../../database/schema/reisekosten.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';

const t = reisekostenProfile;

export const LEERES_PROFIL: ReisekostenProfil = {
  gliederung: null,
  funktion: '',
  wahlBeschlussVom: '',
  strasse: '',
  hausnr: '',
  plz: '',
  ort: '',
  telefon: '',
};

function toProfil(row: ReisekostenProfilRow): ReisekostenProfil {
  return {
    gliederung: row.gliederung,
    funktion: row.funktion,
    wahlBeschlussVom: row.wahl_beschluss_vom,
    strasse: row.strasse,
    hausnr: row.hausnr,
    plz: row.plz,
    ort: row.ort,
    telefon: row.telefon,
  };
}

export async function getReisekostenProfil(userId: string): Promise<ReisekostenProfil> {
  const rows = await getDrizzleInstance().select().from(t).where(eq(t.user_id, userId)).limit(1);
  return rows[0] ? toProfil(rows[0]) : { ...LEERES_PROFIL };
}

export async function saveReisekostenProfil(
  userId: string,
  profil: ReisekostenProfil
): Promise<ReisekostenProfil> {
  const values = {
    funktion: profil.funktion.trim(),
    wahl_beschluss_vom: profil.wahlBeschlussVom.trim(),
    strasse: profil.strasse.trim(),
    hausnr: profil.hausnr.trim(),
    plz: profil.plz.trim(),
    ort: profil.ort.trim(),
    telefon: profil.telefon.trim(),
    // Omitted = keep the stored choice (a client that does not know the field).
    ...(profil.gliederung !== undefined && { gliederung: profil.gliederung }),
    updated_at: new Date(),
  };
  const rows = await getDrizzleInstance()
    .insert(t)
    .values({ user_id: userId, ...values })
    .onConflictDoUpdate({ target: t.user_id, set: values })
    .returning();
  return toProfil(rows[0]!);
}
