// Copies the design system's CSS into the app. The design system is the source of truth:
// edit docs/design-system/, then run `pnpm --filter @chequebook/web sync-ds`.
// The only change is dropping tokens.css's Google Fonts @import: fonts come from next/font (self-hosted, CSP-safe).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ds = here("../../../docs/design-system/");
const out = here("../styles/");
const banner = "/* GENERATED from docs/design-system by scripts/sync-design-system.mjs. Do not edit. */\n";

export function transform(name, css) {
  if (name === "tokens.css") css = css.replace(/^@import url\([^)]*fonts\.googleapis[^)]*\);\s*/m, "");
  return banner + css;
}

const files = { "tokens.css": "tokens.css", "bundle.css": "components/bundle.css" };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, src] of Object.entries(files)) {
    writeFileSync(out + name, transform(name, readFileSync(ds + src, "utf8")));
    console.log(`styles/${name} ← docs/design-system/${src}`);
  }
}
export { files, ds, out };
