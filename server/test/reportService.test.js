const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { buildCampaignWorkbook, safeFilename, safeText } = require("../services/reportService");

test("sanitizes campaign names for Content-Disposition", () => {
  assert.equal(safeFilename("Attendance: 2026/09?"), "Attendance- 2026-09-");
  assert.equal(safeFilename(""), "campaign");
});

test("neutralises text that Excel would run as a formula", () => {
  assert.equal(safeText("=HYPERLINK(\"x\")"), "'=HYPERLINK(\"x\")");
  assert.equal(safeText("hello"), "hello");
  assert.equal(safeText(null), "");
});

test("builds a readable XLSX report with typed dates and masked phones", async () => {
  const calledAt = new Date("2026-09-23T10:00:00.000Z");
  const campaign = {
    name: "Attendance follow-up",
    mode: "real",
    status: "completed",
    totalContacts: 2,
    stats: { answered: 1, failed: 1, cancelled: 0, initiated: 0, sentiment: { positive: 1 } },
    launchedAt: calledAt,
    completedAt: new Date("2026-09-23T10:00:15.000Z"),
    callLogs: [
      { phone: "+919876543210", status: "answered", sentiment: "positive", duration: 15,
        calledAt, updatedAt: calledAt, twilioSid: "CA123" },
      { phone: "+919876500000", status: "failed", error: "=bad", calledAt },
    ],
  };

  const buffer = await buildCampaignWorkbook(campaign);
  assert.equal(buffer.subarray(0, 2).toString(), "PK");

  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(buffer);
  assert.deepEqual(loaded.worksheets.map((s) => s.name), ["Summary", "Call report"]);

  const report = loaded.getWorksheet("Call report");
  assert.ok(!String(report.getCell("B2").value).includes("98765432"), "phone must be masked");
  assert.equal(report.getCell("C2").value, "answered");
  assert.equal(report.getCell("F2").value, 15);
  assert.ok(report.getCell("G2").value instanceof Date);
  assert.equal(report.getCell("J2").value, "CA123");
  assert.equal(report.getCell("I3").value, "'=bad");
});
