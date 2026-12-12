# Tectra

**¿Cómo saber cuánto dinero llegó a la reconstrucción y qué cobros conviene revisar antes de pagar?**

Tectra conecta los contratos, las facturas y los pagos publicados en SECOP II. Desde el mapa 3D se puede abrir el expediente de una intervención y comprobar quién contrató, qué se facturó y cuánto se pagó. El modelo de decisión señala registros repetidos, fechas inconsistentes e importes que exceden lo pactado. Con un plan documentado, recalcula el cupo de cada rubro al cambiar los aportes.

Prototipo local para el [reto de gasto de la emergencia con control previo](https://hack.usecroma.com/retos/gasto-de-la-emergencia/md). La [guía técnica](README.md) detalla la selección de datos y las limitaciones.

El [guion para el pitch](Pitch.md) muestra la evidencia de TypeSafe, las reglas de control previo y los límites de la demostración.

## Recorrido por Manizales

1. Sin iniciar sesión, en el [visor](http://127.0.0.1:5173/visor.html), abre **Ver los 13 pagos**. Los $163.008.290 corresponden a pagos reportados para la selección de contratos. No representan toda la reconstrucción.
2. Abre [CCFE5691](http://127.0.0.1:5173/visor.html?cobro=CO1.PCCNTR.9900826~1). SECOP II reporta $83.408.290 pagados el 30 de septiembre. En su contrato aparece además CCFE5803 por la misma cantidad. El segundo cobro solo figura como enviado. Un importe idéntico no basta para concluir que hay un duplicado.
3. Busca [San Jorge](http://127.0.0.1:5173/visor.html?contrato=CO1.PCCNTR.9976579). Se contrataron $67 millones. El cobro SCM595 por $20,1 millones aparece aprobado, sin pago reportado. El expediente permite verificar el estado publicado.
4. Selecciona [Catedral Basílica o La Inmaculada](http://127.0.0.1:5173/visor.html?contrato=CO1.PCCNTR.9868223). Los $23.309.160 corresponden a un único contrato de desmonte en dos templos. Sin valores por sede, se conserva el total contractual.
5. Abre [Alertas](http://127.0.0.1:5173/visor.html?alertas). En el contrato 2026-09-124, dos filas de un mismo cobro enviado comparten ID de pago y CUFE. El visor conserva una sola y explica la coincidencia. Las otras alertas del corte son fechas que conviene verificar.
6. Para revisar un archivo, abre [Funcionarios](http://127.0.0.1:5173/funcionarios.html) e inicia sesión. En el perfil de InfiManizales, abre **Adjuntar documento** si ya hay expedientes. Despliega **Usar un extracto de SECOP II** y elige **Leer imagen de ejemplo con IA**. El extracto público identifica la factura CCFE5691. El contraste muestra el valor, la fecha del pago, la referencia y una diferencia de $0. Guarda la revisión o descártala. Solo tu entidad puede consultar los documentos que guardes.
7. En **Cupos por rubro**, la [plantilla CSV](PLAN.md) permite cargar los aportes y topes con sus referencias. Con cada revisión se comparan los topes actualizados con lo contratado. El visor no atribuye un presupuesto a la emergencia sin dicho respaldo.
8. En [Cruce de contratos](http://127.0.0.1:5173/visor.html?evidencia), usa **Probar segunda entrada**. La evaluación guardada de TypeSafe permite revisar si varios objetos contractuales cubren el mismo servicio. Para establecer si se facturó dos veces un mismo viaje hacen falta los soportes.
9. En [Control previo](http://127.0.0.1:5173/visor.html?control), ensaya una asignación con las cifras de otro contrato de SECOP II. Retira el aporte municipal y prueba el bloqueo. Restituye el aporte, reserva el cupo y comprueba qué ocurre con una factura sin recibido. Los topes, las verificaciones registrales y el giro se simulan en la pestaña.
10. En [Datos](http://127.0.0.1:5173/datos.html), selecciona **Contratos** y abre **Contratado por rubro**. Filtra por InfiManizales y **Obras y escombros**. Selecciona el contrato 2026-09-124 para revisar el objeto y sus cobros sin cargar el mapa. El filtro **Pagado** muestra solo contratos que registran pagos en este corte.

## Alcance de la propuesta

Para operar entre varias entidades hace falta conectar las reglas con registros de proveedores verificados y un sistema de reservas que impida comprometer dos veces el mismo saldo. El visor compara importes totales de contratos similares cuando encuentra dos o más referencias. Para evaluar precios unitarios hace falta conocer las cantidades, unidades y condiciones de entrega. Las validaciones oficiales de identidad y de facturas, las actas originales y las órdenes de pago requieren fuentes y permisos adicionales.

Con un identificador compartido por entidades y cooperantes también sería posible identificar necesidades ya atendidas y coordinar nuevas compras. Los [reportes complementarios](http://127.0.0.1:5173/visor.html?fuentes) se mantienen separados mientras no haya una conciliación de ese tipo.
