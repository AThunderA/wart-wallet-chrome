import { build } from "esbuild";
import fs from "node:fs";
await build({
  entryPoints: ["src/app.ts"],
  bundle: true,
  outfile: "extension/wallet.js",
  target: "chrome120",
  platform: "browser",
  format: "iife",
});
fs.writeFileSync(
  "extension/NOTICES.txt",
  ["curves", "hashes"]
    .map(
      (p) =>
        "@noble/" +
        p +
        "\n" +
        fs.readFileSync("node_modules/@noble/" + p + "/LICENSE", "utf8"),
    )
    .join("\n") +
    "\nQR Code Generator for JavaScript\nCopyright (c) 2009 Kazuhiko Arase\n" +
    fs
      .readFileSync("node_modules/@noble/curves/LICENSE", "utf8")
      .split("Permission is hereby")
      .map((s, i) => (i ? "Permission is hereby" + s : ""))
      .join(""),
);
