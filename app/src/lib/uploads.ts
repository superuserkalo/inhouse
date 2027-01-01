import type { Upload, Value } from "@shared/types.ts";

const MAX_ROWS = 20_000;
const MAX_COLUMNS = 80;
export const MAX_FILES = 5;
const MAX_BYTES = 15 * 1024 * 1024;

export const SPREADSHEETS = ".csv,.tsv,.txt,.xlsx";

export async function readFiles(files: Iterable<File>): Promise<Upload[]> {
  const uploads = await Promise.all([...files].map(readFile));
  return uploads.flat();
}

async function readFile(file: File): Promise<Upload[]> {
  const name = file.name.replace(/\.[^.]+$/, "");
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 15 MB. Split it up and try again.`);
  if (/\.(csv|tsv|txt)$/i.test(file.name))
    return [toUpload(name, await parseText(await file.text()), file.name)];
  if (/\.xlsx$/i.test(file.name)) {
    const { default: readXlsx } = await import("read-excel-file/browser");
    const sheets = await readXlsx(file).catch(() => {
      throw new Error(`${file.name} could not be opened. Save it again as .xlsx or .csv and try once more.`);
    });
    const filled = sheets.filter((sheet) => sheet.data.length > 1);
    if (!filled.length) throw new Error(`${file.name} has no rows to read.`);
    return filled.map((sheet) =>
      toUpload(
        filled.length > 1 ? sheet.sheet : name,
        sheet.data.map((row) => row.map(toValue)),
        file.name,
      ),
    );
  }
  if (/\.(xls|numbers|ods)$/i.test(file.name)) {
    throw new Error(`${file.name} is in a format Inhouse cannot read. Export it as .xlsx or .csv first.`);
  }
  throw new Error(`${file.name} is not a spreadsheet. Use a .csv or .xlsx file.`);
}

/** Cells copied from a spreadsheet arrive as tab-separated lines. */
export async function readPastedTable(text: string): Promise<Upload | null> {
  const lines = text.trimEnd().split("\n");
  if (lines.length < 2 || !lines.every((line) => line.includes("\t"))) return null;
  return toUpload("Pasted table", await parseText(text), "The pasted table");
}

async function parseText(text: string): Promise<Value[][]> {
  const { default: papa } = await import("papaparse");
  return papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" }).data;
}

function toValue(cell: unknown): Value {
  if (cell instanceof Date) {
    const iso = cell.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (typeof cell === "string" || typeof cell === "number" || typeof cell === "boolean") return cell;
  return null;
}

/** The first row with at least two filled cells, or simply the first, holds the column names. */
function toUpload(name: string, data: Value[][], file: string): Upload {
  const filled = data.filter((row) => row.some((cell) => cell !== null && cell !== ""));
  const start = Math.max(
    0,
    filled.findIndex((row) => row.filter((cell) => cell !== null && cell !== "").length > 1),
  );
  const header = filled[start];
  const rows = filled.slice(start + 1);
  if (!header || !rows.length)
    throw new Error(`${file} needs a row of column names and at least one row below it.`);
  if (rows.length > MAX_ROWS) {
    throw new Error(
      `${file} has ${rows.length.toLocaleString("en")} rows. The limit is ${MAX_ROWS.toLocaleString("en")}.`,
    );
  }
  const width = Math.max(header.length, ...rows.slice(0, 50).map((row) => row.length));
  if (width > MAX_COLUMNS) throw new Error(`${file} has ${width} columns. The limit is ${MAX_COLUMNS}.`);
  const columns = Array.from(
    { length: width },
    (_, i) => String(header[i] ?? "").trim() || `Column ${i + 1}`,
  );
  return {
    name: name.slice(0, 120),
    columns,
    rows: rows.map((row) => columns.map((_, i) => (row[i] === "" ? null : (row[i] ?? null)))),
  };
}
