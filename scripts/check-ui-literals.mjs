// Design-token guard: views already moved to the tokens in src/styles/global.css must not get literal colours back.
// Zero dependencies on purpose. Run: node scripts/check-ui-literals.mjs <file>...
// lint-staged runs it on commit; the list of cleaned views is in package.json ("lint-staged").

import { readFile } from "node:fs/promises";
import path from "node:path";

// The /10x-ui hardcoded-value scan, widened, plus the dark-look `bg-cosmic` utility.
const PROPERTY =
  "bg|text|placeholder|border(?:-(?:[trblxyse]|bs|be))?|ring(?:-offset)?|outline|from|via|to|fill|stroke|shadow|divide|" +
  "decoration|accent|caret";
const COLOUR =
  "slate|gray|zinc|neutral|stone|taupe|mauve|olive|mist|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|" +
  "fuchsia|pink|rose|white|black";
const LITERAL = new RegExp(
  [
    // Not an HTML entity (`&#160;`) or an anchor (`href="#add"`).
    String.raw`(?<!&|href=\{?["'\x60])#[0-9a-fA-F]{3,8}\b`,
    String.raw`rgba?\(|hsla?\(|oklch\(`,
    String.raw`-\[-?[0-9.]+(?:[a-z]+|%)\]`,
    String.raw`-\[(?:calc|min|max|clamp)\([^\s"']*`,
    String.raw`\b(?:${PROPERTY})-\[[a-z]+\]`,
    String.raw`\b(?:${PROPERTY})-(?:${COLOUR})(?:-\d+)?\b`,
    String.raw`\bbg-cosmic\b`,
  ].join("|"),
  "g",
);

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: node scripts/check-ui-literals.mjs <file>...");
  process.exit(1);
}

let problems = 0;
for (const file of files) {
  const lines = (await readFile(file, "utf8")).split("\n");
  lines.forEach((line, index) => {
    for (const [match] of line.matchAll(LITERAL)) {
      problems++;
      console.log(`FAIL  ${path.relative(process.cwd(), file)}:${index + 1}  ${match}`);
    }
  });
}

if (problems) {
  console.log(
    `\n${problems} literal value(s) found. Use the tokens in src/styles/global.css (e.g. bg-primary) instead.`,
  );
  process.exit(1);
}
console.log(`${files.length} file(s) checked, no literal colours`);
