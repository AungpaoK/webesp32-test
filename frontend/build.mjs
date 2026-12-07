import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["src.jsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  jsxImportSource: "preact",
  write: false,
});

const template = await readFile(new URL("index.html", import.meta.url), "utf8");
const script = outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
await writeFile(new URL("../main/web_ui.html", import.meta.url),
                template.replace("<!-- APP -->", () => `<script>${script}</script>`));
