# dRisk

**English** · [Català](LLEGEIX-ME.md) · [Castellano](LEEME.md)

dRisk is a due-diligence toolkit: **anonymize → cross-check against a checklist → risk assessment**.

**Step 1, anonymization, is available now.** It removes names, ID numbers, phone numbers, bank accounts and other
sensitive data from PDF files. It runs **entirely in your browser**: your documents are never uploaded or sent anywhere.

Available in English, Català and Castellano.

👉 **Open dRisk: [dd-risk.vercel.app](https://dd-risk.vercel.app/)**

Prefer an app that works fully offline? Use [Anonimizator](https://github.com/saraidiazr/anonimizator), the desktop
version for Windows and Mac.

---

## Try it with the sample files

The [`sample/`](sample/) folder has a fictional Spanish house sale contract to test with. Every name, ID and
account number in it is invented. Download both files, then in dRisk:

1. Click **Open PDF…** and choose `tst_contract-to-anonimizate.pdf`.
2. Click **Load .csv** and choose `tst_words-to-anonimizate.csv`.
3. Under **How to cover**, choose **[PLACEHOLDER]**.
4. Click **Find matches**, then **Apply and verify**, then **Download anonymized PDF**.

The names are replaced by `[SELLER_1]`, `[BUYER_1]` and so on, and IDs, phones and emails by `[DNI_1]`, `[PHONE_1]`…

You can also drop a PDF or a `.csv` list anywhere on the page.

## How to use it

1. Choose your language at the top right: **English**, **Català** or **Castellano**.
2. Click **Open PDF…** and pick the document.
3. Type the words or names to remove (one per line), or load a `.csv` list. Tick the data types to detect
   automatically: national ID (DNI/NIE), company tax ID, IBAN, phone number, email and cadastral reference.
4. Choose how to cover them: a black box, `[REDACTED]`, or a **placeholder** such as `[BUYER_1]`.
5. Click **Find matches**. Review the list and untick anything that shouldn’t be removed. You can rename
   any placeholder in the list. The preview shows each page before and after.
6. Click **Apply and verify**, then **Download anonymized PDF**.

The download buttons only appear after dRisk has re-read the result and confirmed that none of the removed data
is still inside the file.

### Word list and placeholders (`.csv`)

Two columns separated by a semicolon: the text to remove and, optionally, its placeholder. Excel saves this
format with **File → Save As → CSV**. In the text box, use the same format, one per line.

```
source;placeholder
María del Carmen Fernández Ruiz;SELLER_1
Calle Mayor, 12;PROPERTY_ADDRESS
Company name
re:case no\.\s*\d+;CASE_NO
```

- The first row (`source;placeholder`) is optional.
- With no placeholder, one is assigned automatically: `[TERM_1]`, `[DNI_1]`, `[IBAN_1]`… The same text always gets the same number.
- `re:` at the start marks a regular expression.
- A placeholder can’t contain any of the removed text (for example `MRS_FERNANDEZ`): dRisk blocks it.

### Export for an LLM (`.json`)

**Export LLM-ready JSON** downloads the anonymized text page by page, with each placeholder exactly where the
removed text was. It’s ready to give to a language model for the next steps (checklist, risk assessment):

```json
{
  "document": "contract_anonymized.pdf",
  "pages": [{ "page": 1, "text": "De una parte, DOÑA [SELLER_1], mayor de edad, con DNI n.º [DNI_1]…" }],
  "placeholders": ["AGENCY", "BUYER_1", "DNI_1", "…"],
  "verified": true,
  "engine": "dRisk 0.1.0 / MuPDF 1.28.6"
}
```

It never contains the mapping, and it’s checked like the PDF: if any removed text would appear in it, the export is blocked.

## Privacy

- **Nothing is uploaded.** The PDF is opened, anonymized, checked and downloaded inside your browser. The site’s
  security policy forbids the page from sending data to any other server; you can check it yourself in your
  browser’s developer tools (Network tab).
- **Nothing is stored:** no account, no history, no cookies, no analytics. Closing the tab forgets everything.
- **Never changes your original PDF.** The only files it creates are the ones you download.
- **The text is deleted from the file**, not just hidden behind a black box. Hidden data is cleaned too:
  metadata, comments, form fields, links, bookmarks and attachments.
- **Download mapping** exports which text became which placeholder. It’s optional, and the file reveals all the
  removed data, so keep it as safe as the original.
- The code is open source (AGPL-3.0), so anyone can check what it does.

## Troubleshooting

| Problem | Solution |
|---|---|
| The page stays on “Loading the PDF engine…” or shows an engine error | Use an up-to-date Chrome, Edge, Firefox or Safari. Very old browsers can’t run the PDF engine (WebAssembly). |
| “Pages … contain no text” | Those pages are scanned images, so their text can’t be searched. Check them by hand before sharing. |
| A company computer blocks the site | Your IT team may filter new websites. Ask them to allow it, or use [Anonimizator](https://github.com/saraidiazr/anonimizator) instead. |
| Very large PDFs are slow | Everything runs on your computer; close other heavy tabs, or split the PDF. |

---

## For developers

| Path | Contents |
|---|---|
| [`src/engine.js`](src/engine.js) | Search, redaction, cleanup and verification (MuPDF.js) |
| [`src/worker.js`](src/worker.js) | Runs the engine in a Web Worker and keeps the open document’s state |
| [`src/app.js`](src/app.js) · [`src/i18n.js`](src/i18n.js) | Interface and texts in the three languages |
| [`src/text.js`](src/text.js) · [`src/csv.js`](src/csv.js) | Text matching, placeholders and the `;` CSV format |
| [`tests/`](tests/) | Engine tests, including parity with Anonimizator’s Python engine on the sample |
| [`vercel.json`](vercel.json) | Hosting settings and security headers |

Requires Node.js 20.19 or later.

```
npm install
npm run dev       # local development server
npm test          # engine tests
npm run build     # production build in dist/
npm run preview   # serve the build with the same security headers as production
```

The engine is a port of Anonimizator’s `redactor.py`. The tests check that both find the same texts, assign the
same placeholders and pass the same verification on the sample contract.

---

## License

dRisk is free software released under the **GNU Affero General Public License v3.0**. See [LICENSE](LICENSE).
It is built on [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) (AGPL-3.0).
