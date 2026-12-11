import path from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { writeFile } from "node:fs/promises";
import { build } from "vite";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const report = [];
await build({
  configFile: path.join(root, "vite.poc.config.ts"),
  logLevel: "silent",
  plugins: [{
    name: "poc-module-size-audit",
    generateBundle(_options, bundle) {
      for (const [file, item] of Object.entries(bundle)) {
        if (item.type !== "chunk") continue;
        const modules = Object.entries(item.modules)
          .map(([id, value]) => {
            const info = this.getModuleInfo(id);
            const normalizeId = (dependency) => dependency.replace(`${root.replaceAll("\\", "/")}/`, "");
            return {
              id: normalizeId(id),
              renderedBytes: value.renderedLength,
              originalBytes: value.originalLength,
              importers: (info?.importers ?? []).map(normalizeId),
              dynamicImporters: (info?.dynamicImporters ?? []).map(normalizeId),
            };
          })
          .sort((a, b) => b.renderedBytes - a.renderedBytes)
          .slice(0, 50);
        report.push({ file, bytes: item.code.length, modules });
      }
    },
  }],
});
await writeFile(path.join(tmpdir(), "foxiesdeck-vite-poc-module-report.json"), JSON.stringify(report, null, 2));
