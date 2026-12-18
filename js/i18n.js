/* Locale files register messages. Markup uses data-i18n keys and scripts call tr(). */
const QR_MESSAGES = Object.create(null);

const QRI18n = (() => {
  const STORAGE_KEY = "qrforge-lang";
  const attributes = {
    i18nPlaceholder: "placeholder",
    i18nLabel: "aria-label",
    i18nContent: "content",
  };
  const messageValues = new WeakMap();
  let lang = "en";

  function matchLocale(value) {
    const locale = (value || "").toLowerCase().replaceAll("_", "-");
    const [language] = locale.split("-");
    if (language === "zh") return /^zh-(hans|cn|sg)(-|$)/.test(locale) ? "zh-CN" : "zh-TW";
    if (language === "pt") return /^pt-pt(-|$)/.test(locale) ? "pt-PT" : "pt-BR";
    return Object.hasOwn(QR_MESSAGES, language) ? language : null;
  }

  function initialLocale() {
    let saved;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* Storage can be unavailable. */ }
    return matchLocale(saved) || (navigator.languages || [navigator.language]).map(matchLocale).find(Boolean) || "en";
  }

  function number(value, options) {
    return new Intl.NumberFormat(lang, options).format(value);
  }

  function decimal(value, digits = 1) {
    return number(value, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  }

  function list(items) {
    return new Intl.ListFormat(lang, { type: "conjunction" }).format(items);
  }

  function text(key, values = {}) {
    const pattern = QR_MESSAGES[lang]?.[key] ?? QR_MESSAGES.en?.[key] ?? key;
    return pattern.replace(/\{(\w+)\}/g, (placeholder, name) => {
      if (!Object.hasOwn(values, name)) return placeholder;
      const value = values[name];
      if (value instanceof LocalizedError) return text(value.key, value.values);
      return typeof value === "number" ? number(value) : String(value ?? "");
    });
  }

  class LocalizedError extends Error {
    constructor(key, values) {
      super(text(key, values));
      this.key = key;
      this.values = values;
    }
  }

  function setError(el, error, fallback) {
    if (error instanceof LocalizedError) setMessage(el, error.key, error.values);
    else setMessage(el, fallback);
  }

  function apply() {
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = text(el.dataset.i18n, messageValues.get(el));
    for (const [key, attribute] of Object.entries(attributes)) {
      const selector = "data-" + key.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
      for (const el of document.querySelectorAll(`[${selector}]`)) el.setAttribute(attribute, text(el.dataset[key]));
    }
  }

  function setMessage(el, key, values) {
    if (key) {
      el.dataset.i18n = key;
      messageValues.set(el, values);
      el.textContent = text(key, values);
    } else {
      delete el.dataset.i18n;
      messageValues.delete(el);
      el.textContent = "";
    }
  }

  function start() {
    const select = document.getElementById("language-select");
    lang = initialLocale();
    select.value = lang;
    apply();
    select.addEventListener("change", () => {
      if (!Object.hasOwn(QR_MESSAGES, select.value)) return;
      lang = select.value;
      try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* Keep the choice for this visit. */ }
      apply();
      document.dispatchEvent(new CustomEvent("qrlangchange", { detail: lang }));
    });
  }

  return { apply, start, text, setMessage, setError, LocalizedError, number, decimal, list, get lang() { return lang; } };
})();

function tr(key, values) {
  return QRI18n.text(key, values);
}
