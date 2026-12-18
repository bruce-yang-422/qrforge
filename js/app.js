// @ts-nocheck
/* ===================================================================
   QR Code generation — browser port of main.py
   QRCode is loaded from libs/ before this script. XLSX and JSZip are large
   and only needed for some batch work, so they load on first use.
   =================================================================== */

/* ── Column map (mirrors Python COLUMN_MAP) ──────────────────────── */
const COLUMN_MAP = {
  "類型":          "type",
  "資料":          "data",
  "WiFi名稱":      "ssid",
  "WiFi密碼":      "password",
  "加密方式":      "security",
  "Qr-code檔案名稱": "name",
  "國碼":          "country",
  "電話號碼":       "phone",
  "主旨":          "subject",
  "內文":          "body",
  "姓":            "family",
  "名":            "given",
  "姓名":          "fullName",
  "暱稱":          "nickname",
  "顯示名稱":       "displayName",
  "公司":          "org",
  "職稱":          "title",
  "Email":         "email",
  "網站":          "url",
};

const BATCH_LIMIT = 500;
document.getElementById("batch-limit").textContent = String(BATCH_LIMIT);

/* ── Helpers ─────────────────────────────────────────────────────── */
const _URL_RE      = /^https?:\/\/[^\s]+$/;
const _NON_URL_RE  = /[一-鿿぀-ヿ㐀-䶿＀-￯]/;
const _ILLEGAL_RE  = /[\\/:*?"<>|]/g;

function sanitizeFilename(name) {
  return String(name).replace(_ILLEGAL_RE, "");
}

// Backslash, semicolon, comma, colon and quote are structural in a WiFi code.
function wifiPayload(security, ssid, password) {
  const escape = (value) => String(value).replace(/[\\;,:"]/g, "\\$&");
  return `WIFI:T:${security};S:${escape(ssid)};P:${escape(password)};;`;
}

function isUrl(token) {
  const t = token.trim();
  return _URL_RE.test(t) && !_NON_URL_RE.test(t);
}

function splitTokens(content) {
  const tokens = [];
  for (const line of content.split(/\r?\n/)) {
    for (const part of line.split(",")) {
      const t = part.trim();
      if (t) tokens.push(t);
    }
  }
  return tokens;
}

/* ── Logging ─────────────────────────────────────────────────────── */
// Details stay folded away unless something needs the user's attention.
const logWrap = document.getElementById("log-wrap");
const logArea = document.getElementById("log-area");

function log(cls, key, values, name) {
  logWrap.hidden = false;
  if (cls === "log-err" || cls === "log-warn") logWrap.open = true;
  const line = document.createElement("div");
  line.className = cls;
  if (key) QRI18n.setMessage(line, key, values);
  else line.textContent = name;
  logArea.appendChild(line);
  logArea.scrollTop = logArea.scrollHeight;
}
function logOk(name) { log("log-ok", null, null, name); }
function logErr(key, values) { log("log-err", key, values); }
function logInfo(key, values) { log("log-info", key, values); }
function logWarn(key, values) { log("log-warn", key, values); }

function clearLog() {
  logArea.innerHTML = "";
  logWrap.hidden = true;
  logWrap.open = false;
}

/* ── Spinner ─────────────────────────────────────────────────────── */
const spinner    = document.getElementById("spinner");
const spinnerMsg = document.getElementById("spinner-msg");

function showSpinner() {
  QRI18n.setMessage(spinnerMsg, "app.working");
  spinner.classList.add("visible");
}
function hideSpinner() {
  spinner.classList.remove("visible");
}

/* ── Read settings from the UI ───────────────────────────────────── */
function getSettings() {
  return {
    ecl:    document.querySelector("input[name='opt-ecl']:checked").value,
    scale:  Math.min(20, Math.max(2, parseInt(document.getElementById("opt-scale").value, 10) || 8)),
    format: document.querySelector("input[name='opt-fmt']:checked").value,
    logoSize: Number(document.getElementById("opt-logo-size").value),
  };
}

/* ── QR generation — returns { format, matrix, moduleMm, canvas?, svg? } ── */
// Uses qrcode-generator (global: `qrcode` lowercase function).
// The library's default keeps only the low byte of each character, which corrupts CJK and emoji.
qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];

function makeQr(data) { return QRExtras.render(data, getSettings()); }

function previewNode(filename, qr) {
  if (qr.format === "SVG") {
    const img = document.createElement("img");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr.svg);
    img.alt = filename;
    return img;
  }
  const display = document.createElement("canvas");
  display.width  = qr.canvas.width;
  display.height = qr.canvas.height;
  display.getContext("2d").drawImage(qr.canvas, 0, 0);
  return display;
}

/* ── Results state ───────────────────────────────────────────────── */
// Each entry: { filename: string, qr: { format, matrix, moduleMm, canvas?, svg? } }
const results = [];
let limitWarned = false;

function clearResults() {
  results.length = 0;
  limitWarned = false;
  document.getElementById("results-grid").innerHTML = "";
  updateBatchControls();
}

function renderCard(filename, qr) {
  const card = document.createElement("div");
  card.className = "qr-card";

  const wrap = document.createElement("div");
  wrap.className = "qr-canvas-wrap";
  wrap.appendChild(previewNode(filename, qr));

  const label = document.createElement("div");
  label.className = "qr-filename";
  label.textContent = `${filename}.${qr.format.toLowerCase()}`;

  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "btn btn-secondary btn-sm";
  QRI18n.setMessage(dlBtn, "ui.download");
  dlBtn.addEventListener("click", () => downloadSingle(filename, qr));

  card.appendChild(wrap);
  card.appendChild(label);
  card.appendChild(dlBtn);
  document.getElementById("results-grid").appendChild(card);
}

const zipLabel = () => tr("app.download_all_zip");

function updateBatchControls() {
  const zipBtn  = document.getElementById("zip-btn");
  const dlBtn   = document.getElementById("single-dl-btn");
  const n       = results.length;

  document.getElementById("count-label").textContent = QRI18n.number(n);
  document.getElementById("zip-label").textContent = zipLabel();
  document.getElementById("label-btn").disabled = n === 0;
  document.getElementById("batch-empty").hidden = n > 0;
  zipBtn.hidden = n < 2;
  dlBtn.hidden  = n !== 1;
  updateBatchLabelFit();
}

/* ── Add a single generated QR to the UI ─────────────────────────── */
function limitReached() {
  if (results.length < BATCH_LIMIT) return false;
  if (!limitWarned) {
    limitWarned = true;
    logWarn("app.batch_limit_reached", { BATCH_LIMIT: BATCH_LIMIT });
  }
  return true;
}

async function addResult(filename, data) {
  const qr = makeQr(data);
  results.push({ filename, qr });
  renderCard(filename, qr);
  updateBatchControls();
  // Let the page repaint during large batches.
  if (results.length % 25 === 0) await new Promise(resolve => setTimeout(resolve));
}

/* ── Download helpers ────────────────────────────────────────────── */
function downloadSingle(filename, qr) {
  const a   = document.createElement("a");
  const ext = qr.format.toLowerCase();

  if (qr.format === "PDF") {
    const blob = new Blob([QRExtras.pdf(qr)], { type: "application/pdf" });
    a.href     = URL.createObjectURL(blob);
    a.download = `${filename}.pdf`;
    a.click();
    URL.revokeObjectURL(a.href);
  } else if (qr.format === "SVG") {
    const blob = new Blob([qr.svg], { type: "image/svg+xml;charset=utf-8" });
    a.href     = URL.createObjectURL(blob);
    a.download = `${filename}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  } else {
    const mime = qr.format === "JPG" ? "image/jpeg" : "image/png";
    a.href     = qr.canvas.toDataURL(mime, 0.92);
    a.download = `${filename}.${ext}`;
    a.click();
  }
}

document.getElementById("zip-btn").addEventListener("click", async () => {
  if (results.length === 0) return;
  const zipBtn = document.getElementById("zip-btn");
  const label  = document.getElementById("zip-label");
  zipBtn.disabled = true;
  label.textContent = tr("app.packing");

  try {
    await QRTabs.loadScript("libs/jszip.min.js");
  } catch {
    logErr("app.the_zip_tool_couldnt_be_loaded_check");
    zipBtn.disabled = false;
    label.textContent = zipLabel();
    return;
  }

  const zip = new JSZip();
  for (const { filename, qr } of results) {
    const ext = qr.format.toLowerCase();
    if (qr.format === "PDF") {
      zip.file(`${filename}.pdf`, QRExtras.pdf(qr));
    } else if (qr.format === "SVG") {
      zip.file(`${filename}.svg`, qr.svg);
    } else {
      const mime   = qr.format === "JPG" ? "image/jpeg" : "image/png";
      const base64 = qr.canvas.toDataURL(mime, 0.92).split(",")[1];
      zip.file(`${filename}.${ext}`, base64, { base64: true });
    }
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = "qrcodes.zip";
  a.click();
  URL.revokeObjectURL(url);

  zipBtn.disabled = false;
  label.textContent = zipLabel();
});

/* ── Label sheet PDF ─────────────────────────────────────────────── */
const labelSelect = document.getElementById("label-layout");
QRPrint.wireLabelSelect(labelSelect);

// Batch labels always fill the label, so the question is whether the densest code stays readable.
function updateBatchLabelFit() {
  const box = document.getElementById("label-fit");
  if (!results.length) { box.textContent = ""; return; }
  const densest = Math.max(...results.map(({ qr }) => qr.matrix.size));
  const sideOf = (layout) => Math.min(layout.label[0], layout.label[1]) - 4;
  const tooSmall = (layout) => sideOf(layout) / (densest + 8) < MIN_LABEL_MODULE_MM;
  for (const option of labelSelect.options) markSheet(option, tooSmall(QRPrint.LABEL_LAYOUTS[option.value]) ? tr("app.too_small") : "");
  const layout = QRPrint.LABEL_LAYOUTS[labelSelect.value];
  const side = QRI18n.decimal(sideOf(layout));
  box.className = `fit-status ${tooSmall(layout) ? "small" : "ok"}`;
  box.textContent = tooSmall(layout)
    ? tr("app.too_small_about_side_mm_at_most", { side: side })
    : tr("app.each_fits_its_label_at_about_side", { side: side });
}
labelSelect.addEventListener("change", updateBatchLabelFit);

// Below this size many phone cameras struggle to resolve the modules.
const MIN_LABEL_MODULE_MM = 0.33;
document.getElementById("label-caption-mode").addEventListener("change", (event) => {
  document.getElementById("label-caption").hidden = event.target.value !== "custom";
});

document.getElementById("label-btn").addEventListener("click", () => {
  if (!results.length) return;
  try {
    const key = labelSelect.value;
    const mode = document.getElementById("label-caption-mode").value;
    let tooSmall = 0;
    const bytes = QRPrint.labelSheet(key, results.length, (cell, pageHeight) => {
      const { qr, filename } = results[cell.index];
      const text = mode === "filename" ? filename : mode === "custom" ? document.getElementById("label-caption").value : "";
      const widthMm = Math.min(cell.width - 4, cell.height - (text ? 9 : 4));
      const caption = QRPrint.layoutCaption(text, widthMm, captionLimits(widthMm), "sans");
      if (caption?.tooLong) throw new QRI18n.LocalizedError("app.label_text_is_too_long_please_shorten");
      const moduleMm = widthMm / (qr.matrix.size + 8);
      if (moduleMm < MIN_LABEL_MODULE_MM) tooSmall++;
      const canvas = QRPrint.paintWithCaption(document.createElement("canvas"), qr.canvas, caption, qr.canvas.width / widthMm);
      const heightMm = canvas.height * widthMm / canvas.width;
      return QRPrint.vectorOps(QRExtras.vector(canvas), cell.x + (cell.width-widthMm)/2, cell.y + (cell.height-heightMm)/2, widthMm/canvas.width, pageHeight);
    });
    if (tooSmall) {
      logWarn("app.batch_label_too_small", { tooSmall: tooSmall });
    }
    const url = URL.createObjectURL(new Blob([bytes], {type:"application/pdf"}));
    const a = document.createElement("a"); a.href = url; a.download = `qrcode-labels-${key}.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    if (err instanceof QRI18n.LocalizedError) logErr(err.key, err.values);
    else logErr("app.label_export_failed");
  }
});

