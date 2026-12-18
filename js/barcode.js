/* ===================================================================
   Barcode generator: true-size output, with every change re-read by
   an independent decoder (ZXing) before it is offered for download.
   =================================================================== */
(() => {
  /* bwip-js maps 1 pt to 1 unit, times the scale, with 1 module = scale units. */
  const VECTOR_SCALE = 10;
  const PREVIEW_SCALE = 3;
  const MM_PER_PT = 25.4 / 72;
  const MAX_CANVAS = 16000;
  const SHARE_SCALE = 6;
  /* Text below the barcode, in mm. */
  const CAPTION = { size: 3, minSize: 1.8, gap: 1, bottom: 1, margin: 1 };
  /* Room to leave on each side of a label, so a small printer shift doesn't clip it. */
  const LABEL_MARGIN = 1;
  /* Fitting a label won't go below these: bars narrower than 80% of nominal (the GS1
     minimum for EAN and UPC) or shorter than this stop being dependable to scan. */
  const MIN_X_SHARE = 0.8;
  const MIN_BAR_MM = 5;
  const WONT_FIT = () => tr("barcode.wont_fit");

  const $ = (id) => document.getElementById(id);
  const typeSelect = $("bc-type");
  const dataInput = $("bc-data");
  const captionInput = $("bc-caption");
  const fontSelect = $("bc-font");
  const xInput = $("bc-x");
  const heightInput = $("bc-height");
  const textInput = $("bc-text");
  const dpiSelect = $("bc-dpi");
  const sheetSelect = $("bc-sheet");
  const preview = $("bc-preview");
  const emptyBox = $("bc-empty");
  const errorBox = $("bc-error");
  const infoBox = $("bc-info");
  const scanBox = $("bc-scan");
  const downloads = $("bc-downloads");

  const libraries = () => Promise.all([QRTabs.loadScript("libs/bwip-js.min.js"), QRTabs.loadScript("libs/zxing.min.js")]);

  let current = null;
  let timer = null;
  let ready = false;

  function readSpec() {
    const key = typeSelect.value;
    const type = BarcodeRules.TYPES[key];
    const value = dataInput.value;
    if (!value.trim()) return null;
    const xDim = parseFloat(xInput.value);
    if (!(xDim >= 0.1 && xDim <= 2)) throw new QRI18n.LocalizedError("barcode.bar_width_must_be_0_1_to");
    const barHeight = parseFloat(heightInput.value);
    if (!type.twoD && !(barHeight >= 2 && barHeight <= 200)) throw new QRI18n.LocalizedError("barcode.bar_height_must_be_2_to_200");
    return { key, type, xDim, barHeight, rule: type.normalize(value) };
  }

  /* Options for bwip-js. Its height is in "mm" at 1 module = 1 pt, so convert. */
  function bwipOptions(spec, scale) {
    const options = {
      bcid: spec.rule.bcid,
      text: spec.rule.text,
      scale,
      paddingwidth: spec.type.quiet,
      paddingheight: spec.type.twoD ? spec.type.quiet : 2,
      backgroundcolor: "FFFFFF",
    };
    if (!spec.type.twoD) {
      options.height = (spec.barHeight / spec.xDim) * MM_PER_PT;
      options.includetext = textInput.checked;
      if (spec.key === "code128") options.textxalign = "center";
    }
    return options;
  }

  /* An independent decoder reads the rendered image, as a scanner would. */
  function scanTest(canvas, spec) {
    try {
      const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(canvas)));
      const hints = new Map([[ZXing.DecodeHintType.TRY_HARDER, true]]);
      const scanned = new ZXing.MultiFormatReader().decode(bitmap, hints).getText();
      return { ok: BarcodeRules.matches(spec.key, scanned, spec.rule.expected), scanned };
    } catch {
      return { ok: false, scanned: null };
    }
  }

  function addCaptionToSvg(svg, caption, unitMm) {
    if (!caption) return svg;
    const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    const top = Number(height) + caption.gap / unitMm;
    const paths = QRPrint.captionSvg(caption, Number(width) * unitMm, top, unitMm);
    const taller = (Number(height) + caption.extra / unitMm).toFixed(2);
    return svg
      .replace(/viewBox="[^"]+"/, `viewBox="0 0 ${width} ${taller}"`)
      .replace("</svg>", `${paths}\n</svg>`);
  }

  function showScan(result, spec) {
    scanBox.className = `scan-badge ${result.ok ? "pass" : "fail"}`;
    if (result.ok) scanBox.textContent = tr("barcode.scan_test_passed_read_value", { value: result.scanned });
    else if (result.scanned === null) scanBox.textContent = tr("barcode.scan_test_failed_couldnt_read_this_barcode");
    else scanBox.textContent = tr("barcode.scan_test_failed_read_value_expected_value2", { value: result.scanned, value2: spec.rule.expected });
  }

  function clearOutput() {
    current = null;
    $("bc-height-hint").textContent = "";
    preview.hidden = true;
    downloads.hidden = true;
    infoBox.textContent = "";
    scanBox.className = "scan-badge";
    scanBox.textContent = "";
  }

  function update() {
    if (!ready) return;
    QRI18n.setMessage(errorBox);
    $("bc-share-status").textContent = "";
    $("bc-fit-note").textContent = "";
    clearOutput();
    emptyBox.hidden = false;
    emptyBox.textContent = tr("barcode.enter_the_content_and_your_barcode_appears");
    try {
      const spec = readSpec();
      if (!spec) return;
      const fontState = captionInput.value.trim() ? QRPrint.prepareCaptionFont(fontSelect.value, update) : "ready";
      if (fontState === "loading") {
        emptyBox.textContent = tr("app.downloading_the_font_this_only_happens_once");
        return;
      }
      const unitMm = spec.xDim / VECTOR_SCALE;
      const plainSvg = bwipjs.toSVG(bwipOptions(spec, VECTOR_SCALE));
      const caption = QRPrint.layoutCaption(captionInput.value, QRPrint.parseSvg(plainSvg).width * unitMm, CAPTION, fontSelect.value);
      if (caption && caption.tooLong) throw new QRI18n.LocalizedError("barcode.the_text_below_the_barcode_is_too");
      const svg = addCaptionToSvg(plainSvg, caption, unitMm);
      const vector = QRPrint.parseSvg(svg);

      /* The scan test reads the barcode alone, since the caption isn't data. */
      const plain = bwipjs.toCanvas(document.createElement("canvas"), bwipOptions(spec, PREVIEW_SCALE));
      QRPrint.paintWithCaption(preview, plain, caption, PREVIEW_SCALE / spec.xDim);
      preview.hidden = false;
      emptyBox.hidden = true;
      current = { spec, svg, vector, unitMm, caption, width: vector.width * unitMm, height: vector.height * unitMm };

      const size = tr("app.print_size_value_value2_mm", { value: QRI18n.decimal(current.width), value2: QRI18n.decimal(current.height) });
      const check = spec.rule.computed ? tr("barcode.check_digit_value_added", { value: spec.rule.check }) : "";
      infoBox.textContent = size + check;
      showScan(scanTest(plain, spec), spec);
      updateDpiNote();
      updateShareButtons();
      downloads.hidden = false;
      updateSheetFit();
      updateStepSummaries();
      if (fontState === "failed") errorBox.textContent = tr("app.the_font_couldnt_be_downloaded_so_this");
    } catch (err) {
      clearOutput();
      emptyBox.hidden = true;
      QRI18n.setError(errorBox, err, "barcode.render_error");
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(update, 200);
  }

  /* Modules land on whole pixels, so warn if that moves the printed size. */
  function pixelsPerModule() {
    const dpi = Number(dpiSelect.value);
    return { dpi, px: Math.max(1, Math.round((current.spec.xDim / 25.4) * dpi)) };
  }

  function updateDpiNote() {
    const { dpi, px } = pixelsPerModule();
    const actual = (px / dpi) * 25.4;
    const drift = Math.abs(actual - current.spec.xDim) / current.spec.xDim;
    $("bc-dpi-note").textContent = drift > 0.05
      ? tr("barcode.dpi_dpi_puts_the_bar_width_more", { dpi: dpi })
      : "";
  }

  const fileStem = () => {
    const stem = sanitizeFilename(current.spec.rule.text).replace(/[()\s]+/g, "") || "barcode";
    return `${current.spec.key}-${stem}`;
  };

  /* Sharp in a chat, while staying far smaller than a print-resolution file. */
  function shareCanvas() {
    const plain = bwipjs.toCanvas(document.createElement("canvas"), bwipOptions(current.spec, SHARE_SCALE));
    return QRPrint.paintWithCaption(document.createElement("canvas"), plain, current.caption, SHARE_SCALE / current.spec.xDim);
  }

  const updateShareButtons = QRShare.wire({
    shareButton: $("bc-share"),
    copyButton: $("bc-copy"),
    status: $("bc-share-status"),
    getCanvas: shareCanvas,
    getName: fileStem,
  });

  function save(bytes, type, extension) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileStem()}.${extension}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  $("bc-png").addEventListener("click", () => {
    const { dpi, px } = pixelsPerModule();
    const plain = bwipjs.toCanvas(document.createElement("canvas"), bwipOptions(current.spec, px));
    const canvas = QRPrint.paintWithCaption(document.createElement("canvas"), plain, current.caption, px / current.spec.xDim);
    if (canvas.width > MAX_CANVAS || canvas.height > MAX_CANVAS) {
      errorBox.textContent = tr("barcode.the_image_is_too_large_choose_a");
      return;
    }
    canvas.toBlob(async (blob) => {
      const png = new Uint8Array(await blob.arrayBuffer());
      save(QRPrint.setPngDpi(png, dpi), "image/png", "png");
    }, "image/png");
  });

  $("bc-svg").addEventListener("click", () => {
    const sized = current.svg.replace("<svg ", `<svg width="${current.width.toFixed(3)}mm" height="${current.height.toFixed(3)}mm" `);
    save(sized, "image/svg+xml;charset=utf-8", "svg");
  });

  $("bc-eps").addEventListener("click", () => {
    save(QRPrint.vectorEps(current.vector, current.unitMm), "application/postscript", "eps");
  });

  $("bc-pdf").addEventListener("click", () => {
    save(QRPrint.vectorPdf(current.vector, current.unitMm), "application/pdf", "pdf");
  });

  // A collapsed step still says what it holds.
  function updateStepSummaries() {
    const parts = [];
    if (captionInput.value.trim()) parts.push(tr("barcode.text_below"));
    if (!current.spec.type.twoD) parts.push(textInput.checked ? tr("barcode.with_text") : tr("barcode.no_text"));
    $("bc-style-summary").textContent = parts.join(" · ");
    $("bc-size-summary").textContent = `${QRI18n.decimal(current.width)} × ${QRI18n.decimal(current.height)} mm`;
  }

  /* How the current barcode sits on a label: "over", "tight" (under the margin), or "ok". */
  function labelFit(layout) {
    const spareWidth = layout.label[0] - current.width;
    const spareHeight = layout.label[1] - current.height;
    const state = spareWidth < 0 || spareHeight < 0 ? "over"
      : Math.min(spareWidth, spareHeight) < LABEL_MARGIN * 2 ? "tight"
      : "ok";
    return { state, spareWidth, spareHeight };
  }

  const optionName = (option) => option.dataset.label;

  /* The closest label the barcode sits on with room to spare. */
  function bestLabel() {
    let best = null;
    for (const option of sheetSelect.options) {
      const layout = QRPrint.LABEL_LAYOUTS[option.value];
      if (labelFit(layout).state !== "ok") continue;
      const area = layout.label[0] * layout.label[1];
      if (!best || area < best.area) best = { key: option.value, area, name: optionName(option) };
    }
    return best;
  }

  /* Answers "will it fit?" before anyone has to try, for the menu and the chosen label. */
  function updateSheetFit() {
    if (!current) return;
    for (const option of sheetSelect.options) {
      const name = optionName(option);
      option.textContent = labelFit(QRPrint.LABEL_LAYOUTS[option.value]).state === "over" ? name + WONT_FIT() : name;
    }
    const layout = QRPrint.LABEL_LAYOUTS[sheetSelect.value];
    const fit = labelFit(layout);
    const size = [current.width, current.height].map(mm => QRI18n.decimal(mm)).join(" × ");
    const label = layout.label.map(mm => QRI18n.number(mm)).join(" × ");
    const box = $("bc-fit");
    box.className = `fit-status ${fit.state}`;
    if (fit.state === "over") {
      const parts = [];
      if (fit.spareWidth < 0) parts.push(tr("app.value_mm_too_wide", { value: QRI18n.decimal(-fit.spareWidth) }));
      if (fit.spareHeight < 0) parts.push(tr("app.value_mm_too_tall", { value: QRI18n.decimal(-fit.spareHeight) }));
      box.textContent = tr("barcode.label_overflow", { size, label, parts: QRI18n.list(parts) });
    } else if (fit.state === "tight") {
      box.textContent = tr("barcode.fits_but_only_just_the_barcode_is", { size: size, label: label });
    } else {
      box.textContent = tr("barcode.fits_the_barcode_is_size_mm_and", { size: size, label: label });
    }

    const over = fit.state === "over";
    $("bc-sheet-btn").disabled = over;
    const better = over || fit.state === "tight" ? bestLabel() : null;
    $("bc-fit-actions").hidden = fit.state === "ok";
    $("bc-fit-switch").hidden = !better;
    if (better) {
      $("bc-fit-switch").textContent = tr("app.use_value", { value: better.name });
      $("bc-fit-switch").dataset.key = better.key;
    }

    /* The tallest bars this label allows, right where the height is typed. */
    const hint = $("bc-height-hint");
    hint.classList.toggle("over", fit.spareHeight < 0);
    if (current.spec.type.twoD) {
      hint.textContent = "";
    } else {
      const tallest = Math.floor((current.spec.barHeight + fit.spareHeight) * 10) / 10;
      const model = QRPrint.labelModel(layout);
      hint.textContent = tallest >= MIN_BAR_MM
        ? tr("barcode.up_to_tallest_mm_on_model", { tallest: tallest, model: model })
        : tr("barcode.at_this_bar_width_it_wont_fit", { model: model });
    }
  }

  /* Shrinks width first, since that takes bar height with it, and then bar height. Leaves
     everything as it was if the label is too small for the barcode to stay dependable. */
  function adjustToLabel() {
    const layout = QRPrint.LABEL_LAYOUTS[sheetSelect.value];
    const { spec } = current;
    const startX = xInput.value;
    const startHeight = heightInput.value;
    const targetWidth = layout.label[0] - LABEL_MARGIN * 2;
    const targetHeight = layout.label[1] - LABEL_MARGIN * 2;
    const minX = spec.type.xDim * MIN_X_SHARE;

    const shareWidth = targetWidth / current.width;
    const shareHeight = targetHeight / current.height;
    const share = spec.type.twoD ? Math.min(shareWidth, shareHeight) : shareWidth;
    if (share < 1) {
      xInput.value = (Math.floor(Math.max(minX, spec.xDim * share) * 200) / 200).toFixed(3);
      update();
    }
    if (current && !spec.type.twoD && current.height > targetHeight) {
      const bars = current.spec.barHeight - (current.height - targetHeight);
      heightInput.value = (Math.floor(Math.max(MIN_BAR_MM, bars) * 20) / 20).toFixed(2);
      update();
    }

    if (!current || labelFit(layout).state === "over") {
      xInput.value = startX;
      heightInput.value = startHeight;
      update();
      $("bc-fit-note").textContent = tr("barcode.this_label_is_too_small_at_its");
      return;
    }
    const changes = [];
    if (xInput.value !== startX) changes.push(tr("barcode.bar_width_startx_value2_mm", { startX: startX, value2: xInput.value }));
    if (heightInput.value !== startHeight) changes.push(tr("barcode.bar_height_startheight_value2_mm", { startHeight: startHeight, value2: heightInput.value }));
    const shortened = !spec.type.twoD && spec.key !== "code128" && Number(heightInput.value) < spec.type.barHeight;
    $("bc-fit-note").textContent = changes.length
      ? tr("barcode.adjusted_label", {
        changes: QRI18n.list(changes),
        advice: tr(shortened ? "barcode.test_short_barcode" : "barcode.test_print"),
      })
      : tr("barcode.test_print");
  }

  $("bc-fit-adjust").addEventListener("click", adjustToLabel);
  $("bc-fit-switch").addEventListener("click", (event) => {
    sheetSelect.value = event.currentTarget.dataset.key;
    updateSheetFit();
    sheetSelect.focus();
  });
  sheetSelect.addEventListener("change", () => {
    $("bc-fit-note").textContent = "";
    updateSheetFit();
  });

  /* A full sheet of the same barcode, kept at its true size. */
  $("bc-sheet-btn").addEventListener("click", () => {
    const key = sheetSelect.value;
    const layout = QRPrint.LABEL_LAYOUTS[key];
    if (labelFit(layout).state === "over") return;
    errorBox.textContent = "";
    const bytes = QRPrint.labelSheet(key, layout.cols * layout.rows, (cell, pageHeight) => QRPrint.vectorOps(
      current.vector,
      cell.x + (cell.width - current.width) / 2,
      cell.y + (cell.height - current.height) / 2,
      current.unitMm,
      pageHeight,
    ));
    save(bytes, "application/pdf", "pdf");
  });

  /* Types are grouped by what people use them for, not by symbology. */
  function buildTypeMenu() {
    const selected = typeSelect.value;
    typeSelect.replaceChildren();
    for (const group of BarcodeRules.groups()) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = group.label;
      for (const key of group.keys) optgroup.append(new Option(BarcodeRules.TYPES[key].label(), key));
      typeSelect.append(optgroup);
    }
    if (selected) typeSelect.value = selected;
  }

  function updateDataHint() {
    const hint = BarcodeRules.TYPES[typeSelect.value].hint();
    $("bc-data-hint").textContent = hint;
  }

  function applyDefaults() {
    const type = BarcodeRules.TYPES[typeSelect.value];
    dataInput.value = type.sample;
    xInput.value = type.xDim;
    heightInput.value = type.barHeight;
    const hide = Boolean(type.twoD);
    $("bc-height-row").hidden = hide;
    $("bc-text-row").hidden = hide;
    updateDataHint();
  }

  buildTypeMenu();
  QRPrint.wireLabelSelect(sheetSelect);

  typeSelect.addEventListener("change", () => { applyDefaults(); update(); });
  for (const input of [dataInput, captionInput, xInput, heightInput]) input.addEventListener("input", schedule);
  textInput.addEventListener("change", update);
  fontSelect.addEventListener("change", update);
  dpiSelect.addEventListener("change", () => { if (current) updateDpiNote(); });

  document.addEventListener("qrlangchange", () => {
    buildTypeMenu();
    updateDataHint();
    update();
  });

  applyDefaults();

  /* The barcode libraries are large, so load them when the tab first opens. */
  document.addEventListener("qrtabchange", async (e) => {
    if (e.detail !== "barcode" || ready) return;
    QRI18n.setMessage(emptyBox, "barcode.loading");
    try {
      await libraries();
      ready = true;
      QRI18n.setMessage(emptyBox);
      update();
    } catch {
      emptyBox.hidden = true;
      QRI18n.setMessage(errorBox, "barcode.couldnt_load_the_barcode_tools_reconnect_and");
    }
  });
})();
