# dRisk

[English](README.md) · [Català](LLEGEIX-ME.md) · **Castellano**

dRisk es un conjunto de herramientas para la due diligence: **anonimizar → contrastar con una lista de control → evaluar el riesgo**.

**El paso 1, la anonimización, ya está disponible.** Elimina nombres, DNI, teléfonos, cuentas bancarias y otros datos
sensibles de archivos PDF. Funciona **por completo en tu navegador**: los documentos no se suben ni se envían a ningún sitio.

Disponible en inglés, catalán y castellano.

👉 **Abrir dRisk: [dd-risk.vercel.app](https://dd-risk.vercel.app/)**

¿Prefieres una aplicación que funcione por completo sin conexión? Usa [Anonimizator](https://github.com/saraidiazr/anonimizator),
la versión de escritorio para Windows y Mac.

---

## Pruébala con los archivos de muestra

La carpeta [`sample/`](sample/) tiene un contrato de compraventa de vivienda ficticio para hacer pruebas.
Todos los nombres, DNI y cuentas son inventados. Descarga los dos archivos y, en dRisk:

1. Pulsa **Abrir PDF…** y elige `tst_contract-to-anonimizate.pdf`.
2. Pulsa **Cargar .csv** y elige `tst_words-to-anonimizate.csv`.
3. En **Cómo tapar**, elige **[MARCADOR]**.
4. Pulsa **Buscar coincidencias**, después **Aplicar y verificar** y por último **Descargar PDF anonimizado**.

Los nombres se sustituyen por `[SELLER_1]`, `[BUYER_1]`, etc., y los DNI, teléfonos y correos por `[DNI_1]`, `[PHONE_1]`…

También puedes soltar un PDF o una lista `.csv` en cualquier parte de la página.

## Cómo se usa

1. Elige el idioma arriba a la derecha: **English**, **Català** o **Castellano**.
2. Pulsa **Abrir PDF…** y elige el documento.
3. Escribe las palabras o nombres que quieres eliminar (uno por línea) o carga una lista `.csv`. Marca los tipos de dato
   que se deben detectar automáticamente: DNI/NIE, NIF de empresa, IBAN, teléfono, correo electrónico y referencia catastral.
4. Elige cómo taparlos: caja negra, `[REDACTADO]` o un **marcador** como `[BUYER_1]`.
5. Pulsa **Buscar coincidencias**. Revisa la lista y desmarca lo que no se deba eliminar. Puedes cambiar el nombre
   de cualquier marcador en la lista. La vista previa muestra cada página antes y después.
6. Pulsa **Aplicar y verificar** y después **Descargar PDF anonimizado**.

Los botones de descarga solo aparecen cuando dRisk ha vuelto a leer el resultado y ha confirmado que dentro del
archivo no queda ninguno de los datos eliminados.

### Lista de palabras y marcadores (`.csv`)

Dos columnas separadas por punto y coma: el texto que se debe eliminar y, si quieres, su marcador. Excel guarda este
formato con **Archivo → Guardar como → CSV**. En el cuadro de texto, usa el mismo formato, uno por línea.

```
source;placeholder
María del Carmen Fernández Ruiz;SELLER_1
Calle Mayor, 12;PROPERTY_ADDRESS
Nombre de la empresa
re:expediente n\.º\s*\d+;CASE_NO
```

- La primera fila (`source;placeholder`) es opcional.
- Sin marcador, se asigna uno automático: `[TERM_1]`, `[DNI_1]`, `[IBAN_1]`… El mismo texto lleva siempre el mismo número.
- `re:` al principio indica una expresión regular.
- Un marcador no puede contener ningún texto eliminado (por ejemplo `SRA_FERNANDEZ`): dRisk lo bloquea.

### Exportación para un LLM (`.json`)

**Exportar JSON para LLM** descarga el texto anonimizado página a página, con cada marcador justo donde estaba el
texto eliminado. Está listo para dárselo a un modelo de lenguaje en los pasos siguientes (lista de control, evaluación del riesgo):

```json
{
  "document": "contrato_anonimizado.pdf",
  "pages": [{ "page": 1, "text": "De una parte, DOÑA [SELLER_1], mayor de edad, con DNI n.º [DNI_1]…" }],
  "placeholders": ["AGENCY", "BUYER_1", "DNI_1", "…"],
  "verified": true,
  "engine": "dRisk 0.1.0 / MuPDF 1.28.6"
}
```

Nunca contiene el mapa y se comprueba igual que el PDF: si apareciera algún texto eliminado, la exportación se bloquea.

## Privacidad

- **No se sube nada.** El PDF se abre, se anonimiza, se comprueba y se descarga dentro de tu navegador. La política de
  seguridad del sitio prohíbe que la página envíe datos a cualquier otro servidor; puedes comprobarlo tú mismo en las
  herramientas para desarrolladores del navegador (pestaña Red).
- **No se guarda nada:** ni cuenta, ni historial, ni cookies, ni analíticas. Al cerrar la pestaña se olvida todo.
- **Nunca modifica el PDF original.** Solo crea los archivos que tú descargas.
- **El texto se borra del archivo**, no solo se tapa con una caja negra. También se limpian los datos ocultos:
  metadatos, comentarios, campos de formulario, enlaces, marcadores y adjuntos.
- **Descargar mapa** exporta qué texto se ha convertido en qué marcador. Es opcional y el archivo revela todos los
  datos eliminados: guárdalo con el mismo cuidado que el original.
- El código es abierto (AGPL-3.0): cualquier persona puede comprobar qué hace.

## Problemas frecuentes

| Problema | Solución |
|---|---|
| La página se queda en «Cargando el motor PDF…» o muestra un error del motor | Usa una versión actualizada de Chrome, Edge, Firefox o Safari. Los navegadores muy antiguos no pueden ejecutar el motor PDF (WebAssembly). |
| «Las páginas … no contienen texto» | Son páginas escaneadas (imágenes) y no se puede buscar texto en ellas. Revísalas a mano antes de compartir el documento. |
| Un ordenador de empresa bloquea el sitio | Puede que el equipo informático filtre webs nuevas. Pídeles que la autoricen o usa [Anonimizator](https://github.com/saraidiazr/anonimizator). |
| Los PDF muy grandes van lentos | Todo funciona en tu ordenador: cierra otras pestañas pesadas o divide el PDF. |

---

## Para desarrolladores

| Ruta | Contenido |
|---|---|
| [`src/engine.js`](src/engine.js) | Búsqueda, eliminación, limpieza y verificación (MuPDF.js) |
| [`src/worker.js`](src/worker.js) | Ejecuta el motor en un Web Worker y guarda el estado del documento abierto |
| [`src/app.js`](src/app.js) · [`src/i18n.js`](src/i18n.js) | Interfaz y textos en los tres idiomas |
| [`src/text.js`](src/text.js) · [`src/csv.js`](src/csv.js) | Búsqueda de texto, marcadores y el formato CSV con `;` |
| [`tests/`](tests/) | Pruebas del motor, incluida la paridad con el motor Python de Anonimizator con la muestra |
| [`vercel.json`](vercel.json) | Configuración del alojamiento y cabeceras de seguridad |

Requiere Node.js 20.19 o posterior.

```
npm install
npm run dev       # servidor local de desarrollo
npm test          # pruebas del motor
npm run build     # versión de producción en dist/
npm run preview   # sirve la versión de producción con las mismas cabeceras de seguridad
```

El motor es una adaptación de `redactor.py` de Anonimizator. Las pruebas comprueban que ambos encuentran los mismos
textos, asignan los mismos marcadores y pasan la misma verificación con el contrato de muestra.

---

## Licencia

dRisk es software libre publicado bajo la **GNU Affero General Public License v3.0**. Consulta [LICENSE](LICENSE).
Usa [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) (AGPL-3.0).