/* ── Business logic ──────────────────────────────────────────────── */

function normalizeRow(rawRow) {
  const row = {};
  for (const [k, v] of Object.entries(rawRow)) {
    const key = COLUMN_MAP[k] ?? k;
    row[key]  = (typeof v === "string") ? v.trim() : (v ?? "");
  }
  return row;
}

function formatQrData(row) {
  const t = (row.type || "").toLowerCase();
  if (["phone", "sms", "vcard"].includes(t)) {
    // Earlier files kept the number in 資料, and a contact's name in `name`.
    const number = t === "vcard" ? row.phone : row.phone || row.data;
    const full = QRExtras.phoneNumber(row.country, number);
    if (full === null) throw new QRI18n.LocalizedError("app.country_code_value_isnt_valid_use_1", { value: row.country });
    if (t === "vcard") return QRExtras.payload(t, { ...row, name: row.fullName || row.name });
    return QRExtras.payload(t, { ...row, data: full });
  }
  if (t === "email") return QRExtras.payload(t, row);
  if (["url", "text", "line"].includes(t)) return row.data || "";
  if (t === "wifi") {
    const security = row.security || "WPA";
    return wifiPayload(security, row.ssid || "", row.password || "");
  }
  throw new QRI18n.LocalizedError("app.unsupported_type_value", { value: row.type });
}

