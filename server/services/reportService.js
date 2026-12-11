// Builds the downloadable Excel (.xlsx) campaign report: a Summary sheet and
// a filterable Call report sheet with one row per number.
const ExcelJS = require("exceljs");
const { maskPhone } = require("./callingService");

const HEADER_FILL = "FF1D4ED8";
const LIGHT_FILL = "FFEFF6FF";
const STRIPE_FILL = "FFF8FAFC";
const DATE_FORMAT = "dd-mmm-yyyy hh:mm:ss";

// ASCII-only name for the Content-Disposition `filename=` fallback.
function safeFilename(value) {
  return String(value || "campaign")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "-")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "campaign";
}

// Text cells starting with these characters would be run as formulas by Excel.
function safeText(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function fill(row, argb) {
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
  });
}

function styleHeader(row) {
  row.height = 24;
  fill(row, HEADER_FILL);
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle" };
  });
}

async function buildCampaignWorkbook(campaign) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "VoiceBlast IVR";
  workbook.created = new Date();
  workbook.modified = new Date();

  const stats = campaign.stats || {};
  const sentiment = stats.sentiment || {};

  const summary = workbook.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 1 }] });
  summary.columns = [
    { header: "Campaign summary", key: "label", width: 26 },
    { header: "Value", key: "value", width: 44 },
  ];
  styleHeader(summary.getRow(1));

  const rows = [
    ["Campaign", safeText(campaign.name)],
    ["Mode", campaign.mode || "simulation"],
    ["Status", campaign.status],
    ["Total contacts", campaign.totalContacts || 0],
    ["Answered", stats.answered || 0],
    ["Busy", stats.busy || 0],
    ["No answer", stats.no_answer || 0],
    ["Failed", stats.failed || 0],
    ["Cancelled", stats.cancelled || 0],
    ["Pending", stats.initiated || 0],
    ["Delivery %", stats.deliveryPct || 0],
    ["Positive", sentiment.positive || 0],
    ["Negative", sentiment.negative || 0],
    ["Neutral", sentiment.neutral || 0],
    ["No response", sentiment.no_response || 0],
    ["Launched at", campaign.launchedAt || null],
    ["Completed at", campaign.completedAt || null],
    ["Exported at", new Date()],
  ];
  rows.forEach(([label, value], index) => {
    const row = summary.addRow({ label, value });
    if (index % 2 === 0) fill(row, LIGHT_FILL);
    if (value instanceof Date) row.getCell(2).numFmt = DATE_FORMAT;
  });

  const calls = workbook.addWorksheet("Call report", { views: [{ state: "frozen", ySplit: 1 }] });
  calls.columns = [
    { header: "#", key: "number", width: 8 },
    { header: "Phone (masked)", key: "phone", width: 20 },
    { header: "Status", key: "status", width: 15 },
    { header: "Sentiment", key: "sentiment", width: 15 },
    { header: "Transcript", key: "transcript", width: 48 },
    { header: "Duration (seconds)", key: "duration", width: 20 },
    { header: "Called at", key: "calledAt", width: 23 },
    { header: "Updated at", key: "updatedAt", width: 23 },
    { header: "Error", key: "error", width: 38 },
    { header: "Call SID", key: "callSid", width: 38 },
    { header: "Recording URL", key: "recordingUrl", width: 45 },
  ];
  styleHeader(calls.getRow(1));
  calls.autoFilter = { from: "A1", to: "K1" };

  (campaign.callLogs || []).forEach((log, index) => {
    const row = calls.addRow({
      number: index + 1,
      phone: maskPhone(log.phone),
      status: log.status,
      sentiment: log.sentiment || "",
      transcript: safeText(log.transcript),
      duration: Number(log.duration) || 0,
      calledAt: log.calledAt || null,
      updatedAt: log.updatedAt || null,
      error: safeText(log.error),
      callSid: log.twilioSid || "",
      recordingUrl: log.recordingUrl || "",
    });
    row.getCell("calledAt").numFmt = DATE_FORMAT;
    row.getCell("updatedAt").numFmt = DATE_FORMAT;
    row.getCell("transcript").alignment = { wrapText: true, vertical: "top" };
    row.getCell("error").alignment = { wrapText: true, vertical: "top" };
    if (index % 2 === 1) fill(row, STRIPE_FILL);
  });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

module.exports = { buildCampaignWorkbook, safeFilename, safeText };
