/**
 * ts-rest contract for the Landesverband-Admin self-service surface. Every
 * route except `mine` carries `:landesverbandId` in its path and is gated by
 * `requireLandesverbandAdmin` (a global instance-admin passes too) — the
 * handler MUST re-verify against the session on every call, never trust the
 * path segment alone. `mine` is the one exception: it answers "which LV(s)
 * do I administer" for the frontend's `RequireAdmin`/`LandesverbandSwitcher`,
 * gated only by authentication.
 */
import { initContract } from '@ts-rest/core';

import {
  landesverbandAdminErrorResponseSchema,
  landesverbandAdminSuccessResponseSchema,
  myLandesverbandScopesResponseSchema,
  landesverbandDetailResponseSchema,
  landesverbandSkillsResponseSchema,
  setLandesverbandSkillHiddenBodySchema,
  landesverbandUsersResponseSchema,
  landesverbandContentResponseSchema,
  landesverbandSituationSchema,
  replaceLandesverbandSpokespeopleBodySchema,
  setLandesverbandRecipeNoteBodySchema,
  landesverbandRecipeSharesResponseSchema,
  addLandesverbandRecipeShareBodySchema,
  landesverbandRecipeSectionsResponseSchema,
  setLandesverbandRecipeSectionBodySchema,
  landesverbandCategoryPrioritiesResponseSchema,
  setLandesverbandCategoryPriorityBodySchema,
} from '../schemas/landesverbandAdmin.js';

const c = initContract();

export const landesverbandAdminContract = c.router(
  {
    /** GET /api/auth/admin/landesverband/mine */
    mine: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/mine',
      responses: {
        200: myLandesverbandScopesResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Which Landesverband(e) the current user administers',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId */
    get: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId',
      responses: {
        200: landesverbandDetailResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        404: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Landesverband master data + member count (LV-admin)',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId/skills */
    listSkills: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId/skills',
      responses: {
        200: landesverbandSkillsResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Rezepte with instance-wide and LV-scoped visibility (LV-admin)',
    },

    /** PATCH /api/auth/admin/landesverband/:landesverbandId/skills/:mention */
    setSkillHidden: {
      method: 'PATCH',
      path: '/api/auth/admin/landesverband/:landesverbandId/skills/:mention',
      body: setLandesverbandSkillHiddenBodySchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Hide/unhide a Rezept for this Landesverband only (LV-admin)',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId/users */
    listUsers: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId/users',
      responses: {
        200: landesverbandUsersResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Minimal member list of this Landesverband (LV-admin)',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId/content */
    getContent: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId/content',
      responses: {
        200: landesverbandContentResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Zitatgeber*innen und Lage im Land für die Rezepte (LV-admin)',
    },

    /** PUT /api/auth/admin/landesverband/:landesverbandId/situation */
    updateSituation: {
      method: 'PUT',
      path: '/api/auth/admin/landesverband/:landesverbandId/situation',
      body: landesverbandSituationSchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Lage im Land setzen ({{lv:lage}}) (LV-admin)',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId/category-priorities */
    listCategoryPriorities: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId/category-priorities',
      responses: {
        200: landesverbandCategoryPrioritiesResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Kategorien des LV-Notebooks mit Priorität (LV-admin)',
    },

    /** PUT /api/auth/admin/landesverband/:landesverbandId/category-priorities/:contentType */
    setCategoryPriority: {
      method: 'PUT',
      path: '/api/auth/admin/landesverband/:landesverbandId/category-priorities/:contentType',
      body: setLandesverbandCategoryPriorityBodySchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        400: landesverbandAdminErrorResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Priorität einer Kategorie im LV-Notebook setzen (LV-admin)',
    },

    /** PUT /api/auth/admin/landesverband/:landesverbandId/spokespeople */
    replaceSpokespeople: {
      method: 'PUT',
      path: '/api/auth/admin/landesverband/:landesverbandId/spokespeople',
      body: replaceLandesverbandSpokespeopleBodySchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Zitatgeber*innen ersetzen ({{lv:zitatgeber}}) (LV-admin)',
    },

    /** PUT /api/auth/admin/landesverband/:landesverbandId/skills/:mention/note */
    setRecipeNote: {
      method: 'PUT',
      path: '/api/auth/admin/landesverband/:landesverbandId/skills/:mention/note',
      body: setLandesverbandRecipeNoteBodySchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Vorgaben des Landesverbands zu einem Rezept (LV-admin)',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId/skills/:mention/sections */
    listRecipeSections: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId/skills/:mention/sections',
      responses: {
        200: landesverbandRecipeSectionsResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        404: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Bearbeitbare Abschnitte eines eigenen LV-Rezepts samt Verlauf (LV-admin)',
    },

    /** PUT /api/auth/admin/landesverband/:landesverbandId/skills/:mention/sections/:sectionKey */
    setRecipeSection: {
      method: 'PUT',
      path: '/api/auth/admin/landesverband/:landesverbandId/skills/:mention/sections/:sectionKey',
      body: setLandesverbandRecipeSectionBodySchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        404: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Abschnitt eines eigenen LV-Rezepts überschreiben oder zurücksetzen (LV-admin)',
    },

    /** GET /api/auth/admin/landesverband/:landesverbandId/recipe-shares */
    listRecipeShares: {
      method: 'GET',
      path: '/api/auth/admin/landesverband/:landesverbandId/recipe-shares',
      responses: {
        200: landesverbandRecipeSharesResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'LV-weit geteilte Rezepte und was die Person teilen darf (LV-admin)',
    },

    /** POST /api/auth/admin/landesverband/:landesverbandId/recipe-shares */
    addRecipeShare: {
      method: 'POST',
      path: '/api/auth/admin/landesverband/:landesverbandId/recipe-shares',
      body: addLandesverbandRecipeShareBodySchema,
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'Ein eigenes oder Projekt-Rezept mit dem ganzen Landesverband teilen (LV-admin)',
    },

    /** DELETE /api/auth/admin/landesverband/:landesverbandId/recipe-shares/:textFormId */
    removeRecipeShare: {
      method: 'DELETE',
      path: '/api/auth/admin/landesverband/:landesverbandId/recipe-shares/:textFormId',
      body: c.noBody(),
      responses: {
        200: landesverbandAdminSuccessResponseSchema,
        401: landesverbandAdminErrorResponseSchema,
        403: landesverbandAdminErrorResponseSchema,
        500: landesverbandAdminErrorResponseSchema,
      },
      summary: 'LV-weite Freigabe eines Rezepts zurücknehmen (LV-admin)',
    },
  },
  { pathPrefix: '' }
);
