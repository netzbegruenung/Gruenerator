/**
 * Generate documentation/src/generated/models.json — which model serves which
 * task, and at which host, read from the code that decides it.
 *
 * ── Why this exists ─────────────────────────────────────────────────────────
 *
 * The "Sparsame Modelle statt Größenwahn" table in
 * `docs/basics/nachhaltigkeit.md` was hand-typed from eight
 * source files, and it drifted every time a lane moved host — which happens
 * every few weeks (Gemma 4 alone moved verdigado → Regolo → Scaleway inside
 * two months). A table that is wrong about where data is processed is worse
 * than no table on a page whose whole subject is exactly that. So the routing
 * facts come from the routing code now.
 *
 * ── What is generated and what is not ───────────────────────────────────────
 *
 * Generated: the model id, the provider, and the primary/fallback role for
 * every row. That is the half that moves.
 *
 * Hand-written here: the German task wording (`ROWS[].task`), the readable
 * model names (`MODEL_LABELS`) and the host names with their flag
 * (`PROVIDER_HOSTS`). Those are presentation copy — the same split as
 * `MIME_GROUPS`/`AUTH_LABEL` in generate-reference.mjs. An unknown model id or
 * provider does not fall back to something plausible, it throws: a silently
 * mislabelled row is the failure this script exists to prevent, so a new model
 * costs one line here and CI says which one.
 *
 * Usage:
 *   node scripts/generate-models.mjs           # write the JSON
 *   node scripts/generate-models.mjs --check   # exit 1 if the committed JSON is stale
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  constStringArray,
  fail,
  findDeclaration,
  objectEntries,
  parse,
  REPO_ROOT,
  ts,
  unwrap,
} from './lib/ast.mjs';
import { runGenerator } from './lib/audit.mjs';

const SRC = {
  chatProviders: 'apps/api/routes/chat/agents/providers.ts',
  intermediate: 'apps/api/services/ai/intermediateLanes.ts',
  // Wer Gemma 4 bedient, die Modellkonstanten und die benannten Routen stehen
  // seit 19.12.2026 als reine Daten in @gruenerator/core (apps/api re-exportiert
  // nur noch). Die AST-Quellen unten lösen Namen daraus auf; die Stufen des
  // Modellwählers liest `loadTierRoutes` direkt aus den Routen.
  gemmaHosts: 'packages/core/src/models/gemmaHosts.ts',
  modelCatalog: 'packages/core/src/models/specs.ts',
  tierRoutes: 'packages/core/src/models/routes.ts',
  aiLanes: 'apps/api/services/ai/lanes.ts',
  transcription: 'apps/api/services/transcription/providerPolicy.ts',
  voxtral: 'apps/api/services/voice/mistralVoiceService.ts',
  greenptStt: 'apps/api/services/transcription/greenptListen.ts',
  catalog: 'packages/core/src/models/catalog.ts',
  meliousImage: 'apps/api/services/flux/MeliousImageService.ts',
  // FluxImageService is deliberately absent: the picker's catalog owns which
  // FLUX variants exist (`modelPath`), the service only owns the EU endpoint —
  // which is prose on the page, not a table row.
  embeddings: 'apps/api/services/mistral/MistralEmbeddingService/MistralEmbeddingService.ts',
  // Der Modellname steht seit dem 15.09.2026 nicht mehr im Dienst selbst:
  // `embeddingPayload` braucht ihn an fünfzehn Upsert-Stellen und dürfte dafür
  // nicht den Konstruktor samt Client mitziehen. Ohne diese Quelle liest der
  // Generator im Dienst einen Namen, den er nicht auflösen kann, und bricht ab.
  embeddingConstants: 'apps/api/services/mistral/MistralEmbeddingService/modelConstants.ts',
};

const OUT_FILE = 'documentation/src/generated/models.json';

// ── Presentation copy ───────────────────────────────────────────────────────

/**
 * Readable names for the model ids the code uses.
 *
 * `verdigado-pro` is a LiteLLM alias, not a model: probed at the proxy it
 * answers `model: "gpt-oss:120b-ctx128k"` (see AVOID_AS_SYNTH in autoPolicy.ts).
 * The label says what actually runs, because that is what the reader is asking.
 */
