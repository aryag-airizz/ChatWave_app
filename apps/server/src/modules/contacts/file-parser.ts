import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';

export interface ParsedFile {
  headers: string[];
  rows: string[][];
}

export const MAX_IMPORT_ROWS = 100_000;

export function sniffSpreadsheet(name: string, bytes: Buffer): 'csv' | 'xlsx' | null {
  // XLSX files are ZIP archives; old binary .xls files are not supported.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'xlsx';
  if (bytes.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return null;
  return /\.(csv|txt)$/i.test(name) || !bytes.subarray(0, 1024).includes(0) ? 'csv' : null;
}

function finish(table: string[][]): ParsedFile {
  const [first = [], ...rest] = table;
  const headers = first.map((h, i) => h.trim() || `Column ${i + 1}`);
  const rows = rest.filter((row) => row.some((cell) => cell.trim() !== ''));
  return { headers, rows };
}

/** Reads the first sheet of a CSV or XLSX file into text cells (CNT-01). */
export async function parseSpreadsheet(bytes: Buffer, source: 'csv' | 'xlsx'): Promise<ParsedFile> {
  if (source === 'csv') {
    const table = parse(bytes, { bom: true, relaxColumnCount: true, skipEmptyLines: true, trim: true }) as string[][];
    return finish(table);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { headers: [], rows: [] };
  const table: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let column = 1; column <= sheet.columnCount; column++) cells.push(row.getCell(column).text?.trim() ?? '');
    table.push(cells);
  });
  return finish(table);
}

/** Stops spreadsheet apps from running a cell as a formula when an export is opened. */
export function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (rows: unknown[][]) => rows.map((row) => row.map(csvCell).join(',')).join('\n');
