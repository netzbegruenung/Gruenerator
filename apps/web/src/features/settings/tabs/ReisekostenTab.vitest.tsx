/**
 * Einstellungen → Reisekosten shows what is set, never an input: each row opens
 * a dialog. The Gliederung row is marked experimental, and a Gliederung
 * without a form offers the person's own upload in its dialog.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { renderWithProviders, screen, userEvent } from '../../../test-utils';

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
    expect(await screen.findByText('Berlin · Noch kein Formular hinterlegt')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ändern' }));
    expect(await screen.findByText(/Berlin hat noch kein Formular hinterlegt/)).toBeInTheDocument();
    expect(screen.getByLabelText('Meine Gliederung')).toHaveValue('berlin');
    expect(screen.getByText(/Steuerfreie Pauschalen/)).toBeInTheDocument();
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
      await screen.findByText('Nicht gewählt · Formular des Landesverbands NRW (eingebaut)')
    ).toBeInTheDocument();
  });

  it('shows the saved details and edits them in a dialog', async () => {
    server.use(
      http.get('http://localhost/api/reisekosten/profil', () =>
        HttpResponse.json({
          ...PROFIL,
          strasse: 'Hauptstr.',
          hausnr: '1',
          plz: '10115',
          ort: 'Berlin',
        })
      ),
      http.get('http://localhost/api/reisekosten/vorgaben', () => HttpResponse.json(VORGABEN))
    );
    renderWithProviders(<ReisekostenTab />);

    expect(await screen.findByText('Hauptstr. 1, 10115 Berlin')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    expect(await screen.findByLabelText('Straße')).toHaveValue('Hauptstr.');
  });
});
