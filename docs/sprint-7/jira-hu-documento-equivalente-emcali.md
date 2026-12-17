# Historia nueva — documento equivalente EMCALI

Pegar este bloque al crear la historia en Jira. No se publica desde el repo. La clave (SBC-XX) la asigna Jira; no inventar número.

Sprint sugerido: el que esté abierto al crearla.  
Tipo: Historia.  
Puntos: **3** (1 punto ≈ 4 horas).  
Rama: `feature/emcali-documento-equivalente` (sale de `main` en `c66a525`).

## Título

Leer el documento equivalente de EMCALI y mostrar energía, consumo y el resto de servicios

## Descripción

Como analista, quiero que una cuenta de Empresas Municipales de Cali (documento equivalente) deje el proveedor, el número de pago, las fechas y el IVA bien leídos, y que la pantalla de lectura muestre el consumo en kWh, el valor del kWh y el valor de energía, acueducto, alcantarillado, aseo y alumbrado.

Hoy el lector de facturas comerciales toma el primer «proveedor» (queda el proveedor tecnológico), parte la palabra Facturación y deja el número como «cion», no entiende «Noviembre 23-2026» ni «Diciembre 02-2026», y el IVA se pega a los dígitos que siguen a «iva» dentro de EQUIVALENTE. El total y el NIT de EMCALI ya salían bien. No es un fallo del OCR: el texto ya está extraído. No se retocan las reglas de la factura comercial.

Las facturas ya guardadas no se vuelven a leer. Hay que cargar de nuevo el PDF. El tablero sigue sumando el total del documento; la división por servicio se ve en la lectura, no en el tablero.

## Criterios de aceptación

| # | Dado / cuando / entonces |
|---|---|
| 1 | Dado un PDF con «EMPRESAS MUNICIPALES DE CALI» y «DOCUMENTO EQUIVALENTE», cuando se lee, entonces el proveedor es «Empresas Municipales de Cali E.I.C.E. E.S.P.» y no el proveedor tecnológico. |
| 2 | Cuando se lee, entonces el número de factura es el No. Pago Electrónico y el campo «Documento equivalente» guarda el otro número. |
| 3 | Cuando se lee, entonces la expedición sale de «FECHA DE EXPEDICION» y el vencimiento de «FECHA DE VENCIMIENTO», aunque el mes esté escrito en español. |
| 4 | Cuando se lee, entonces el IVA sale solo de la línea «+ IVA». Si dice `.00`, el IVA es 0. No se usa el número del documento. |
| 5 | Cuando el documento trae «Valor Consumo Energía», entonces la lectura muestra consumo (kWh), valor unitario y el total de energía. |
| 6 | Cuando el documento trae las secciones, entonces la lectura muestra acueducto, alcantarillado, aseo y alumbrado con el total de cada sección. |
| 7 | Dada una cuenta solo de aseo, cuando se lee, entonces no aparecen kWh, energía, acueducto ni alcantarillado. |
| 8 | Dada una factura comercial (no EMCALI), cuando se lee, entonces el resultado no cambia respecto de `main`. |
| 9 | Cuando se compara el lector de `main` (`c66a525`) con este perfil sobre los mismos 11 PDF, entonces la precisión por casilla sube. Medición de abajo. |
| 10 | Dado un documento ya guardado antes de este cambio, cuando se abre, entonces conserva la lectura vieja hasta que se vuelva a cargar. |

## Medición de precisión

11 documentos de domicilio, un solo formato. 14 casillas por documento (154 en total): proveedor, número de pago, documento equivalente, expedición, vencimiento, IVA, total, kWh, valor unitario, energía, acueducto, alcantarillado, aseo y alumbrado.

El lector anterior es el archivo `extractInvoiceFields.js` de `c66a525`. El lector nuevo es el perfil `emcali`. Los dos corren sobre el texto real de los 11 PDF. Una casilla cuenta si el valor coincide con el monto o la fecha rotulados en ese documento. Si el campo no existe en la cuenta (la de solo aseo no trae kWh), cuenta como acierto no inventarlo.

| Lector | Aciertos | Precisión |
|---|---|---|
| `main` `c66a525` | 17 / 154 | 11,0 % |
| Perfil EMCALI | 154 / 154 | 100,0 % |

| Casilla | Antes | Después |
|---|---|---|
| Proveedor, número, expedición, vencimiento, IVA, documento equivalente | 0 / 11 | 11 / 11 |
| Total | 11 / 11 | 11 / 11 |
| kWh, valor unitario, energía, acueducto, alcantarillado, alumbrado | 1 / 11 | 11 / 11 |
| Aseo | 0 / 11 | 11 / 11 |

El 1/11 de antes es la cuenta solo de aseo: el lector viejo no inventaba kWh ni acueducto, y eso cuenta. En las otras diez esas casillas salían vacías.

Prueba: `apps/backend/src/services/ocr/emcaliPrecision.test.js`.  
`node --test src/services/ocr/emcaliPrecision.test.js` desde `apps/backend`.

En la app local el texto lo saca `pdftotext`, que desordena las columnas: el número equivalente queda antes de la palabra ELECTRONICO y el total de aseo queda después del de alumbrado. El perfil lee los dos órdenes. Sobre los mismos 11 PDF, con `pdftotext`, las 14 casillas también coinciden.

Los PDF quedan en la máquina (`docs/presentacion/sprint-7/test emcali domicilio/`). Traen nombre, dirección y contrato: no van al repositorio. En CI, sin esa carpeta, la prueba de los PDF se omite. La prueba de la plantilla (las mismas 154 casillas, sin datos personales) sí corre y da el mismo 11,0 % → 100,0 %.

## Qué cambia en pantalla

En la carga y en el panel de validar documento aparece el bloque «Servicios públicos» cuando esos campos existen: documento equivalente, consumo, valor del kWh, energía, acueducto, alcantarillado, aseo, alumbrado, servicios EMCALI y otros servicios. La fecha de vencimiento queda visible al lado de la de expedición.

## Fuera de esta historia

- No se reescriben las reglas de la factura comercial.
- No se vuelve a leer el histórico.
- El tablero no parte el gasto por servicio.
- No se suben los PDF de domicilio al repo.
