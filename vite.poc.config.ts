import path from "node:path";
import fs from "node:fs";
import { Module } from "node:module";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const repositoryRoot = path.dirname(fileURLToPath(import.meta.url));
const localAppRoot = path.join(repositoryRoot, "vite-poc");
const publicRoot = path.join(repositoryRoot, "public");
const viteBasePath = "/_vite-poc/";
const quizWorkerCatalogDevelopmentUrl = `${viteBasePath}__foxiesdeck_quiz_worker_catalog__.json`;
const viteOutputDirectory = process.env.FOXIESDECK_VITE_OUT_DIR
  ? path.resolve(repositoryRoot, process.env.FOXIESDECK_VITE_OUT_DIR)
  : path.join(repositoryRoot, ".vite-poc-dist");
function isDedicatedChild(parent: string, candidate: string) {
  const relative = path.relative(parent, candidate);
  return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
}
if (!isDedicatedChild(repositoryRoot, viteOutputDirectory)
    && !isDedicatedChild(path.resolve("D:/FoxiesDeckBuild"), viteOutputDirectory)) {
  throw new Error("Vite output must be a dedicated directory inside the repository or D:/FoxiesDeckBuild.");
}

function bundledSuperWaterFontPlugin(command: "build" | "serve"): Plugin {
  const fontPath = path.join(publicRoot, "fonts", "super-water.ttf");

  return {
    name: "vite-poc-bundled-super-water-font",
    buildStart() {
      // Vite serves this file directly from the repository public-asset
      // middleware in dev; emitFile is only available in build mode.
      if (command !== "build") return;
      this.emitFile({
        type: "asset",
        fileName: "fonts/super-water.ttf",
        source: fs.readFileSync(fontPath),
      });
    },
  };
}

function bundledPushServiceWorkerPlugin(command: "build" | "serve"): Plugin {
  const workerPath = path.join(repositoryRoot, "worker", "index.js");

  return {
    name: "vite-poc-bundled-push-service-worker",
    buildStart() {
      if (command !== "build") return;
      this.emitFile({
        type: "asset",
        fileName: "push-service-worker.js",
        source: fs.readFileSync(workerPath),
      });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (
          command !== "serve"
          || request.method !== "GET"
          || !request.url
          || request.url.split("?", 1)[0] !== `${viteBasePath}push-service-worker.js`
        ) {
          return next();
        }

        response.statusCode = 200;
        response.setHeader("Content-Type", "text/javascript; charset=utf-8");
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Service-Worker-Allowed", viteBasePath);
        fs.createReadStream(workerPath).pipe(response);
      });
    },
  };
}

function repositoryPublicAssetMiddleware() {
  const mimeTypes: Record<string, string> = {
    ".avif": "image/avif",
    ".css": "text/css; charset=utf-8",
    ".gif": "image/gif",
    ".html": "text/html; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
  };

  return (
    request: import("vite").Connect.IncomingMessage,
    response: import("node:http").ServerResponse,
    next: (error?: unknown) => void,
  ) => {
    if (request.method !== "GET" || !request.url) return next();

    let pathname: string;
    try {
      pathname = decodeURIComponent(request.url.split("?", 1)[0] ?? "");
    } catch {
      response.statusCode = 400;
      return response.end("Invalid asset path");
    }

    if (pathname.startsWith("/_vite-poc/") || pathname.startsWith("/api/") || pathname.startsWith("/@")) {
      return next();
    }

    const assetRoot = publicRoot;
    const assetPath = `.${pathname}`;
    const resolvedPath = path.resolve(assetRoot, assetPath);
    if (!resolvedPath.startsWith(`${assetRoot}${path.sep}`)) return next();

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolvedPath);
    } catch {
      return next();
    }
    if (!stat.isFile()) return next();

    response.statusCode = 200;
    response.setHeader("Content-Type", mimeTypes[path.extname(resolvedPath).toLowerCase()] ?? "application/octet-stream");
    response.setHeader("Content-Length", stat.size);
    response.setHeader("Cache-Control", "public, max-age=3600");
    fs.createReadStream(resolvedPath).pipe(response);
  };
}

