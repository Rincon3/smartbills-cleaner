# Prueba local: imagen contra capa de texto

Decisión que sostiene: un OCR abierto chico no entra en la app. No sostiene el 100 % de EMCALI y no mejora una factura desconocida frente a Tesseract.

Fecha: 17 dic 2026. Máquina local. No se usó la instancia de producción.

## Cómo se midió

Los 11 PDF de domicilio se rasterizaron a PNG a 150 dpi con `pdftoppm` del contenedor `smartbills-backend`. Cada PNG se leyó con dos motores y el texto pasó por el mismo `extractInvoiceFields` (el perfil EMCALI solo abre si el texto trae las dos frases).

- Capa de texto: `pdftotext -layout`. Es el techo, el PDF digital.
- Tesseract 5, `spa+eng --psm 6`. Es el llamado que ya hace `ocrEngine.js` cuando el archivo es imagen.
- RapidOCR 1.4.4 (`rapidocr-onnxruntime`), modelos chicos PP-OCR, CPU, sin GPU.

Casillas EMCALI: las mismas 14 de `emcaliPrecision.test.js`, 154 en total.

Además, dos imágenes que el perfil no conoce:

- Enel: el texto de la prueba unitaria (proveedor, NIT 860.063.875-8, expedición 2026-04-01, vencimiento 2026-04-15, total 139.820) pintado en una página. No es un PDF real de Enel.
- Factura comercial: `fixtures/sample-invoice.pdf`, comparada contra lo que su propia capa de texto ya entrega. 7 casillas: proveedor, NIT, número, expedición, vencimiento, IVA, total.

Los PNG se borran al terminar. No llevan nombres al repo.

Para repetirla, desde `apps/backend`:

```bash
node scripts/imageOcrCompare.mjs
```

Hace falta el contenedor local y el intérprete de RapidOCR en `/tmp/smartbills-rapidocr/bin/python`.

## Resultado

| Lectura | EMCALI, 11 imágenes | Tiempo de los 11 | Enel en imagen | Factura comercial en imagen |
|---|---|---|---|---|
| Capa de texto del PDF | 154/154 (100 %) | 0,6 s | 7/7 | referencia |
| Tesseract | 67/154 (43,5 %) | 28 s | 5/7 | 7/7 |
| RapidOCR | 16/154 (10,4 %) | 99 s | 5/7 | 6/7 |

En las cuentas EMCALI de dos páginas, Tesseract a menudo deja una sola casilla, el total. RapidOCR queda por debajo. La cuenta de una sola página de aseo es la menos mala para Tesseract (13/14) y RapidOCR llega a 7/14.

En la imagen simple de Enel los dos motores leen proveedor, NIT, fechas y total. Los dos inventan número de factura e IVA, que el texto no trae. En la factura comercial, Tesseract empata con la capa de texto y RapidOCR pierde el proveedor.

## Decisión

RapidOCR es más lento (99 s contra 28 s de Tesseract y 0,6 s de la capa de texto) y menos exacto en este formato. No mantiene el 100 % de EMCALI cuando la entrada es imagen, y en una factura que el perfil no conoce no supera a Tesseract.

El 100 % sigue siendo el del PDF digital con el perfil. Una imagen, incluso una rasterización limpia a 150 dpi, no una foto de celular, baja a Tesseract al 43,5 %. Una foto real quedaría peor. No se carga el modelo en la app ni se cambia la t3.small por esto.
