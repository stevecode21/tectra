# Lectura de soportes

El lector de la bandeja devuelve una propuesta de campos que el funcionario puede contrastar. Un importe reconocido o una firma visible en una foto requieren verificación. El lector no certifica el origen de la factura, la firma ni la entrega.

En la [bandeja web](https://tectra-mu.vercel.app/funcionarios.html), el navegador prepara la vista previa con PDF.js, OCR y reglas de lectura. Solo al confirmar se envían el original y los campos propuestos a la bandeja privada de [Supabase](SUPABASE.md). Apple Intelligence queda fuera de este recorrido.

La [bandeja local](http://127.0.0.1:5173/funcionarios.html) guarda los documentos confirmados en SQLite y puede usar Apple Intelligence para completar la lectura.

- Para fotos JPG y PNG y páginas PDF escaneadas, [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md) ejecuta en el navegador una red LSTM con el [modelo de español](https://github.com/naptha/tessdata). El trabajador, el motor WebAssembly y el modelo se sirven desde el mismo origen. Vite los copia a `dist/ocr/` al compilar. La lectura no envía documentos a un servicio externo de OCR.
- En ambas versiones se leen campos estructurados de XML UBL y JSON. El JSON puede ser un solo registro de `public/data/plan-pagos.json`. Un CUFE nunca se corrige por semejanza.
- En un Mac compatible, el servidor local usa Foundation Models de Apple para analizar el texto de imágenes, PDF y TXT. Se requiere macOS 26 con Apple Silicon, compilador Swift y modelo habilitado. Para documentos largos se envía al proceso local el encabezado y el final. Tectra comprueba que los valores propuestos estén en el texto. Si el modelo no responde, se mantienen los resultados del OCR y las reglas de lectura.
- En actas de entrega, los rótulos «Recibido por», «Recibe» o «Quién recibe» permiten identificar al receptor. En soportes del proveedor se buscan la razón social y el NIT. Los campos ausentes quedan pendientes de revisión.
- Se admite un documento por archivo, hasta 10 MB y 12 páginas de PDF. Las fotos oscuras, las tablas densas, la escritura a mano y los códigos largos pueden ocasionar errores. Para facturas electrónicas conviene usar el XML UBL original.

## Integración y prueba

El complemento `intakeAssets()` de Vite sirve los recursos de OCR. En el navegador, `await readIntake(file, onProgress)` devuelve `{ fields, text, method }`. Para XML y JSON el texto se limita a los campos leídos. Para procesar una cadena en Node o el navegador, usar `extractFields(text)`. Solo en local, la ruta autenticada `/api/extract` llama a [server/lectura.swift](server/lectura.swift) desde [Node](server/modelo.mjs). Los documentos privados no se envían a TypeSafe. Este último se usa para comparar objetos contractuales públicos.

En el perfil de InfiManizales, dentro de «Usar un extracto de SECOP II», «Leer imagen de ejemplo con OCR» abre [un extracto de SECOP II](public/data/extracto-CCFE5691.png) que reproduce los datos de CCFE5691. Se identifica como extracto para evitar confundirlo con el original. Ejecutar `TECTRA_PROBAR_MODELO=1 npm test` para incluir la prueba real del modelo del Mac.

Ejecutar `node --test intake-reader.test.js`. La prueba de OCR dibuja en memoria un extracto del registro CCFE5691 de SECOP II y verifica el número, el importe y la fecha leídos. Requiere la dependencia opcional de lienzo de PDF.js. El extracto de prueba no es un comprobante.
