<p align="center">
  <img src="assets/brand/qrforge-mark-on-white.png" alt="QRForge logo" width="128" />
</p>

<h1 align="center">QRForge</h1>

<p align="center">
  <a href="https://qrforge.stack-base.com/"><img src="https://img.shields.io/badge/Web%20app-QRForge-005CAF" alt="Web app" /></a>
  <a href="#web-app"><img src="https://img.shields.io/badge/PWA-Offline-5A0FC8" alt="PWA" /></a>
  <a href="requirements.txt"><img src="https://img.shields.io/badge/Python-3.10%2B-3776AB" alt="Python 3.10+" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3B7D49" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="README.md">繁體中文</a> · <strong>English</strong>
</p>

QRForge is a browser app for creating, scanning, and checking QR codes and making print-ready barcodes and label sheets. The app processes your files on your device. Use the Python CLI to generate QR codes from a folder of CSV, Excel, and text files in one run.

## Web app

Open QRForge and pick a tool from the tabs. The language menu supports Traditional Chinese, English, Japanese, Korean, Simplified Chinese, German, French, Spanish, Brazilian Portuguese, and European Portuguese. The app remembers your choice in this browser. [Open QRForge](https://qrforge.stack-base.com/)

| Tab | What you can do |
| --- | --- |
| **QR Code → One code** | Create a code for a URL, text, Wi-Fi network, contact (vCard 3.0), email, phone call, or SMS. Preview it as you type, add a caption, and download it as PNG, JPG, SVG, PDF, or a label sheet PDF. |
| **QR Code → Batch** | Paste one item per line or import CSV, Excel (`.xlsx`), or TXT files. Generate up to 500 codes per batch and download them individually, as a ZIP archive, or on a label sheet PDF. |
| **Scan and check → Scan** | Read QR codes and barcodes using your camera, an image file (including SVG), or a pasted screenshot. A single image can yield multiple QR codes. Duplicate values appear once. |
| **Scan and check → Check** | Check a QR code image for readability. The report uses the image to estimate a grade, measure contrast and the quiet zone, and highlight damaged modules. |
| **Barcode** | Make EAN-13, EAN-8, UPC-A, UPC-E, ISBN-13, Code 128, ITF-14, GS1-128, SSCC-18, and Data Matrix symbols. Where applicable, QRForge adds or validates the check digit. A separate decoder tests the rendered symbol. Exports include PNG at 300, 600, or 1200 dpi, plus SVG, EPS, PDF, and label sheet PDFs. |

- **Appearance.** Set the foreground and background colors, error correction level, and module size. Adding a PNG, JPG, or WebP logo of up to 5 MB sets error correction to `H`.
- **Label sheets.** Choose from Herwood, Longder, and Avery templates in A4 or US Letter, depending on the model. A single QR code or barcode repeats across the sheet. A batch places one result per label in input order. Print at 100% scale to match the template dimensions.
- **Offline use and installation.** First open the app online over HTTPS or from a local server in a browser with service worker support. Once the app cache is ready, you can reopen it offline. The **Install** button appears when the browser offers an installation prompt. The bundled caption fonts load on demand. [Caption fonts](fonts/README.md)
- **Sharing.** Sharing depends on your browser and operating system. Once installed, QRForge can receive URLs and text into the single-code form or send incoming images to the scanner from a supported system share sheet. You can share up to 10 images at once, with a 20 MB limit per image.

```mermaid
flowchart TD
    Form["Single-code form or batch input"] --> QR["Encode and preview QR codes"]
    QR --> QRExport["Download a code, batch ZIP, or label sheet PDF"]
    Camera["Camera or image"] --> Scan["Scan QR codes and barcodes"]
    Image["Image"] --> Check["Check QR code and display grade"]
    Barcode["Barcode type and data"] --> Validate["Validate, render, and test-scan"]
    Validate --> BarcodeExport["Download barcode or label sheet PDF"]
    Share["System share sheet"] --> Local["Service worker stages data in IndexedDB"]
    Local -->|Read and remove text or URL| Form
    Local -->|Read and remove images| Scan
```

## Command-line tool

Clone the repository and install its dependencies with Python 3.10 or later.

```sh
git clone https://github.com/bruce-yang-422/qrforge.git
cd qrforge
python -m pip install -r requirements.txt
```

Put your source files in `input/`, then run the script from the repository root.

```sh
python main.py
```

The script walks the input directory recursively and writes images to `output/`. Progress and errors appear in the terminal and in `logs/run_YYYYMMDD_HHMMSS.log`. All images go into the same output directory, so a repeated filename overwrites the earlier file.

> [!WARNING]
> Each run deletes and recreates the configured log directory, `logs/` by default. Keep any files you want to retain elsewhere.

```mermaid
flowchart TD
    Start["Run main.py"] --> Setup["Load settings, create output directory, and recreate log directory"]
    Setup --> Walk["Walk input directory"]
    Walk -->|CSV or XLSX| Rows["Read headers and convert each row"]
    Walk -->|TXT| Text["Detect URL list or plain text"]
    Rows --> Generate["Generate QR codes with Segno"]
    Text --> Generate
    Generate --> Output["Save SVG, PNG, or JPG"]
    Rows -.-> Log["Log progress and errors"]
    Text -.-> Log
```

## Batch input formats

Start from a sample file and keep the headers in the first row of CSV and Excel files. [CSV](assets/sample.csv) · [Excel](assets/sample.xlsx) · [TXT](assets/sample.txt)

### CSV and Excel

The web app requires the `類型` header, uses commas as CSV delimiters, and expects quoted fields to fit on one line. The CLI accepts either `類型` or `type` and also recognizes the English keys for the other columns. Both accept UTF-8 CSV with or without a BOM. For Excel, the web app reads the first worksheet and the CLI reads the active worksheet. Format phone numbers and country codes as text in Excel to preserve leading zeros and plus signs.

| Value in `類型` | Input columns |
| --- | --- |
| `url`, `text`, `line` | Put the value to encode in `資料`. |
| `wifi` | Use `WiFi名稱` (SSID), `WiFi密碼` (password), and `加密方式` (security). For an open network, choose `nopass` and leave the password blank. For a password-protected network, use `WPA` or `WEP` as appropriate. |
| `phone`, `sms` | Use `電話號碼` (or the older `資料` field) and optionally `國碼` for the country code. For SMS, add an optional message in `內文`. |
| `email` | Put the recipient in `資料`. Use `主旨` for the subject and `內文` for the body. The CLI also accepts `Email` as a fallback recipient column. |
| `vcard` | Enter family and given names in `姓` and `名`, or use the legacy full-name column `姓名`. You can also set a nickname (`暱稱`) or display name (`顯示名稱`). Other fields include `公司` (organization), `職稱` (title), `國碼` (country code), `電話號碼` (phone), `Email`, and `網站` (website). |

Each valid row produces one QR code. For filenames, QRForge uses `Qr-code檔案名稱` when present, then tries the contact display name and Wi-Fi SSID. The fallback is the type plus a five-digit sequence number, such as `url_00001`.

In the web app, a blank Wi-Fi security field defaults to `WPA`. The CLI uses that default only when the column is omitted and preserves a blank value when the column is present.

### Text files

QRForge splits text files on commas and line breaks. If every item passes the URL check, which requires an `http://` or `https://` prefix and checks the characters in the item, each item becomes its own code. Otherwise, the file contents become a single text code. A single result uses the source file's basename. Multiple results add a sequence suffix such as `_00001`. For URLs containing commas, use a CSV file or paste one URL per line into the web app's **Batch** tab.

## CLI configuration

The CLI loads its settings from the repository root. [`config/settings.py`](config/settings.py)

| Setting | Default | Purpose |
| --- | --- | --- |
| `paths.input_dir` | `input` | Directory to search recursively for source files. |
| `paths.output_dir` | `output` | Directory for generated QR code images. |
| `paths.log_dir` | `logs` | Directory for the current run log. |
| `qr.error_correction` | `M` | Error correction level. Choose `L`, `M`, `Q`, or `H`. |
| `qr.scale` | `8` | Scale factor per QR code module. |
| `output.format` | `SVG` | Output format. Use uppercase `PNG`, `JPG`, or `SVG`. |
| `csv.delimiter` | `,` | Field separator. Use `"\t"` for tab-delimited files with a `.csv` extension. |

## Repository layout

```text
qrforge/
├── index.html               # Web app entry point
├── manifest.webmanifest     # Install metadata and system share target
├── sw.js                    # Offline cache and incoming shares
├── css/
│   └── style.css            # Web app styles
├── js/
│   ├── app.js               # Single and batch QR generation
│   ├── qr-extras.js         # Contact payloads, colors, and logos
│   ├── scanner.js           # Camera and image scanning and check UI
│   ├── qr-analyze.js        # QR image analysis
│   ├── barcode.js           # Barcode generation and test scans
│   ├── barcode-rules.js     # Barcode input rules and check digits
│   └── print.js             # PDF, EPS, and label sheet layouts
├── assets/                  # Branding, icons, and batch templates
├── libs/                    # Bundled browser dependencies
├── locales/                 # Shared message keys for ten interface languages
├── fonts/                   # Web fonts for captions
├── main.py                  # Python CLI entry point
├── requirements.txt         # Python dependencies
├── config/
│   └── settings.py          # CLI settings
├── input/                   # Default source directory for batch input
└── tests/                   # Python and browser feature checks
```

## Local preview, deployment, and tests

The web app is served as static files. To preview it, run this command from the repository root and open <http://127.0.0.1:8765/>.

```sh
python -m http.server 8765 --bind 127.0.0.1
```

Publish `index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/`, `libs/`, `locales/`, `fonts/`, and `assets/` to your static host. If you use a different domain, review the configured site URLs in `CNAME`, `robots.txt`, `sitemap.xml`, and `index.html`. When you change a precached file, update `VERSION` in `sw.js` and the matching `?v=` values on the CSS and JavaScript URLs in `index.html`. The new version activates after all tabs and windows using the old version are closed.

After installing the Python dependencies, run the test suite below. The browser checks use Playwright and Google Chrome against the same local server. [Browser test setup](tests/README.md)

```sh
python -m unittest discover -s tests -p "test_python_*.py" -v
```

## Support and license

Bruce Yang maintains QRForge. Use the issue tracker to report bugs or ask for help. Contributions are welcome via pull requests. [GitHub Issues](https://github.com/bruce-yang-422/qrforge/issues)

QRForge is available under the MIT license. The bundled libraries and fonts have their own license notices. [Project license](LICENSE) · [Browser dependencies](libs/README.md) · [Fonts](fonts/README.md)