function generateFilename(row, index) {
  const name = row.name || QRExtras.contactName({ ...row, name: row.fullName }).full || row.ssid;
  if (name) return sanitizeFilename(name);
  const t = (row.type || "data").toLowerCase();
  return `${t}_${String(index).padStart(5, "0")}`;
}

/* ── TXT processing ──────────────────────────────────────────────── */
async function processTxt(content, stem) {
  const trimmed = content.trim();
  if (!trimmed) { logWarn("app.stem_txt_the_file_is_empty", { stem: stem }); return; }

  const tokens = splitTokens(trimmed);
  const flags  = tokens.map(isUrl);

  if (tokens.length > 0 && flags.every(Boolean)) {
    logInfo("app.stem_txt_found_value2_url_s", { stem: stem, value2: tokens.length });
    if (tokens.length === 1) {
      await addResult(stem, tokens[0]);
      logOk(`${stem}`);
    } else {
      for (let i = 0; i < tokens.length; i++) {
        if (limitReached()) break;
        const fname = `${stem}_${String(i + 1).padStart(5, "0")}`;
        await addResult(fname, tokens[i]);
        logOk(fname);
      }
    }
  } else {
    logInfo("app.stem_txt_treated_as_plain_text_one", { stem: stem });
    await addResult(stem, trimmed);
    logOk(stem);
  }
}

/* ── CSV processing ──────────────────────────────────────────────── */
async function processCsv(content, stem) {
  const text = content.replace(/^﻿/, "");
  const lines = text.split(/\r?\n/);
  if (lines.length === 0) { logWarn("app.stem_csv_the_file_is_empty", { stem: stem }); return; }

  const headers = parseCsvLine(lines[0]);
  if (!headers.includes("類型")) {
    logErr("app.csv_type_column_missing", { stem: stem });
    return;
  }

  let count = 0;
  for (let i = 1; i < lines.length; i++) {
    if (limitReached()) break;
    const line = lines[i].trim();
    if (!line) continue;
    const values = parseCsvLine(line);
    const rawRow = {};
    headers.forEach((h, idx) => { rawRow[h] = values[idx] ?? ""; });
    try {
      const row  = normalizeRow(rawRow);
      const data = formatQrData(row);
      if (!data) continue;
      const fname = generateFilename(row, count + 1);
      await addResult(fname, data);
      logOk(fname);
      count++;
    } catch (err) {
      const detail = err instanceof QRI18n.LocalizedError ? err : new QRI18n.LocalizedError("app.row_encode_error");
      logErr("app.stem_csv_line_i_value3", { stem, i, value3: detail });
    }
  }
  if (count === 0) logWarn("app.stem_csv_nothing_to_create", { stem: stem });
}

function parseCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuote = false; }
      else { cur += ch; }
    } else {
      if (ch === '"') { inQuote = true; }
      else if (ch === ",") { result.push(cur); cur = ""; }
      else { cur += ch; }
    }
  }
  result.push(cur);
  return result;
}

/* ── Excel processing ────────────────────────────────────────────── */
async function processExcel(arrayBuffer, stem) {
  try {
    await QRTabs.loadScript("libs/xlsx.full.min.js");
  } catch {
    logErr("app.stem_xlsx_the_excel_tool_couldnt_be", { stem: stem });
    return;
  }

  const wb    = XLSX.read(arrayBuffer, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) { logErr("app.stem_xlsx_cant_read_the_sheet", { stem: stem }); return; }

  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (aoa.length === 0) { logWarn("app.stem_xlsx_the_sheet_is_empty", { stem: stem }); return; }

  const headers = aoa[0].map(h => String(h ?? "").trim());
  if (!headers.includes("類型")) {
    logErr("app.xlsx_type_column_missing", { stem: stem });
    return;
  }

  let count = 0;
  for (let i = 1; i < aoa.length; i++) {
    if (limitReached()) break;
    const values = aoa[i];
    const rawRow = {};
    headers.forEach((h, idx) => {
      const v = values[idx];
      rawRow[h] = (v === null || v === undefined) ? "" : v;
    });
    try {
      const row  = normalizeRow(rawRow);
      const data = formatQrData(row);
      if (!data) continue;
      const fname = generateFilename(row, count + 1);
      await addResult(fname, data);
      logOk(fname);
      count++;
    } catch (err) {
      const detail = err instanceof QRI18n.LocalizedError ? err : new QRI18n.LocalizedError("app.row_encode_error");
      logErr("app.stem_xlsx_row_i_value3", { stem, i, value3: detail });
    }
  }
  if (count === 0) logWarn("app.stem_xlsx_nothing_to_create", { stem: stem });
}

/* ── File dispatcher ─────────────────────────────────────────────── */
async function processFile(file) {
  const name = file.name;
  const ext  = name.slice(name.lastIndexOf(".")).toLowerCase();
  const stem = sanitizeFilename(name.slice(0, name.lastIndexOf(".")));

  if (ext === ".txt") {
    await processTxt(await readAsText(file), stem);
  } else if (ext === ".csv") {
    await processCsv(await readAsText(file), stem);
  } else if (ext === ".xlsx") {
    await processExcel(await readAsArrayBuffer(file), stem);
  } else {
    logErr("app.unsupported_file_name", { name: name });
  }
}

