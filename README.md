# Tectra · Gasto de la emergencia en Manizales

[Tectra](https://tectra-mu.vercel.app) permite seguir el gasto de la emergencia en Manizales para el [reto del PNUD y SIGOB](https://hack.usecroma.com/retos/gasto-de-la-emergencia/md). El [mapa 3D](https://tectra-mu.vercel.app/visor.html) y los [datos de SECOP II](https://tectra-mu.vercel.app/datos.html) son públicos. La [guía de recorrido](Tectra.md) muestra cómo ir desde una intervención o un pago hasta el registro público.

## Ejecución local

Usar Node.js 22.19 o posterior. Solo el mapa 3D necesita WebGL 2. Las bibliotecas, los modelos de OCR y los datos del visor se sirven en local. No hacen falta claves de API para el recorrido.

```sh
npm ci
npm run dev
```

Abrir la [portada](http://127.0.0.1:5173/) o el [visor](http://127.0.0.1:5173/visor.html). Para probar el modelo ejecutar `npm test`. Para generar la versión estática ejecutar `npm run build` y servir `dist/` desde la raíz de un sitio con `npm run preview`.

La portada presenta la reconstrucción de Colombia mediante cinco ilustraciones generadas con IA. Incluye dos referencias a Manizales, el Cable Aéreo y la Catedral con el Nevado del Ruiz. Los trazos animados y los paisajes son ilustrativos y no representan obras contratadas. Los controles permiten elegir o pausar cada escena.

«Qué resuelve» presenta el control del gasto sobre el mapa del piloto de Manizales. «Sigue el dinero» compara los montos contratados, facturados y pagados. En [Datos](http://127.0.0.1:5173/datos.html) se puede seleccionar una etapa, entidad y rubro, abrir los contratos, cobros y alertas o descargar la selección en CSV. La búsqueda de una factura identifica el expediente y muestra sus totales. La tabla de cobros filtra el detalle por la referencia buscada. La gráfica representa pesos por rubro y entidad. [Procedencia de los logos](public/entidades/fuentes.json).

En el visor, arrastrar para desplazarse. La rueda y el gesto de pinza cambian el zoom. Mayús y arrastre o clic derecho y arrastre permiten rotar e inclinar la cámara. El menú de Manizales lleva a otras zonas de la ciudad. En pantallas estrechas, **Ver gasto** abre el panel público y **Mi gestión** abre el de la entidad autenticada.

### Publicación en Vercel

Vercel compila con `npm run build`, publica `dist` y dirige las solicitudes de `/api/*` a la función `tectra` de Supabase. La [guía de implementación](SUPABASE.md) describe la configuración de la bandeja privada.

## Gasto público de Manizales

La consulta del 12 de diciembre de 2026 usa dos tablas de Colombia Compra Eficiente actualizadas el 11 de diciembre. [Contratos electrónicos](https://www.datos.gov.co/d/jbjy-vk9h) aporta el objeto y los valores del contrato, la facturación y los pagos. [Plan de pagos](https://www.datos.gov.co/d/uymx-8p3j) permite rastrear cada cobro por contrato e ID de pago. Los extractos están disponibles bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Tectra filtra los registros, omite nombres de particulares, resume el objeto, propone cinco agrupaciones y asocia menciones territoriales. Estas agrupaciones no constituyen rubros presupuestales oficiales.

- [Consulta y exclusiones](public/data/manifiesto.json). De 113 candidatos con sede en Manizales, se conservan 83 contratos con importe positivo y vínculo explícito con la emergencia del 10 de agosto. La selección cubre al Municipio, InfiManizales y obras locales de la DTSC. Se excluyen convenios entre entidades del corte por posible doble contabilización. La fecha, el vocabulario y la sede limitan la cobertura.
- [Contratos](public/data/secop.json). $15.015.117.165 contratados, $337.908.290 facturados y $163.008.290 pagados. Son tres etapas de los mismos contratos y se consultan por separado. Una cifra en cero únicamente describe lo que reporta esa fuente.
- [Cobros](public/data/plan-pagos.json). Las 78 filas dan 77 registros tras quitar una copia idéntica en los campos publicados. Para cada contrato, los importes de 13 pagos y 24 aprobaciones concilian con lo facturado en el conjunto. Se excluyen 40 envíos pendientes de aprobación. Una fecha de recepción de factura no acredita la entrega del bien. La tabla no contiene el PDF ni el acta de entrega.
- [Mapa](CARTOGRAFIA.md). Siete contratos identifican once lugares. Dos son compartidos entre sedes. Los trece pagos carecen de ubicación puntual comprobada. Los halos son referencias de navegación independientes del monto y de la capa de daños.
- En Fuentes se separan los balances de la Alcaldía, los compromisos del Fondo Milagro, los subsidios entregados por la Cruz Roja y las donaciones en especie. No hay enlace unívoco con los giros de SIIF Nación. Sumar estas fuentes requeriría conciliar cada movimiento.

### Actualizar el corte

Con conexión a internet y curl, ejecutar `npm run datos` y después `npm test`. El período de firma está fijado en [scripts/secop.mjs](scripts/secop.mjs). El script descarga candidatos y conserva las exclusiones justificadas. Revisar la selección, los objetos nuevos y las ubicaciones al cambiar el período. [consultar-pagos.mjs](scripts/consultar-pagos.mjs) busca los mismos contratos y [publicar-corte.mjs](scripts/publicar-corte.mjs) comprueba la conciliación antes de publicar los tres JSON locales. Las consultas posteriores pueden devolver correcciones. El navegador lee el corte publicado sin consultar SECOP II en tiempo real.

### Bandeja de funcionarios

En la [bandeja web](https://tectra-mu.vercel.app/funcionarios.html), Supabase Auth verifica la identidad y la sesión usa una cookie `HttpOnly`. La función consulta `tectra_members` para determinar la entidad del usuario. Los expedientes se guardan en tablas privadas de PostgreSQL y los originales en un contenedor privado de Supabase Storage.

La [bandeja local](http://127.0.0.1:5173/funcionarios.html) usa el servidor de Node de `npm run dev` o `npm run preview` y guarda los expedientes en SQLite. En un Mac compatible puede usar [Foundation Models de Apple](LECTURA.md) para completar la lectura. Usar el mismo origen y puerto durante la sesión. Las cuentas y los documentos de ambas versiones se mantienen separados.

Al [entrar desde el mapa](http://127.0.0.1:5173/funcionarios.html?volver=mapa), el panel presenta los cobros y las alertas de la entidad. El mapa de inicio muestra intervenciones de toda la ciudad. El enlace **contratos con ubicación** filtra las intervenciones de la entidad. Cada marcador identifica al contratante cuando hay una sola entidad para el sitio.

En [Datos](http://127.0.0.1:5173/datos.html), la sesión abre los cobros enviados por proveedores de la entidad o los contratos cuando no hay cobros. El selector permite consultar otras entidades. La columna **Documentos** permite abrir una revisión privada o adjuntar un soporte. Al cerrar el panel se mantiene la selección y el CSV conserva exclusivamente columnas públicas. El rótulo **Ensayo** distingue el simulador de control previo de los expedientes de la entidad.

Cada cuenta corresponde a una entidad. Para administrar las cuentas web, ver la [guía de Supabase](SUPABASE.md). Los siguientes comandos administran únicamente las cuentas locales. Sustituir el correo de ejemplo por el que se vaya a habilitar. La clave aleatoria solo se imprime al crear o rotar la cuenta. Las entidades disponibles son `municipio`, `infi` y `dtsc`.

```sh
node server/usuarios.mjs usuario@ejemplo.invalid infi
node server/usuarios.mjs usuario@ejemplo.invalid --rotar
node server/usuarios.mjs usuario@ejemplo.invalid --revocar
```

Los usuarios de una misma entidad comparten expedientes de revisión. La API vuelve a verificar su entidad al leer, adjuntar, descargar y cerrar. En la versión local, cada archivo se guarda en SQLite con su huella SHA-256 e historial de revisión. Las sesiones locales caducan a las ocho horas, al reiniciar el proceso o al rotar o revocar el acceso. El directorio por defecto es `~/.tectra`, fuera del código y del sitio. Se puede fijar otro directorio privado fuera del proyecto con `TECTRA_DIR` en el servidor y la terminal de administración.

1. Seleccionar una factura o un soporte y revisar la [lectura de documentos](LECTURA.md). Solo al confirmar se guardan el original y los campos propuestos en la bandeja privada.
2. Revisar la referencia, el número y CUFE, las fechas, el importe, el proveedor y los registros existentes. Ante una coincidencia pública el funcionario puede conservar el hallazgo sin contabilizar otra factura. Si un archivo o una factura ya figura en la bandeja, se ofrece abrir el original.
3. Desde el expediente, adjuntar la constancia de entrega y el soporte del proveedor. Las diferencias con la referencia, importe o receptor requieren revisión. La lectura no autentica al firmante. El cierre con alertas conserva la señal pendiente. No se autoriza ningún pago.

El saldo orientativo se calcula al incorporar el expediente. Descuenta de lo contratado lo facturado en el corte más los cobros privados nuevos sin alertas de la entidad. Las cifras públicas nunca incluyen la bandeja. Al cambiar el corte, actualizar tanto el visor como la API y conciliar los expedientes privados antes de usar el nuevo saldo. Los saldos privados no son topes presupuestales oficiales.

**Límite del piloto.** Probar con documentos públicos o desidentificados. En la versión local, SQLite conserva los originales sin cifrado adicional de aplicación. Los campos leídos requieren comprobación humana. Antes de abrir el servicio a terceros hacen falta una política institucional de acceso, cifrado y conservación, controles de archivos y auditoría duradera. Las credenciales quedan fuera del repositorio.

Para consultar cupos, importar un [plan CSV con fuentes](PLAN.md). El visor calcula disponibilidad y excesos en cada versión del plan. Sin aportes y topes documentados no estima el saldo. No hay validación registral del proveedor, verificación con la DIAN, órdenes de gasto, bloqueo transaccional, conexión directa con SIIF ni predicción sísmica.

## Evidencia y control previo

El [guion de demostración](Pitch.md) distingue dos recorridos. En [Cruce de contratos](http://127.0.0.1:5173/visor.html?evidencia) las fechas y las coincidencias exactas surgen del corte local. El manifiesto guarda además las dos filas repetidas, con un subconjunto de los campos originales. La segunda entrada se ensaya usando ambas filas.

La [evaluación de TypeSafe](public/data/typesafe.json) procede de una ejecución en Playground y se transcribió desde la vista JSON. El visor solo usa la respuesta si coinciden los cuatro objetos publicados y las preguntas. En este caso se usa 0,80 como umbral exploratorio de coincidencia de tareas entre contratos con municipio y fechas comunes. Un revisor debe contrastar los soportes. El modelo nunca decide sobre la autorización del pago.

Para ver la solicitud sin enviarla, ejecutar `npm run typesafe -- --preview`. Para repetir la evaluación con la [API oficial](https://docs.typesafe.ai/api/system-one), configurar `TYPESAFE_API_KEY` solo en el entorno de la terminal y ejecutar `npm run typesafe`. Se envían cuatro textos públicos y cuatro preguntas en una única consulta, sujeta a consumo. Se puede seleccionar otro modelo del catálogo con `TYPESAFE_MODEL`. El resultado se escribe en `.tmp/typesafe.json` para revisión, sin reemplazar la respuesta original ni exponer claves al navegador.

En [Control previo](http://127.0.0.1:5173/visor.html?control) se reproduce la asignación de un contrato publicado. Las proporciones del corte determinan los topes iniciales de prueba y los otros 82 contratos ocupan su cupo. El operador puede cambiar aportes, mover puntos porcentuales o aplicar un plan CSV tras iniciar sesión. Se comprueban saldo global, cupo del rubro, límite por inscripción tardía, documento, recibido y repetición. El ensayo usa los datos públicos del cobro y una constancia simulada. La bitácora se guarda en la pestaña y se exporta como JSON. Es una demostración de un solo operador sin transacciones reales.

## Datos y atribución

| Capa | Origen y tratamiento |
| --- | --- |
| Geometría | [OpenFreeMap](https://openfreemap.org/) · [© OpenMapTiles](https://openmaptiles.org/) · [© colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL 1.0. Recorte de 8 teselas vectoriales a nivel 14, con 34.905 contornos y 5.720 trazados. Los contornos pueden representar partes de un edificio. El extracto cartográfico derivado se ofrece bajo [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). |
| Altura | [Google Open Buildings 2.5D Temporal 2023](https://sites.research.google/gr/open-buildings/temporal/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Recorte y mediana por planta. 21.283 estimaciones disponibles, con prioridad a alturas de teselas distintas del valor genérico de 5 m. Donde faltan datos hay alturas ilustrativas. Catedral, árboles, ventanas y cubiertas esquemáticos. |
| Relieve | [Mapzen Terrain Tiles en AWS](https://registry.opendata.aws/terrain-tiles/). SRTM data courtesy of the U.S. Geological Survey. Interpolación en coordenadas locales, sin uso topográfico. |
| Observaciones | Extracto de [UNITAR-UNOSAT 4250](https://unosat.org/products/4250) a través de [Datos del Terremoto](https://datosdelterremoto.org/municipio/manizales/). Pléiades Neo, 11 de agosto de 2026. Se mantienen 127 registros con código EQ20260810COL de 135. Se excluyen ocho con código discordante. Veinte indican daño observado y 107 daño posible. Ninguno está validado en campo. La falta de puntos no indica ausencia de daños. Extracto de estudio para la hackathon. Consultar las [condiciones de UNITAR](https://unitar.org/legal) para otros usos. |

La [Alcaldía documentó el modelo 3D tras el sismo](https://centrodeinformacion.manizales.gov.co/tecnologia-de-alta-precision-herramientas-que-guian-la-recuperacion-de-manizales-tras-la-emergencia/). Hay un [visor fotogramétrico externo](https://storymaps.arcgis.com/stories/9e33831511e047f8b4509d4cafc4bd53) y una [ficha de la malla en ArcGIS](https://www.arcgis.com/home/item.html?id=41e3fddbe47d4f64bc5fea2c18c7a679). No se redistribuye esa malla. Una publicación posterior al sismo no acredita por sí sola la fecha de vuelo. No se encontró un par comparable de vuelos antes y después que permita identificar por sí solo edificios destruidos.

Los datos preparados están en `public/data`. Para regenerarlos, ejecutar en orden `bash scripts/descargar.sh`, `node scripts/extraer.mjs` y `python3 scripts/alturas.py` con NumPy, tifffile e imagecodecs instalados. La actualización de las teselas puede modificar el número y el orden de las plantas. Regenerar siempre las alturas si cambia la geometría.
