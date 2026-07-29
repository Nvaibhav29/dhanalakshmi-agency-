// ============================================================
//  CollectPro — Google Sheets Auto-Sync Script
//  Paste this in: Google Sheets → Extensions → Apps Script
//  Then click "Run setup" once, and it auto-updates every week
// ============================================================

// ── YOUR SUPABASE CREDENTIALS ────────────────────────────────
const SUPABASE_URL    = 'https://qfuguaeeuokhkgmuwizj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmdWd1YWVldW9raGtnbXV3aXpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MjE0NzksImV4cCI6MjA5NTE5NzQ3OX0.v5_8ZKCD6UFMu6u3UIWmml6ybRCtnYepcQoE50k5gTg';
// ─────────────────────────────────────────────────────────────

const SHEET_NAME   = 'Paid Bills';
const LAST_RUN_KEY = 'last_sync_date';

// ── Column headers ───────────────────────────────────────────
const HEADERS = [
  'Bill No', 'Store Name', 'Store Code', 'Route',
  'Total Amount (₹)', 'Paid Amount (₹)', 'Bill Date', 'Cleared Date'
];

// ============================================================
//  STEP 1: Run this ONCE manually to set up the sheet + trigger
// ============================================================
function setup() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  let   sheet = ss.getSheetByName(SHEET_NAME);

  // Create sheet if it doesn't exist
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  // Add headers if sheet is empty
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#1a73e8')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }

  // Delete any existing weekly triggers to avoid duplicates
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'weeklySyncPaidBills') {
      ScriptApp.deleteTrigger(t);
    }
  });

  // Create weekly trigger (every Monday at 8 AM)
  ScriptApp.newTrigger('weeklySyncPaidBills')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(8)
    .create();

  // Run sync immediately for the first time
  weeklySyncPaidBills();

  SpreadsheetApp.getUi().alert(
    '✅ Setup Complete!\n\n' +
    'The sheet will automatically update every Monday at 8 AM.\n' +
    'First sync is running now — check the "Paid Bills" sheet.'
  );
}

// ============================================================
//  STEP 2: This runs automatically every week
// ============================================================
function weeklySyncPaidBills() {
  const props    = PropertiesService.getScriptProperties();
  const lastSync = props.getProperty(LAST_RUN_KEY) || '2026-01-01T00:00:00+05:30';

  const now        = new Date();
  const nowIST     = Utilities.formatDate(now, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm:ss+05:30");

  // Fetch cleared bills since last sync from Supabase
  const url = `${SUPABASE_URL}/rest/v1/bills` +
    `?select=bill_no,bill_date,total_amount,paid_amount,updated_at,stores(name,store_code,route)` +
    `&status=eq.paid` +
    `&updated_at=gte.${encodeURIComponent(lastSync)}` +
    `&order=updated_at.asc`;

  const response = UrlFetchApp.fetch(url, {
    method: 'GET',
    headers: {
      'apikey':        SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      'Content-Type':  'application/json',
    },
    muteHttpExceptions: true,
  });

  const bills = JSON.parse(response.getContentText());

  if (!Array.isArray(bills) || bills.length === 0) {
    Logger.log('No new cleared bills since ' + lastSync);
    props.setProperty(LAST_RUN_KEY, nowIST);
    return;
  }

  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  let   sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }

  // Append new rows
  const rows = bills.map(b => [
    b.bill_no,
    b.stores?.name      || '',
    b.stores?.store_code || '',
    b.stores?.route      || '',
    b.total_amount,
    b.paid_amount,
    b.bill_date,
    b.updated_at ? b.updated_at.split('T')[0] : '',
  ]);

  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);

  // Update last sync date
  props.setProperty(LAST_RUN_KEY, nowIST);

  Logger.log(`✅ Added ${bills.length} new cleared bills to sheet.`);
}

// ============================================================
//  MANUAL: Run this anytime to force sync immediately
// ============================================================
function syncNow() {
  weeklySyncPaidBills();
  SpreadsheetApp.getUi().alert(`✅ Sync complete! New cleared bills have been added.`);
}
