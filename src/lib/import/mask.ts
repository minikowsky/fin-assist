// Card, phone and account numbers, PESEL and references never leave the browser in full: every number of 6 or more
// digits is masked before the data can reach the database or the AI model. Re-applied on every edit, so it must be
// idempotent: a masked token keeps its first and last 2 characters and has at most 4 digits left.
const MIN_MASKED_DIGITS = 6;
// An ordinary or non-breaking space; text pasted from a web page often has the latter.
const JOINING_SPACE = /[ \u00a0\u202f]/;

interface Group {
  start: number;
  end: number;
  digits: number;
}

const isDigit = (char: string) => char >= "0" && char <= "9";

// A run of digits and `*` (the bank's own masking belongs to the number) that holds at least one digit.
function findGroups(text: string): Group[] {
  const groups: Group[] = [];
  for (const match of text.matchAll(/[0-9*]+/g)) {
    const digits = match[0].replace(/\*/g, "").length;
    if (digits > 0) groups.push({ start: match.index, end: match.index + match[0].length, digits });
  }
  return groups;
}

// `3,300000` or `124.00`: the part after the separator is a fraction, so the next number is a separate one
// (`KAPITAŁ: 0,00 1234…` must not mask `00` together with the account number).
function isFraction(text: string, group: Group): boolean {
  const separator = text.charAt(group.start - 1);
  return (separator === "," || separator === ".") && isDigit(text.charAt(group.start - 2));
}

// `48 123 123 123` and `PL61 1090 1014 …` are one number: a group joins the previous one across exactly one space
// when it starts with a digit and has at least 2 digits. `-`, `:`, `.` and `,` never join, so dates, times and
// `600-700-800` stay apart (an accepted gap: the bank's own fields are contiguous).
function joinsPrevious(text: string, previous: Group, group: Group): boolean {
  return (
    group.start === previous.end + 1 &&
    JOINING_SPACE.test(text.charAt(previous.end)) &&
    isDigit(text.charAt(group.start)) &&
    group.digits >= 2 &&
    !isFraction(text, previous)
  );
}

function maskToken(token: string): string {
  const compact = token.replace(/[ \u00a0\u202f]/g, "");
  return compact.slice(0, 2) + "*".repeat(compact.length - 4) + compact.slice(-2);
}

function maskOnce(text: string): string {
  const tokens: Group[][] = [];
  for (const group of findGroups(text)) {
    const token = tokens.at(-1);
    const previous = token?.at(-1);
    if (token && previous && joinsPrevious(text, previous, group)) token.push(group);
    else tokens.push([group]);
  }

  let output = "";
  let position = 0;
  for (const token of tokens) {
    const digits = token.reduce((sum, group) => sum + group.digits, 0);
    if (digits < MIN_MASKED_DIGITS) continue;
    const start = token[0].start;
    const end = token[token.length - 1].end;
    output += text.slice(position, start) + maskToken(text.slice(start, end));
    position = end;
  }
  return output + text.slice(position);
}

// Repeated until stable: a masked token can join the number before it, which its lone first digit could not
// (`12 3 600700800`). Every pass that changes the text leaves fewer digits or spaces, so this ends.
export function maskNumbers(text: string): string {
  const masked = maskOnce(text);
  return masked === text ? masked : maskNumbers(masked);
}