function serveRepositoryPublicAssets() {
  return {
    name: "vite-poc-repository-public-assets",
    configureServer(server: import("vite").ViteDevServer) {
      server.middlewares.use(repositoryPublicAssetMiddleware());
    },
    configurePreviewServer(server: import("vite").PreviewServer) {
      server.middlewares.use(repositoryPublicAssetMiddleware());
    },
  };
}

function preserveRootPublicStylesheetUrls() {
  return {
    name: "vite-poc-root-public-stylesheet-urls",
    transformIndexHtml: {
      order: "post" as const,
      handler(html: string) {
        return html.replaceAll(
          "/_vite-poc/offline-shell/card-design.css",
          "/offline-shell/card-design.css",
        );
      },
    },
  };
}

function reportBundleComposition(): Plugin {
  return {
    name: "vite-poc-bundle-composition-report",
    generateBundle(_options, bundle) {
      if (process.env.FOXIESDECK_VITE_REPORT_BUNDLE !== "1") return;

      for (const output of Object.values(bundle)) {
        if (output.type !== "chunk") continue;
        if (output.code.length < 64 * 1024 && !/inventory-store|card-definitions/.test(output.fileName)) continue;
        const largestModules = Object.entries(output.modules)
          .sort((first, second) => second[1].renderedLength - first[1].renderedLength)
          .slice(0, 20)
          .map(([id, details]) => ({
            module: path.relative(repositoryRoot, id.replaceAll("/", path.sep)),
            renderedBytes: details.renderedLength,
            originalBytes: details.originalLength,
          }));
        console.info(`[vite-poc-bundle] ${output.fileName}`, JSON.stringify(largestModules));
      }
    },
  };
}

function quizWorkerDataAliasPlugin(): Plugin {
  const runtimeModule = path.join(repositoryRoot, "src", "features", "quiz", "quiz-pool-worker-catalog.ts");
  const cardsModule = path.resolve(repositoryRoot, "src", "data", "cards.ts");
  const definitionsModule = path.resolve(repositoryRoot, "src", "data", "card-definitions.generated.ts");
  const cardsModuleWithoutExtension = cardsModule.slice(0, -path.extname(cardsModule).length);
  const definitionsModuleWithoutExtension = definitionsModule.slice(0, -path.extname(definitionsModule).length);

  return {
    name: "vite-poc-quiz-worker-data-aliases",
    enforce: "pre",
    resolveId(source) {
      const normalizedSource = path.resolve(source);
      if (
        source === "@/data/cards" ||
        source === "@/data/card-definitions.generated" ||
        normalizedSource === cardsModule ||
        normalizedSource === definitionsModule ||
        normalizedSource === cardsModuleWithoutExtension ||
        normalizedSource === definitionsModuleWithoutExtension
      ) {
        return runtimeModule;
      }
      return null;
    },
  };
}

function enforceQuizWorkerBundleBudget(): Plugin {
  const maximumBytes = 1024 * 1024;

  return {
    name: "vite-poc-quiz-worker-bundle-budget",
    generateBundle(_options, bundle) {
      const workerAssets = Object.values(bundle).filter(
        (output) => output.type === "asset" && /^assets\/quiz-pool\.worker-[^/]+\.js$/u.test(output.fileName),
      );
      if (workerAssets.length !== 1) {
        this.error(`Expected one packaged quiz worker, found ${workerAssets.length}.`);
      }

      const worker = workerAssets[0];
      if (!worker || worker.type !== "asset") return;
      const workerSource = worker.source;
      const workerBytes = typeof workerSource === "string"
        ? Buffer.byteLength(workerSource)
        : workerSource.byteLength;
      if (workerBytes > maximumBytes) {
        this.error(`Quiz worker bundle is ${workerBytes} bytes; budget is ${maximumBytes} bytes.`);
      }
      console.info(`[vite-poc-quiz-worker] ${workerBytes} bytes (budget ${maximumBytes})`);
    },
  };
}

