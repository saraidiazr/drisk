# dRisk

**English** · [Català](LLEGEIX-ME.md) · [Castellano](LEEME.md)

dRisk is a due-diligence toolkit: **anonymize → cross-check against a checklist → risk assessment**.

It works in three steps, one per tab:

1. **Anonymize:** removes names, ID numbers, phone numbers, bank accounts and other sensitive data from PDF
   contracts, **entirely in your browser**.
2. **Check:** cross-checks the anonymized contracts against a checklist (CSV or PDF) with Claude, and gives every
   item a traffic light.
3. **Assess:** the risk overview of all your contracts (🔴 high risk, 🟡 needs review, 🟢 clear), with a jump
   to the exact quote behind each flag.

There’s also a **Reporting (demo)** tab: a preview of what step 3 can become once checks are stored, filled
with simulated data.

Available in English, Català and Castellano.

👉 **Open dRisk: [dd-risk.vercel.app](https://dd-risk.vercel.app/)**

Prefer an app that works fully offline? Use [Anonimizator](https://github.com/saraidiazr/anonimizator), the desktop
version for Windows and Mac.

---

## Try it with the sample files

The [`sample/`](sample/) folder has everything to test with. Every name, ID and account number in it is invented.

| File | What it is |
|---|---|
| `1-contract-to-anonymize.pdf` + `2-words-to-remove.csv` | A fairly complete house sale contract (in Spanish) and its word list |
| `3-risky-contract-to-anonymize.pdf` + `4-risky-words-to-remove.csv` | A contract with planted problems (tax lien, tenant, cash payment, no energy certificate…) and its word list |
| `5-checklist-to-assess.csv` + `.pdf` | A 22-item checklist for a Spanish house sale. **The same checklist in two formats: load either one.** The CSV loads directly; the PDF shows how dRisk reads a checklist document with Claude |

Download them, then in dRisk:

1. **Anonymize:** open `1-contract-to-anonymize.pdf`, load `2-words-to-remove.csv`, choose **[PLACEHOLDER]**,
   click **Find matches**, then **Apply and verify**, then **Add to workspace**. Repeat with files 3 and 4.
2. **Check:** enter the access code, tick the consent box, load `5-checklist-to-assess.csv` (or the `.pdf`) and
   click **Run check**.
3. **Assess:** compare both contracts, and click any 🔴 or 🟡 to see the quote behind it.

You can also drop PDFs or `.csv` lists anywhere on the page.

## 1 · Anonymize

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

## 2 · Check against a checklist

1. Enter the **access code** (ask your dRisk administrator) and tick the consent box.
2. Load the checklist:
   - **CSV**: five columns separated by semicolons. `severity` is `mandatory`, `important` or `optional`
     (also *obligatorio/obligatori*, *importante/important*, *opcional*).
     ```
     id;category;requirement;how_to_check;severity
     D01;Documentación;Certificado de eficiencia energética;Consta que se entrega y su calificación;mandatory
     ```
   - **PDF**: Claude reads the document and proposes the items and their severity. **Review them** before running:
     the severity decides between red and yellow.
3. Edit, add or remove items in the table if needed (**Download as CSV** keeps the reviewed version), choose the
   contracts and click **Run check**.

   Contracts are checked **in parallel, 4 at a time**, so checking several takes about as long as checking one:
   roughly 25–30 seconds per batch (reading a checklist PDF takes about 15 seconds more).

For each item, Claude reports a finding and quotes the contract word for word. A fixed rule, not the model, decides
the colour:

| Finding | mandatory | important | optional |
|---|---|---|---|
| Satisfied | 🟢 | 🟢 | 🟢 |
| Violated | 🔴 | 🔴 | 🟡 |
| Partial or ambiguous | 🟡 | 🟡 | 🟡 |
| Not found | 🔴 | 🟡 | 🟡 |

dRisk then looks for every quote in the anonymized text. If a quote isn’t there, the item is marked as unverified
and is never shown as 🟢.

## 3 · Assess

- **Summary:** how many contracts are 🔴, 🟡 and 🟢, and the most frequent red flags.
- **Contracts:** result, counts and date of each contract, with downloads (anonymized PDF, LLM JSON).
- **Matrix:** contracts × checklist items, to spot patterns at a glance. Click a cell to open it.
- **Detail:** every item with its finding and reason. **Show in text** jumps to the highlighted quote in the
  anonymized text. **Download report** saves the result as JSON.

A contract’s overall light is red if any item is red, yellow if any is yellow, and green otherwise.

### Workspace

The contracts you add and their results stay in this browser tab only. **Save workspace** downloads them as one
`.json` file (anonymized contracts and results, never the mapping), and **Open workspace** brings them back later
or on another computer.

## Reporting (demo)

A preview of what **Assess** can grow into once checks are stored: the same kind of numbers over time, for a whole
team. **Every number in this tab is simulated.** It shows no real contracts and none of your own results.

- **Periods to date:** today, this week, this month and this year (DTD, WTD, MTD, YTD): checks, share that came out
  red, and average Claude cost and time per check, each compared with the same point of the previous period.
- **Charts:** checks per week by traffic light, red share by month (this year against last), red items by checklist
  category, and cost and time per check by month.
- **Tables:** results by contract type (sale, lease, loan, services) and the checklist items that are red most often.

The data is about two years of fictional checks, generated in your browser each time you open the tab, up to the
current time. It holds no contract text: only what a stored check would keep (date, contract type, checklist, the
light of each item, cost and time). Lights follow the same rule as **Check**, and cost and time are scaled from the
real run on the sample contracts. Nothing is sent anywhere.

## Privacy

- **Anonymizing happens in your browser.** The PDF is opened, anonymized, checked and downloaded on your computer.
  The site’s security policy only lets the page talk to dRisk itself; you can check it in your browser’s developer
  tools (Network tab).
- **Only anonymized text is analysed.** In **Check**, after your consent, dRisk sends the anonymized text of the
  selected contracts and the checklist to Claude (Anthropic) through dRisk’s server. Never the original PDF and
  never the mapping. The server doesn’t store or log it.
- **Nothing is stored:** no account, no history, no cookies, no analytics. Closing the tab forgets everything,
  unless you save the workspace file.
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
| “Wrong access code” or “The server isn’t configured yet” | Ask your dRisk administrator for the code, or to finish the server setup (see “Claude setup” below). |
| An item says “The quote wasn’t found in the text” | Claude’s quote didn’t match the contract word for word. Check that item by hand. |

---

## For developers

| Path | Contents |
|---|---|
| [`src/engine.js`](src/engine.js) | Search, redaction, cleanup and verification (MuPDF.js) |
| [`src/worker.js`](src/worker.js) | Runs the engine in a Web Worker and keeps the open document’s state |
| [`src/app.js`](src/app.js) · [`src/i18n.js`](src/i18n.js) | Interface and texts in the three languages |
| [`src/text.js`](src/text.js) · [`src/csv.js`](src/csv.js) | Text matching, placeholders and the `;` CSV format |
| [`src/checklist.js`](src/checklist.js) | Checklist reading, the traffic-light rule and quote verification |
| [`src/tab-check.js`](src/tab-check.js) · [`src/tab-dash.js`](src/tab-dash.js) · [`src/workspace.js`](src/workspace.js) | Check and Assess tabs, and the workspace |
| [`src/mockdata.js`](src/mockdata.js) · [`src/report-metrics.js`](src/report-metrics.js) · [`src/report-charts.js`](src/report-charts.js) · [`src/tab-report.js`](src/tab-report.js) | Reporting (demo) tab: simulated checks, period metrics (DTD, WTD, MTD, YTD) and charts (d3, loaded only when the tab opens) |
| [`tools/mock-data/`](tools/mock-data/) | `node tools/mock-data/generate.mjs` writes the simulated checks to files (CSV, and JSON Lines shaped like future stored checks) |
| [`api/`](api/) | Serverless functions that call Claude: `check.js` and `extract-checklist.js` |
| [`tests/`](tests/) | Engine tests (parity with Anonimizator’s Python engine), checklist and API tests with a simulated Claude, and the answer sheet for the samples |
| [`vercel.json`](vercel.json) | Hosting settings and security headers |

Requires Node.js 20.19 or later.

```
npm install
npm run dev       # local development server
npm test          # tests (no Claude calls)
npm run build     # production build in dist/
npm run preview   # serve the build with the same security headers as production
```

### Claude setup

The **Check** step needs two environment variables: in Vercel (**Settings → Environment Variables**) and, for local
runs, in a `.env.local` file, which is never committed.

| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | An Anthropic API key, ideally from its own workspace with a monthly spend limit |
| `DRISK_ACCESS_CODE` | The code that pilot users type in the **Check** tab |

`npm run dev` and `npm run preview` serve the functions locally. To try the whole flow without calling Claude, start
them with `DRISK_FAKE_CLAUDE=1`: a simulated Claude answers instead (local only, never on Vercel).

The engine is a port of Anonimizator’s `redactor.py`. The tests check that both find the same texts, assign the
same placeholders and pass the same verification on the sample contract.

---

## License

dRisk is free software released under the **GNU Affero General Public License v3.0**. See [LICENSE](LICENSE).
It is built on [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) (AGPL-3.0).
