import { describe, expect, it } from "vitest";
import websitesCsv from "../data/websites.csv?raw";
import { parseWebsitesCsv } from "./websites-csv";

describe("parseWebsitesCsv", () => {
  it("parses rows into websites", () => {
    const csv = "name,year,website\nAda Lovelace,2025,https://ada.dev\n";

    expect(parseWebsitesCsv(csv)).toEqual([
      { name: "Ada Lovelace", year: "2025", website: "https://ada.dev" },
    ]);
  });

  it("keeps commas and escaped quotes inside quoted fields", () => {
    const csv =
      'name,year,website\n"Lovelace, Ada ""Countess""",2025,https://ada.dev\n';

    expect(parseWebsitesCsv(csv)[0].name).toBe('Lovelace, Ada "Countess"');
  });

  it("accepts CRLF line endings, a BOM, blank lines and padded fields", () => {
    const csv =
      "\uFEFFname,year,website\r\n\r\n Ada , 2025 , https://ada.dev \r\n";

    expect(parseWebsitesCsv(csv)).toEqual([
      { name: "Ada", year: "2025", website: "https://ada.dev" },
    ]);
  });

  it("rejects a header with unexpected columns", () => {
    const csv = "name,website\nAda,https://ada.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      'header must be "name,year,website", got "name,website"',
    );
  });

  it("rejects a row with an extra unquoted comma", () => {
    const csv = "name,year,website\nLovelace, Ada,2025,https://ada.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      "line 2: expected 3 fields, got 4",
    );
  });

  it("rejects a website without a protocol", () => {
    const csv = "name,year,website\nAda,2025,ada.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      'line 2: website "ada.dev" is not a valid URL',
    );
  });

  it("rejects a non-http protocol", () => {
    const csv = "name,year,website\nAda,2025,ftp://ada.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      'line 2: website "ftp://ada.dev" must start with http:// or https://',
    );
  });

  it("rejects a trailing slash", () => {
    const csv = "name,year,website\nAda,2025,https://ada.dev/\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      'line 2: website "https://ada.dev/" must not end with a trailing slash',
    );
  });

  it("rejects a year that is not four digits", () => {
    const csv = "name,year,website\nAda,'25,https://ada.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      `line 2: year "'25" is not a 4-digit year`,
    );
  });

  it("rejects an empty name", () => {
    const csv = "name,year,website\n,2025,https://ada.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow("line 2: name is empty");
  });

  it("rejects a website listed twice, ignoring case", () => {
    const csv =
      "name,year,website\nAda,2025,https://ada.dev\nAda Again,2026,https://ADA.dev\n";

    expect(() => parseWebsitesCsv(csv)).toThrow(
      'line 3: website "https://ADA.dev" duplicates line 2',
    );
  });

  it("reports the starting line of a row after a multi-line quoted field", () => {
    const csv =
      'name,year,website\n"Ada\nLovelace",2025,https://ada.dev\nBob,20x5,https://bob.dev\n';

    expect(() => parseWebsitesCsv(csv)).toThrow(
      'line 4: year "20x5" is not a 4-digit year',
    );
  });

  it("rejects an unterminated quoted field", () => {
    const csv = 'name,year,website\n"Ada,2025,https://ada.dev\n';

    expect(() => parseWebsitesCsv(csv)).toThrow(
      "line 2: unterminated quoted field",
    );
  });
});

// Guards contributor PRs: the real data file must always parse.
describe("src/data/websites.csv", () => {
  it("is valid", () => {
    expect(() => parseWebsitesCsv(websitesCsv)).not.toThrow();
  });
});
