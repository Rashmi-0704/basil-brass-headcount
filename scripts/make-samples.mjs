// Generates the sample workbooks in public/samples/.  Run: npm run samples
import ExcelJS from "exceljs";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "samples");
mkdirSync(outDir, { recursive: true });

const GUEST_HEADERS = ["guest_id", "name", "email", "vip"];
const EVENT_HEADERS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const REPLY_HEADERS = ["guest_id", "minutes_after_start", "reply"];

function addSheet(wb, name, headers, rows) {
  const ws = wb.addWorksheet(name);
  ws.addRow(headers);
  ws.getRow(1).font = { bold: true };
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => (c.width = Math.max(14, ...[headers[i], ...rows.map((r) => r[i])].map((v) => String(v ?? "").length + 2))));
  return ws;
}

async function write(file, build) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Basil & Brass Events";
  build(wb);
  await wb.xlsx.writeFile(join(outDir, file));
  console.log("wrote", file);
}

const tenGuests = [
  ["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"],
  ["G002", "Rohan Mehta", "rohan.mehta@example.com", "No"],
  ["G003", "Priya Kulkarni", "priya.kulkarni@example.com", "No"],
  ["G004", "Arjun Rao", "arjun.rao@example.com", "Yes"],
  ["G005", "Sanjay Patil", "sanjay.patil@example.com", "No"],
  ["G006", "Kavita Shah", "kavita.shah@example.com", "No"],
  ["G007", "Meera Iyer", "meera.iyer@example.com", "No"],
  ["G008", "Vikram Desai", "vikram.desai@example.com", "Yes"],
  ["G009", "Ananya Gupta", "ananya.gupta@example.com", "No"],
  ["G010", "Farhan Sheikh", "farhan.sheikh@example.com", "No"],
];

// 1. The official template example
await write("01_official_template_example.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, [["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"]]);
  addSheet(wb, "Event", EVENT_HEADERS, [["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45]]);
});

// 2. Full scenario
await write("02_full_scenario_with_replies.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, tenGuests);
  addSheet(wb, "Event", EVENT_HEADERS, [["EV-02", "Partner Appreciation Dinner", 8, "host@example.com", 15, 45]]);
  addSheet(wb, "Replies", REPLY_HEADERS, [
    ["G001", 5, "Yes, I'll be there and will bring my wife. We're both vegetarian."],
    ["G002", 7, "Sorry, can't make it this time."],
    ["G003", 10, "Maybe, let me check my calendar."],
    ["G005", 12, "Count me in! I'm bringing two colleagues, one of them is Jain."],
    ["G006", 14, "Please stop emailing me."],
    ["G007", 20, "Yes! Coming with my husband and son."],
    ["G003", 25, "Still not sure, sorry."],
    ["G004", 30, "Yes, attending. I'm gluten-free."],
    ["G009", 35, "Yes, just me."],
  ]);
});

// 3-6. Invalid files
await write("03_invalid_missing_event_sheet.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, tenGuests.slice(0, 3));
});

await write("04_invalid_empty_guest_list.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, []);
  addSheet(wb, "Event", EVENT_HEADERS, [["EV-04", "Leadership Offsite", 40, "host@example.com", 15, 45]]);
});

await write("05_invalid_guest_without_email.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, [
    ["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"],
    ["G002", "Rohan Mehta", "", "No"],
    ["G003", "Priya Kulkarni", "priya.kulkarni@example.com", "No"],
  ]);
  addSheet(wb, "Event", EVENT_HEADERS, [["EV-05", "Quarterly Review Dinner", 30, "host@example.com", 15, 45]]);
});

await write("06_invalid_no_host_email.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, tenGuests.slice(0, 3));
  addSheet(wb, "Event", EVENT_HEADERS, [["EV-06", "Product Launch Evening", 50, "", 15, 45]]);
});

// 7. Live email mode demo: replace YOURNAME with your Gmail name (plus-addresses all land in your inbox)
await write("07_live_demo_template.xlsx", (wb) => {
  addSheet(wb, "Guests", GUEST_HEADERS, [
    ["G001", "Neha Joshi", "YOURNAME+neha@gmail.com", "Yes"],
    ["G002", "Rohan Mehta", "YOURNAME+rohan@gmail.com", "No"],
    ["G003", "Priya Kulkarni", "YOURNAME+priya@gmail.com", "No"],
    ["G004", "Arjun Rao", "YOURNAME+arjun@gmail.com", "Yes"],
    ["G005", "Kavita Shah", "YOURNAME+kavita@gmail.com", "No"],
  ]);
  addSheet(wb, "Event", EVENT_HEADERS, [["EV-07", "Live Demo Dinner", 4, "YOURNAME+host@gmail.com", 2, 6]]);
});