const MODEL_LABELS = {
  'mistral-medium-2604': 'Mistral Medium 3.5',
  'mistral-large-4': 'Mistral Large 4',
  'mistral-5-flash': 'Mistral 5 Flash',
  'mistral-5-nano': 'Mistral 5 Nano',
  'mistral-small-4-119b': 'Mistral Small 4',
  'mistral-small-latest': 'Mistral Small',
  'mistral-small-3.2-24b-instruct-2506': 'Mistral Small 3.2',
  'mistral-embed': 'Mistral Embed',
  'gemma4-31b': 'Gemma 4 (31 Mrd.)',
  // Dieselben Gewichte, Cortecs' Kennung — deshalb DERSELBE lesbare Name.
  // Für Leser*innen der Tabelle ist das ein Modell auf zwei Hosts, und genau
  // so soll es dort stehen.
  'gemma-4-31b-it': 'Gemma 4 (31 Mrd.)',
  'gemma-4-31b:balanced': 'Gemma 4 (31 Mrd., Melious Balanced)',
  'gemma-4-31b:eco': 'Gemma 4 (31 Mrd., Melious Eco)',
  'gemma-4-31b:speed': 'Gemma 4 (31 Mrd., Melious Speed)',
  'gemma-4-26b-a4b-it': 'Gemma 4 (26 Mrd., MoE)',
  gemma4: 'Gemma 4',
  'gpt-oss-120b': 'GPT-OSS 120B',
  // Verdigado-Alias, seit dem 29.08.2026 stillgelegt (litellmRetired.ts). Das
  // Label bleibt, damit eine noch irgendwo notierte Kennung nicht als
  // unbeschriftet durchfaellt.
  'verdigado-pro': 'GPT-OSS 120B',
  'voxtral-mini-transcribe-3-1': 'Voxtral Mini Transcribe 3.1',
  'green-s-pro': 'Green S Pro',
  // Dieselben Gewichte wie BFLs `/v1/flux-2-klein-9b`, Melious' Kennung —
  // deshalb DERSELBE lesbare Name, wie bei Gemma 4 oben.
  'flux-2-klein-9b': 'FLUX 2 Klein',
  '/v1/flux-2-klein-9b': 'FLUX 2 Klein',
  // Pro and Max share the FLUX 3 route and differ in `resolution`; the key
  // carries the tier the same way the usage records do (`flux-3-image@2k`).
  '/v1/flux-3-image': 'FLUX 3',
  '/v1/flux-3-image@2k': 'FLUX 3 (2K)',
};

/**
 * Where a provider id actually runs. The flag is the point of the whole table
 * on a sustainability page — it decides which grid intensity applies further
 * down the article.
 */
const PROVIDER_HOSTS = {
  mistral: { host: 'Mistral AI', flag: '🇫🇷' },
  melious: { host: 'Melious', flag: '🇪🇺' },
  // Stillgelegt am 29.08.2026 — der Name wird nur noch gelesen und bedient
  // Cortecs (apps/api/services/ai/litellmRetired.ts). Der Eintrag bleibt, damit
  // eine Alt-Kennung nicht ohne Standort in der Tabelle landet.
  litellm: { host: 'Cortecs', flag: '🇱🇺' },
  greenpt: { host: 'GreenPT', flag: '🇪🇺' },
  cortecs: { host: 'Cortecs', flag: '🇱🇺' },
  bfl: { host: 'Black Forest Labs', flag: '🇩🇪' },
  // Transcription names its providers after the model family, not the company.
  voxtral: { host: 'Mistral AI', flag: '🇫🇷' },
};

function label(model, where) {
  const found = MODEL_LABELS[model];
  if (!found) {
    throw new Error(
      `${where}: no readable name for model "${model}".\n` +
        `  Add one to MODEL_LABELS in documentation/scripts/generate-models.mjs.`
    );
  }
  return found;
}

function host(provider, where) {
  const found = PROVIDER_HOSTS[provider];
  if (!found) {
    throw new Error(
      `${where}: no host for provider "${provider}".\n` +
        `  Add one to PROVIDER_HOSTS in documentation/scripts/generate-models.mjs.`
    );
  }
  return found;
}

/**
 * One rendered cell pair: what runs, and where.
 *
 * `model` stays exactly as the code spells it (that is the thing to grep for);
 * `code` is the same value trimmed for display — the image lanes name a request
 * path rather than a model id, and `/v1/flux-2-pro` in a docs table reads like
 * a mistake.
 */
