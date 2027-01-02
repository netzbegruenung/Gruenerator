const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Ensure projectRoot is absolute (getDefaultConfig may return '.' which breaks in monorepos)
config.projectRoot = projectRoot;

// Extend default watchFolders (which includes all workspaces) with monorepo packages.
// NOTE: Must spread defaults — replacing them breaks 'use dom' component path resolution.
config.watchFolders = [
  ...(config.watchFolders || []),
  path.resolve(monorepoRoot, 'packages'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Exclude pnpm temp directories from file watching (they get cleaned up and cause ENOENT errors)
config.watcher = {
  ...config.watcher,
  additionalExts: config.watcher?.additionalExts || [],
};
// Exclude .claude/worktrees (sibling git worktrees, multi-GB with their own
// node_modules) — watching them blows past metro-file-map's 240s watch-start
// timeout ("Failed to start watch mode") on large checkouts.
//
// But skip that rule when the project we are building from IS itself inside
// .claude/worktrees: the pattern matches every path containing `/.claude/`, so
// there it blocks the app's own sources. Metro then cannot resolve the entry
// from package.json "main" and every JS path fails at once — `expo export` and
// `:app:createBundleReleaseJsAndAssets` die with "Unable to resolve module
// ./node_modules/expo-router/entry", and the dev client exits the moment it
// connects. Inside such a worktree there are no sibling worktrees to skip
// anyway, so nothing is lost.
const CLAUDE_DIR = /[/\\]\.claude([/\\]|$)/;
config.resolver.blockList = [
  ...(config.resolver.blockList || []),
  /_tmp_\d+/,
  ...(CLAUDE_DIR.test(projectRoot) ? [] : [CLAUDE_DIR]),
];

// Evaluate a module on first use instead of at launch: roughly half the modules
// Start used to load belong to screens nobody has opened yet. An import that is
// needed for its side effect must therefore be a bare `import './x'`, which stays
// eager. Native only: the web bundles of 'use dom' components keep their order.
const getTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (entryPoints, options, getDependenciesOf) => {
  const base = await getTransformOptions(entryPoints, options, getDependenciesOf);
  if (options.platform !== 'ios' && options.platform !== 'android') return base;
  return { ...base, transform: { ...base.transform, inlineRequires: true } };
};

// Handle pnpm's symlinked node_modules structure
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// NOTE: pnpm symlink resolution is on by default in Metro (RN 0.86 / SDK 57) —
// the former `config.resolver.unstable_enableSymlinks = true` override is now
// redundant and flagged by expo-doctor ("Expected undefined"), so it's removed.

// Specify export conditions for React Native.
// 'development' matches the `development` condition in workspace packages
// (packages/shared, packages/contracts, services/hocuspocus) so Metro
// resolves to ./src/*.ts rather than ./dist/*.js. Mobile always bundles
// from source since Metro transforms TS directly.
config.resolver.unstable_conditionNames = ['development', 'require', 'react-native'];

const sentryReactNativeEntry = require.resolve('@sentry/react-native', { paths: [projectRoot] });

const mathjaxCjsPackageJson = require.resolve('@mathjax/src/cjs/package.json', {
  paths: [projectRoot],
});
const mathjaxCjsDir = path.dirname(mathjaxCjsPackageJson) + path.sep;
const mathjaxCjsImports = {
  ...require(mathjaxCjsPackageJson).imports,
  // The app renders with the TeX font (components/chat/math/mathjaxSvg.ts).
  // MathJax's default font would otherwise be bundled unused (~960 kB).
  '#default-font/*': '@mathjax/mathjax-tex-font/cjs/*',
};

const IONICONS_WRAPPER = path.resolve(projectRoot, 'components/icons/Ionicons.tsx');
const ZOD_LOCALES_SHIM = path.resolve(projectRoot, 'shims/zod-locales.js');
const MISTRAL_VOICE_COMPONENTS_SHIM = path.resolve(
  projectRoot,
  'shims/mistral-voice-components.js'
);

// Custom resolver for various edge cases
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Dedupe React to a single physical copy for the whole bundle.
  // pnpm's `node-linker=hoisted` leaves several react@19.2.3 dirs on disk
  // (apps/mobile, react-native, @tanstack/react-query, @assistant-ui/*), and
  // Metro resolves `react` from each importer's own folder — so the bundle
  // otherwise ships multiple React instances with separate hook/context
  // internals. Cross-package context then misses: react-query throws
  // "No QueryClient set" once a subtree (e.g. the assistant-ui chat tree)
  // resolves a different React copy than the QueryClientProvider. Resolving
  // every react/react-dom request as if imported from the app root collapses
  // them to one instance (apps/mobile/node_modules/react, the Expo-pinned one).
  if (
    moduleName === 'react' ||
    moduleName.startsWith('react/') ||
    moduleName === 'react-dom' ||
    moduleName.startsWith('react-dom/')
  ) {
    return context.resolveRequest(
      { ...context, originModulePath: path.join(projectRoot, 'index.js') },
      moduleName,
      platform
    );
  }

  // Every Ionicons import in the app gets the decorative-by-default wrapper
  // (components/icons/Ionicons.tsx). The wrapper itself imports the real package,
  // so requests from that file go through untouched.
  if (
    moduleName === '@react-native-vector-icons/ionicons' &&
    context.originModulePath !== IONICONS_WRAPPER
  ) {
    return { type: 'sourceFile', filePath: IONICONS_WRAPPER };
  }

  // Dedupe @tanstack/react-query (+ query-core) to a single physical copy, for
  // the same reason as React above. A within-range deps bump moved the shared
  // packages to react-query 5.101.0 while apps/mobile stayed at 5.100.9, so
  // Metro shipped two react-query modules — each creating its own
  // QueryClientContext. The chat tree (via @gruenerator/chat's
  // useFileMentionData) then read a different context than the app-root
  // QueryClientProvider, reviving "No QueryClient set" in the notebook/main
  // chat. Resolving every react-query request from the app root collapses them
  // to the one instance the provider uses (apps/mobile/node_modules).
  if (
    moduleName === '@tanstack/react-query' ||
    moduleName.startsWith('@tanstack/react-query/') ||
    moduleName === '@tanstack/query-core' ||
    moduleName.startsWith('@tanstack/query-core/')
  ) {
    return context.resolveRequest(
      { ...context, originModulePath: path.join(projectRoot, 'index.js') },
      moduleName,
      platform
    );
  }

  // Dedupe @sentry/core inside the Sentry SDK to the copy @sentry/react-native
  // itself uses. The SDK family pins one exact core version (10.75.2 for RN
  // 8.28), but web/api hoist a newer @sentry/core to the root, so the hoisted
  // linker nests a private copy under each of the seven bundled Sentry
  // packages — and Metro bundled all seven: ~5.8 MB of identical code, a
  // quarter of the bundle, measured with Expo Atlas. Only requests from Sentry
  // packages are redirected; they are the ones bound to that pinned version.
  // @sentry/conventions nests the same way (root 0.38 for the API, 0.16 for
  // the RN SDK family): four identical copies, ~1.2 MB of source.
  if (
    /^@sentry\/(core|conventions)(\/|$)/.test(moduleName) &&
    /[/\\]node_modules[/\\]@sentry(-internal)?[/\\]/.test(context.originModulePath)
  ) {
    return context.resolveRequest(
      { ...context, originModulePath: sentryReactNativeEntry },
      moduleName,
      platform
    );
  }

  // zod ships an ESM and a CJS build, and Metro picks per importer (`import`
  // → index.js, `require` → index.cjs), so both landed in the bundle (~1.8 MB
  // of source). Every .cjs file has an .js twin: always take that one.
  // Its locale index re-exports ~50 locales Metro cannot tree-shake; the shim
  // keeps `en` (zod's default) and `de`.
  if (
    /[/\\]node_modules[/\\]zod[/\\]/.test(context.originModulePath) &&
    /^\.\.\/locales\/index\.c?js$/.test(moduleName)
  ) {
    return { type: 'sourceFile', filePath: ZOD_LOCALES_SHIM };
  }
  if (moduleName === 'zod' || moduleName.startsWith('zod/')) {
    const resolved = context.resolveRequest(context, moduleName, platform);
    if (resolved.type === 'sourceFile' && resolved.filePath.endsWith('.cjs')) {
      return { type: 'sourceFile', filePath: resolved.filePath.replace(/\.cjs$/, '.js') };
    }
    return resolved;
  }

  // The Mistral SDK's voice agent imports a dozen schemas from the models
  // barrel, which re-exports every model of the SDK (~1.25 MB of source).
  if (
    moduleName === '../../models/components/index.js' &&
    /[/\\]@mistralai[/\\]mistralai[/\\]esm[/\\]extra[/\\]voice-agents[/\\]/.test(
      context.originModulePath
    )
  ) {
    return { type: 'sourceFile', filePath: MISTRAL_VOICE_COMPONENTS_SHIM };
  }

  // Fix 'use dom' component resolution in monorepo.
  // The DOM transformer generates a relative path from node_modules/expo/dom/entry.js
  // to the component, but miscounts directory levels in a pnpm monorepo.
  // The generated path has one extra '..' — fix by resolving against projectRoot.
  if (
    moduleName.includes('apps/mobile/components/') &&
    context.originModulePath?.includes('node_modules/expo/dom/')
  ) {
    const componentRelative = moduleName.replace(/^\.\/[./]*/, '');
    const absolutePath = path.resolve(monorepoRoot, componentRelative);
    return { type: 'sourceFile', filePath: absolutePath };
  }

  // Shim isomorphic-webcrypto — its RN entry crashes in Android WebView
  // by writing to read-only navigator.userAgent getter
  if (moduleName === 'isomorphic-webcrypto' || moduleName.startsWith('isomorphic-webcrypto/')) {
    return {
      type: 'sourceFile',
      filePath: path.resolve(projectRoot, 'shims/isomorphic-webcrypto.js'),
    };
  }

  // Handle entities/lib/maps/entities.json - markdown-it needs this but entities package
  // doesn't export it. Resolve directly to the file.
  if (moduleName === 'entities/lib/maps/entities.json') {
    const entitiesPath = path.resolve(
      monorepoRoot,
      'node_modules/markdown-it/node_modules/entities/lib/maps/entities.json'
    );
    return { type: 'sourceFile', filePath: entitiesPath };
  }

  // MathJax 4's CommonJS build maps `#…` subpath imports to other packages
  // (`"#mhchem/*": "mhchemparser/dist/*"`). Node allows such bare targets;
  // Metro joins every target onto the package directory, so it cannot resolve
  // them. Rewrite the specifier with MathJax's own map and resolve that.
  // `#default-font` points at the TeX font instead (see `mathjaxCjsImports`).
  if (moduleName.startsWith('#') && context.originModulePath.startsWith(mathjaxCjsDir)) {
    for (const [key, target] of Object.entries(mathjaxCjsImports)) {
      const prefix = key.slice(0, -1); // '#mhchem/*' → '#mhchem/'
      if (moduleName.startsWith(prefix)) {
        return context.resolveRequest(
          context,
          target.slice(0, -1) + moduleName.slice(prefix.length),
          platform
        );
      }
    }
  }

  // Resolve .js imports to .ts files (for ESM-style imports in shared package)
  if (moduleName.endsWith('.js')) {
    const tsName = moduleName.replace(/\.js$/, '.ts');
    try {
      return context.resolveRequest(context, tsName, platform);
    } catch {
      // Fall through to default resolution
    }
  }

  return context.resolveRequest(context, moduleName, platform);
};

// NOTE: Do NOT set disableHierarchicalLookup=true — it breaks 'use dom' components
// because expo's internal module resolution needs to walk up from
// node_modules/expo/ to find sibling packages at the monorepo root.

module.exports = config;
