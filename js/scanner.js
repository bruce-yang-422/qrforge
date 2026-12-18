/* ===================================================================
   Scan (camera, photo, screenshot) and Check (grade, contrast, damage
   map) tabs. Images stay in the browser.
   =================================================================== */
(() => {
  const MAX_SIDE = 2000;
  const SVG_SIDE = 1500;
  const $ = (id) => document.getElementById(id);
  const setMessage = QRI18n.setMessage;

  const JSQR = () => QRTabs.loadScript("libs/jsQR.js");
  const ZXING = () => QRTabs.loadScript("libs/zxing.min.js");

  function readBarcode(image) {
    if (!window.ZXing) return null;
    const width = image.width + 40, height = image.height + 40;
    const gray = new Uint8ClampedArray(width * height).fill(255);
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4;
      gray[(y + 20) * width + x + 20] = (image.data[i] * 306 + image.data[i+1] * 601 + image.data[i+2] * 117) >> 10;
    }
    const hints = new Map([[ZXing.DecodeHintType.TRY_HARDER, true]]);
    const reader = new ZXing.MultiFormatReader();
    for (let turn = 0; turn < 2; turn++) {
      let pixels = gray;
      if (turn) {
        pixels = new Uint8ClampedArray(gray.length);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels[x * height + height - 1 - y] = gray[y * width + x];
      }
      try {
        const source = new ZXing.RGBLuminanceSource(pixels, turn ? height : width, turn ? width : height);
        const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source));
        const result = reader.decode(bitmap, hints);
        const format = ZXing.BarcodeFormat[result.getBarcodeFormat()];
        return { text: result.getText(), info: () => ({
          kind: format === "QR_CODE" ? tr("ui.qr_code") : tr("ui.barcode"),
          detail: format,
        }) };
      } catch { /* No readable barcode in this frame is normal. */ }
      finally { reader.reset(); }
    }
    return null;
  }

  /* Draws any image source to a canvas, optionally scaled. */
  function toImageData(source, width, height, scale) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  /* Tiny codes need upscaling and noisy photos decode better when reduced. */
  async function decodeBitmap(bitmap) {
    await JSQR();
    const longest = Math.max(bitmap.width, bitmap.height);
    const base = Math.min(1, MAX_SIDE / longest);
    const scales = [base, base / 2, base / 4];
    if (longest < 500) scales.unshift(3, 2);
    for (const scale of scales) {
      const image = toImageData(bitmap, bitmap.width, bitmap.height, scale);
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
      if (code) return { code, image };
    }
    return { code: null, image: toImageData(bitmap, bitmap.width, bitmap.height, base) };
  }

  /* Every code in the image, on the same image a single-code pass settled on. */
  async function decodeAll(bitmap) {
    const { code, image } = await decodeBitmap(bitmap);
    return { codes: await QRMulti.findCodes(image, code), image };
  }

  /* createImageBitmap can't open SVG, so draw it large enough to keep modules sharp.
     As an <img> source, any script inside it never runs. */
  async function readSvg(file) {
    const url = URL.createObjectURL(new Blob([file], { type: "image/svg+xml" }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const longest = Math.max(image.naturalWidth, image.naturalHeight);
      const scale = longest ? SVG_SIDE / longest : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale) || SVG_SIDE;
      canvas.height = Math.round(image.naturalHeight * scale) || SVG_SIDE;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return await createImageBitmap(canvas);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function readFile(file) {
    const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    if (!isSvg && !file.type.startsWith("image/")) throw new QRI18n.LocalizedError("scanner.please_choose_an_image_file");
    try {
      return await (isSvg ? readSvg(file) : createImageBitmap(file));
    } catch {
      throw new QRI18n.LocalizedError("scanner.this_file_couldnt_be_opened_it_may");
    }
  }

  /* Wires a drop zone to its hidden file input. */
  function wireDropZone(zone, input, onFile) {
    zone.addEventListener("click", (e) => { if (e.target !== input) input.click(); });
    zone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
    });
    input.addEventListener("change", () => {
      if (input.files.length) onFile(input.files[0]);
      input.value = "";
    });
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("drag-over"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("drag-over");
      if (e.dataTransfer.files.length) onFile(e.dataTransfer.files[0]);
    });
  }

  /* ── Scan ──────────────────────────────────────────────────────── */
  const video = $("scan-video");
  const overlay = $("scan-overlay");
  const overlayHint = $("scan-overlay-hint");
  const scanStatus = $("scan-status");
  const scanResults = $("scan-results");
  const toDetect = $("scan-to-detect");
  const liveBox = $("scan-live");
  const resultsHome = scanResults.parentElement;
  const seen = new Map();
  let lastRead = null;
  let stream = null;
  let timer = null;
  let cameraSession = 0;
  let cameraOpening = false;
  let lastFile = null;
  let scanRun = 0;

  function describe(text) {
    if (/^WIFI:/i.test(text)) {
      const ssid = /[:;]S:((?:\\.|[^;])*)/i.exec(text);
      return { kind: "WiFi", detail: ssid ? `${tr("scanner.network")}: ${ssid[1].replace(/\\(.)/g, "$1")}` : "" };
    }
    if (/^https?:\/\//i.test(text)) return { kind: tr("ui.link"), href: text };
    if (/^BEGIN:VCARD/i.test(text)) return { kind: tr("scanner.contact") };
    if (/^mailto:/i.test(text)) return describeEmail(text);
    if (/^tel:/i.test(text)) return describePhone(text);
    if (/^sms(?:to)?:/i.test(text)) return describeSms(text);
    return { kind: tr("ui.text") };
  }

  const readable = (value) => {
    try { return decodeURIComponent(value); } catch { return value; }
  };
  const namedParts = (parts) => parts.filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`).join("\n");

  function describeEmail(text) {
    const [recipient, query = ""] = text.slice(7).split(/\?(.*)/s);
    const fields = new URLSearchParams(query.replace(/\+/g, "%2B"));
    const detail = namedParts([
      [tr("scanner.to"), readable(recipient)],
      [tr("ui.subject"), fields.get("subject")],
      [tr("scanner.body"), fields.get("body")],
    ]);
    return { kind: tr("ui.email"), detail, ...(detail && { href: text, action: tr("scanner.send_email") }) };
  }

  function describePhone(text) {
    const number = readable(text.slice(4)).trim();
    return { kind: tr("ui.phone"), ...(/\d/.test(number) && { href: text, action: tr("scanner.call") }) };
  }

  /* SMSTO:number:message is an older form many generators still write. */
  function describeSms(text) {
    const old = /^smsto:([^:]*):?(.*)$/is.exec(text);
    const [number, body] = old ? [old[1], old[2]] : (() => {
      const [to, query = ""] = text.slice(4).split(/[?&](.*)/s);
      return [readable(to), new URLSearchParams(query.replace(/\+/g, "%2B")).get("body") || ""];
    })();
    const href = old ? `sms:${encodeURI(number)}?body=${encodeURIComponent(body)}` : text;
    const detail = namedParts([[tr("scanner.body"), body]]);
    return { kind: tr("ui.sms"), detail, ...(/\d/.test(number) && { href, action: tr("scanner.send_text") }) };
  }

  /* jsQR only understands UTF-8 and returns "" for anything else, so try older
     encodings. What still isn't text is shown as bytes rather than as "not found". */
  function readCode(code) {
    if (!code) return null;
    if (code.data) return { text: code.data };
    const bytes = Uint8Array.from(code.binaryData);
    if (!bytes.length) return null;
    for (const encoding of ["big5", "gb18030", "shift_jis"]) {
      try {
        const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
        if (!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) return { text };
      } catch { /* Not this encoding. */ }
    }
    const pieces = (String.fromCharCode(...bytes).match(/[A-Za-z0-9][\x20-\x7e]{2,}/g) || []).map((piece) => piece.trim()).join(", ");
    return {
      text: Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(" "),
      info: () => {
        const size = tr("scanner.value_bytes_that_arent_plain_text", { value: bytes.length });
        return {
          kind: tr("scanner.binary_data"),
          detail: pieces ? tr("scanner.size_readable_parts_pieces", { size, pieces }) : size,
        };
      },
    };
  }

  /* Returns the row, moving it to the top if this text was already read. */
  function addScanResult({ text, info = () => describe(text) }) {
    if (seen.has(text)) {
      const { row } = seen.get(text);
      scanResults.prepend(row);
      return row;
    }

    const initialInfo = info();
    const row = document.createElement("div");
    row.className = "scan-row";
    const kind = document.createElement("span");
    kind.className = "scan-kind";
    const value = document.createElement("div");
    value.className = "scan-value";
    value.textContent = text;
    row.append(kind, value);
    const detail = document.createElement("div");
    detail.className = "scan-detail";
    row.append(detail);

    const actions = document.createElement("div");
    let open;
    actions.className = "scan-actions";
    /* Links are never opened automatically: a QR code is untrusted input. */
    if (initialInfo.href) {
      open = document.createElement("a");
      open.className = "btn btn-primary btn-sm";
      open.href = initialInfo.href;
      /* Email, phone and SMS addresses hand over to another app, so no blank tab is left behind. */
      if (!initialInfo.action) {
        open.target = "_blank";
        open.rel = "noopener noreferrer";
      }
      actions.append(open);
    }
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn btn-secondary btn-sm";
    QRI18n.setMessage(copy, "scanner.copy");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
        QRI18n.setMessage(copy, "scanner.copied");
      } catch {
        QRI18n.setMessage(copy, "scanner.couldnt_copy");
      }
    });
    actions.append(copy);
    row.append(actions);
    function renderInfo(current = info()) {
      kind.textContent = current.kind;
      detail.hidden = !current.detail;
      detail.textContent = current.detail || "";
      if (open) open.textContent = current.action || tr("scanner.open_link");
    }
    renderInfo(initialInfo);
    seen.set(text, { row, renderInfo });
    scanResults.prepend(row);
    return row;
  }

  /* Each camera start gets a number, so a close during the permission prompt wins. */
  function stopCamera() {
    cameraSession++;
    clearTimeout(timer);
    timer = null;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    if (overlay.hidden) return;
    overlay.hidden = true;
    document.body.classList.remove("camera-open");
    resultsHome.append(scanResults);
    $("scan-camera-btn").focus();
    /* Drop the history entry added on opening, unless Back already removed it. */
    if (history.state && history.state.qrCamera) history.back();
    if (lastRead !== null) scanResults.scrollIntoView({ block: "center" });
  }

  /* The camera reads the same code many times a second, so react only to a change. */
  function showCameraRead(result) {
    if (result.text === lastRead) return;
    lastRead = result.text;
    const row = addScanResult(result);
    row.classList.remove("just-read");
    void row.offsetWidth;
    row.classList.add("just-read");
    liveBox.scrollTop = 0;
    if (navigator.vibrate) navigator.vibrate(100);
  }

  function scanFrame() {
    if (!stream) return;
    if (video.videoWidth) {
      const scale = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
      const image = toImageData(video, video.videoWidth, video.videoHeight, scale);
      const result = readCode(jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" })) || readBarcode(image);
      if (result) showCameraRead(result);
    }
    timer = setTimeout(scanFrame, 200);
  }

  async function startCamera() {
    toDetect.hidden = true;
    setMessage(scanStatus);
    if (!navigator.mediaDevices || !window.isSecureContext) {
      setMessage(scanStatus, "scanner.the_camera_needs_https_open_the_app");
      return;
    }
    const session = ++cameraSession;
    lastRead = null;
    liveBox.prepend(scanResults);
    overlay.hidden = false;
    document.body.classList.add("camera-open");
    history.pushState({ qrCamera: true }, "");
    setMessage(overlayHint, "scanner.starting_the_camera");
    $("scan-close").focus();
    try {
      /* Ask right away, while the tap still counts as the reason for the prompt. */
      const library = Promise.all([JSQR(), ZXING()]);
      cameraOpening = true;
      const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      cameraOpening = false;
      if (session !== cameraSession) {
        opened.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = opened;
      video.srcObject = stream;
      await library;
      if (session !== cameraSession) return;
      setMessage(overlayHint, "scanner.point_the_camera_at_a_qr_code");
      /* Some browsers only start the picture after a tap on it. */
      video.play().catch(() => {
        setMessage(overlayHint, "scanner.tap_the_screen_to_start");
      });
      scanFrame();
    } catch (err) {
      cameraOpening = false;
      if (session !== cameraSession) return;
      stopCamera();
      if (err.name === "NotAllowedError") setMessage(scanStatus, "scanner.camera_access_was_denied_allow_it_in");
      else setMessage(scanStatus, "scanner.couldnt_start_the_camera_value_try_choosing", { value: err.name });
    }
  }

  $("scan-camera-btn").addEventListener("click", startCamera);
  $("scan-close").addEventListener("click", stopCamera);
  video.addEventListener("click", () => {
    video.play().then(() => setMessage(overlayHint, "scanner.point_the_camera_at_a_qr_code")).catch(() => {});
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") stopCamera(); });
  /* On phones, Back should close the camera rather than leave the site. */
  window.addEventListener("popstate", stopCamera);

  async function scanImage(file) {
    const run = ++scanRun;
    setMessage(scanStatus, "scanner.reading");
    toDetect.hidden = true;
    try {
      await ZXING();
      const bitmap = await readFile(file);
      let codes, barcode;
      try {
        const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
        barcode = readBarcode(toImageData(bitmap, bitmap.width, bitmap.height, scale));
        ({ codes } = await decodeAll(bitmap));
      } finally { bitmap.close(); }
      if (run !== scanRun) return;
      const read = codes.map(readCode).filter(Boolean);
      if (barcode && !read.some(result => result.text === barcode.text)) read.push(barcode);
      /* Added last to first, because each new row goes on top. */
      for (const result of [...read].reverse()) addScanResult(result);
      if (run !== scanRun) return;
      lastFile = file;
      toDetect.hidden = false;
      if (read.length > 1) setMessage(scanStatus, "scanner.found_value_different_qr_codes_or_barcodes", { value: read.length });
      else if (read.length) setMessage(scanStatus);
      else setMessage(scanStatus, "scanner.no_qr_code_or_barcode_could_be");
    } catch (err) {
      if (run === scanRun) QRI18n.setError(scanStatus, err, "scanner.image_read_failed");
    }
  }

  wireDropZone($("scan-drop"), $("scan-file"), scanImage);
  document.addEventListener("qrsharedfiles", async (event) => {
    QRTabs.select("scan");
    for (const file of event.detail) await scanImage(file);
  });

  toDetect.addEventListener("click", () => {
    QRTabs.select("detect");
    if (lastFile) detectImage(lastFile);
  });

  /* ── Check ─────────────────────────────────────────────────────── */
  const report = $("detect-report");
  let detectRun = 0;
  let renderReport;

  const verdictText = (grade) => ({
    A: tr("scanner.scans_reliably"),
    B: tr("scanner.scans_well"),
    C: tr("scanner.usually_scans_with_some_risk"),
    D: tr("scanner.some_phones_may_not_scan_it"),
    F: tr("scanner.likely_wont_scan"),
  })[grade];

  function statRow(label, value, grade) {
    const row = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = label;
    const cell = document.createElement("td");
    cell.textContent = value;
    const badge = document.createElement("td");
    if (grade) {
      badge.textContent = grade;
      badge.className = `grade-chip grade-${grade}`;
    }
    row.append(name, cell, badge);
    return row;
  }

  function verdict(grade, title, subtitle) {
    const box = document.createElement("div");
    box.className = "detect-verdict";
    const letter = document.createElement("div");
    letter.className = `detect-grade grade-${grade}`;
    letter.textContent = grade;
    const text = document.createElement("div");
    const heading = document.createElement("strong");
    heading.textContent = title;
    const sub = document.createElement("span");
    sub.className = "hint";
    sub.textContent = subtitle;
    text.append(heading, sub);
    box.append(letter, text);
    return box;
  }

  function tipList(tips) {
    const list = document.createElement("ul");
    list.className = "detect-tips";
    for (const tip of tips) {
      const li = document.createElement("li");
      li.textContent = tip;
      list.append(li);
    }
    return list;
  }

  /* Draws the symbol as sampled, with damaged modules marked in colour. */
  function damageMap(sample, analysis) {
    const CELL = Math.max(4, Math.min(10, Math.floor(320 / (analysis.size + 2))));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = (analysis.size + 2) * CELL;
    canvas.className = "detect-map";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", tr("scanner.damage_map"));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < analysis.size; y++) {
      for (let x = 0; x < analysis.size; x++) {
        const mark = analysis.damage[y][x];
        ctx.fillStyle = mark === 1 ? "#dc2626" : mark === 2 ? "#f59e0b" : sample.modules[y][x] ? "#0f172a" : "#fff";
        ctx.fillRect((x + 1) * CELL, (y + 1) * CELL, CELL, CELL);
      }
    }
    return canvas;
  }

  /* Without a location, contrast can only be estimated from the whole image. */
  function imageContrast(image) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < image.data.length; i += 4) {
      hist[Math.round(0.299 * image.data[i] + 0.587 * image.data[i + 1] + 0.114 * image.data[i + 2])]++;
    }
    const total = image.width * image.height;
    const percentile = (p) => {
      let seenCount = 0;
      for (let v = 0; v < 256; v++) { seenCount += hist[v]; if (seenCount >= total * p) return v; }
      return 255;
    };
    const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return (lin(percentile(0.95)) + 0.05) / (lin(percentile(0.05)) + 0.05);
  }

  function showFailure(image) {
    const contrast = imageContrast(image);
    const tips = [
      tr("scanner.make_sure_the_whole_code_is_in"),
      tr("scanner.avoid_blur_glare_and_steep_angles"),
    ];
    if (contrast < 3) tips.push(tr("scanner.contrast_is_too_low_darken_the_code"));
    report.replaceChildren(verdict("F", tr("scanner.no_readable_qr_code_found"), tr("scanner.try_these_fixes")), tipList(tips));
  }

  /* Plain-language advice for whatever lowered the grade. */
  function adviceFor(sample, grades) {
    const tips = [];
    if (grades.contrast !== "A") tips.push(tr("scanner.low_contrast_use_a_darker_code_or"));
    if (grades.quiet !== "A") tips.push(tr("scanner.tight_margins_leave_more_blank_space_around"));
    if (grades.damage !== "A") tips.push(tr("scanner.damage_found_use_a_cleaner_image_or"));
    if (sample.inverted) tips.push(tr("scanner.light_code_on_a_dark_background_some"));
    return tips;
  }

  function reportNodes(code, image) {
    const sample = QRAnalyze.sampleSymbol(image, code.location, code.version);
    const analysis = QRAnalyze.analyzeMatrix(sample.modules);
    const grades = QRAnalyze.grade({ ...sample, ...analysis });
    const used = Math.round(analysis.capacityUsed * 100);

    const body = document.createElement("tbody");
    body.append(
      statRow(tr("ui.content"), code.data || tr("scanner.value_bytes_of_data", { value: code.binaryData.length })),
      statRow(tr("scanner.contrast"), `${QRI18n.decimal(sample.contrast)}:1`, grades.contrast),
      statRow(tr("scanner.margin"), sample.quietZone >= 4
        ? tr("scanner.margin_enough")
        : tr("scanner.margin_modules", { margin: sample.quietZone }), grades.quiet),
      statRow(tr("scanner.damage"), analysis.erroredCodewords || analysis.functionErrors || analysis.uncorrectable
        ? tr("scanner.used_of_repair_capacity_used", { used: used })
        : tr("scanner.none_found"), grades.damage),
    );
    const table = document.createElement("table");
    table.className = "detect-table";
    table.append(body);

    const techBody = document.createElement("tbody");
    techBody.append(
      statRow(tr("scanner.version"), `${analysis.version} (${analysis.size} × ${analysis.size})`),
      statRow(tr("scanner.error_correction"), analysis.level),
      statRow(tr("scanner.mask"), String(analysis.mask)),
      statRow(tr("scanner.codeword_errors"), `${analysis.erroredCodewords} / ${analysis.totalCodewords}`),
    );
    const techTable = document.createElement("table");
    techTable.className = "detect-table";
    techTable.append(techBody);
    const tech = document.createElement("details");
    tech.className = "more";
    const techSummary = document.createElement("summary");
    techSummary.textContent = tr("scanner.technical_details");
    tech.append(techSummary, techTable);

    const side = document.createElement("div");
    side.className = "detect-side";
    side.append(table, tech);

    const figure = document.createElement("figure");
    figure.className = "detect-figure";
    const caption = document.createElement("figcaption");
    const keyData = document.createElement("span");
    keyData.className = "key key-data";
    const keyFunction = document.createElement("span");
    keyFunction.className = "key key-function";
    caption.append(keyData, tr("scanner.content_damage"), keyFunction, tr("scanner.corner_or_format_damage"));
    figure.append(damageMap(sample, analysis), caption);

    const layout = document.createElement("div");
    layout.className = "detect-layout";
    layout.append(side, figure);

    const note = document.createElement("p");
    note.className = "detect-note";
    note.textContent = tr("scanner.grades_are_estimates_from_the_image_not");

    const tips = adviceFor(sample, grades);
    const nodes = [verdict(grades.overall, verdictText(grades.overall), tips.length ? tr("scanner.how_to_improve_it") : tr("scanner.no_problems_found"))];
    if (tips.length) nodes.push(tipList(tips));
    nodes.push(layout, note);
    return nodes;
  }

  function showReports(codes, image) {
    if (codes.length === 1) {
      report.replaceChildren(...reportNodes(codes[0], image));
      return;
    }
    report.replaceChildren(...codes.map((code, index) => {
      const section = document.createElement("section");
      section.className = "detect-item";
      const heading = document.createElement("h3");
      heading.textContent = tr("scanner.qr_code_value_of_value2", { value: index + 1, value2: codes.length });
      section.append(heading, ...reportNodes(code, image));
      return section;
    }));
  }

  async function detectImage(file) {
    const run = ++detectRun;
    renderReport = null;
    setMessage(report, "scanner.checking");
    try {
      const { codes, image } = await decodeAll(await readFile(file));
      if (run !== detectRun) return;
      setMessage(report);
      renderReport = codes.length ? () => showReports(codes, image) : () => showFailure(image);
      renderReport();
    } catch (err) {
      if (run === detectRun) QRI18n.setError(report, err, "scanner.image_read_failed");
    }
  }

  wireDropZone($("detect-drop"), $("detect-file"), detectImage);

  /* ── Shared ────────────────────────────────────────────────────── */
  document.addEventListener("paste", (e) => {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (!file) return;
    if (QRTabs.current() === "scan") scanImage(file);
    else if (QRTabs.current() === "detect") detectImage(file);
  });

  /* Release the camera as soon as it isn't on screen. */
  document.addEventListener("qrlangchange", () => {
    for (const { renderInfo } of seen.values()) renderInfo();
    renderReport?.();
  });
  document.addEventListener("qrtabchange", stopCamera);
  /* Android hides the page while its own permission dialog is up, so wait that out. */
  document.addEventListener("visibilitychange", () => { if (document.hidden && !cameraOpening) stopCamera(); });
})();
