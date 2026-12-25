import ExcelJS from "exceljs";
import { getReportTables, type ReportRow } from "../src/lib/reportTables";
import type { AppData } from "../src/lib/ledger";

const MONEY_FORMAT = '"Rs. "#,##0.00;[Red]-"Rs. "#,##0.00;"Rs. "0.00';
const COUNT_FORMAT = '#,##0';
const border: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD7E0D8" } },
  bottom: { style: "thin", color: { argb: "FFD7E0D8" } },
  left: { style: "thin", color: { argb: "FFD7E0D8" } },
  right: { style: "thin", color: { argb: "FFD7E0D8" } },
};

export function createReportWorkbook(data: AppData, date: string, month: string, generated = new Date()) {
  const tables = getReportTables(data, date, month);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Lottery Agent Desk";
  workbook.created = generated;
  workbook.calcProperties.fullCalcOnLoad = true;
  const sheet = workbook.addWorksheet("Sales and Profit", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });
  sheet.columns = Array.from({ length: 9 }, (_, index) => ({ width: index === 0 ? 34 : index === 3 ? 23 : 19 }));
  const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
  sheet.mergeCells("A1:I1");
  const title = sheet.getCell("A1");
  title.value = "NLB & DLB Lottery Sales & Profit Report";
  title.font = { bold: true, size: 16, color: { argb: "FFFFFFFF" } };
  title.fill = fill("FF1D503A");
  sheet.getRow(1).height = 27;
  sheet.getCell("A2").value = "Report date";
  sheet.getCell("B2").value = new Date(`${date}T00:00:00Z`);
  sheet.getCell("B2").numFmt = "mm/dd/yyyy";
  sheet.getCell("C2").value = "Selected month";
  sheet.getCell("D2").value = new Date(`${month}-01T00:00:00Z`);
  sheet.getCell("D2").numFmt = "mmmm yyyy";
  sheet.getCell("A3").value = "Generated (UTC)";
  sheet.mergeCells("B3:D3");
  sheet.getCell("B3").value = generated;
  sheet.getCell("B3").numFmt = "mm/dd/yyyy hh:mm";
  for (const address of ["A2", "C2", "A3"]) sheet.getCell(address).font = { bold: true };

  let row = 5;
  function section(titleText: string, headings: string[]) {
    sheet.mergeCells(row, 1, row, 9);
    const titleCell = sheet.getCell(row, 1);
    titleCell.value = titleText;
    titleCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    titleCell.fill = fill("FF27623E");
    sheet.getRow(row).height = 20;
    row++;
    const header = sheet.getRow(row++);
    headings.forEach((heading, index) => {
      const cell = header.getCell(index + 1);
      cell.value = heading;
      cell.font = { bold: true, color: { argb: "FF1D503A" } };
      cell.fill = fill("FFE9F2EB");
      cell.border = border;
    });
  }
  function addRows(rows: ReportRow[]) {
    for (const item of rows) {
      const current = sheet.getRow(row++);
      [item.label, ...item.values].forEach((value, index) => {
        const cell = current.getCell(index + 1);
        cell.value = value;
        cell.border = border;
        if (index > 0) {
          cell.numFmt = item.unit === "money" ? MONEY_FORMAT : COUNT_FORMAT;
          cell.alignment = { horizontal: "right" };
        }
        if (item.highlight) {
          cell.font = { bold: true, color: { argb: "FF143E2C" } };
          cell.fill = fill("FFDCEEE0");
        }
      });
    }
  }
  section(`Daily Sales Summary — ${date}`, ["Metric", "Value"]);
  addRows(tables.dailyRows);
  row++;
  section(`Monthly Summary & Profit — ${tables.monthLabel}`, ["Metric", "NLB", "DLB", "Total / Combined"]);
  addRows(tables.monthlyRows);
  row++;
  sheet.mergeCells(row, 1, row, 9);
  sheet.getCell(row, 1).value = tables.notes;
  sheet.getCell(row, 1).alignment = { wrapText: true, vertical: "middle" };
  sheet.getRow(row++).height = 30;
  section(`Sales Over Last 7 Days — ${tables.trend[0].date} to ${date}`, ["Metric", ...tables.trend.map((day) => day.date.slice(5)), "7-Day Total"]);
  for (let index = 0; index < tables.trend.length; index++) {
    const cell = sheet.getCell(row - 1, index + 2);
    cell.value = new Date(`${tables.trend[index].date}T00:00:00Z`);
    cell.numFmt = "mm-dd";
  }
  const salesRow = row++;
  const ticketsRow = row++;
  sheet.getCell(salesRow, 1).value = "Sales (billed)";
  sheet.getCell(ticketsRow, 1).value = "Tickets sold";
  tables.trend.forEach((day, index) => {
    sheet.getCell(salesRow, index + 2).value = day.salesCents / 100;
    sheet.getCell(ticketsRow, index + 2).value = day.tickets;
  });
  sheet.getCell(salesRow, 9).value = {
    formula: `SUM(B${salesRow}:H${salesRow})`, result: tables.trend.reduce((sum, day) => sum + day.salesCents, 0) / 100,
  };
  sheet.getCell(ticketsRow, 9).value = {
    formula: `SUM(B${ticketsRow}:H${ticketsRow})`, result: tables.trend.reduce((sum, day) => sum + day.tickets, 0),
  };
  for (const r of [salesRow, ticketsRow]) for (let c = 1; c <= 9; c++) {
    const cell = sheet.getCell(r, c);
    cell.border = border;
    if (c > 1) cell.numFmt = r === salesRow ? MONEY_FORMAT : COUNT_FORMAT;
    if (c === 9) { cell.font = { bold: true }; cell.fill = fill("FFDCEEE0"); }
  }
  sheet.pageSetup.printArea = `A1:I${ticketsRow}`;
  // Expand numeric columns for the largest displayed amount.
  for (let column = 2; column <= 9; column++) {
    let width = sheet.getColumn(column).width ?? 19;
    for (let r = 1; r <= ticketsRow; r++) {
      const cell = sheet.getCell(r, column);
      const value = cell.value;
      const number = typeof value === "number" ? value :
        value && typeof value === "object" && "result" in value && typeof value.result === "number" ? value.result : null;
      if (number !== null) {
        const displayed = `${cell.numFmt === MONEY_FORMAT ? "Rs. " : ""}${number.toLocaleString("en-US", {
          minimumFractionDigits: cell.numFmt === MONEY_FORMAT ? 2 : 0,
          maximumFractionDigits: cell.numFmt === MONEY_FORMAT ? 2 : 0,
        })}`;
        width = Math.max(width, displayed.length + 3);
      }
    }
    sheet.getColumn(column).width = width;
  }
  return workbook;
}
