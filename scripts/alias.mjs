// Cho phép node --test hiểu "@/..." và import không đuôi – không cần cài thêm thư viện.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const src = path.resolve(import.meta.dirname, "../src");
registerHooks({
  resolve(specifier, context, next) {
    let base;
    if (specifier.startsWith("@/")) base = path.join(src, specifier.slice(2));
    else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules")) {
      base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    if (base) {
      const hit = [base, `${base}.ts`, path.join(base, "index.ts")].find((f) => path.extname(f) && existsSync(f));
      if (hit) return next(pathToFileURL(hit).href, context);
    }
    return next(specifier, context);
  },
});
