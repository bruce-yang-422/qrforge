const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const languages = {
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  "zh-CN": "简体中文",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  "pt-PT": "Português (Portugal)",
};

const html = read("index.html");
const worker = read("sw.js");
const select = html.match(/<select id="language-select"[\s\S]*?<\/select>/)[0];
const options = Object.fromEntries(Array.from(
  select.matchAll(/<option value="([^"]+)" lang="[^"]+">([^<]+)<\/option>/g),
  ([, value, label]) => [value, label],
));
assert.deepEqual(options, languages);

const context = vm.createContext({ QR_MESSAGES: {} });
for (const code of Object.keys(languages)) {
  const file = `locales/${code}.js`;
  assert(html.includes(`src="${file}?v=`), `Missing script for ${code}`);
  assert(worker.includes(`'${file}'`), `Missing offline cache entry for ${code}`);
  vm.runInContext(read(file), context, { filename: file });
}

const catalogs = context.QR_MESSAGES;
const keys = Object.keys(catalogs.en).sort();
const parameters = (value) => [...new Set(value.match(/\{\w+\}/g))].sort();
for (const [code, catalog] of Object.entries(catalogs)) {
  assert.deepEqual(Object.keys(catalog).sort(), keys, `Keys differ in ${code}`);
  for (const key of keys) {
    assert.equal(typeof catalog[key], "string", `${code}: ${key} must be text`);
    assert(catalog[key].trim(), `${code}: ${key} is empty`);
    assert.deepEqual(parameters(catalog[key]), parameters(catalogs.en[key]), `${code}: parameters differ for ${key}`);
  }
}

for (const [, key] of html.matchAll(/data-i18n(?:-\w+)?="([^"]+)"/g)) {
  assert(Object.hasOwn(catalogs.en, key), `Missing HTML message: ${key}`);
}

for (const file of fs.readdirSync(path.join(root, "js")).filter((file) => file.endsWith(".js"))) {
  const source = read(`js/${file}`);
  for (const [, key] of source.matchAll(/"(\w+\.[a-z\d_]+)"/g)) {
    if (/^(?:ui|app|barcode|barcode_rules|colors|print|pwa|qr_extras|scanner|share|share_target)\./.test(key)) {
      assert(Object.hasOwn(catalogs.en, key), `Missing message in ${file}: ${key}`);
    }
  }
}

console.log(`Verified ${keys.length} messages in ${Object.keys(catalogs).length} locales.`);
