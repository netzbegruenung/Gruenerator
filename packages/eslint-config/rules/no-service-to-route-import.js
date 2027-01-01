/**
 * Keeps `services/` independent of the HTTP layer in `routes/`.
 *
 * A ratchet: `allowed` maps a file (relative to `servicesDir`) to the number of
 * route imports it still has. More than that is a new dependency in the wrong
 * direction; fewer means the entry has to be lowered or removed, so the list
 * can only shrink. Static, dynamic and type imports all count.
 */

import path from 'node:path';

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow imports from routes/ in services/',
    },
    schema: [
      {
        type: 'object',
        properties: {
          servicesDir: { type: 'string' },
          routesDir: { type: 'string' },
          allowed: { type: 'object', additionalProperties: { type: 'integer', minimum: 1 } },
        },
        required: ['servicesDir', 'routesDir', 'allowed'],
        additionalProperties: false,
      },
    ],
    messages: {
      forbidden:
        'services/ darf nicht aus routes/ importieren ({{found}} Importe, erlaubt: {{allowed}}). Verschiebe das Modul nach services/<domain>/.',
      stale:
        'Nur noch {{found}} von {{allowed}} erlaubten Importen aus routes/. Senke oder entferne den Eintrag „{{file}}“ in der Ausnahmeliste (apps/api/eslint.config.js).',
    },
  },
  create(context) {
    const { servicesDir, routesDir, allowed } = context.options[0];
    const file = path.relative(servicesDir, context.filename).split(path.sep).join('/');
    const limit = Object.hasOwn(allowed, file) ? allowed[file] : 0;
    const found = [];

    // TSImportType has `source` too: typescript-eslint v8 replaced `argument` with it.
    function check(node) {
      const specifier = node.source?.value;
      if (typeof specifier !== 'string' || !specifier.startsWith('.')) return;
      const target = path.resolve(path.dirname(context.filename), specifier);
      if (target.startsWith(routesDir + path.sep)) found.push(node.source);
    }

    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
      TSImportType: check,
      'Program:exit'(program) {
        const data = { file, found: String(found.length), allowed: String(limit) };
        if (found.length > limit) {
          for (const node of found) context.report({ node, messageId: 'forbidden', data });
        } else if (found.length < limit) {
          context.report({ node: program, messageId: 'stale', data });
        }
      },
    };
  },
};