function entry(provider, model, where, role = 'primary') {
  const { host: hostName, flag } = host(provider, where);
  const code = model.startsWith('/') ? model.split('/').pop() : model;
  return { model, code, label: label(model, where), provider, host: hostName, flag, role };
}

// ── AST helpers ─────────────────────────────────────────────────────────────

/**
 * A string literal, an identifier pointing at one, or the right-hand side of an
 * `env.X || 'literal'` / `env.X ?? 'literal'` default. The env branch is what
 * ships when nothing is configured, which is what the docs should describe.
 */
function resolveString(sf, node, seen = new Set()) {
  const n = unwrap(node);
  if (!n) return undefined;
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isIdentifier(n)) {
    if (seen.has(n.text)) return undefined;
    seen.add(n.text);
    // Erst in der eigenen Datei, dann in den QUERVERWEIS-Quellen (heute:
    // gemmaHosts.ts). Ohne den zweiten Schritt liest der Generator ein
    // `GEMMA_31B_PRIMARY`, findet nichts, und die Lane fällt stillschweigend
    // aus der Tabelle — was als „Modell nicht dokumentiert" endet, nicht als
    // Fehler.
    const own = findDeclaration(sf, n.text);
    if (own) return resolveString(sf, own, seen);
    for (const cross of crossFileSources) {
      const found = findDeclaration(cross, n.text);
      if (found) return resolveString(cross, found, seen);
    }
    return undefined;
  }
  // `GEMMA_31B_PRIMARY.provider` — ein Feld eines benannten Objekts, das auch
  // in einer anderen Datei stehen darf.
  if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.name)) {
    const obj = resolveObjectLiteral(sf, n.expression);
    if (obj) return resolveString(sf, objectEntries(obj).get(n.name.text), seen);
    return undefined;
  }
  if (
    ts.isBinaryExpression(n) &&
    (n.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
  ) {
    return resolveString(sf, n.right, seen);
  }
  return undefined;
}

/**
 * Quellen, in denen nach einem Namen gesucht wird, der in der aktuellen Datei
 * nicht deklariert ist. Wird von `generate()` gefüllt, bevor irgendetwas
 * aufgelöst wird.
 */
const crossFileSources = [];

/**
 * Das Objektliteral hinter einem Ausdruck — ein Literal selbst, ein Name in
 * dieser Datei, oder ein Name aus einer Querverweis-Quelle. Alias-Ketten
 * (`const A = B`) werden verfolgt.
 */
function resolveObjectLiteral(sf, node, seen = new Set()) {
  let n = unwrap(node);
  if (!n) return undefined;
  if (ts.isIdentifier(n)) {
    if (seen.has(n.text)) return undefined;
    seen.add(n.text);
    const own = findDeclaration(sf, n.text);
    if (own) return resolveObjectLiteral(sf, own, seen);
    for (const cross of crossFileSources) {
      const found = findDeclaration(cross, n.text);
      if (found) return resolveObjectLiteral(cross, found, seen);
    }
    return undefined;
  }
  return ts.isObjectLiteralExpression(n) ? n : undefined;
}

/**
 * `{ provider: 'x', model: 'y' }` → `{ provider, model }`.
 *
 * The node may be a named constant instead of the literal — the lanes share
 * one config between several stages (`standard: REGOLO_SMALL_4`), which is the
 * point of naming them.
 */
function readLane(sf, node, relFile, what) {
  // A lane that points at a named route (`standard: SPEED_ROUTE`): the route
  // data is loaded, not read as literals — its primary is built by a helper call.
  const named = unwrap(node);
  if (named && ts.isIdentifier(named) && coreRoutes[named.text]?.model) {
    const { provider, model } = coreRoutes[named.text];
    return { provider, model };
  }
  // Auch aus einer Querverweis-Quelle: `standard: SPEED_ROUTE` (tierRoutes.ts).
  const obj = resolveObjectLiteral(sf, node);
  if (!obj) {
    fail(relFile, what, 'an object literal with `provider` and `model`');
  }
  const props = spreadEntries(sf, obj);
  const provider = resolveString(sf, props.get('provider'));
  const model = resolveString(sf, props.get('model'));
  if (!provider || !model) fail(relFile, what, 'literal `provider` and `model` properties');
  return { provider, model };
}

