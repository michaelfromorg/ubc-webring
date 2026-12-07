import type { Website } from "./websites";

const HEADER = ["name", "year", "website"];

// Splits CSV text into rows of fields (RFC 4180: quoted fields may contain
// commas, newlines and "" escapes). Each row carries its 1-based line number
// so validation errors can point contributors at the line they edited.
function parseRows(text: string) {
  const rows: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  const endRow = () => {
    fields.push(field);
    if (fields.some((value) => value.trim() !== "")) {
      rows.push({ line: rowLine, fields });
    }
    fields = [];
    field = "";
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        if (char === "\n") line++;
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      fields.push(field);
      field = "";
    } else if (char === "\n") {
      endRow();
      line++;
      rowLine = line;
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (inQuotes) throw new Error(`line ${rowLine}: unterminated quoted field`);
  endRow();

  return rows;
}

function validateWebsite(website: string) {
  let url: URL;
  try {
    url = new URL(website);
  } catch {
    return "is not a valid URL";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return "must start with http:// or https://";
  }
  if (website.endsWith("/")) return "must not end with a trailing slash";
  return null;
}

/**
 * Parses and validates the webring's websites.csv. Throws one error listing
 * every problem, so a contributor's PR fails the build with a fixable message
 * instead of shipping a broken node.
 */
export function parseWebsitesCsv(text: string): Website[] {
  const [header, ...rows] = parseRows(text.replace(/^\uFEFF/, ""));
  const headerNames = header?.fields.map((value) => value.trim()) ?? [];

  if (headerNames.join(",") !== HEADER.join(",")) {
    throw new Error(
      `websites.csv: header must be "${HEADER.join(",")}", got "${headerNames.join(",")}"`,
    );
  }

  const errors: string[] = [];
  const seen = new Map<string, number>();
  const sites: Website[] = [];

  for (const { line, fields } of rows) {
    const [name = "", year = "", website = ""] = fields.map((value) =>
      value.trim(),
    );
    const problems: string[] = [];

    if (fields.length !== HEADER.length) {
      problems.push(`expected ${HEADER.length} fields, got ${fields.length}`);
    }
    if (!name) problems.push("name is empty");
    if (!/^\d{4}$/.test(year)) problems.push(`year "${year}" is not a 4-digit year`);

    const websiteProblem = validateWebsite(website);
    if (websiteProblem) problems.push(`website "${website}" ${websiteProblem}`);

    const firstLine = seen.get(website.toLowerCase());
    if (firstLine !== undefined) {
      problems.push(`website "${website}" duplicates line ${firstLine}`);
    } else {
      seen.set(website.toLowerCase(), line);
    }

    if (problems.length) {
      errors.push(...problems.map((problem) => `line ${line}: ${problem}`));
    } else {
      sites.push({ name, year, website });
    }
  }

  if (errors.length) {
    throw new Error(`websites.csv is invalid:\n  ${errors.join("\n  ")}`);
  }

  return sites;
}
