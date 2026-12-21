// Python helpers both sides of the table tool share: the browser (Pyodide) and
// the server (sandbox fallback) prepare the same `df` and read the same output.
export { buildFileSetup, isTabularFile, isXlsx, isXls } from './spreadsheetSetup.js';
export { sanitizePythonCode } from './pythonCodeSanitizer.js';
export {
  capComputeFiles,
  capFigures,
  MAX_COMPUTE_FILE_BASE64_LENGTH,
  MAX_COMPUTE_FILES,
  MAX_FIGURE_BASE64_LENGTH,
  MAX_FIGURES,
  parseComputeResult,
} from './computeResult.js';
