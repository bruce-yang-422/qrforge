<p align="center">
  <img src="assets/brand/qrforge-mark-on-white.png" alt="QRForge 標誌" width="128" />
</p>

<h1 align="center">QRForge</h1>

<p align="center">
  <a href="https://qrforge.stack-base.com/"><img src="https://img.shields.io/badge/%E7%B6%B2%E9%A0%81%E7%89%88-QRForge-005CAF" alt="網頁版" /></a>
  <a href="#網頁版"><img src="https://img.shields.io/badge/PWA-%E9%9B%A2%E7%B7%9A%E4%BD%BF%E7%94%A8-5A0FC8" alt="PWA" /></a>
  <a href="requirements.txt"><img src="https://img.shields.io/badge/Python-3.10%2B-3776AB" alt="Python 3.10+" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/%E6%8E%88%E6%AC%8A-MIT-3B7D49" alt="MIT 授權" /></a>
</p>

<p align="center">
  <strong>繁體中文</strong> · <a href="README-en.md">English</a>
</p>

QRForge 可產生、掃描與檢測 QR Code，也能製作可列印的條碼與標籤。網頁版在瀏覽器內處理資料，檔案不會上傳。若要把整個資料夾裡的 CSV、Excel 或 TXT 檔案轉成 QR Code，可用 Python 命令列工具批次處理。

## 網頁版

