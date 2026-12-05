import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const repositoryRoot = path.dirname(fileURLToPath(import.meta.url));
const localAppRoot = path.join(repositoryRoot, "vite-poc");
const publicRoot = path.join(repositoryRoot, "public");
const nextBuildDirectory = process.env.FOXIESDECK_NEXT_BUILD_DIR
  ? path.resolve(process.env.FOXIESDECK_NEXT_BUILD_DIR)
  : path.resolve(repositoryRoot, "..", "kartlarladil", ".next");

function nextFontStylesheet() {
  const cssDirectory = path.join(nextBuildDirectory, "static", "css");
  if (!fs.existsSync(cssDirectory)) {
    throw new Error(`Vite PoC needs the existing Next.js font output at ${cssDirectory}.`);
  }

  const fontRules = new Set<string>();
  for (const filename of fs.readdirSync(cssDirectory).filter((entry) => entry.endsWith(".css"))) {
    const css = fs.readFileSync(path.join(cssDirectory, filename), "utf8");
    for (const match of css.matchAll(/@font-face\s*\{[^}]+\}/g)) {
      const rule = match[0];
      if (/font-family:\s*["']?(?:Manrope|Fraunces)(?:\s|["';])/.test(rule)) {
        fontRules.add(rule);
      }
    }
  }

  if (fontRules.size === 0) {
    throw new Error(`No Manrope/Fraunces font faces were found in ${cssDirectory}.`);
  }

  return [
    ":root{--font-manrope:\"Manrope\",\"Manrope Fallback\";--font-fraunces:\"Fraunces\",\"Fraunces Fallback\"}",
    ...fontRules,
  ].join("\n");
}

function sharedNextFontsPlugin() {
  const virtualId = "virtual:foxiesdeck-next-fonts.css";
  const resolvedId = `\0${virtualId}`;
  const css = nextFontStylesheet();

  return {
    name: "vite-poc-shared-next-fonts",
    resolveId(source: string) {
      return source === virtualId ? resolvedId : null;
    },
    load(id: string) {
      return id === resolvedId ? css : null;
    },
  };
}

function bundledSuperWaterFontPlugin(): Plugin {
  const fontPath = path.join(publicRoot, "fonts", "super-water.ttf");

  return {
    name: "vite-poc-bundled-super-water-font",
    buildStart() {
      this.emitFile({
        type: "asset",
        fileName: "fonts/super-water.ttf",
        source: fs.readFileSync(fontPath),
      });
    },
  };
}

function repositoryPublicAssetMiddleware() {
  const mimeTypes: Record<string, string> = {
    ".avif": "image/avif",
    ".css": "text/css; charset=utf-8",
    ".gif": "image/gif",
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

    const staticMediaPrefix = "/_next/static/media/";
    const staticMediaRoot = process.env.FOXIESDECK_STATIC_MEDIA_DIR
      ? path.resolve(process.env.FOXIESDECK_STATIC_MEDIA_DIR)
      : path.join(nextBuildDirectory, "static", "media");
    const assetRoot = pathname.startsWith(staticMediaPrefix) ? staticMediaRoot : publicRoot;
    const assetPath = pathname.startsWith(staticMediaPrefix)
      ? pathname.slice(staticMediaPrefix.length)
      : `.${pathname}`;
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

export default defineConfig(({ mode }) => {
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

  return {
    root: localAppRoot,
    publicDir: path.join(repositoryRoot, "public"),
    base: "/_vite-poc/",
    plugins: [
      {
        name: "vite-poc-relative-server-action-aliases",
        enforce: "pre",
        resolveId(source, importer) {
          const normalizedImporter = importer?.replace(/\\/g, "/") ?? "";
          if (source === "./daily-streak-actions" && normalizedImporter.includes("/features/daily-streak/")) {
            return path.join(localAppRoot, "compat/daily-streak-actions.ts");
          }
          if (source === "./mission-actions" && normalizedImporter.includes("/features/missions/")) {
            return path.join(localAppRoot, "compat/mission-actions.ts");
          }
          return null;
        },
      },
      sharedNextFontsPlugin(),
      bundledSuperWaterFontPlugin(),
      serveRepositoryPublicAssets(),
      preserveRootPublicStylesheetUrls(),
      react(),
    ],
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
        { find: "@/lib/supabase/config", replacement: path.join(localAppRoot, "compat/supabase-config.ts") },
        { find: "@/components/site-footer", replacement: path.join(localAppRoot, "compat/site-footer.tsx") },
        { find: "@/components/analytics-session-tracker", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/components/twa-analytics-provider", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/components/native-loading-cards-bridge", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
        { find: "@/components/performance-diagnostics-provider", replacement: path.join(localAppRoot, "compat/telemetry.tsx") },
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
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(supabaseUrl),
      "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(supabasePublishableKey),
      "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify(siteUrl),
      "process.env.NODE_ENV": JSON.stringify(mode === "production" ? "production" : "development"),
    },
    server: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: true,
    },
    build: {
      outDir: path.join(repositoryRoot, ".vite-poc-dist"),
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
