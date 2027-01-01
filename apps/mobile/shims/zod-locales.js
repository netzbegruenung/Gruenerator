// Stand-in for zod's `locales/index.js` (see metro.config.js). zod re-exports
// all ~50 locales as `z.locales`; Metro cannot tree-shake, so every one of
// them shipped in the app. The app never switches locale — zod configures
// `en` itself — so only the two we could ever want are kept.
export { default as de } from 'zod/v4/locales/de.js';
export { default as en } from 'zod/v4/locales/en.js';
