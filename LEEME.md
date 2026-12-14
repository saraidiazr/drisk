# dRisk

[English](README.md) · [Català](LLEGEIX-ME.md) · **Castellano**

dRisk es un conjunto de herramientas para la due diligence: **anonimizar → contrastar con una lista de control → evaluar el riesgo**.

Funciona en tres pasos, uno por pestaña:

1. **Anonimizar:** elimina nombres, DNI, teléfonos, cuentas bancarias y otros datos sensibles de contratos en PDF,
   **por completo en tu navegador**.
2. **Comprobar:** contrasta los contratos anonimizados con una lista de control (CSV o PDF) con Claude y da un
   semáforo a cada elemento.
3. **Valorar:** la visión de conjunto del riesgo de todos tus contratos (🔴 riesgo alto, 🟡 revisar, 🟢 correcto), con
   acceso directo a la cita exacta que justifica cada alerta.

También hay una pestaña **Informes (demo)**: una muestra de lo que puede llegar a ser el paso 3 cuando se guarden
las comprobaciones, con datos simulados.

Disponible en inglés, catalán y castellano.

👉 **Abrir dRisk: [dd-risk.vercel.app](https://dd-risk.vercel.app/)**

¿Prefieres una aplicación que funcione por completo sin conexión? Usa [Anonimizator](https://github.com/saraidiazr/anonimizator),
la versión de escritorio para Windows y Mac.

---

## Pruébala con los archivos de muestra

La carpeta [`sample/`](sample/) tiene todo lo necesario para hacer pruebas. Todos los nombres, DNI y cuentas son inventados.

| Archivo | Qué es |
|---|---|
| `1-contract-to-anonymize.pdf` + `2-words-to-remove.csv` | Un contrato de compraventa bastante completo y su lista de palabras |
| `3-risky-contract-to-anonymize.pdf` + `4-risky-words-to-remove.csv` | Un contrato con problemas plantados (embargo, inquilino, pago en efectivo, sin certificado energético…) y su lista de palabras |
| `5-checklist-to-assess.csv` + `.pdf` | Una lista de control de 22 elementos para una compraventa. **Es la misma lista en dos formatos: puedes cargar cualquiera de los dos.** El CSV se carga directamente; el PDF muestra cómo dRisk lee un documento de lista de control con Claude |

Descárgalos y, en dRisk:

1. **Anonimizar:** abre `1-contract-to-anonymize.pdf`, carga `2-words-to-remove.csv`, elige **[MARCADOR]**, pulsa
   **Buscar coincidencias**, después **Aplicar y verificar** y **Añadir al espacio de trabajo**. Repite con los
   archivos 3 y 4.
2. **Comprobar:** escribe el código de acceso, marca la casilla de consentimiento, carga `5-checklist-to-assess.csv`
   (o el `.pdf`) y pulsa **Comprobar**.
3. **Valorar:** compara los dos contratos y pulsa cualquier 🔴 o 🟡 para ver la cita que lo justifica.

También puedes soltar PDF o listas `.csv` en cualquier parte de la página.

## 1 · Anonimizar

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

## 2 · Comprobar con una lista de control

1. Escribe el **código de acceso** (pídeselo al administrador de dRisk) y marca la casilla de consentimiento.
2. Carga la lista de control:
   - **CSV**: cinco columnas separadas por punto y coma. `severity` es `mandatory`, `important` u `optional`
     (también *obligatorio/obligatori*, *importante/important*, *opcional*).
     ```
     id;category;requirement;how_to_check;severity
     D01;Documentación;Certificado de eficiencia energética;Consta que se entrega y su calificación;mandatory
     ```
   - **PDF**: Claude lee el documento y propone los elementos y su gravedad. **Revísalos** antes de comprobar: la
     gravedad decide entre rojo y amarillo.
3. Si hace falta, edita, añade o quita elementos en la tabla (**Descargar como CSV** guarda la versión revisada),
   elige los contratos y pulsa **Comprobar**.

   Los contratos se comprueban **en paralelo, de 4 en 4**, así que comprobar varios tarda casi lo mismo que comprobar
   uno: unos 25–30 segundos por tanda (leer una lista de control en PDF añade unos 15 segundos).

Para cada elemento, Claude indica un resultado y cita el contrato literalmente. El color lo decide una regla fija, no
el modelo:

| Resultado | obligatorio | importante | opcional |
|---|---|---|---|
| Se cumple | 🟢 | 🟢 | 🟢 |
| Se incumple | 🔴 | 🔴 | 🟡 |
| Parcial o ambiguo | 🟡 | 🟡 | 🟡 |
| No consta | 🔴 | 🟡 | 🟡 |

Después dRisk busca cada cita en el texto anonimizado. Si una cita no está, el elemento se marca como no verificado y
nunca se muestra en 🟢.

## 3 · Valorar

- **Resumen:** cuántos contratos son 🔴, 🟡 y 🟢, y las alertas rojas más frecuentes.
- **Contratos:** resultado, recuentos y fecha de cada contrato, con descargas (PDF anonimizado, JSON para LLM).
- **Matriz:** contratos × elementos de la lista, para ver patrones de un vistazo. Pulsa una celda para abrirla.
- **Detalle:** cada elemento con su resultado y motivo. **Ver en el texto** lleva a la cita resaltada en el texto
  anonimizado. **Descargar informe** guarda el resultado en JSON.

El semáforo general de un contrato es rojo si algún elemento es rojo, amarillo si alguno es amarillo y verde en caso contrario.

### Espacio de trabajo

Los contratos que añades y sus resultados solo se guardan en esta pestaña del navegador. **Guardar espacio de
trabajo** los descarga en un único archivo `.json` (contratos anonimizados y resultados, nunca el mapa) y **Abrir
espacio de trabajo** los recupera más adelante o en otro ordenador.

## Informes (demo)

Una muestra de lo que puede llegar a ser **Valorar** cuando se guarden las comprobaciones: el mismo tipo de cifras a
lo largo del tiempo, para todo un equipo. **Todas las cifras de esta pestaña son simuladas.** No muestra ningún
contrato real ni ningún resultado tuyo.

- **Periodos hasta hoy:** hoy, esta semana, este mes y este año (DTD, WTD, MTD, YTD): comprobaciones, porcentaje que
  sale en rojo, y coste y tiempo medio de Claude por comprobación, cada uno comparado con el mismo momento del
  periodo anterior.
- **Gráficos:** comprobaciones por semana por semáforo, % en rojo por mes (este año frente al anterior), elementos en
  rojo por categoría de la lista, y coste y tiempo por comprobación por mes.
- **Tablas:** resultados por tipo de contrato (compraventa, arrendamiento, préstamo, servicios) y los elementos de la
  lista que salen más a menudo en rojo.

Los datos son unos dos años de comprobaciones ficticias, generadas en tu navegador cada vez que abres la pestaña,
hasta la hora actual. No contienen texto de ningún contrato: solo lo que guardaría una comprobación guardada (fecha,
tipo de contrato, lista de control, el semáforo de cada elemento, coste y tiempo). Los semáforos siguen la misma regla
que **Comprobar**, y el coste y el tiempo están escalados a partir de la prueba real con los contratos de muestra. No
se envía nada a ningún sitio.

## Privacidad

- **La anonimización se hace en tu navegador.** El PDF se abre, se anonimiza, se comprueba y se descarga en tu
  ordenador. La política de seguridad del sitio solo permite que la página se comunique con dRisk; puedes comprobarlo
  en las herramientas para desarrolladores del navegador (pestaña Red).
- **Solo se analiza texto anonimizado.** En **Comprobar**, con tu consentimiento, dRisk envía el texto anonimizado de
  los contratos seleccionados y la lista de control a Claude (Anthropic) a través del servidor de dRisk. Nunca el PDF
  original ni el mapa. El servidor no lo guarda ni lo registra.
- **No se guarda nada:** ni cuenta, ni historial, ni cookies, ni analíticas. Al cerrar la pestaña se olvida todo,
  salvo que guardes el archivo del espacio de trabajo.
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
| «Código de acceso incorrecto» o «El servidor aún no está configurado» | Pide el código al administrador de dRisk o que termine de configurar el servidor (ver «Configuración de Claude» más abajo). |
| Un elemento dice «La cita no se ha encontrado en el texto» | La cita de Claude no coincide literalmente con el contrato. Revisa ese elemento a mano. |

---

## Para desarrolladores

| Ruta | Contenido |
|---|---|
| [`src/engine.js`](src/engine.js) | Búsqueda, eliminación, limpieza y verificación (MuPDF.js) |
| [`src/worker.js`](src/worker.js) | Ejecuta el motor en un Web Worker y guarda el estado del documento abierto |
| [`src/app.js`](src/app.js) · [`src/i18n.js`](src/i18n.js) | Interfaz y textos en los tres idiomas |
| [`src/text.js`](src/text.js) · [`src/csv.js`](src/csv.js) | Búsqueda de texto, marcadores y el formato CSV con `;` |
| [`src/checklist.js`](src/checklist.js) | Lectura de la lista de control, la regla del semáforo y la verificación de citas |
| [`src/tab-check.js`](src/tab-check.js) · [`src/tab-dash.js`](src/tab-dash.js) · [`src/workspace.js`](src/workspace.js) | Pestañas Comprobar y Valorar, y el espacio de trabajo |
| [`src/mockdata.js`](src/mockdata.js) · [`src/report-metrics.js`](src/report-metrics.js) · [`src/report-charts.js`](src/report-charts.js) · [`src/tab-report.js`](src/tab-report.js) | Pestaña Informes (demo): comprobaciones simuladas, métricas por periodo (DTD, WTD, MTD, YTD) y gráficos (d3, que solo se carga al abrir la pestaña) |
| [`tools/mock-data/`](tools/mock-data/) | `node tools/mock-data/generate.mjs` guarda las comprobaciones simuladas en archivos (CSV, y JSON Lines con la forma de las futuras comprobaciones guardadas) |
| [`api/`](api/) | Funciones del servidor que llaman a Claude: `check.js` y `extract-checklist.js` |
| [`tests/`](tests/) | Pruebas del motor (paridad con el motor Python de Anonimizator), pruebas de la lista y de la API con un Claude simulado, y la hoja de respuestas de las muestras |
| [`vercel.json`](vercel.json) | Configuración del alojamiento y cabeceras de seguridad |

Requiere Node.js 20.19 o posterior.

```
npm install
npm run dev       # servidor local de desarrollo
npm test          # pruebas (sin llamar a Claude)
npm run build     # versión de producción en dist/
npm run preview   # sirve la versión de producción con las mismas cabeceras de seguridad
```

### Configuración de Claude

El paso **Comprobar** necesita dos variables de entorno: en Vercel (**Settings → Environment Variables**) y, para
probarlo en local, en un archivo `.env.local`, que nunca se sube al repositorio.

| Variable | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | Una clave de la API de Anthropic, idealmente de un espacio de trabajo propio con un límite de gasto mensual |
| `DRISK_ACCESS_CODE` | El código que los usuarios piloto escriben en la pestaña **Comprobar** |

`npm run dev` y `npm run preview` sirven las funciones en local. Para probar todo el flujo sin llamar a Claude,
arráncalos con `DRISK_FAKE_CLAUDE=1`: responde un Claude simulado (solo en local, nunca en Vercel).

El motor es una adaptación de `redactor.py` de Anonimizator. Las pruebas comprueban que ambos encuentran los mismos
textos, asignan los mismos marcadores y pasan la misma verificación con el contrato de muestra.

---

## Licencia

dRisk es software libre publicado bajo la **GNU Affero General Public License v3.0**. Consulta [LICENSE](LICENSE).
Usa [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js) (AGPL-3.0).
