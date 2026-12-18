/* ===================================================================
   Barcode types: input validation, check digits, and print defaults.
   normalize() returns the text for bwip-js and what a scan should read.
   =================================================================== */
const BarcodeRules = (() => {
  /* GS1 mod-10: weights alternate 3, 1 starting from the rightmost digit. */
  function gs1CheckDigit(digits) {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      sum += Number(digits[digits.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
    }
    return String((10 - (sum % 10)) % 10);
  }

  function withCheckDigit(input, bodyLength, label) {
    const digits = input.replace(/[\s-]/g, "");
    if (!/^\d+$/.test(digits)) throw new QRI18n.LocalizedError("barcode_rules.label_can_only_contain_digits", { label: label });
    if (digits.length !== bodyLength && digits.length !== bodyLength + 1) {
      throw new QRI18n.LocalizedError("barcode_rules.label_needs_bodylength_or_value3_digits_this", { label: label, bodyLength: bodyLength, value3: bodyLength + 1, value4: digits.length });
    }
    const body = digits.slice(0, bodyLength);
    const check = gs1CheckDigit(body);
    if (digits.length === bodyLength + 1 && digits[bodyLength] !== check) {
      throw new QRI18n.LocalizedError("barcode_rules.the_last_digit_should_be_check_not", { check: check, value2: digits[bodyLength] });
    }
    return { full: body + check, check, computed: digits.length === bodyLength };
  }

  /* UPC-E is checked against its expanded 11-digit UPC-A form. */
  function expandUpcE(digits) {
    const ns = digits[0];
    const [a, b, c, d, e, last] = digits.slice(1, 7);
    switch (last) {
      case "0": case "1": case "2": return `${ns}${a}${b}${last}0000${c}${d}${e}`;
      case "3": return `${ns}${a}${b}${c}00000${d}${e}`;
      case "4": return `${ns}${a}${b}${c}${d}00000${e}`;
      default: return `${ns}${a}${b}${c}${d}${e}0000${last}`;
    }
  }

  function upcE(input) {
    const digits = input.replace(/[\s-]/g, "");
    if (!/^[01]\d{6,7}$/.test(digits)) {
      throw new QRI18n.LocalizedError("barcode_rules.upc_e_needs_7_or_8_digits");
    }
    const body = digits.slice(0, 7);
    const check = gs1CheckDigit(expandUpcE(body));
    if (digits.length === 8 && digits[7] !== check) {
      throw new QRI18n.LocalizedError("barcode_rules.the_last_digit_should_be_check_not", { check: check, value2: digits[7] });
    }
    return { full: body + check, check, computed: digits.length === 7 };
  }

  function isbn(input) {
    const compact = input.replace(/[\s-]/g, "").toUpperCase();
    if (/^\d{9}[\dX]$/.test(compact)) {
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += Number(compact[i]) * (10 - i);
      const expected = (11 - (sum % 11)) % 11;
      const given = compact[9] === "X" ? 10 : Number(compact[9]);
      if (given !== expected) throw new QRI18n.LocalizedError("barcode_rules.the_isbn_10_check_digit_is_wrong");
      return { digits: withCheckDigit(`978${compact.slice(0, 9)}`, 12, "ISBN"), hyphenated: null };
    }
    if (!/^97[89]\d{9,10}$/.test(compact)) {
      throw new QRI18n.LocalizedError("barcode_rules.isbn_needs_10_digits_or_13_starting");
    }
    const digits = withCheckDigit(compact, 12, "ISBN");
    /* bwip-js only prints the ISBN line when it is given the real hyphenation. */
    const hyphenated = /^97[89](-\d+){3}-\d$/.test(input.trim()) ? input.trim() : null;
    return { digits, hyphenated };
  }

  /* Fills in a missing check digit for the fixed-length GS1 identifiers. */
  function gs1Text(input) {
    const text = input.trim().replace(/\((0[01])\)(\d+)/g, (match, ai, digits) => {
      const bodyLength = ai === "00" ? 17 : 13;
      if (digits.length !== bodyLength) return match;
      return `(${ai})${digits}${gs1CheckDigit(digits)}`;
    });
    if (!/^(\(\d{2,4}\)[^()]+)+$/.test(text)) {
      throw new QRI18n.LocalizedError("barcode_rules.use_the_format_code_data_such_as");
    }
    return text;
  }

  const digitsOnly = (text) => text.replace(/[^0-9A-Za-z]/g, "");

  const fixed = (bcid, bodyLength, label) => (input) => {
    const { full, check, computed } = withCheckDigit(input, bodyLength, label);
    return { bcid, text: full, expected: full, check, computed };
  };

  const digitsHint = (n) => () => tr("barcode_rules.enter_n_digits_the_check_digit_is", { n: n });

  /* xDim is the nominal module width and barHeight the bar height, in mm. */
  const TYPES = {
    ean13: {
      label: () => tr("barcode_rules.ean_13_most_products"), hint: digitsHint(12),
      sample: "590123412345", xDim: 0.33, barHeight: 22.85, quiet: 12, normalize: fixed("ean13", 12, "EAN-13"),
    },
    ean8: {
      label: () => tr("barcode_rules.ean_8_small_products"), hint: digitsHint(7),
      sample: "9638507", xDim: 0.33, barHeight: 18.23, quiet: 8, normalize: fixed("ean8", 7, "EAN-8"),
    },
    upca: {
      label: () => tr("barcode_rules.upc_a_north_american_products"), hint: digitsHint(11),
      sample: "03600029145", xDim: 0.33, barHeight: 22.85, quiet: 10, normalize: fixed("upca", 11, "UPC-A"),
    },
    upce: {
      label: () => tr("barcode_rules.upc_e_small_north_american_products"), hint: digitsHint(7),
      sample: "0123456", xDim: 0.33, barHeight: 22.85, quiet: 10,
      normalize(input) {
        const { full, check, computed } = upcE(input);
        return { bcid: "upce", text: full, expected: full, check, computed };
      },
    },
    isbn: {
      label: () => tr("barcode_rules.isbn_books"),
      hint: () => tr("barcode_rules.enter_the_isbn_with_or_without_hyphens"),
      sample: "978-1-56581-231-4", xDim: 0.33, barHeight: 22.85, quiet: 12,
      normalize(input) {
        const { digits, hyphenated } = isbn(input);
        return { bcid: hyphenated ? "isbn" : "ean13", text: hyphenated || digits.full, expected: digits.full, check: digits.check, computed: digits.computed };
      },
    },
    itf14: {
      label: () => tr("barcode_rules.itf_14_cartons"), hint: digitsHint(13),
      sample: "0950110153000", xDim: 0.495, barHeight: 31.75, quiet: 10, normalize: fixed("itf14", 13, "ITF-14"),
    },
    gs1128: {
      label: () => tr("barcode_rules.gs1_128_logistics_data"),
      hint: () => tr("barcode_rules.mark_each_field_with_a_code_in"),
      sample: "(01)0950110153000(10)ABC123", xDim: 0.495, barHeight: 31.75, quiet: 10,
      normalize(input) {
        const text = gs1Text(input);
        return { bcid: "gs1-128", text, expected: digitsOnly(text) };
      },
    },
    sscc18: {
      label: () => tr("barcode_rules.sscc_18_pallets_and_shipments"), hint: digitsHint(17),
      sample: "10614141123456789", xDim: 0.495, barHeight: 31.75, quiet: 10,
      normalize(input) {
        const digits = input.replace(/^\s*\(00\)/, "");
        const { full, check, computed } = withCheckDigit(digits, 17, "SSCC-18");
        return { bcid: "sscc18", text: `(00)${full}`, expected: `00${full}`, check, computed };
      },
    },
    code128: {
      label: () => tr("barcode_rules.code_128_internal_ids_and_asset_tags"),
      hint: () => tr("barcode_rules.letters_numbers_and_symbols"),
      sample: "QRFORGE-128", xDim: 0.33, barHeight: 15, quiet: 10,
      normalize(input) {
        const text = input.trim();
        if (!/^[\x20-\x7e]+$/.test(text)) throw new QRI18n.LocalizedError("barcode_rules.code_128_only_supports_letters_numbers_and");
        return { bcid: "code128", text, expected: text };
      },
    },
    datamatrix: {
      label: () => tr("barcode_rules.data_matrix_small_parts_square_code"),
      hint: () => tr("barcode_rules.text_or_a_link"),
      sample: "https://example.com", xDim: 0.5, barHeight: 0, quiet: 2, twoD: true,
      normalize(input) {
        const text = input.trim();
        if (!text) throw new QRI18n.LocalizedError("barcode_rules.enter_some_content");
        return { bcid: "datamatrix", text, expected: text };
      },
    },
  };

  const groups = () => [
    { label: tr("barcode_rules.products_and_retail"), keys: ["ean13", "ean8", "upca", "upce"] },
    { label: tr("barcode_rules.books"), keys: ["isbn"] },
    { label: tr("barcode_rules.logistics_and_shipping"), keys: ["itf14", "gs1128", "sscc18"] },
    { label: tr("barcode_rules.other"), keys: ["code128", "datamatrix"] },
  ];

  /* Scanners report UPC/GS1 data without brackets or separators. */
  function matches(typeKey, scanned, expected) {
    if (typeKey === "code128" || typeKey === "datamatrix") return scanned === expected;
    return digitsOnly(scanned) === digitsOnly(expected);
  }

  return { TYPES, groups, matches, gs1CheckDigit, expandUpcE };
})();
