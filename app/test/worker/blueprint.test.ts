import { describe, expect, it } from "vitest";
import {
  compare,
  emptyBlueprint,
  mergeTables,
  readBlueprint,
  tableFromUpload,
  toCsv,
} from "../../worker/blueprint.ts";
import { compileScreen } from "../../worker/compile.ts";
import { parseNumber, toStored } from "../../worker/data.ts";
import { JOBS } from "./client.ts";

const jobs = { ...JOBS, access: "everyone" as const, public: "none" as const };

describe("numbers from spreadsheets", () => {
  it.each([
    ["1,234.50", 1234.5],
    ["1.234,50", 1234.5],
    ["€ 12", 12],
    ["12,5", 12.5],
    ["1,234", 1234],
    ["-3", -3],
    ["1,234,567", 1234567],
  ])("reads %s", (text, number) => expect(parseNumber(text)).toBe(number));
  it("does not turn words into numbers", () => expect(parseNumber("soon")).toBeNaN());
});

describe("values", () => {
  it("refuses a choice that does not exist and accepts any letter case", () => {
    const status = jobs.fields[1] as Parameters<typeof toStored>[0];
    expect(toStored(status, "done")).toBe("Done");
    expect(() => toStored(status, "Maybe")).toThrow("Status must be one of: New, Done.");
  });
  it("keeps only the day of a date", () =>
    expect(toStored({ id: "d", name: "Day", type: "date" }, "2027-03-31T10:00:00Z")).toBe("2027-03-31"));
});

describe("spreadsheet import", () => {
  const { table, rows } = tableFromUpload(
    {
      name: "Jobs 2027.xlsx",
      columns: ["Kunde", "Price", "Date", "Status", "Done?", "Plz", ""],
      rows: [
        ["Anna", "€ 40", "31.01.2027", "open", "yes", "0123", null],
        ["Ben", "1.200,00", "1/2/2027", "open", "no", "1010", null],
        ["Cem", 15, "2027-02-03", "closed", "yes", "1020", null],
        ["Dora", 20, "2027-02-04", "open", "yes", "1030", null],
        ["Emil", 20, "2027-02-04", "closed", "yes", "1030", null],
        ["Fay", 20, "2027-02-04", "open", "yes", "1030", null],
        [null, null, null, null, null, null, null],
      ],
    },
    ["jobs_2027"],
  );
  it("picks a free id and drops empty columns and rows", () => {
    expect(table.id).toBe("jobs_2027_2");
    expect(table.fields.map((f) => f.id)).toEqual(["kunde", "price", "date", "status", "done", "plz"]);
    expect(rows).toHaveLength(6);
  });
  it("guesses types", () => {
    const types = Object.fromEntries(table.fields.map((f) => [f.id, f.type]));
    expect(types).toMatchObject({
      kunde: "text",
      price: "money",
      date: "date",
      status: "choice",
      done: "checkbox",
      plz: "text",
    });
  });
  it("converts cells", () => {
    expect(rows[0]).toMatchObject({ price: 40, date: "2027-01-31", done: true, plz: "0123" });
    expect(rows[1]).toMatchObject({ price: 1200, date: "2027-02-01", done: false });
  });
});

describe("blueprints", () => {
  it("keeps fields that are left out and hides instead of dropping", () => {
    const merged = mergeTables(
      [jobs],
      [{ ...jobs, fields: [{ id: "note", name: "Note", type: "longtext" }] }],
    );
    expect(merged[0]?.fields.map((f) => f.id)).toEqual(["title", "status", "price", "paid", "note"]);
  });
  it("refuses links to nowhere", () =>
    expect(() =>
      mergeTables([], [{ ...jobs, fields: [{ id: "c", name: "C", type: "link", table: "customers" }] }]),
    ).toThrow("is not a table"));
  it("warns when something becomes public", () => {
    const live = emptyBlueprint();
    const changes = compare(live, { ...live, tables: [{ ...jobs, public: "read" }] });
    expect(changes[0]?.warning).toBe("Anyone with the link can read every row in Jobs.");
  });
  it("never trusts compiled code from a file", () => {
    const blueprint = readBlueprint({
      ...emptyBlueprint(),
      screens: [{ id: "a", name: "A", source: "export default () => <p>hi</p>", compiled: "evil()" }],
    });
    expect(blueprint.screens[0]?.compiled).not.toContain("evil");
  });
  it("escapes formulas in CSV files", () =>
    expect(toCsv(jobs, [{ id: "1", title: '=HYPERLINK("x")', price: -3 }])).toContain(
      `"'=HYPERLINK(""x"")",,-3`,
    ));
});

describe("screens", () => {
  it("only imports the kit and react", () =>
    expect(() => compileScreen('import fs from "node:fs"; export default () => fs')).toThrow(
      'not "node:fs"',
    ));
  it("needs a default export", () =>
    expect(() => compileScreen("export const A = 1")).toThrow("default export"));
  it("reports syntax errors", () =>
    expect(() => compileScreen("export default () => <p>")).toThrow("does not compile"));
});