/**
 * `objectEntries`, aber Spread-Elemente werden aufgeloest.
 *
 * Noetig seit `INTERMEDIATE_LANES` seine Stufen als
 * `{ ...GREENPT_SMALL_32, fallback: SMALL_CHAIN }` schreibt: der Lane-Name
 * steht dann in einer anderen Konstante, und `objectEntries` sieht nur
 * `fallback`. Ohne diese Aufloesung bricht `models:check` mit "expected literal
 * `provider` and `model` properties" ab - der Generator liest den Quelltext per
 * AST, also ist ein Spread fuer ihn kein Detail, sondern eine Sackgasse.
 *
 * Spaetere Eintraege gewinnen, wie in JavaScript: erst die Spreads in ihrer
 * Reihenfolge, dann die eigenen Felder.
 */
function spreadEntries(sf, obj) {
  const out = new Map();
  for (const p of obj.properties) {
    if (ts.isSpreadAssignment(p)) {
      const src = resolveObjectLiteral(sf, p.expression);
      if (!src) continue;
      for (const [k, v] of spreadEntries(sf, src)) out.set(k, v);
      continue;
    }
    if (!ts.isPropertyAssignment(p)) continue;
    const key = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : undefined;
    if (key) out.set(key, unwrap(p.initializer));
  }
  return out;
}

/** The initializer of `const <name> = …`, resolved to a string. */
function constString(sf, name, relFile) {
  const value = resolveString(sf, findDeclaration(sf, name));
  if (!value) fail(relFile, name, 'a string constant');
  return value;
}

// ── The picker tiers ────────────────────────────────────────────────────────

/**
 * The tier routes (`TIER_ROUTES` in packages/core/src/models/routes.ts), loaded
 * from the real data instead of read as literals: the picker lanes in the API
 * derive their model, window and fallback from them, so the routes ARE the
 * answer. The four files are pure data (no env, no node imports — a guard test
 * in apps/api keeps that true), so they are transpiled to CommonJS and run in
 * memory; nothing else of the app is executed.
 */