/* ── File reader wrappers ────────────────────────────────────────── */
function readAsText(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload  = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsText(file, "utf-8");
  });
}

function readAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload  = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsArrayBuffer(file);
  });
}

/* ── Batch runs ──────────────────────────────────────────────────── */
// Remembered so that changing the format or size can rebuild the batch.
let lastBatchRun = null;

async function runBatch(work) {
  lastBatchRun = () => runBatch(work);
  clearLog();
  clearResults();
  showSpinner();
  await work();
  hideSpinner();
  updateBatchControls();
  updateScaleHint();
  if (results.length === 0) {
    logWarn("app.no_qr_codes_were_created_check_the");
  }
}

function handleFiles(fileList) {
  const files = Array.from(fileList);
  if (files.length === 0) return;
  runBatch(async () => {
    for (const file of files) {
      if (limitReached()) break;
      try {
        await processFile(file);
      } catch {
        logErr("app.input_file_error", { name: file.name });
      }
    }
  });
}

/* ── Batch list: one QR code per line ────────────────────────────── */
document.getElementById("batch-list-btn").addEventListener("click", () => {
  const lines = document.getElementById("batch-list").value
    .split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const error = document.getElementById("batch-list-error");
  QRI18n.setMessage(error);
  if (lines.length === 0) { QRI18n.setMessage(error, "app.enter_at_least_one_line"); return; }

  runBatch(async () => {
    for (let i = 0; i < lines.length; i++) {
      if (limitReached()) break;
      const fname = generateFilename({ type: isUrl(lines[i]) ? "url" : "text" }, i + 1);
      try {
        await addResult(fname, lines[i]);
        logOk(fname);
      } catch (err) {
        logErr("app.line_value_the_content_is_too_long", { value: i + 1 });
      }
    }
  });
});

/* ── QR Code tab: the preview updates as you type ────────────────── */
const stage       = document.getElementById("qp-stage");
const stageEmpty  = document.getElementById("qp-empty");
const qiError     = document.getElementById("qi-error");
const qiData      = document.getElementById("qi-data");
const qiCountrySelect = document.getElementById("qi-country-select");
const qiCountryCode   = document.getElementById("qi-country-code");
const qiContactCountry = document.getElementById("qi-contact-country");
const qiContactCode    = document.getElementById("qi-contact-code");
const qiDownload  = document.getElementById("qp-download");
const qiCaption   = document.getElementById("qi-caption");
const qiFont      = document.getElementById("qi-font");
const shareStatus = document.getElementById("qp-share-status");
let quickQr = null;

const qiType = () => document.querySelector("input[name='qi-type']:checked").value;

function qiDefaultName() {
  const now = new Date();
  const pad = (n, l = 2) => String(n).padStart(l, "0");
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `Qrcode_${date}_${time}_001`;
}

