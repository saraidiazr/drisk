# dRisk

[English](README.md) · **Català** · [Castellano](LEEME.md)

dRisk és un conjunt d’eines per a la due diligence: **anonimitzar → contrastar amb una llista de control → avaluar el risc**.

Funciona en tres passos, un per pestanya:

1. **Anonimitzar:** elimina noms, DNI, telèfons, comptes bancaris i altres dades sensibles de contractes en PDF,
   **del tot al teu navegador**.
2. **Comprovar:** contrasta els contractes anonimitzats amb una llista de control (CSV o PDF) amb Claude i dona un
   semàfor a cada element.
3. **Valorar:** la visió de conjunt del risc de tots els contractes (🔴 risc alt, 🟡 cal revisar, 🟢 correcte), amb
   accés directe a la cita exacta que justifica cada alerta.

També hi ha una pestanya **Informes (demo)**: una mostra del que pot arribar a ser el pas 3 quan es desin les
comprovacions, amb dades simulades.

Disponible en anglès, català i castellà.

👉 **Obre dRisk: [dd-risk.vercel.app](https://dd-risk.vercel.app/)**

Prefereixes una aplicació que funcioni del tot sense connexió? Fes servir [Anonimizator](https://github.com/saraidiazr/anonimizator),
la versió d’escriptori per a Windows i Mac.

---

## Prova-la amb els fitxers de mostra

La carpeta [`sample/`](sample/) té tot el necessari per fer proves. Tots els noms, DNI i comptes són inventats.

| Fitxer | Què és |
|---|---|
| `1-contract-to-anonymize.pdf` + `2-words-to-remove.csv` | Un contracte de compravenda força complet (en castellà) i la seva llista de paraules |
| `3-risky-contract-to-anonymize.pdf` + `4-risky-words-to-remove.csv` | Un contracte amb problemes plantats (embargament, llogater, pagament en efectiu, sense certificat energètic…) i la seva llista de paraules |
| `5-checklist-to-assess.csv` + `.pdf` | Una llista de control de 22 elements per a una compravenda. **És la mateixa llista en dos formats: pots carregar qualsevol dels dos.** El CSV es carrega directament; el PDF mostra com dRisk llegeix un document de llista de control amb Claude |

Descarrega’ls i, a dRisk:

1. **Anonimitzar:** obre `1-contract-to-anonymize.pdf`, carrega `2-words-to-remove.csv`, tria **[MARCADOR]**, fes
   clic a **Cerca coincidències**, després a **Aplica i verifica** i a **Afegeix a l’espai de treball**. Repeteix-ho
   amb els fitxers 3 i 4.
2. **Comprovar:** escriu el codi d’accés, marca la casella de consentiment, carrega `5-checklist-to-assess.csv` (o el
   `.pdf`) i fes clic a **Comprova**.
3. **Valorar:** compara els dos contractes i fes clic a qualsevol 🔴 o 🟡 per veure la cita que el justifica.

També pots deixar anar PDF o llistes `.csv` a qualsevol lloc de la pàgina.

## 1 · Anonimitzar

1. Tria l’idioma a dalt a la dreta: **English**, **Català** o **Castellano**.
2. Fes clic a **Obre un PDF…** i tria el document.
3. Escriu les paraules o noms que vols eliminar (un per línia) o carrega una llista `.csv`. Marca els tipus de dada
   que s’han de detectar automàticament: DNI/NIE, NIF d’empresa, IBAN, telèfon, correu electrònic i referència cadastral.
4. Tria com tapar-ho: caixa negra, `[REDACTAT]` o un **marcador** com `[BUYER_1]`.
5. Fes clic a **Cerca coincidències**. Revisa la llista i desmarca el que no s’hagi d’eliminar. Pots canviar el nom
   de qualsevol marcador a la llista. La previsualització mostra cada pàgina abans i després.
6. Fes clic a **Aplica i verifica** i després a **Descarrega el PDF anonimitzat**.

Els botons de descàrrega només apareixen quan dRisk ha tornat a llegir el resultat i ha confirmat que dins del fitxer
no queda cap de les dades eliminades.

### Llista de paraules i marcadors (`.csv`)

Dues columnes separades per punt i coma: el text que s’ha d’eliminar i, si vols, el seu marcador. Excel desa aquest
format amb **Fitxer → Desa com a → CSV**. Al quadre de text, fes servir el mateix format, un per línia.

```
source;placeholder
María del Carmen Fernández Ruiz;SELLER_1
Carrer Major, 12;PROPERTY_ADDRESS
Nom de l’empresa
re:expedient núm\.\s*\d+;CASE_NO
```

- La primera fila (`source;placeholder`) és opcional.
- Sense marcador, se n’assigna un d’automàtic: `[TERM_1]`, `[DNI_1]`, `[IBAN_1]`… El mateix text porta sempre el mateix número.
- `re:` al principi indica una expressió regular.
- Un marcador no pot contenir cap text eliminat (per exemple `SRA_FERNANDEZ`): dRisk ho bloqueja.

### Exportació per a un LLM (`.json`)

**Exporta JSON per a LLM** descarrega el text anonimitzat pàgina per pàgina, amb cada marcador just on hi havia el
text eliminat. Està a punt per donar-lo a un model de llenguatge per als passos següents (llista de control, avaluació del risc):

```json
{
  "document": "contracte_anonimitzat.pdf",
  "pages": [{ "page": 1, "text": "De una parte, DOÑA [SELLER_1], mayor de edad, con DNI n.º [DNI_1]…" }],
  "placeholders": ["AGENCY", "BUYER_1", "DNI_1", "…"],
  "verified": true,
  "engine": "dRisk 0.1.0 / MuPDF 1.28.6"
}
```

No conté mai el mapa i es comprova igual que el PDF: si hi aparegués algun text eliminat, l’exportació es bloqueja.

## 2 · Comprovar amb una llista de control

1. Escriu el **codi d’accés** (demana’l a l’administrador de dRisk) i marca la casella de consentiment.
2. Carrega la llista de control:
   - **CSV**: cinc columnes separades per punt i coma. `severity` és `mandatory`, `important` o `optional`
     (també *obligatori/obligatorio*, *important/importante*, *opcional*).
     ```
     id;category;requirement;how_to_check;severity
     D01;Documentación;Certificado de eficiencia energética;Consta que se entrega y su calificación;mandatory
     ```
   - **PDF**: Claude llegeix el document i en proposa els elements i la gravetat. **Revisa’ls** abans de comprovar:
     la gravetat decideix entre vermell i groc.
3. Si cal, edita, afegeix o treu elements a la taula (**Descarrega com a CSV** en desa la versió revisada), tria els
   contractes i fes clic a **Comprova**.

   Els contractes es comproven **en paral·lel, de 4 en 4**, de manera que comprovar-ne diversos triga gairebé el
   mateix que comprovar-ne un: uns 25–30 segons per tanda (llegir una llista de control en PDF hi afegeix uns 15 segons).

Per a cada element, Claude indica un resultat i cita el contracte literalment. El color el decideix una regla fixa,
no el model:

| Resultat | obligatori | important | opcional |
|---|---|---|---|
| Es compleix | 🟢 | 🟢 | 🟢 |
| S’incompleix | 🔴 | 🔴 | 🟡 |
| Parcial o ambigu | 🟡 | 🟡 | 🟡 |
| No hi consta | 🔴 | 🟡 | 🟡 |

Després dRisk busca cada cita al text anonimitzat. Si una cita no hi és, l’element es marca com a no verificat i mai
no es mostra en 🟢.

## 3 · Valorar

- **Resum:** quants contractes són 🔴, 🟡 i 🟢, i les alertes vermelles més freqüents.
- **Contractes:** resultat, recomptes i data de cada contracte, amb descàrregues (PDF anonimitzat, JSON per a LLM).
- **Matriu:** contractes × elements de la llista, per veure patrons d’un cop d’ull. Fes clic a una cel·la per obrir-la.
- **Detall:** cada element amb el resultat i el motiu. **Mostra al text** porta a la cita ressaltada al text
  anonimitzat. **Descarrega l’informe** en desa el resultat en JSON.

El semàfor general d’un contracte és vermell si algun element és vermell, groc si algun és groc i verd en cas contrari.

### Espai de treball

Els contractes que afegeixes i els seus resultats només es guarden en aquesta pestanya del navegador. **Desa l’espai
de treball** els descarrega en un sol fitxer `.json` (contractes anonimitzats i resultats, mai el mapa) i **Obre
l’espai de treball** els recupera més endavant o en un altre ordinador.

## Informes (demo)

Una mostra del que pot arribar a ser **Valorar** quan es desin les comprovacions: el mateix tipus de xifres al llarg
del temps, per a tot un equip. **Totes les xifres d’aquesta pestanya són simulades.** No mostra cap contracte real
ni cap resultat teu.

- **Períodes fins avui:** avui, aquesta setmana, aquest mes i aquest any (DTD, WTD, MTD, YTD): comprovacions,
  percentatge que surt en vermell, i cost i temps mitjà de Claude per comprovació, cadascun comparat amb el mateix
  moment del període anterior.
- **Gràfics:** comprovacions per setmana per semàfor, % en vermell per mes (aquest any davant de l’anterior),
  elements en vermell per categoria de la llista, i cost i temps per comprovació per mes.
- **Taules:** resultats per tipus de contracte (compravenda, lloguer, préstec, serveis) i els elements de la llista
  que surten més sovint en vermell.

Les dades són uns dos anys de comprovacions fictícies, generades al teu navegador cada vegada que obres la pestanya,
fins a l’hora actual. No contenen text de cap contracte: només el que guardaria una comprovació desada (data, tipus de
contracte, llista de control, el semàfor de cada element, cost i temps). Els semàfors segueixen la mateixa regla que
**Comprovar**, i el cost i el temps estan escalats a partir de la prova real amb els contractes de mostra. No s’envia
res enlloc.

## Privacitat

- **L’anonimització es fa al teu navegador.** El PDF s’obre, s’anonimitza, es comprova i es descarrega al teu
  ordinador. La política de seguretat del lloc només permet que la pàgina es comuniqui amb dRisk; ho pots comprovar
  a les eines per a desenvolupadors del navegador (pestanya Xarxa).
- **Només s’analitza text anonimitzat.** A **Comprovar**, amb el teu consentiment, dRisk envia el text anonimitzat
  dels contractes seleccionats i la llista de control a Claude (Anthropic) a través del servidor de dRisk. Mai el PDF
  original ni el mapa. El servidor no ho desa ni ho registra.
- **No es desa res:** ni compte, ni historial, ni galetes, ni analítiques. En tancar la pestanya s’oblida tot, tret
  que desis el fitxer de l’espai de treball.
- **No modifica mai el PDF original.** Només crea els fitxers que tu descarreguis.
- **El text s’esborra del fitxer**, no només es tapa amb una caixa negra. També es netegen les dades ocultes:
  metadades, comentaris, camps de formulari, enllaços, marcadors i adjunts.
- **Descarrega el mapa** exporta quin text s’ha convertit en quin marcador. És opcional i el fitxer revela totes les
  dades eliminades: guarda’l amb la mateixa cura que l’original.
- El codi és obert (AGPL-3.0): qualsevol persona pot comprovar què fa.

## Problemes freqüents

| Problema | Solució |
|---|---|
| La pàgina es queda a «Carregant el motor PDF…» o mostra un error del motor | Fes servir una versió actualitzada de Chrome, Edge, Firefox o Safari. Els navegadors molt antics no poden executar el motor PDF (WebAssembly). |
| «Les pàgines … no contenen text» | Són pàgines escanejades (imatges) i no s’hi pot cercar text. Revisa-les a mà abans de compartir el document. |
| Un ordinador de l’empresa bloqueja el lloc | Pot ser que l’equip informàtic filtri webs noves. Demana’ls que l’autoritzin o fes servir [Anonimizator](https://github.com/saraidiazr/anonimizator). |
| Els PDF molt grans van lents | Tot funciona al teu ordinador: tanca altres pestanyes pesades o divideix el PDF. |
| «Codi d’accés incorrecte» o «El servidor encara no està configurat» | Demana el codi a l’administrador de dRisk o que acabi de configurar el servidor (vegeu «Configuració de Claude» més avall). |
| Un element diu «La cita no s’ha trobat al text» | La cita de Claude no coincideix literalment amb el contracte. Revisa aquest element a mà. |

---

## Per a desenvolupadors

| Ruta | Contingut |
|---|---|
| [`src/engine.js`](src/engine.js) | Cerca, eliminació, neteja i verificació (MuPDF.js) |
| [`src/worker.js`](src/worker.js) | Executa el motor en un Web Worker i guarda l’estat del document obert |
| [`src/app.js`](src/app.js) · [`src/i18n.js`](src/i18n.js) | Interfície i textos en els tres idiomes |
| [`src/text.js`](src/text.js) · [`src/csv.js`](src/csv.js) | Cerca de text, marcadors i el format CSV amb `;` |
| [`src/checklist.js`](src/checklist.js) | Lectura de la llista de control, la regla del semàfor i la verificació de cites |
| [`src/tab-check.js`](src/tab-check.js) · [`src/tab-dash.js`](src/tab-dash.js) · [`src/workspace.js`](src/workspace.js) | Pestanyes Comprovar i Valorar, i l’espai de treball |
| [`src/mockdata.js`](src/mockdata.js) · [`src/report-metrics.js`](src/report-metrics.js) · [`src/report-charts.js`](src/report-charts.js) · [`src/tab-report.js`](src/tab-report.js) | Pestanya Informes (demo): comprovacions simulades, mètriques per període (DTD, WTD, MTD, YTD) i gràfics (d3, que només es carrega en obrir la pestanya) |
| [`tools/mock-data/`](tools/mock-data/) | `node tools/mock-data/generate.mjs` desa les comprovacions simulades en fitxers (CSV, i JSON Lines amb la forma de les futures comprovacions desades) |
| [`api/`](api/) | Funcions del servidor que criden Claude: `check.js` i `extract-checklist.js` |
| [`tests/`](tests/) | Proves del motor (paritat amb el motor Python d’Anonimizator), proves de la llista i de l’API amb un Claude simulat, i el full de respostes de les mostres |
| [`vercel.json`](vercel.json) | Configuració de l’allotjament i capçaleres de seguretat |

Cal Node.js 20.19 o posterior.

```
npm install
npm run dev       # servidor local de desenvolupament
npm test          # proves (sense cridar Claude)
npm run build     # versió de producció a dist/
npm run preview   # serveix la versió de producció amb les mateixes capçaleres de seguretat
```

### Configuració de Claude

El pas **Comprovar** necessita dues variables d’entorn: a Vercel (**Settings → Environment Variables**) i, per
provar-ho en local, en un fitxer `.env.local`, que mai no es puja al repositori.

| Variable | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | Una clau de l’API d’Anthropic, idealment d’un espai de treball propi amb un límit de despesa mensual |
| `DRISK_ACCESS_CODE` | El codi que els usuaris pilot escriuen a la pestanya **Comprovar** |

`npm run dev` i `npm run preview` serveixen les funcions en local. Per provar tot el flux sense cridar Claude,
inicia’ls amb `DRISK_FAKE_CLAUDE=1`: respon un Claude simulat (només en local, mai a Vercel).

El motor és una adaptació de `redactor.py` d’Anonimizator. Les proves comproven que tots dos troben els mateixos textos,
assignen els mateixos marcadors i passen la mateixa verificació amb el contracte de mostra.

---

## Llicència

dRisk és programari lliure publicat sota la **GNU Affero General Public License v3.0**. Consulta [LICENSE](LICENSE).
Fa servir [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) (AGPL-3.0).
