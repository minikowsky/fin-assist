// Destructive-migration guard: migrations reach production automatically, so each one must stay additive and
// backward-compatible with the running Worker (expand/contract for destructive changes).
// Zero dependencies on purpose. Run: npm run db:check (node scripts/check-migrations.mjs).
// A file containing `-- allow-destructive: <reason>` is exempt; the reason is printed for the PR review.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const FILENAME = /^\d{14}_[a-z0-9_]+\.sql$/;
const MARKER = /--[ \t]*allow-destructive:([^\r\n]*)/i;
// A dollar-quote opener: $$ or $tag$ (the tag follows identifier rules, no `$`).
const DOLLAR_QUOTE = /\$(?:[A-Za-z_]\w*)?\$/y;

const IDENT = String.raw`(?:"(?:[^"]|"")*"|[a-z_][\w$]*)`;
const BLOCKED = [
  // A foreign key's `ON DELETE|UPDATE CASCADE` is a row-level rule, not a destructive DDL step.
  ["CASCADE", /(?<!\bon\s+(?:delete|update)\s+)\bcascade\b/gi],
  ["TRUNCATE", /\btruncate\b/gi],
  ["RENAME", /\brename\b/gi],
  [
    "ALTER COLUMN ... TYPE",
    // COLUMN is optional in `ALTER TABLE t ALTER [COLUMN] c [SET DATA] TYPE`.
    new RegExp(
      String.raw`\balter\s+(?:column\s+${IDENT}|(?!(?:column|table)\b)${IDENT})\s+(?:set\s+data\s+)?type\b`,
      "gi",
    ),
  ],
  ["DELETE FROM", /\bdelete\s+from\b/gi],
];

// DROP is an allowlist: these lose no data, replacing policies needs them, and DROP DEFAULT / NOT NULL are expand steps.
const DROP = /\bdrop\b/gi;
const DROP_ALLOWED = /^\s+(?:policy|trigger|function|index|constraint|default|not\s+null)\b/i;
// ALTER TABLE has no DROP POLICY/TRIGGER/FUNCTION/INDEX subcommand: there, `drop index` drops a column named "index".
const ALTER_TABLE_DROP_ALLOWED = /^\s+(?:constraint|default|not\s+null)\b/i;
const ALTER_TABLE = /\balter\s+(?:foreign\s+)?table\b/i;

// Blanks comments and the inside of "quoted identifiers" with spaces (newlines kept, so offsets and line numbers
// still match the raw file) and records the `;` that end statements. String literals and dollar-quoted bodies
// ($$…$$, $tag$…$tag$) stay visible on purpose: dynamic SQL in a DO block (`execute 'drop table …'`) and function
// bodies must still be caught. A dollar-quoted body is lexed on its own, so a `--`, `/*` or `"` inside it can't
// hide the SQL after its closing tag.
function lex(sql) {
  const out = sql.split("");
  const ends = [];
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      const newline = sql.indexOf("\n", i);
      const end = newline === -1 ? sql.length : newline;
      blank(i, end);
      i = end;
    } else if (c === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;
      while (j < sql.length && depth > 0) {
        if (sql.startsWith("/*", j)) {
          depth++;
          j += 2;
        } else if (sql.startsWith("*/", j)) {
          depth--;
          j += 2;
        } else j++;
      }
      blank(i, j);
      i = j;
    } else if (c === "'") {
      const backslashEscapes = /[eE]/.test(sql[i - 1] ?? "") && !/[\w$]/.test(sql[i - 2] ?? "");
      let j = i + 1;
      while (j < sql.length) {
        if (backslashEscapes && sql[j] === "\\") j += 2;
        else if (sql.startsWith("''", j)) j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      i = j + 1;
    } else if (c === '"') {
      const close = sql.indexOf('"', i + 1);
      const end = close === -1 ? sql.length : close;
      blank(i + 1, end);
      i = end + 1;
    } else if (c === "$" && !/[\w$]/.test(sql[i - 1] ?? "")) {
      DOLLAR_QUOTE.lastIndex = i;
      const tag = DOLLAR_QUOTE.exec(sql)?.[0];
      if (tag) {
        const from = i + tag.length;
        const close = sql.indexOf(tag, from);
        const to = close === -1 ? sql.length : close;
        // Lexed on its own: comments inside are blanked, but nothing can reach past the closing tag.
        const body = lex(sql.slice(from, to)).code;
        for (let k = 0; k < body.length; k++) out[from + k] = body[k];
        i = close === -1 ? sql.length : close + tag.length;
      } else i++;
    } else {
      if (c === ";") ends.push(i);
      i++;
    }
  }
  return { code: out.join(""), ends };
}

function statements(code, ends) {
  const ranges = [];
  let start = 0;
  for (const end of [...ends, code.length]) {
    if (code.slice(start, end).trim()) ranges.push({ start, text: code.slice(start, end + 1) });
    start = end + 1;
  }
  return ranges;
}

function findViolations(sql) {
  const { code, ends } = lex(sql);
  const found = [];
  for (const { start, text } of statements(code, ends)) {
    for (const match of text.matchAll(DROP)) {
      const inAlterTable = ALTER_TABLE.test(text.slice(0, match.index));
      const allowed = inAlterTable ? ALTER_TABLE_DROP_ALLOWED : DROP_ALLOWED;
      if (!allowed.test(text.slice(match.index + match[0].length))) {
        const rule = inAlterTable
          ? "DROP in ALTER TABLE (only CONSTRAINT, DEFAULT, NOT NULL are allowed)"
          : "DROP (only POLICY, TRIGGER, FUNCTION, INDEX, CONSTRAINT, DEFAULT, NOT NULL are allowed)";
        found.push({ offset: start + match.index, rule, text });
      }
    }
    for (const [rule, pattern] of BLOCKED) {
      for (const match of text.matchAll(pattern)) found.push({ offset: start + match.index, rule, text });
    }
  }
  return found
    .sort((a, b) => a.offset - b.offset)
    .map(({ offset, rule, text }) => {
      const statement = text.replace(/\s+/g, " ").trim();
      return {
        line: sql.slice(0, offset).split("\n").length,
        rule,
        statement: statement.length > 160 ? `${statement.slice(0, 157)}...` : statement,
      };
    });
}

let names = [];
try {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
  names = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

if (names.length === 0) {
  console.log("No migrations in supabase/migrations, nothing to check");
  process.exit(0);
}

let problems = 0;
let exempt = 0;
for (const name of names) {
  const file = path.relative(ROOT, path.join(MIGRATIONS_DIR, name));
  if (!FILENAME.test(name)) {
    problems++;
    console.log(`FAIL  ${file}  file name must match ${FILENAME.source}`);
  }
  const sql = await readFile(path.join(MIGRATIONS_DIR, name), "utf8");
  const marker = MARKER.exec(sql);
  const reason = marker?.[1].trim();
  if (reason) {
    exempt++;
    console.log(`NOTICE  ${file}  allow-destructive: ${reason}`);
    continue;
  }
  if (marker) console.log(`WARN  ${file}  allow-destructive marker has no reason, so it is ignored`);
  for (const { line, rule, statement } of findViolations(sql)) {
    problems++;
    console.log(`FAIL  ${file}:${line}  ${rule}\n      ${statement}`);
  }
}

if (problems) {
  console.log(
    `\n${problems} problem(s) found. Make the change additive (expand/contract), or, after review, ` +
      `add "-- allow-destructive: <reason>" to the file.`,
  );
  process.exit(1);
}
console.log(`${names.length} migration(s) checked, nothing destructive${exempt ? ` (${exempt} exempt)` : ""}`);
process.exit(0);
