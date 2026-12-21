export interface CsvRecord {
  // 1-based physical line where the record starts (the header is line 1); a quoted newline shifts later records.
  line: number;
  fields: string[];
}

export type ParseCsvResult = { ok: true; records: CsvRecord[] } | { ok: false; error: "wrong_format" };

// RFC 4180 with a comma delimiter, LF or CRLF line endings, and quoted or bare fields. Hand-written (about 40 lines,
// no dependency) so it behaves the same in the browser and in Node; a naive split(",") breaks quoted commas.
export function parseCsv(text: string): ParseCsvResult {
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  // False until the current line holds any character, so a completely empty line yields no record.
  let started = false;
  let line = 1;
  let recordLine = 1;

  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    if (quoted) {
      if (char === '"' && text.charAt(i + 1) === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === "\n") line++;
        field += char;
      }
    } else if (char === "\n" || (char === "\r" && text.charAt(i + 1) === "\n")) {
      if (char === "\r") i++;
      if (started) records.push({ line: recordLine, fields: [...fields, field] });
      fields = [];
      field = "";
      started = false;
      line++;
      recordLine = line;
    } else {
      started = true;
      if (char === '"') {
        quoted = true;
      } else if (char === ",") {
        fields.push(field);
        field = "";
      } else {
        field += char;
      }
    }
  }

  // An open quote at the end means the file is cut off or not CSV at all.
  if (quoted) return { ok: false, error: "wrong_format" };
  if (started) records.push({ line: recordLine, fields: [...fields, field] });
  return { ok: true, records };
}
