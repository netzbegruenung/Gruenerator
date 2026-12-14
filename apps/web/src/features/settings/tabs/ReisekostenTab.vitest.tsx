/**
 * The Gliederung section of Einstellungen → Reisekosten: marked experimental,
 * and a Gliederung without a form offers the person's own upload.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { renderWithProviders, screen } from '../../../test-utils';

import ReisekostenTab from './ReisekostenTab';

const PROFIL = {
  gliederung: 'berlin',
  funktion: '',
  wahlBeschlussVom: '',
  strasse: '',
  hausnr: '',
  plz: '',
  ort: '',
  telefon: '',
};

const VORGABEN = {
  gliederungen: [
    { id: 'berlin', name: 'Berlin' },
    { id: 'nrw', name: 'NRW' },
  ],
  gliederung: 'berlin',
  eingebaut: false,
  landesverband: null,
  eigene: null,
  aktiv: 'keine',
  darfGliederungBearbeiten: false,
};

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
});

describe('ReisekostenTab Gliederung', () => {
  it('is marked experimental and offers an own upload while the Gliederung has no form', async () => {
    server.use(
      http.get('http://localhost/api/reisekosten/profil', () => HttpResponse.json(PROFIL)),
      http.get('http://localhost/api/reisekosten/vorgaben', () => HttpResponse.json(VORGABEN))
    );
    renderWithProviders(<ReisekostenTab />);

    expect(await screen.findByText('Experimentell')).toBeInTheDocument();
    expect(await screen.findByText(/Berlin hat noch kein Formular hinterlegt/)).toBeInTheDocument();
    expect(screen.getByLabelText('Meine Gliederung')).toHaveValue('berlin');
    expect(screen.getByText(/Noch keine Sätze hinterlegt/)).toBeInTheDocument();
  });

  it('says the built-in form applies without a chosen Gliederung', async () => {
    server.use(
      http.get('http://localhost/api/reisekosten/profil', () =>
        HttpResponse.json({ ...PROFIL, gliederung: null })
      ),
      http.get('http://localhost/api/reisekosten/vorgaben', () =>
        HttpResponse.json({ ...VORGABEN, gliederung: null, eingebaut: true, aktiv: 'eingebaut' })
      )
    );
    renderWithProviders(<ReisekostenTab />);
    expect(
      await screen.findByText('Das Formular des Landesverbands NRW ist eingebaut.')
    ).toBeInTheDocument();
  });
});