function loadTsModule(relativePath: string) {
  const filename = path.resolve(repositoryRoot, relativePath);
  type RuntimeNodeModule = NodeModule & {
    _compile(code: string, filename: string): void;
  };
  type RuntimeNodeModuleConstructor = typeof Module & {
    _nodeModulePaths(path: string): string[];
  };
  const cache = new Map<string, RuntimeNodeModule>();

  function resolveTsFilename(moduleFilename: string) {
    const candidates = [moduleFilename, `${moduleFilename}.ts`, `${moduleFilename}.tsx`, path.join(moduleFilename, "index.ts")];
    const resolved = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
    if (!resolved) throw new Error(`Quiz catalog build module was not found: ${moduleFilename}`);
    return resolved;
  }

  function compileModule(moduleFilename: string): RuntimeNodeModule["exports"] {
    const resolvedFilename = resolveTsFilename(moduleFilename);
    const cached = cache.get(resolvedFilename);
    if (cached) return cached.exports;

    const source = fs.readFileSync(resolvedFilename, "utf8");
    const output = ts.transpileModule(source, {
      compilerOptions: {
        esModuleInterop: true,
        module: ts.ModuleKind.CommonJS,
        moduleResolution: ts.ModuleResolutionKind.Node10,
        target: ts.ScriptTarget.ES2022,
        paths: { "@/*": ["src/*"] },
        baseUrl: repositoryRoot,
      },
      fileName: resolvedFilename,
    }).outputText;
    const tsModule = new Module(resolvedFilename) as RuntimeNodeModule;
    const originalRequire = tsModule.require.bind(tsModule);
    cache.set(resolvedFilename, tsModule);
    tsModule.filename = resolvedFilename;
    tsModule.paths = (Module as RuntimeNodeModuleConstructor)._nodeModulePaths(path.dirname(resolvedFilename));
    tsModule.require = (request: string) => {
      if (request.startsWith("@/")) {
        return compileModule(path.resolve(repositoryRoot, "src", request.slice(2)));
      }
      if (request.startsWith(".")) {
        return compileModule(path.resolve(path.dirname(resolvedFilename), request));
      }
      return originalRequire(request);
    };
    tsModule._compile(output, resolvedFilename);
    return tsModule.exports;
  }

  return compileModule(filename) as Record<string, unknown>;
}