開啟網頁版後，選擇所需功能。右上角的語言選單支援繁體中文、英文、日文、韓文、簡體中文、德文、法文、西班牙文、巴西葡萄牙文與葡萄牙葡萄牙文。語言偏好會儲存在此瀏覽器。 [開啟 QRForge](https://qrforge.stack-base.com/)

| 分頁 | 操作與輸出 |
| --- | --- |
| **QR Code → 單張** | 為網址、純文字、Wi-Fi、電子名片（vCard 3.0）、Email、電話或簡訊產生 QR Code。輸入時即時預覽，可加上說明文字，並下載 PNG、JPG、SVG、PDF 或標籤紙 PDF。 |
| **QR Code → 批次** | 每行貼上一筆內容，或匯入 CSV、Excel（`.xlsx`）、TXT 檔案。每批最多產生 500 張，可單張下載、打包成 ZIP，或依序排入標籤紙 PDF。 |
| **掃描與檢測 → 掃描** | 使用相機、圖片（含 SVG）或貼上的截圖讀取 QR Code 與條碼。一張圖片可辨識多個 QR Code，內容相同的結果會合併。 |
| **掃描與檢測 → 檢測** | 從圖片估算 QR Code 的可讀性，顯示評等、對比、四周留白與受損模組圖。評等為影像估算，僅供參考。 |
| **條碼** | 製作 EAN-13、EAN-8、UPC-A、UPC-E、ISBN-13、Code 128、ITF-14、GS1-128、SSCC-18 與 Data Matrix。支援的類型會自動補上或驗證校驗碼，並用另一套解碼器試掃。可輸出 300、600 或 1200 dpi 的 PNG，以及 SVG、EPS、PDF 或標籤紙 PDF。 |

- **外觀與尺寸**可調整 QR Code 的前景色、背景色、容錯等級與模組大小。加入 PNG、JPG 或 WebP 標誌時，檔案上限為 5 MB，容錯等級會切換至 `H`。
- **標籤紙**提供鶴屋、龍德與 Avery 的 A4 或美規 Letter 版型，實際選項依品牌與型號而定。單張 QR Code 與條碼會將同一個圖樣排滿標籤紙，批次 QR Code 則依序排列。依程式內的版型尺寸，列印時請選 100% 比例。
- **離線與安裝**需要支援 Service Worker 的瀏覽器，並透過 HTTPS 或本機伺服器首次連線開啟，待快取就緒後即可離線使用。瀏覽器提供安裝提示時，頁面會顯示「安裝」按鈕。明體與標楷體的網頁字型則在需要時才載入。 [字型說明](fonts/README.md)
- **分享**功能取決於瀏覽器與作業系統。安裝後，若系統分享選單支援 QRForge，網址與文字會帶入單張 QR Code 表單，圖片則交給掃描工具。一次最多接收 10 張圖片，每張上限 20 MB。

```mermaid
flowchart TD
    Form["單張表單或批次匯入"] --> QR["編碼並預覽 QR Code"]
    QR --> QRExport["下載單張、批次 ZIP 或標籤紙 PDF"]
    Camera["相機或圖片"] --> Scan["掃描 QR Code 與條碼"]
    Image["圖片"] --> Check["檢測 QR Code 並顯示評等"]
    Barcode["條碼類型與內容"] --> Validate["驗證內容、產生條碼並試掃"]
    Validate --> BarcodeExport["下載條碼或標籤紙 PDF"]
    Share["系統分享選單"] --> Local["Service Worker 暫存於 IndexedDB"]
    Local -->|取出文字或網址後刪除| Form
    Local -->|取出圖片後刪除| Scan
```

## 命令列工具

需要 Python 3.10 以上版本。下載專案後，在根目錄安裝相依套件。

```sh
git clone https://github.com/bruce-yang-422/qrforge.git
cd qrforge
python -m pip install -r requirements.txt
```

將來源檔案放入 `input/`，再從專案根目錄執行。

```sh
python main.py
```

程式會遞迴掃描來源資料夾，並將圖片寫入 `output/`。處理進度與錯誤會顯示在終端機，也會寫入 `logs/run_YYYYMMDD_HHMMSS.log`。所有圖片都輸出到同一個資料夾，檔名相同時會覆寫。

> [!WARNING]
> 每次執行都會刪除並重建設定的記錄資料夾（預設為 `logs/`），請把其他要保留的檔案放在別處。

```mermaid
flowchart TD
    Start["執行 main.py"] --> Setup["讀取設定、建立輸出資料夾並重建記錄資料夾"]
    Setup --> Walk["遞迴掃描輸入資料夾"]
    Walk -->|CSV 或 XLSX| Rows["讀取欄位、逐列轉換"]
    Walk -->|TXT| Text["辨識網址清單或純文字"]
    Rows --> Generate["以 Segno 產生 QR Code"]
    Text --> Generate
    Generate --> Output["儲存 SVG、PNG 或 JPG"]
    Rows -.-> Log["記錄處理進度與錯誤"]
    Text -.-> Log
```

## 批次輸入格式

下載範本並保留第一列的欄位名稱。 [CSV](assets/sample.csv) · [Excel](assets/sample.xlsx) · [TXT](assets/sample.txt)

### CSV 與 Excel

網頁版要求 `類型` 欄位，CSV 使用逗號分隔，且引號內的欄位值須在同一行。命令列工具接受 `類型` 或 `type`，也接受其他欄位對應的英文鍵名。兩種工具均支援 UTF-8 CSV（含 BOM）。網頁版讀取 Excel 的第一個工作表，命令列工具讀取作用中的工作表。電話號碼與國碼可在 Excel 設成文字格式，以保留開頭的 `0` 與 `+`。

| `類型` 值 | 對應欄位 |
| --- | --- |
| `url`、`text`、`line` | 以 `資料` 作為 QR Code 內容。 |
| `wifi` | 填寫 `WiFi名稱`、`WiFi密碼` 與 `加密方式`（`WPA`、`WEP` 或 `nopass`）。開放網路選用 `nopass`，密碼留空。 |
| `phone`、`sms` | 填寫 `電話號碼`（也可用舊格式的 `資料`）及選填的 `國碼`。簡訊可加上 `內文`。 |
| `email` | 收件人填在 `資料`，可另填 `主旨` 與 `內文`。命令列工具在 `資料` 留空時也會讀取 `Email`。 |
| `vcard` | 可用 `姓`、`名` 或舊格式的 `姓名`，也可填 `暱稱` 或直接指定 `顯示名稱`。其他欄位包括 `公司`、`職稱`、`國碼`、`電話號碼`、`Email` 與 `網站`。 |

有效資料列各產生一張 QR Code。輸出檔名依序採用 `Qr-code檔案名稱`、組合後的聯絡人顯示名稱、Wi-Fi 名稱，最後才使用 `類型_五位數序號`，例如 `url_00001`。

Wi-Fi 的 `加密方式` 留空時，網頁版會套用 `WPA`。命令列工具會保留空白欄位的值，只有省略整個欄位時才套用 `WPA`。

### TXT

程式以逗號與換行分割內容。若所有項目均通過網址判斷（以 `http://` 或 `https://` 開頭，並符合程式的字元檢查），就逐筆產生 QR Code。其餘內容會將整份文字編碼成一張。單張使用來源檔名，多張會加上 `_00001` 等序號，副檔名依輸出格式決定。網址若含逗號，可改用 CSV，或在網頁版「批次」中每行貼上一個網址。

## 命令列設定

從專案根目錄執行時，程式會載入以下設定。 [`config/settings.py`](config/settings.py)

| 設定 | 預設值 | 用途 |
| --- | --- | --- |
| `paths.input_dir` | `input` | 遞迴掃描來源檔案。 |
| `paths.output_dir` | `output` | 儲存 QR Code 圖片。 |
| `paths.log_dir` | `logs` | 儲存本次執行記錄。 |
| `qr.error_correction` | `M` | 容錯等級，可選 `L`、`M`、`Q`、`H`。 |
| `qr.scale` | `8` | 每個 QR Code 模組的縮放倍率。 |
| `output.format` | `SVG` | 請使用大寫的 `PNG`、`JPG` 或 `SVG`。 |
| `csv.delimiter` | `,` | CSV 欄位分隔符號。若 `.csv` 檔案以 Tab 分隔，請設定為 `"\t"`。 |

## 專案結構

```text
qrforge/
├── index.html               # 網頁版進入點
├── manifest.webmanifest     # 安裝資訊與系統分享目標
├── sw.js                    # 離線快取與接收分享
├── css/
│   └── style.css            # 網頁版樣式
├── js/
│   ├── app.js               # 單張與批次 QR Code
│   ├── qr-extras.js         # 聯絡資料、顏色與標誌
│   ├── scanner.js           # 相機、圖片掃描與檢測介面
│   ├── qr-analyze.js        # QR Code 影像分析
│   ├── barcode.js           # 條碼產生與試掃
│   ├── barcode-rules.js     # 條碼輸入規則與校驗碼
│   └── print.js             # PDF、EPS 與標籤版型
├── assets/                  # 品牌素材、圖示與批次匯入範本
├── libs/                    # 隨附的瀏覽器函式庫
├── locales/                 # 十種網頁介面語系與共用文案鍵
├── fonts/                   # 說明文字使用的網頁字型
├── main.py                  # Python 命令列工具
├── requirements.txt         # Python 相依套件
├── config/
│   └── settings.py          # 命令列設定
├── input/                   # 預設的批次輸入資料夾
└── tests/                   # Python 與瀏覽器功能測試
```

## 本機預覽、部署與測試

網頁版可直接由靜態伺服器提供。從專案根目錄執行下列指令後，開啟 <http://127.0.0.1:8765/>。

```sh
python -m http.server 8765 --bind 127.0.0.1
```

部署時一併發布 `index.html`、`manifest.webmanifest`、`sw.js`、`css/`、`js/`、`libs/`、`locales/`、`fonts/`、`assets/`。若改用其他網域，也請檢查 `CNAME`、`robots.txt`、`sitemap.xml` 與 `index.html` 裡的正式站網址。更新預先快取的檔案時，請同步調整 `sw.js` 的 `VERSION` 與 `index.html` 中 CSS、JavaScript 路徑的 `?v=`。新版本會在舊版的頁面與視窗都關閉後啟用。

安裝 Python 相依套件後，可執行下列測試。瀏覽器測試使用 Playwright 與 Google Chrome，並連到上方的本機伺服器。 [瀏覽器測試設定](tests/README.md)

```sh
python -m unittest discover -s tests -p "test_python_*.py" -v
```

## 問題回報與授權

QRForge 由 Bruce Yang 維護。歡迎透過 GitHub 詢問使用問題、回報錯誤或提交 Pull Request。 [GitHub Issues](https://github.com/bruce-yang-422/qrforge/issues)

本專案採用 MIT 授權條款，隨附的函式庫與字型各有授權說明。 [專案授權](LICENSE) · [瀏覽器函式庫](libs/README.md) · [字型](fonts/README.md)
