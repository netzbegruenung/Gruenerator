/**
 * Die benannten Routen („Ultra", „Balanced", „Speed", „Eco", „Panda") stehen
 * als reine Daten in `@gruenerator/core/models` (`routes.ts`). Diese Datei
 * lässt die bisherigen Importpfade der API stehen; Gesundheit, Schlüssel,
 * Veto und `getModel` bleiben in apps/api.
 */
export {
  BALANCED_ROUTE,
  ECO_ROUTE,
  PANDA_ROUTE,
  SPEED_ROUTE,
  TEST_ROUTE,
  ULTRA_ROUTE,
  type ModelRoute,
} from '@gruenerator/core/models';