function quizWorkerCatalogAssetPlugin(command: "build" | "serve"): Plugin {
  let catalogManifestJson: string | undefined;
  let catalogManifestPackagedJson: string | undefined;
  let catalogManifestAssetName: string | undefined;
  let catalogAssets = new Map<string, string>();
  let catalogAssetsGzip = new Map<string, Buffer>();
  let cardGroupManifestJson: string | undefined;
  let cardGroupAssets = new Map<string, Buffer>();

  function getCatalogAssets() {
    if (catalogManifestJson !== undefined) {
      return {
        manifest: catalogManifestJson,
        packagedManifest: catalogManifestPackagedJson!,
        files: catalogAssets,
        gzipFiles: catalogAssetsGzip,
        cardGroupManifest: cardGroupManifestJson!,
        cardGroupFiles: cardGroupAssets,
      };
    }
    const { VOCABULARY_CARDS } = loadTsModule("src/data/cards.ts") as {
      VOCABULARY_CARDS: import("./src/types/domain").VocabularyCard[];
    };
    const { CARD_DEFINITIONS } = loadTsModule("src/data/card-definitions.generated.ts") as {
      CARD_DEFINITIONS: import("./src/data/card-definitions").CardDefinitionMap;
    };
    const { LOCALE_CODES, LANGUAGE_CODES } = loadTsModule("src/data/languages.ts") as {
      LOCALE_CODES: import("./src/types/domain").LocaleCode[];
      LANGUAGE_CODES: import("./src/types/domain").LanguageCode[];
    };
    const { createQuizWorkerCatalogAssets } = loadTsModule("src/features/quiz/quiz-pool-worker-catalog.ts") as {
      createQuizWorkerCatalogAssets: (
        cards: import("./src/types/domain").VocabularyCard[],
        definitions: import("./src/data/card-definitions").CardDefinitionMap,
        localeCodes: import("./src/types/domain").LocaleCode[],
        languageCodes: import("./src/types/domain").LanguageCode[],
      ) => {
        core: unknown[];
        translations: Record<string, unknown>;
        definitions: Record<string, unknown>;
        examples: Record<string, unknown>;
      };
    };
    const { createCardGroupCatalogAsset } = loadTsModule("src/features/cards/card-group-assets.ts") as {
      createCardGroupCatalogAsset: (
        language: import("./src/types/domain").LanguageCode,
        cards: readonly import("./src/types/domain").VocabularyCard[],
      ) => { version: 1; language: string; groups: Record<string, unknown> };
    };
    if (!Array.isArray(VOCABULARY_CARDS) || VOCABULARY_CARDS.length === 0 || !CARD_DEFINITIONS) {
      throw new Error("Cannot package the authoritative vocabulary/definition catalog for the quiz worker.");
    }

    const payloads = createQuizWorkerCatalogAssets(VOCABULARY_CARDS, CARD_DEFINITIONS, LOCALE_CODES, LANGUAGE_CODES);
    const files = new Map<string, string>();
    const gzipFiles = new Map<string, Buffer>();
    const urls: Record<string, string> = {};
    let totalRawBytes = 0;
    let totalGzipBytes = 0;

    function addAsset(kind: string, key: string, value: unknown) {
      const body = JSON.stringify(value);
      const rawBytes = Buffer.byteLength(body);
      const compressedBody = gzipSync(body);
      const compressedBytes = compressedBody.byteLength;
      const contentHash = createHash("sha256").update(body).digest("hex").slice(0, 16);
      const assetName = `assets/quiz-worker-catalog-${kind}-${key}-${contentHash}.json`;
      const assetUrl = `${viteBasePath}${assetName}`;
      files.set(assetName, body);
      // Android's asset merger strips a terminal `.gz` suffix and inflates the
      // file, so keep the gzip payload under a non-special `.gzbin` extension.
      gzipFiles.set(`${assetName}.gzbin`, compressedBody);
      urls[`${kind}:${key}`] = assetUrl;
      totalRawBytes += rawBytes;
      totalGzipBytes += compressedBytes;
      return { rawBytes, compressedBytes };
    }

    const coreStats = addAsset("core", "all", payloads.core);
    const translationStats = Object.entries(payloads.translations).map(([locale, payload]) => ({
      locale,
      ...addAsset("translations", locale, payload),
    }));
    const definitionStats = Object.entries(payloads.definitions).map(([locale, payload]) => ({
      locale,
      ...addAsset("definitions", locale, payload),
    }));
    const exampleStats = Object.entries(payloads.examples).map(([language, payload]) => ({
      language,
      ...addAsset("examples", language, payload),
    }));
    const compressedGroupFiles = new Map<string, Buffer>();
    const groupLanguageUrls: Record<string, string> = {};
    let groupCatalogRawBytes = 0;
    let groupCatalogGzipBytes = 0;
    for (const language of LANGUAGE_CODES) {
      const body = JSON.stringify(createCardGroupCatalogAsset(language, VOCABULARY_CARDS));
      const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
      const fileName = `assets/card-group-catalog-${language}-${hash}.json`;
      const compressedFileName = `${fileName}.gzbin`;
      const compressedBody = gzipSync(body);
      compressedGroupFiles.set(compressedFileName, compressedBody);
      groupLanguageUrls[language] = `${viteBasePath}${compressedFileName}`;
      groupCatalogRawBytes += Buffer.byteLength(body);
      groupCatalogGzipBytes += compressedBody.byteLength;
    }
    const cardGroupManifest = {
      version: 1,
      languages: groupLanguageUrls,
    };
    cardGroupManifestJson = JSON.stringify(cardGroupManifest);
    const maximumGroupCatalogGzipBytes = 8 * 1024 * 1024;
    if (groupCatalogGzipBytes > maximumGroupCatalogGzipBytes) {
      throw new Error(`Compressed card-group catalogs are ${groupCatalogGzipBytes} bytes; budget is ${maximumGroupCatalogGzipBytes} bytes.`);
    }
    cardGroupAssets = compressedGroupFiles;
    const manifest = {
      version: 2,
      cardCount: payloads.core.length,
      assets: {
        core: urls["core:all"],
        translations: Object.fromEntries(Object.keys(payloads.translations).map((locale) => [locale, urls[`translations:${locale}`]])),
        definitions: Object.fromEntries(Object.keys(payloads.definitions).map((locale) => [locale, urls[`definitions:${locale}`]])),
        examples: Object.fromEntries(Object.keys(payloads.examples).map((language) => [language, urls[`examples:${language}`]])),
      },
    };
    catalogManifestJson = JSON.stringify(manifest);
    const packagedManifest = {
      ...manifest,
      assets: {
        core: `${manifest.assets.core}.gzbin`,
        translations: Object.fromEntries(Object.entries(manifest.assets.translations)
          .map(([locale, url]) => [locale, `${url}.gzbin`])),
        definitions: Object.fromEntries(Object.entries(manifest.assets.definitions)
          .map(([locale, url]) => [locale, `${url}.gzbin`])),
        examples: Object.fromEntries(Object.entries(manifest.assets.examples)
          .map(([language, url]) => [language, `${url}.gzbin`])),
      },
    };
    catalogManifestPackagedJson = JSON.stringify(packagedManifest);
    const manifestHash = createHash("sha256").update(catalogManifestPackagedJson).digest("hex").slice(0, 16);
    catalogManifestAssetName = `assets/quiz-worker-catalog-manifest-${manifestHash}.json`;
    catalogAssets = files;
    catalogAssetsGzip = gzipFiles;
    const manifestRawBytes = Buffer.byteLength(catalogManifestJson);
    totalRawBytes += manifestRawBytes;
    totalGzipBytes += gzipSync(catalogManifestJson).byteLength;
    const maximumCatalogBytes = 64 * 1024 * 1024;
    if (totalRawBytes > maximumCatalogBytes) {
      throw new Error(`Split quiz catalog is ${totalRawBytes} bytes; total source asset budget is ${maximumCatalogBytes} bytes.`);
    }
    console.info(`[vite-poc-quiz-catalog] ${payloads.core.length} cards; ${totalRawBytes} aggregate raw / ${totalGzipBytes} gzip bytes`);
    console.info(`[vite-poc-quiz-catalog:core] ${coreStats.rawBytes} raw / ${coreStats.compressedBytes} gzip bytes`);
    console.info(`[vite-poc-quiz-catalog:translations] ${JSON.stringify(translationStats)}`);
    console.info(`[vite-poc-quiz-catalog:definitions] ${JSON.stringify(definitionStats)}`);
    console.info(`[vite-poc-quiz-catalog:examples] ${JSON.stringify(exampleStats)}`);
    console.info(`[vite-poc-card-groups] ${compressedGroupFiles.size} language assets; ${groupCatalogRawBytes} aggregate raw / ${groupCatalogGzipBytes} gzip bytes`);
    return {
      manifest: catalogManifestJson,
      packagedManifest: catalogManifestPackagedJson,
      files,
      gzipFiles,
      cardGroupManifest: cardGroupManifestJson,
      cardGroupFiles: cardGroupAssets,
    };
  }

  const middleware = (
    request: import("vite").Connect.IncomingMessage,
    response: import("node:http").ServerResponse,
    next: (error?: unknown) => void,
  ) => {
    if (request.method !== "GET" || !request.url) return next();

    let pathname: string;
    try {
      pathname = new URL(request.url, "http://localhost").pathname;
    } catch {
      return next();
    }
    const isCatalogManifest = pathname === quizWorkerCatalogDevelopmentUrl;
    const isCatalogAsset = pathname.startsWith(`${viteBasePath}assets/quiz-worker-catalog-`);
    const isCardGroupManifest = pathname === `${viteBasePath}assets/card-group-catalog-manifest.json`;
    const isCardGroupAsset = pathname.startsWith(`${viteBasePath}assets/card-group-catalog-`) && pathname.endsWith(".json.gzbin");
    if (!isCatalogManifest && !isCatalogAsset && !isCardGroupManifest && !isCardGroupAsset) return next();

    const { manifest, files, cardGroupManifest, cardGroupFiles } = getCatalogAssets();
    const body = isCatalogManifest
      ? manifest
      : isCardGroupManifest
        ? cardGroupManifest
        : isCardGroupAsset
          ? cardGroupFiles.get(pathname.slice(viteBasePath.length))
          : files.get(pathname.slice(viteBasePath.length));
    if (body === undefined) return next();
    response.statusCode = 200;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Content-Length", typeof body === "string" ? Buffer.byteLength(body) : body.byteLength);
    if (isCardGroupAsset) response.setHeader("Content-Encoding", "gzip");
    response.setHeader("Cache-Control", "no-store");
    response.end(body);
  };

  const previewMiddleware = (
    request: import("vite").Connect.IncomingMessage,
    response: import("node:http").ServerResponse,
    next: (error?: unknown) => void,
  ) => {
    if (request.method !== "GET" || !request.url) return next();

    let pathname: string;
    try {
      pathname = new URL(request.url, "http://localhost").pathname;
    } catch {
      return next();
    }
    if (!pathname.startsWith(viteBasePath)) return next();
    const relativePath = pathname.slice(viteBasePath.length);
    const isQuizCatalogAsset = relativePath.startsWith("assets/quiz-worker-catalog-") && relativePath.endsWith(".gzbin");
    const isCardGroupAsset = relativePath.startsWith("assets/card-group-catalog-") && relativePath.endsWith(".json.gzbin");
    if (!isQuizCatalogAsset && !isCardGroupAsset) return next();

    // The compressed catalog files are already emitted into the Vite output
    // during build. Re-serializing all 59k cards here would block the preview
    // server on the first quiz request, so serve the immutable packaged bytes.
    const assetPath = path.resolve(viteOutputDirectory, relativePath);
    if (!assetPath.startsWith(`${viteOutputDirectory}${path.sep}`)) return next();

    let assetStats: fs.Stats;
    try {
      assetStats = fs.statSync(assetPath);
    } catch {
      return next();
    }
    if (!assetStats.isFile()) return next();

    response.statusCode = 200;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Content-Encoding", "gzip");
    response.setHeader("Content-Length", assetStats.size);
    response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    fs.createReadStream(assetPath).pipe(response);
  };

  return {
    name: "vite-poc-packaged-quiz-worker-catalog",
    applyToEnvironment(environment) {
      return !environment.config.isWorker;
    },
    buildStart() {
      // Development serves the catalog lazily through the middleware below;
      // eagerly preparing/emitting every locale here adds startup work to
      // unrelated routes and emitFile is not available in Vite serve mode.
      if (command === "serve") return;
      const { packagedManifest, gzipFiles } = getCatalogAssets();
      for (const [fileName, source] of gzipFiles) this.emitFile({ type: "asset", fileName, source });
      this.emitFile({ type: "asset", fileName: catalogManifestAssetName!, source: packagedManifest });
      const { cardGroupManifest, cardGroupFiles } = getCatalogAssets();
      for (const [fileName, source] of cardGroupFiles) this.emitFile({ type: "asset", fileName, source });
      this.emitFile({ type: "asset", fileName: "assets/card-group-catalog-manifest.json", source: cardGroupManifest });
    },
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(previewMiddleware);
    },
    generateBundle(_options, bundle) {
      if (!catalogManifestAssetName) this.error("Quiz worker catalog manifest was not generated.");
      const packagedUrl = `${viteBasePath}${catalogManifestAssetName}`;
      const workerAssets = Object.values(bundle).filter(
        (output) => output.type === "asset" && /^assets\/quiz-pool\.worker-[^/]+\.js$/u.test(output.fileName),
      );
      for (const worker of workerAssets) {
        if (worker.type !== "asset" || typeof worker.source !== "string") continue;
        if (!worker.source.includes(quizWorkerCatalogDevelopmentUrl)) {
          this.error("Quiz worker catalog URL placeholder is missing from the packaged worker.");
        }
        worker.source = worker.source.replaceAll(quizWorkerCatalogDevelopmentUrl, packagedUrl);
      }
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const envDirectory = process.env.FOXIESDECK_ENV_DIR
    ? path.resolve(process.env.FOXIESDECK_ENV_DIR)
    : repositoryRoot;
  const publicEnvironment = loadEnv(mode, envDirectory, "NEXT_PUBLIC_");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    ?? publicEnvironment.NEXT_PUBLIC_SUPABASE_URL
    ?? "";
  const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ?? publicEnvironment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ?? "";
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
    ?? publicEnvironment.NEXT_PUBLIC_SITE_URL
    ?? "https://www.foxiesdeck.com";
  const androidPackageName = process.env.NEXT_PUBLIC_TWA_PACKAGE_NAME
    ?? publicEnvironment.NEXT_PUBLIC_TWA_PACKAGE_NAME
    ?? "com.LigidTools.Glidecore";

  return {
    root: localAppRoot,
    publicDir: path.join(repositoryRoot, "public"),
    base: viteBasePath,
    plugins: [
      {
        name: "vite-poc-relative-server-action-aliases",
        enforce: "pre",
        resolveId(source, importer) {
          const normalizedImporter = importer?.replace(/\\/g, "/") ?? "";
          if (source === "./daily-streak-actions" && normalizedImporter.includes("/features/daily-streak/")) {
            return path.join(localAppRoot, "compat/daily-streak-actions.ts");
          }
          if (source === "../game-actions" && normalizedImporter.includes("/features/games/components/")) {
            return path.join(localAppRoot, "compat/game-actions.ts");
          }
          if (source === "./mission-actions" && normalizedImporter.includes("/features/missions/")) {
            return path.join(localAppRoot, "compat/mission-actions.ts");
          }
          return null;
        },
      },
      bundledSuperWaterFontPlugin(command),
      bundledPushServiceWorkerPlugin(command),
      serveRepositoryPublicAssets(),
      preserveRootPublicStylesheetUrls(),
      quizWorkerCatalogAssetPlugin(command),
      reportBundleComposition(),
      enforceQuizWorkerBundleBudget(),
      react(),
    ],
    worker: {
      plugins: () => [quizWorkerDataAliasPlugin()],
    },
    resolve: {
      alias: [
        ...(process.env.FOXIESDECK_VITE_REACT_PROFILER === "1"
          ? [{ find: "react-dom/client", replacement: path.join(repositoryRoot, "node_modules/react-dom/profiling.js") }]
          : []),
        { find: "@/features/auth/actions", replacement: path.join(localAppRoot, "compat/auth-actions.ts") },
        { find: "@/features/gems/gem-actions", replacement: path.join(localAppRoot, "compat/gem-actions.ts") },
        { find: "@/features/daily-streak/daily-streak-actions", replacement: path.join(localAppRoot, "compat/daily-streak-actions.ts") },
        { find: "@/features/games/game-actions", replacement: path.join(localAppRoot, "compat/game-actions.ts") },
        { find: "@/features/quiz/actions", replacement: path.join(localAppRoot, "compat/quiz-actions.ts") },
        { find: "@/features/reviews/actions", replacement: path.join(localAppRoot, "compat/review-actions.ts") },
        { find: "@/features/themes/actions", replacement: path.join(localAppRoot, "compat/theme-actions.ts") },
        { find: "@/features/cards/image-text-translate-actions", replacement: path.join(localAppRoot, "compat/image-translation-actions.ts") },
        { find: "@/features/cards/card-group-runtime", replacement: path.join(localAppRoot, "compat/card-group-runtime.ts") },
        { find: "@/lib/supabase/config", replacement: path.join(localAppRoot, "compat/supabase-config.ts") },
        { find: "@/components/site-footer", replacement: path.join(localAppRoot, "compat/site-footer.tsx") },
        { find: "@/components/analytics-session-tracker", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/components/twa-analytics-provider", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/components/native-loading-cards-bridge", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/components/performance-diagnostics-provider", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/lib/analytics-events", replacement: path.join(localAppRoot, "compat/analytics-events.ts") },
        { find: "@/lib/supabase/admin", replacement: path.join(localAppRoot, "compat/server-boundary.ts") },
        { find: "@/lib/supabase/server", replacement: path.join(localAppRoot, "compat/server-boundary.ts") },
        { find: "@/features/inventory/cloud-actions", replacement: path.join(localAppRoot, "compat/inventory-actions.ts") },
        { find: "@/features/missions/mission-actions", replacement: path.join(localAppRoot, "compat/mission-actions.ts") },
        { find: "@/features/subscriptions/subscription-actions", replacement: path.join(localAppRoot, "compat/subscription-actions.ts") },
        { find: "@/i18n/server", replacement: path.join(localAppRoot, "next-compat/server-locale.ts") },
        { find: "next/navigation", replacement: path.join(localAppRoot, "next-compat/navigation.tsx") },
        { find: "next/image", replacement: path.join(localAppRoot, "next-compat/image.tsx") },
        { find: "next/link", replacement: path.join(localAppRoot, "next-compat/link.tsx") },
        { find: "next/dynamic", replacement: path.join(localAppRoot, "next-compat/dynamic.tsx") },
        { find: "@", replacement: path.join(repositoryRoot, "src") },
      ],
    },
    define: {
      __FOXIESDECK_ANDROID_VERSION_CODE__: JSON.stringify(process.env.FOXIESDECK_ANDROID_VERSION_CODE ?? ""),
      __FOXIESDECK_QUIZ_WORKER_PROFILE__: JSON.stringify(process.env.FOXIESDECK_QUIZ_WORKER_PROFILE === "1"),
      __FOXIESDECK_VITE_QUIZ_WORKER_CATALOG_URL__: JSON.stringify(quizWorkerCatalogDevelopmentUrl),
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(supabaseUrl),
      "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(supabasePublishableKey),
      "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify(siteUrl),
      "process.env.NEXT_PUBLIC_TWA_PACKAGE_NAME": JSON.stringify(androidPackageName),
      "process.env.NODE_ENV": JSON.stringify(mode === "production" ? "production" : "development"),
    },
    server: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: true,
    },
    build: {
      outDir: viteOutputDirectory,
      emptyOutDir: true,
      copyPublicDir: false,
      assetsDir: "assets",
      sourcemap: process.env.FOXIESDECK_VITE_SOURCE_MAP === "1",
      manifest: process.env.FOXIESDECK_VITE_SOURCE_MAP === "1",
      rollupOptions: {
        input: {
          index: path.join(localAppRoot, "index.html"),
          baselineHtml: path.join(localAppRoot, "baseline-html.html"),
          baselineReact: path.join(localAppRoot, "baseline-react.html"),
        },
      },
      target: "chrome120",
    },
  };
});