function loadTierRoutes() {
  const dir = 'packages/core/src/models';
  const cache = new Map();
  const load = (name) => {
    if (cache.has(name)) return cache.get(name).exports;
    const source = readFileSync(path.join(REPO_ROOT, dir, `${name}.ts`), 'utf-8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const module = { exports: {} };
    cache.set(name, module);
    const localRequire = (spec) => {
      const match = /^\.\/(\w+)\.js$/.exec(spec);
      if (!match) {
        throw new Error(`${dir}/${name}.ts imports "${spec}" — core model files must stay pure.`);
      }
      return load(match[1]);
    };
    new Function('module', 'exports', 'require', outputText)(module, module.exports, localRequire);
    return module.exports;
  };
  const routes = load('routes');
  if (!routes.TIER_ROUTES) fail(SRC.tierRoutes, 'TIER_ROUTES', 'an exported route table');
  return routes;
}

/** The loaded core route exports (`SPEED_ROUTE`, `TIER_ROUTES` …), set by `generate()`. */
let coreRoutes = {};

/** A picker tier → the rows it contributes: the route primary and its stream fallback. */
function fromTierRoute(routes, id) {
  const route = routes[id];
  if (!route) fail(SRC.tierRoutes, `TIER_ROUTES['${id}']`, 'a route');
  const where = `${SRC.tierRoutes} TIER_ROUTES['${id}']`;
  const rows = [entry(route.provider, route.model, where)];
  const next = route.streamFallback ?? route.fallback[0];
  if (next) rows.push(entry(next.provider, next.model, where, 'fallback'));
  return rows;
}

// ── The table ───────────────────────────────────────────────────────────────

function generate() {
  // VOR allem anderen: `chatProviders` und `intermediateLanes` greifen auf
  // Namen zu, die in dieser Datei stehen.
  crossFileSources.length = 0;
  crossFileSources.push(parse(SRC.gemmaHosts));
  // `intermediateLanes` seit dem 29.08.2026 auch: die kleine Antwortlane
  // (`gruenerator-small`) zieht ihren Modellnamen aus `CORTECS_SMALL_32` dort,
  // statt ihn ein zweites Mal zu behaupten.
  crossFileSources.push(parse(SRC.intermediate));
  crossFileSources.push(parse(SRC.embeddingConstants));
  crossFileSources.push(parse(SRC.modelCatalog));
  crossFileSources.push(parse(SRC.tierRoutes));

  const chat = parse(SRC.chatProviders);
  const lanes = parse(SRC.intermediate);
  const aiLanes = parse(SRC.aiLanes);
  const transcription = parse(SRC.transcription);
  const catalog = parse(SRC.catalog);

  coreRoutes = loadTierRoutes();
  const tierRoutes = coreRoutes.TIER_ROUTES;

  // Intermediate lanes — one object literal keyed by lane id.
  const laneDecl = findDeclaration(lanes, 'INTERMEDIATE_LANES');
  if (!laneDecl || !ts.isObjectLiteralExpression(laneDecl)) {
    fail(SRC.intermediate, 'INTERMEDIATE_LANES', 'an object literal keyed by lane id');
  }
  const laneEntries = objectEntries(laneDecl);
  const lane = (id) => {
    const node = laneEntries.get(id);
    if (!node) fail(SRC.intermediate, `INTERMEDIATE_LANES.${id}`, 'a lane entry');
    return readLane(lanes, node, SRC.intermediate, `INTERMEDIATE_LANES.${id}`);
  };

  // Vision: `{ provider: GEMMA_31B_PRIMARY.provider, model: env.VISION_DEFAULT_MODEL || GEMMA_31B_PRIMARY.model }`
  const vision = readLane(
    chat,
    findDeclaration(chat, 'VISION_MODEL'),
    SRC.chatProviders,
    'VISION_MODEL'
  );

  // Image generation — the picker's own catalog, so the docs list exactly the
  // variants a user can choose.
  const optionsDecl = findDeclaration(catalog, 'MODEL_OPTIONS');
  if (!optionsDecl || !ts.isArrayLiteralExpression(optionsDecl)) {
    fail(SRC.catalog, 'MODEL_OPTIONS', 'an array literal of model options');
  }
  const meliousImageModel = constString(parse(SRC.meliousImage), 'DEFAULT_MODEL', SRC.meliousImage);
  const imageRows = [];
  for (const el of optionsDecl.elements) {
    const option = unwrap(el);
    if (!option || !ts.isObjectLiteralExpression(option)) continue;
    const props = objectEntries(option);
    if (resolveString(chat, props.get('modality')) !== 'image') continue;
    const backend = resolveString(catalog, props.get('backend'));
    const where = `${SRC.catalog} MODEL_OPTIONS`;
    if (backend === 'hosted') {
      const modelPath = resolveString(catalog, props.get('modelPath'));
      if (!modelPath) fail(SRC.catalog, 'a hosted image option', 'a `modelPath` string');
      const resolution = props.has('resolution')
        ? resolveString(catalog, props.get('resolution'))
        : null;
      const model = resolution && resolution !== '1k' ? `${modelPath}@${resolution}` : modelPath;
      imageRows.push(entry('bfl', model, where));
    } else if (backend === 'melious') {
      imageRows.push(entry('melious', meliousImageModel, where));
    } else {
      throw new Error(
        `${SRC.catalog}: unknown image backend "${backend}".\n` +
          `  Teach documentation/scripts/generate-models.mjs how to resolve it.`
      );
    }
  }
  if (imageRows.length === 0) fail(SRC.catalog, 'MODEL_OPTIONS', 'at least one image option');

  // Transcription — the chain is provider ids; each names its own model.
  const chain = constStringArray(transcription, 'TRANSCRIPTION_CHAIN');
  if (chain.length === 0) fail(SRC.transcription, 'TRANSCRIPTION_CHAIN', 'a non-empty array');
  const transcriptionModels = {
    voxtral: constString(parse(SRC.voxtral), 'VOXTRAL_TRANSCRIBE_MODEL', SRC.voxtral),
    greenpt: constString(parse(SRC.greenptStt), 'GREENPT_STT_MODEL', SRC.greenptStt),
  };
  const transcriptionRows = chain.map((provider, i) => {
    const model = transcriptionModels[provider];
    if (!model) {
      throw new Error(
        `${SRC.transcription}: TRANSCRIPTION_CHAIN names provider "${provider}" but the ` +
          `generator does not know its model constant.\n` +
          `  Add it to transcriptionModels in documentation/scripts/generate-models.mjs.`
      );
    }
    return entry(provider, model, SRC.transcription, i === 0 ? 'primary' : 'fallback');
  });

  // Embeddings — the service names the model on the LangChain adapter it builds.
  const embeddings = parse(SRC.embeddings);
  let embeddingModel;
  const findModelName = (node) => {
    if (
      !embeddingModel &&
      ts.isPropertyAssignment(node) &&
      node.name &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'modelName'
    ) {
      embeddingModel = resolveString(embeddings, node.initializer);
    }
    ts.forEachChild(node, findModelName);
  };
  findModelName(embeddings);
  if (!embeddingModel) fail(SRC.embeddings, 'modelName', 'a string literal model id');

  const aiLaneDecl = findDeclaration(aiLanes, 'AI_LANES');
  if (!aiLaneDecl || !ts.isObjectLiteralExpression(aiLaneDecl)) {
    fail(SRC.aiLanes, 'AI_LANES', 'an object literal keyed by lane id');
  }
  const artifactNode = objectEntries(aiLaneDecl).get('doc_generation');
  if (!artifactNode) fail(SRC.aiLanes, 'AI_LANES.doc_generation', 'a lane entry');
  const artifact = readLane(aiLanes, artifactNode, SRC.aiLanes, 'AI_LANES.doc_generation');

  // The German task wording is the hand-written half — see the header note.
  const rows = [
    // Die Stufen des Modellwählers. „Ausgewogen" ist `auto`: die Auto-Policy
    // antwortet meist auf Gemma 4, also auf der Lane `gruenerator-medium`.
    {
      id: 'chat',
      task: 'Chat & Texte (Standard, Ausgewogen)',
      models: fromTierRoute(tierRoutes, 'gruenerator-medium'),
    },
    {
      id: 'sparsam',
      task: 'Stromsparende Antworten (Supergrün)',
      models: fromTierRoute(tierRoutes, 'gruenerator-small'),
    },
    {
      id: 'schnell',
      task: 'Schnelle Antworten (Speed)',
      models: fromTierRoute(tierRoutes, 'gruenerator-speed'),
    },
    {
      id: 'gruendlich',
      task: 'Gründliche Antworten (Ultra)',
      models: fromTierRoute(tierRoutes, 'gruenerator-ultra'),
    },
    {
      id: 'zusammenfassen',
      task: 'Lange Dokumente zusammenfassen',
      models: [entry(lane('heavy').provider, lane('heavy').model, `${SRC.intermediate} heavy`)],
    },
    {
      id: 'einordnen',
      task: 'Anfragen einordnen, Zwischenschritte',
      models: [
        entry(lane('standard').provider, lane('standard').model, `${SRC.intermediate} standard`),
      ],
    },
    {
      id: 'artefakte',
      task: 'Dokumente, Präsentationen, PDFs, Tabellen',
      models: [entry(artifact.provider, artifact.model, `${SRC.aiLanes} AI_LANES.doc_generation`)],
    },
    {
      id: 'bilder-verstehen',
      task: 'Bilder verstehen',
      models: [entry(vision.provider, vision.model, `${SRC.chatProviders} VISION_MODEL`)],
    },
    { id: 'bilder-erzeugen', task: 'Bilder erzeugen & bearbeiten', models: imageRows },
    { id: 'transkription', task: 'Untertitel & Transkription', models: transcriptionRows },
    {
      id: 'embeddings',
      task: 'Suche & Notebooks (Embeddings)',
      models: [entry('mistral', embeddingModel, `${SRC.embeddings} modelName`)],
    },
  ];

  const hosts = [...new Set(rows.flatMap((r) => r.models.map((m) => `${m.host} ${m.flag}`)))].sort(
    (a, b) => a.localeCompare(b, 'de')
  );

  return {
    json: JSON.stringify({ rows, hosts }, null, 2) + '\n',
    summary: `${rows.length} Aufgaben über ${hosts.length} Anbieter`,
  };
}

runGenerator({
  outFile: OUT_FILE,
  generate,
  regenerateCmd: 'pnpm --filter @gruenerator/documentation models:generate',
});