// A bare domain would scan as plain text, so make it a real link.
function completeUrl(value) {
  const looksLikeDomain = /^[^\s/:@]+\.[^\s/:@.]{2,}(?:[/?#:]\S*)?$/.test(value);
  return looksLikeDomain ? `https://${value}` : value;
}

function quickPayload() {
  if (["vcard", "email", "phone", "sms"].includes(qiType())) {
    const row = { data: qiData.value, subject: document.getElementById("qi-subject").value, body: document.getElementById("qi-body").value };
    for (const key of ["family", "given", "nickname", "displayName", "org", "title", "phone", "email", "url"]) row[key] = document.getElementById(`qi-contact-${key}`).value.trim();
    row.country = qiContactCode.value;
    if (["phone", "sms"].includes(qiType())) row.data = QRExtras.phoneNumber(qiCountryCode.value, document.getElementById("qi-phone").value) ?? "";
    return QRExtras.payload(qiType(), row);
  }
  if (qiType() === "url") return completeUrl(qiData.value.trim());
  if (qiType() === "text") return qiData.value.trim();
  const ssid = document.getElementById("qi-ssid").value.trim();
  if (!ssid) return "";
  const password = document.getElementById("qi-password").value.trim();
  const security = document.getElementById("qi-security").value;
  return wifiPayload(security, ssid, security === "nopass" ? "" : password);
}

function emptyMessage() {
  if (qiType() === "wifi") return tr("app.enter_a_network_name_and_your_qr");
  return tr("app.start_typing_and_your_qr_code_appears");
}

// Sized from the code's width, so the text keeps its proportions at any size.
function captionLimits(widthMm) {
  return { size: widthMm * 0.07, minSize: widthMm * 0.035, gap: 0, bottom: widthMm * 0.04, margin: widthMm * 0.04 };
}

// The quiet zone stays intact because the text goes below it.
function withCaption(qr) {
  const widthMm = (qr.matrix.size + 8) * qr.moduleMm;
  const caption = QRPrint.layoutCaption(qiCaption.value, widthMm, captionLimits(widthMm), qiFont.value);
  if (!caption) return qr;
  if (caption.tooLong) throw new RangeError("caption");

  if (qr.format !== "SVG") {
    const pxPerMm = qr.canvas.width / widthMm;
    return { ...qr, caption, canvas: QRPrint.paintWithCaption(document.createElement("canvas"), qr.canvas, caption, pxPerMm) };
  }
  const unitMm = qr.moduleMm / getSettings().scale;
  const width  = Math.round(widthMm / unitMm);
  const height = Math.round((widthMm + caption.extra) / unitMm);
  const paths  = QRPrint.captionSvg(caption, widthMm, width + caption.gap / unitMm, unitMm);
  const svg = qr.svg
    .replace(/ width="[^"]*" height="[^"]*"/, ` width="${width}px" height="${height}px"`)
    .replace(/viewBox="[^"]*"/, `viewBox="0 0 ${width} ${height}"`)
    .replace("</svg>", `${paths}</svg>`);
  return { ...qr, caption, svg, canvas: QRPrint.paintWithCaption(document.createElement("canvas"), qr.canvas, caption, qr.canvas.width / widthMm) };
}

function renderQuick() {
  qiError.textContent = "";
  shareStatus.textContent = "";
  const data = quickPayload();
  quickQr = null;
  stage.querySelectorAll("canvas, img").forEach(node => node.remove());
  stageEmpty.textContent = emptyMessage();
  stageEmpty.hidden = false;

  qiFont.disabled = !qiCaption.value.trim();
  const fontState = data && qiCaption.value.trim() ? QRPrint.prepareCaptionFont(qiFont.value, renderQuick) : "ready";
  if (fontState === "loading") {
    stageEmpty.textContent = tr("app.downloading_the_font_this_only_happens_once");
  } else if (data) {
    try {
      quickQr = withCaption(makeQr(data));
      stage.appendChild(previewNode(tr("app.qr_code_preview"), quickQr));
      stageEmpty.hidden = true;
      if (fontState === "failed") qiError.textContent = tr("app.the_font_couldnt_be_downloaded_so_this");
    } catch (err) {
      qiError.textContent = err instanceof RangeError
        ? tr("app.the_text_below_the_code_is_too")
        : tr("app.thats_too_much_for_one_qr_code");
    }
  }
  qiDownload.disabled = !quickQr;
  updateShareRow();
  const typed = qiData.value.trim();
  document.getElementById("qi-data-hint").textContent = qiType() === "url" && data && data !== typed
    ? tr("app.https_was_added_so_it_opens_data", { data: data })
    : "";
  updatePhoneHints();
  updateScaleHint();
  checkQuickScan(data);
  document.getElementById("qp-download-label").textContent = tr("app.download_value", { value: getSettings().format });
}

// Shows the number the code will really dial, since a leading 0 may have been dropped.
// Names the exact size, and says so when the preview had to shrink to fit.
function updateScaleHint() {
  const hint = document.getElementById("opt-scale-hint");
  // A typed value that matches a preset selects it; otherwise it's custom.
  const radio = document.querySelector(`input[name='opt-size'][value='${document.getElementById("opt-scale").value}']`);
  const chosen = document.querySelector("input[name='opt-size']:checked");
  if (chosen.value !== "custom" || radio) (radio || document.querySelector("input[name='opt-size'][value='custom']")).checked = true;
  if (!radio) document.getElementById("opt-scale-row").hidden = false;
  const batch = QRTabs.current() === "batch";
  const qr = batch ? results[0]?.qr : quickQr;
  const { scale, format } = getSettings();
  const typed = document.getElementById("opt-scale").value.trim();
  const notes = [];
  if (qr) {
    const { width, height } = qr.canvas;
    if (format === "PDF") {
      const toMm = qr.moduleMm / scale;
      notes.push(tr("app.print_size_value_value2_mm", { value: QRI18n.decimal(width * toMm), value2: QRI18n.decimal(height * toMm) }));
    } else if (format === "SVG") {
      notes.push(tr("app.base_size_width_height_px_svg_scales", { width: width, height: height }));
    } else {
      notes.push(tr("app.download_size_width_height_px", { width: width, height: height }));
    }
    const shown = batch
      ? document.querySelector("#results-grid .qr-canvas-wrap")?.getBoundingClientRect().width
      : stage.querySelector("canvas, img")?.getBoundingClientRect().width;
    if (shown && shown < width - 1) notes.push(tr("app.shown_smaller_here"));
  }
  if (typed !== String(scale)) notes.unshift(tr("app.using_scale_since_the_range_is_2", { scale: scale }));
  hint.textContent = notes.join(tr("app.sentence_separator"));
}

function phoneHint(code, number, describe) {
  const full = QRExtras.phoneNumber(code, number);
  if (full === null) return number.trim() ? tr("app.enter_a_country_code_of_1_to") : "";
  const shown = full.replace(/[^+\d*#,;]/g, "");
  return /\d/.test(shown) ? describe(shown) : "";
}

function updatePhoneHints() {
  const type = qiType();
  document.getElementById("qi-phone-hint").textContent = ["phone", "sms"].includes(type)
    ? phoneHint(qiCountryCode.value, document.getElementById("qi-phone").value, number => type === "phone"
      ? tr("app.scanning_it_calls_number", { number: number })
      : tr("app.scanning_it_texts_number", { number: number }))
    : "";
  document.getElementById("qi-contact-hint").textContent = type === "vcard"
    ? phoneHint(qiContactCode.value, document.getElementById("qi-contact-phone").value, number => tr("app.the_contacts_number_is_saved_as_number", { number: number }))
    : "";
}

function updateTypeFields() {
  const type = qiType();
  const isWifi = type === "wifi";
  const isPhone = ["phone", "sms"].includes(type);
  document.getElementById("qi-data-row").hidden = isWifi || type === "vcard" || isPhone;
  document.getElementById("qi-phone-rows").hidden = !isPhone;
  document.getElementById("qi-wifi-rows").hidden = !isWifi;
  document.getElementById("qi-data-label").textContent = type === "url" ? tr("ui.link") : tr("app.text");
  document.getElementById("qi-contact-rows").hidden = type !== "vcard";
  document.getElementById("qi-subject-row").hidden = type !== "email";
  document.getElementById("qi-body-row").hidden = !["email", "sms"].includes(type);
  if (type === "email") document.getElementById("qi-data-label").textContent = tr("app.recipient_email");
  qiData.placeholder = type === "url" ? "https://example.com" : tr("app.type_your_text_here");
  document.getElementById("qi-password-row").hidden = document.getElementById("qi-security").value === "nopass";
}

let quickTimer = null;
function scheduleQuick() {
  clearTimeout(quickTimer);
  quickTimer = setTimeout(renderQuick, 100);
}

document.querySelectorAll("input[name='qi-type']").forEach(input => input.addEventListener("change", () => {
  updateTypeFields();
  renderQuick();
  if (qiType() === "vcard") document.getElementById("qi-contact-family").focus();
  else if (["phone", "sms"].includes(qiType())) document.getElementById("qi-phone").focus();
  else if (qiType() !== "wifi") qiData.focus();
}));

/* The menu and the code field stay in step, so either can be used. */
function wireCountryCode(select, input) {
  select.addEventListener("change", () => {
    input.value = select.value;
    renderQuick();
    if (!select.value) input.focus();
  });
  input.addEventListener("input", () => {
    const code = `+${input.value.trim().replace(/^(\+|00)/, "")}`;
    select.value = Array.from(select.options).some(option => option.value === code) ? code : "";
    scheduleQuick();
  });
}

// Copies keep their data-i18n wording, so they follow the language too.
qiContactCountry.append(...Array.from(qiCountrySelect.options, option => option.cloneNode(true)));
wireCountryCode(qiCountrySelect, qiCountryCode);
wireCountryCode(qiContactCountry, qiContactCode);
document.getElementById("qi-security").addEventListener("change", () => { updateTypeFields(); renderQuick(); });
qiFont.addEventListener("change", renderQuick);
for (const id of ["qi-data", "qi-phone", "qi-ssid", "qi-password", "qi-caption", "qi-subject", "qi-body", ...["family", "given", "nickname", "displayName", "org", "title", "phone", "email", "url"].map(key => `qi-contact-${key}`)]) {
  document.getElementById(id).addEventListener("input", scheduleQuick);
}

qiDownload.addEventListener("click", () => {
  if (!quickQr) return;
  const name = document.getElementById("qi-name").value.trim();
  downloadSingle(name ? sanitizeFilename(name) : qiDefaultName(), quickQr);
});

/* ── Sharing the current QR code ─────────────────────────────────── */
// Share the same styled image shown in the preview.
function quickShareCanvas() {
  return quickQr.canvas;
}

const quickFilename = () => {
  const name = document.getElementById("qi-name").value.trim();
  return name ? sanitizeFilename(name) : qiDefaultName();
};

const updateShareButtons = QRShare.wire({
  shareButton: document.getElementById("qp-share"),
  copyButton:  document.getElementById("qp-copy"),
  status:      shareStatus,
  getCanvas:   quickShareCanvas,
  getName:     quickFilename,
});

function updateShareRow() {
  document.getElementById("qp-share-row").hidden = !quickQr;
  document.getElementById("qp-sheet").hidden = !quickQr;
  document.getElementById("qp-sheet-empty").hidden = Boolean(quickQr);
  document.getElementById("qp-sheet-note").textContent = "";
  updateShareButtons();
  updateQuickSheet();
}

/* ── A full label sheet of the current QR code ───────────────────── */
const quickSheetSelect = document.getElementById("qp-sheet-layout");
const quickSheetMode = document.getElementById("qp-sheet-mode");
const quickSheetSizeInput = document.getElementById("qp-sheet-size");
QRPrint.wireLabelSelect(quickSheetSelect);

// Room to leave on each side when following Image size, so a printer shift doesn't clip it.
const LABEL_MARGIN_MM = 1;
function markSheet(option, mark) {
  option.textContent = mark ? `${option.dataset.label} · ${mark}` : option.dataset.label;
}

// Either fills the label, or uses the same true size as a single PDF download.
function quickSheetSize(layout) {
  const { canvas, matrix } = quickQr;
  // The whole image, with any text below the code, keeps its shape inside each label.
  const widthMm = quickSheetMode.value === "actual"
    ? Math.min(200, Math.max(5, parseFloat(quickSheetSizeInput.value) || 30))
    : Math.min(layout.label[0] - 4, (layout.label[1] - 4) * canvas.width / canvas.height);
  const heightMm = widthMm * canvas.height / canvas.width;
  const spareWidth = layout.label[0] - widthMm;
  const spareHeight = layout.label[1] - heightMm;
  const small = widthMm / (matrix.size + 8) < MIN_LABEL_MODULE_MM;
  const state = spareWidth < 0 || spareHeight < 0 ? "over"
    : small ? "small"
    : quickSheetMode.value === "actual" && Math.min(spareWidth, spareHeight) < LABEL_MARGIN_MM * 2 ? "tight"
    : "ok";
  return { widthMm, heightMm, spareWidth, spareHeight, state };
}

function updateQuickSheet() {
  if (!quickQr) return;
  let best = null;
  for (const option of quickSheetSelect.options) {
    const layout = QRPrint.LABEL_LAYOUTS[option.value];
    const { state } = quickSheetSize(layout);
    markSheet(option, state === "over" ? tr("app.wont_fit") : state === "small" ? tr("app.too_small") : "");
    const area = layout.label[0] * layout.label[1];
    if (state === "ok" && (!best || area < best.area)) best = { key: option.value, area, name: option.textContent };
  }
  const layout = QRPrint.LABEL_LAYOUTS[quickSheetSelect.value];
  const fit = quickSheetSize(layout);
  const size = [fit.widthMm, fit.heightMm].map(mm => QRI18n.decimal(mm)).join(" × ");
  const label = layout.label.map(mm => QRI18n.number(mm)).join(" × ");
  const box = document.getElementById("qp-sheet-fit");
  box.className = `fit-status ${fit.state}`;
  if (fit.state === "over") {
    const parts = [];
    if (fit.spareWidth < 0) parts.push(tr("app.value_mm_too_wide", { value: QRI18n.decimal(-fit.spareWidth) }));
    if (fit.spareHeight < 0) parts.push(tr("app.value_mm_too_tall", { value: QRI18n.decimal(-fit.spareHeight) }));
    box.textContent = tr("app.qr_label_overflow", { size, label, parts: QRI18n.list(parts) });
  } else if (fit.state === "small") {
    box.textContent = tr("app.too_small_size_mm_each_which_may", { size: size });
  } else if (fit.state === "tight") {
    box.textContent = tr("app.fits_but_only_just_the_qr_code", { size: size, label: label });
  } else {
    box.textContent = tr("app.prints_at_size_mm_on_a_label", { size: size, label: label });
  }
  const actual = quickSheetMode.value === "actual";
  document.getElementById("qp-sheet-size-row").hidden = !actual;
  document.getElementById("qp-sheet-btn").disabled = fit.state === "over";
  document.getElementById("qp-sheet-actions").hidden = fit.state === "ok";
  document.getElementById("qp-sheet-adjust").hidden = !actual;
  const switchButton = document.getElementById("qp-sheet-switch");
  switchButton.hidden = !best;
  if (best) {
    switchButton.textContent = tr("app.use_value", { value: best.name });
    switchButton.dataset.key = best.key;
  }
}

quickSheetSelect.addEventListener("change", () => {
  document.getElementById("qp-sheet-note").textContent = "";
  updateQuickSheet();
});
quickSheetMode.addEventListener("change", () => {
  document.getElementById("qp-sheet-note").textContent = "";
  updateQuickSheet();
});
quickSheetSizeInput.addEventListener("input", () => {
  document.getElementById("qp-sheet-note").textContent = "";
  updateQuickSheet();
});
document.getElementById("qp-sheet-switch").addEventListener("click", (event) => {
  quickSheetSelect.value = event.currentTarget.dataset.key;
  updateQuickSheet();
  quickSheetSelect.focus();
});
document.getElementById("qp-sheet-adjust").addEventListener("click", () => {
  const layout = QRPrint.LABEL_LAYOUTS[quickSheetSelect.value];
  const { canvas } = quickQr;
  const room = LABEL_MARGIN_MM * 2;
  const before = quickSheetSizeInput.value;
  const largest = Math.min(layout.label[0] - room, (layout.label[1] - room) * canvas.width / canvas.height);
  quickSheetSizeInput.value = Math.floor(largest * 10) / 10;
  updateQuickSheet();
  document.getElementById("qp-sheet-note").textContent = tr("app.side_changed_from_before_to_value2_mm", { before: before, value2: quickSheetSizeInput.value });
});

document.getElementById("qp-sheet-btn").addEventListener("click", () => {
  if (!quickQr) return;
  const key = quickSheetSelect.value;
  const layout = QRPrint.LABEL_LAYOUTS[key];
  const { canvas } = quickQr;
  const { widthMm, heightMm, state } = quickSheetSize(layout);
  if (state === "over") return;
  const vector = QRExtras.vector(canvas);
  const bytes = QRPrint.labelSheet(key, layout.cols * layout.rows, (cell, pageHeight) => QRPrint.vectorOps(
    vector,
    cell.x + (cell.width - widthMm) / 2,
    cell.y + (cell.height - heightMm) / 2,
    widthMm / canvas.width,
    pageHeight,
  ));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${quickFilename()}-${key}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

/* ── Shared settings ─────────────────────────────────────────────── */
const settingsNode = document.getElementById("qr-settings");
const settingsNodes = document.querySelectorAll("[data-slot]");
const styleSections = settingsNode.querySelectorAll("input[name='qr-style-section']");
const stylePanes = settingsNode.querySelectorAll("[data-style-pane]");

function selectStyleSection(section) {
  for (const input of styleSections) input.checked = input.value === section;
  for (const pane of stylePanes) pane.hidden = pane.dataset.stylePane !== section;
}

settingsNode.addEventListener("change", (event) => {
  if (event.target.name === "qr-style-section") selectStyleSection(event.target.value);
});

function updateFormatHint() {
  const hints = {
    PNG: "",
    SVG: tr("app.scales_to_any_size_best_for_design"),
    JPG: tr("app.for_systems_that_only_accept_jpg"),
    PDF: tr("app.ready_to_print_or_send_to_a"),
  };
  document.getElementById("format-hint").textContent = hints[getSettings().format];
}

let settingsTimer = null;
for (const node of settingsNodes) {
  node.addEventListener("input", (event) => {
    const control = event.target;
    if (control.name === "qr-style-section" || control.type === "file" || control === qiCaption || control === qiFont) return;
    if (node.dataset.slot === "format") updateFormatHint();
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => {
      renderQuick();
      if (results.length > 0 && lastBatchRun) lastBatchRun();
    }, 200);
  });
}

// The settings sit in the tab being used, and are hidden on the others.
document.addEventListener("qrtabchange", (e) => {
  for (const node of settingsNodes) {
    const slot = document.getElementById(`${node.dataset.slot}-slot-${e.detail}`);
    node.hidden = !slot;
    if (slot) slot.appendChild(node);
  }
  const captionChoice = document.getElementById("qr-caption-choice");
  captionChoice.hidden = e.detail !== "generate";
  const activeStyle = settingsNode.querySelector("input[name='qr-style-section']:checked");
  if (e.detail === "batch" && activeStyle.value === "caption") selectStyleSection("colors");
  updateScaleHint();
});

/* Small, medium and large cover most needs, and Custom shows the exact number. */
const scaleInput = document.getElementById("opt-scale");
const sizeRadios = document.querySelectorAll("input[name='opt-size']");
document.getElementById("qr-output-settings").addEventListener("change", (e) => {
  if (e.target.name !== "opt-size") return;
  const custom = e.target.value === "custom";
  document.getElementById("opt-scale-row").hidden = !custom;
  if (custom) {
    scaleInput.focus();
    return;
  }
  scaleInput.value = e.target.value;
  scaleInput.dispatchEvent(new Event("input", { bubbles: true }));
});

/* Reads each new code back, so colors, logos and long content can't quietly break it. */
let scanCheck = 0;
function checkQuickScan(data) {
  const badge = document.getElementById("qp-scan");
  const run = ++scanCheck;
  badge.className = "scan-badge";
  badge.textContent = "";
  if (!quickQr) return;
  setTimeout(async () => {
    if (run !== scanCheck || !quickQr) return;
    try {
      await QRTabs.loadScript("libs/jsQR.js");
    } catch {
      return;
    }
    if (run !== scanCheck || !quickQr) return;
    const { canvas } = quickQr;
    const image = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    // No inverted attempt: this should fail the codes that some real scanners can't read.
    const read = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
    const ok = Boolean(read) && read.data === data;
    badge.className = `scan-badge ${ok ? "pass" : "fail"}`;
    badge.textContent = ok
      ? tr("app.scan_test_passed")
      : tr("app.scan_test_failed_adjust_the_colors_logo");
  }, 250);
}

document.addEventListener("qrlangchange", () => {
  updateTypeFields();
  updateFormatHint();
  renderQuick();
  if (results.length > 0) updateBatchControls();
});

/* ── Single-result direct download button ────────────────────────── */
document.getElementById("single-dl-btn").addEventListener("click", () => {
  if (results.length !== 1) return;
  const { filename, qr } = results[0];
  downloadSingle(filename, qr);
});

/* ── Drop zone wiring ────────────────────────────────────────────── */
const dropZone  = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");

dropZone.addEventListener("click", e => {
  if (e.target.closest("a") || e.target === fileInput) return;
  fileInput.click();
});
dropZone.addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
});

fileInput.addEventListener("change", () => {
  if (fileInput.files.length) {
    handleFiles(fileInput.files);
    fileInput.value = "";
  }
});

dropZone.addEventListener("dragover",  e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
dropZone.addEventListener("dragleave", e => { if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove("drag-over"); });
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  const files = e.dataTransfer.files;
  if (files.length) handleFiles(files);
});

updateTypeFields();
updateFormatHint();
renderQuick();

/* ── Colors ──────────────────────────────────────────────────────── */
const foregroundInput = document.getElementById("opt-foreground");
const backgroundInput = document.getElementById("opt-background");
const colorPresets = settingsNode.querySelectorAll(".color-preset");

for (const button of colorPresets) {
  button.style.setProperty("--preset-code", button.dataset.code);
  button.style.setProperty("--preset-background", button.dataset.background);
  button.addEventListener("click", () => {
    foregroundInput.value = button.dataset.code;
    backgroundInput.value = button.dataset.background;
    foregroundInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function luminance(hex) {
  const channel = (start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

// Only dark codes on light backgrounds, since some scanners can't read inverted codes.
const COLOR_SWATCHES = [
  { input: foregroundInput, colors: [
    ["#000000", "colors.black"], ["#1E3A8A", "ui.navy"], ["#2563EB", "colors.blue"], ["#166534", "colors.green"],
    ["#B91C1C", "colors.red"], ["#6D28D9", "ui.purple"], ["#78350F", "colors.brown"],
  ] },
  { input: backgroundInput, colors: [
    ["#FFFFFF", "colors.white"], ["#FFF7E6", "colors.cream"], ["#F1F5F9", "colors.light_gray"], ["#EFF6FF", "colors.light_blue"],
    ["#F0FDF4", "colors.light_green"], ["#FEFCE8", "colors.light_yellow"], ["#FFF1F2", "colors.light_pink"],
  ] },
];

for (const group of COLOR_SWATCHES) {
  const custom = group.input.closest(".swatch-custom");
  group.custom = custom;
  group.buttons = group.colors.map(([hex, message]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = luminance(hex) > 0.5 ? "swatch is-light" : "swatch";
    button.style.background = hex;
    button.dataset.color = hex;
    button.dataset.colorMessage = message;
    button.addEventListener("click", () => {
      group.input.value = hex.toLowerCase();
      // The same event a picked color sends, so the code redraws the same way.
      group.input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    custom.before(button);
    return button;
  });
}

function updateColorDetails() {
  const foreground = foregroundInput.value.toUpperCase();
  const background = backgroundInput.value.toUpperCase();
  document.getElementById("opt-foreground-hex").textContent = foreground;
  document.getElementById("opt-background-hex").textContent = background;
  for (const button of colorPresets) {
    button.setAttribute("aria-pressed", String(button.dataset.code === foreground && button.dataset.background === background));
  }
  for (const group of COLOR_SWATCHES) {
    const current = group.input.value.toUpperCase();
    for (const button of group.buttons) {
      const name = tr(button.dataset.colorMessage);
      button.title = name;
      button.setAttribute("aria-label", name);
      button.setAttribute("aria-pressed", String(button.dataset.color === current));
    }
    const custom = !group.buttons.some(button => button.dataset.color === current);
    group.custom.classList.toggle("is-active", custom);
    group.custom.style.background = custom ? current : "";
    group.custom.title = tr("app.custom_color");
  }
  const code = luminance(foregroundInput.value);
  const back = luminance(backgroundInput.value);
  const contrast = (Math.max(code, back) + 0.05) / (Math.min(code, back) + 0.05);
  const warning = document.getElementById("color-warning");
  warning.textContent = contrast < 3
    ? tr("app.the_contrast_is_too_low_to_scan")
    : code > back
      ? tr("app.some_scanners_cant_read_a_light_code")
      : "";
  warning.hidden = !warning.textContent;
}

foregroundInput.addEventListener("input", updateColorDetails);
backgroundInput.addEventListener("input", updateColorDetails);
document.addEventListener("qrlangchange", updateColorDetails);
updateColorDetails();

/* ── Logo ────────────────────────────────────────────────────────── */
const logoInput = document.getElementById("opt-logo");
const logoPick = document.getElementById("logo-pick");
const logoChange = document.getElementById("logo-change");
const logoStatus = document.getElementById("logo-status");
const eclOptions = document.getElementById("opt-ecl");
let logoRun = 0;
let logoPreviewUrl = "";
let eclBeforeLogo = "";

// A logo uses level H. Keep the previous choice for when the logo is removed.
function showLogo(file) {
  const moveFocus = Boolean(file) && document.activeElement === logoPick;
  logoPick.hidden = Boolean(file);
  document.getElementById("logo-chosen").hidden = !file;
  document.getElementById("logo-hint").hidden = !file;
  document.getElementById("qr-correction-logo").hidden = !file;
  document.getElementById("logo-size-row").hidden = !file;
  URL.revokeObjectURL(logoPreviewUrl);
  logoPreviewUrl = file ? URL.createObjectURL(file) : "";
  document.getElementById("logo-preview").src = logoPreviewUrl;
  document.getElementById("logo-name").textContent = file ? file.name : "";
  if (file && !eclOptions.disabled) eclBeforeLogo = eclOptions.querySelector(":checked").value;
  if (file || eclOptions.disabled) {
    eclOptions.querySelector(`input[value="${file ? "H" : eclBeforeLogo}"]`).checked = true;
  }
  eclOptions.disabled = Boolean(file);
  if (moveFocus) logoChange.focus();
}

// Tested up to this limit: beyond 28% of the code's width, short links stop scanning.
const logoSizeInput = document.getElementById("opt-logo-size");
function updateLogoSize() {
  document.getElementById("logo-size-value").textContent = `${logoSizeInput.value}%`;
}
logoSizeInput.addEventListener("input", updateLogoSize);
updateLogoSize();

function rebuildAfterLogo() {
  renderQuick();
  if (results.length && lastBatchRun) lastBatchRun();
}

logoPick.addEventListener("click", () => logoInput.click());
logoChange.addEventListener("click", () => logoInput.click());
logoInput.addEventListener("change", async () => {
  const file = logoInput.files[0];
  if (!file) return;
  const run = ++logoRun;
  try {
    await QRExtras.setLogo(file);
    if (run !== logoRun) return;
    QRI18n.setMessage(logoStatus);
    showLogo(file);
    rebuildAfterLogo();
  } catch (err) {
    if (run === logoRun) QRI18n.setError(logoStatus, err, "qr_extras.this_image_couldnt_be_opened_it_may");
  } finally {
    // Lets the same file be chosen again.
    logoInput.value = "";
  }
});
document.getElementById("logo-clear").addEventListener("click", async () => {
  ++logoRun;
  await QRExtras.setLogo(null);
  QRI18n.setMessage(logoStatus);
  showLogo(null);
  rebuildAfterLogo();
  logoPick.focus();
});
