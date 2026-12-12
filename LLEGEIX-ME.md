# dRisk

[English](README.md) · **Català** · [Castellano](LEEME.md)

dRisk és un conjunt d’eines per a la due diligence: **anonimitzar → contrastar amb una llista de control → avaluar el risc**.

**El pas 1, l’anonimització, ja està disponible.** Elimina noms, DNI, telèfons, comptes bancaris i altres dades sensibles
de fitxers PDF. Funciona **del tot al teu navegador**: els documents no es pugen ni s’envien enlloc.

Disponible en anglès, català i castellà.

👉 **Obre dRisk:** _l’enllaç s’afegirà després del primer desplegament_

Prefereixes una aplicació que funcioni del tot sense connexió? Fes servir [Anonimizator](https://github.com/saraidiazr/anonimizator),
la versió d’escriptori per a Windows i Mac.

---

## Prova-la amb els fitxers de mostra

La carpeta [`sample/`](sample/) té un contracte de compravenda d’habitatge fictici (en castellà) per fer proves.
Tots els noms, DNI i comptes són inventats. Descarrega els dos fitxers i, a dRisk:

1. Fes clic a **Obre un PDF…** i tria `tst_contract-to-anonimizate.pdf`.
2. Fes clic a **Carrega un .csv** i tria `tst_words-to-anonimizate.csv`.
3. A **Com tapar-ho**, tria **[MARCADOR]**.
4. Fes clic a **Cerca coincidències**, després a **Aplica i verifica** i finalment a **Descarrega el PDF anonimitzat**.

Els noms se substitueixen per `[SELLER_1]`, `[BUYER_1]`, etc., i els DNI, telèfons i correus per `[DNI_1]`, `[PHONE_1]`…

També pots deixar anar un PDF o una llista `.csv` a qualsevol lloc de la pàgina.

## Com s’utilitza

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

## Privacitat

- **No es puja res.** El PDF s’obre, s’anonimitza, es comprova i es descarrega dins del teu navegador. La política de
  seguretat del lloc prohibeix que la pàgina enviï dades a cap altre servidor; ho pots comprovar tu mateix a les eines
  per a desenvolupadors del navegador (pestanya Xarxa).
- **No es desa res:** ni compte, ni historial, ni galetes, ni analítiques. En tancar la pestanya s’oblida tot.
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

---

## Per a desenvolupadors

| Ruta | Contingut |
|---|---|
| [`src/engine.js`](src/engine.js) | Cerca, eliminació, neteja i verificació (MuPDF.js) |
| [`src/worker.js`](src/worker.js) | Executa el motor en un Web Worker i guarda l’estat del document obert |
| [`src/app.js`](src/app.js) · [`src/i18n.js`](src/i18n.js) | Interfície i textos en els tres idiomes |
| [`src/text.js`](src/text.js) · [`src/csv.js`](src/csv.js) | Cerca de text, marcadors i el format CSV amb `;` |
| [`tests/`](tests/) | Proves del motor, inclosa la paritat amb el motor Python d’Anonimizator amb la mostra |
| [`vercel.json`](vercel.json) | Configuració de l’allotjament i capçaleres de seguretat |

Cal Node.js 20.19 o posterior.

```
npm install
npm run dev       # servidor local de desenvolupament
npm test          # proves del motor
npm run build     # versió de producció a dist/
npm run preview   # serveix la versió de producció amb les mateixes capçaleres de seguretat
```

El motor és una adaptació de `redactor.py` d’Anonimizator. Les proves comproven que tots dos troben els mateixos textos,
assignen els mateixos marcadors i passen la mateixa verificació amb el contracte de mostra.

---

## Llicència

dRisk és programari lliure publicat sota la **GNU Affero General Public License v3.0**. Consulta [LICENSE](LICENSE).
Fa servir [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) (AGPL-3.0).
