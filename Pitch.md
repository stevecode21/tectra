# Tectra | Guion de 80 segundos

## Voz y pantalla

**0–10 s · [Abrir el cruce de escombros](http://127.0.0.1:5173/visor.html?evidencia)**

> Un cobro de 593 millones de pesos aparece dos veces en la reconstrucción de Manizales. ¿Cómo evitarías pagarlo dos veces?

**10–23 s · Pulsar «Probar segunda entrada» y señalar los dos identificadores**

> Tectra reúne 83 contratos de tres entidades y cruza sus cobros en SECOP II. Estas dos filas comparten código de factura e identificador de pago. Bloqueamos la segunda entrada en la demo. SECOP no reporta un giro.

**23–42 s · Mostrar la línea de tiempo y bajar a «¿Incluyen el mismo servicio?»**

> Dos entidades contrataron el retiro de escombros con el mismo proveedor. Los plazos coinciden durante 32 días. Al comparar cuatro contratos, TypeSafe identificó ese servicio también en una obra de demolición. ¿Cómo verificamos cada viaje? Cruzando rutas, actas y tiquetes de báscula.

**42–63 s · [Abrir Control previo](http://127.0.0.1:5173/visor.html?control)**

> Ensayemos otra compra con datos reales. Inscribimos al proveedor y simulamos las verificaciones. Al retirar el aporte municipal, baja el tope del rubro. Tectra bloquea la asignación. Restituimos el aporte y ya podemos reservar el cupo.

**63–80 s · Cargar CCFE5691, intentar el pago sin recibido, incorporar la constancia y repetir la factura**

> Cargamos la factura. Falta la constancia de entrega y el pago se detiene. Con el recibido, las cuentas cuadran por rubro. Si repetimos la factura, Tectra la bloquea antes del giro.

## Ensayo de grabación

Usar el visor en escritorio. El primer enlace muestra un caso de revisión documental y el segundo abre una simulación. Mantener visible el rótulo de simulación. Para una segunda toma, pulsar «Reiniciar ensayo».

| Momento | Acción | Comprobación |
| --- | --- | --- |
| Cobro repetido | Alertas → Retiro de escombros → Probar segunda entrada | Dos filas, un CUFE, una entrada en revisión. Cero órdenes de giro. |
| Alcance del servicio | Abrir «Ver comparación y fuentes» | TypeSafe compara cuatro objetos públicos seleccionados. Los porcentajes responden a preguntas sobre el texto. |
| Proveedor | Control previo → Inscribir y validar proveedor | Contrato 2026-09-090 por $333.633.160. Los controles registrales son de ensayo. |
| Cupo dinámico | Retirar aporte municipal → Intentar asignar | El tope de Respuesta y atención baja de $1.365.133.220 a $517.878.554. El exceso de $513.621.506 impide la reserva. |
| Asignación | Restituir aporte municipal → Intentar asignar | El cupo queda en $0. Los demás rubros mantienen sus compromisos. |
| Soportes | Cargar CCFE5691 → Intentar pago sin constancia | El cobro por $83.408.290 queda bloqueado hasta incorporar el recibido. |
| Cuadre | Simular constancia de entrega → Comprobar pago de ensayo → Intentar repetir factura | Solo un pago en el ensayo. Abrir «Cuadre de los cinco rubros» e «Historial» para ver los movimientos. |

## Preguntas del jurado

**¿Encontraron corrupción?** Encontramos una repetición en datos publicados y servicios cuyo alcance conviene conciliar. Un registro repetido puede deberse a la publicación de datos. Los servicios pueden cubrir rutas, volúmenes o frentes distintos. Hace falta contrastar cada viaje con los soportes. No podemos atribuir intención, afirmar que hubo doble pago, adjudicarnos una primicia ni contabilizar un ahorro.

**¿Cuál fue el aporte de TypeSafe?** Se enviaron al [Playground de TypeSafe](https://console.typesafe.ai/playground) cuatro objetos de contrato sin nombres de proveedores ni importes. El modelo Jev 1.14.0 reconoció el servicio de cargue, transporte y disposición final dentro de una obra mayor, con una puntuación de 0,96 para la pregunta de coincidencia del servicio. Para los dos contratos de recolección dio 0,89. Para el desmonte en templos, usado como contraste, dio 0,07. El texto no individualiza las mismas cargas. [Preguntas y respuesta guardada](public/data/typesafe.json) · [Significado de Noul](https://docs.typesafe.ai/primitives/noul).

**¿Qué encontraron sobre precios?** El visor exige al menos dos referencias con la misma entidad, municipio, tipo, objeto e inicio y fin. De 83 contratos, 27 cumplen el filtro y ninguno supera el valor máximo de sus referencias. La comparación de importes totales no permite certificar que un precio unitario sea razonable. [Ejemplo con tres referencias](http://127.0.0.1:5173/visor.html?contrato=CO1.PCCNTR.9943925).

**¿Es el presupuesto oficial?** Las cifras contratadas y el cobro provienen de SECOP II. En el ensayo se reconstruye el paso previo a una asignación y se usan como base los valores contratados por entidad y la participación de cada rubro. Es una política de prueba, separada del visor público. Se puede importar un plan CSV documentado para un fondo común. El retiro de aportes, las verificaciones RUES y DIAN y la constancia de ejemplo son simulaciones. En producción harían falta permisos, validadores institucionales, identificación del receptor, una base transaccional y auditoría persistente.

**¿Dónde entra ClickHouse?** Los 83 contratos caben en memoria. A escala nacional, [ClickHouse](https://clickhouse.com/docs/intro) permitiría consultar series históricas de precios, proveedores y coincidencias entre entidades. Las reservas y los pagos necesitarían una operación transaccional para impedir que dos usuarios consuman el mismo cupo.

## Evidencia para mostrar

- [Plan de pagos del contrato 2026-09-124](https://www.datos.gov.co/resource/uymx-8p3j.json?id_del_contrato=CO1.PCCNTR.9994955&%24select=id_del_contrato,id_de_pago,numero_de_factura,valor_a_pagar,estado,fecha_real_de_pago,cufe). El corte del 12 de diciembre de 2026 conserva ambas filas en [el manifiesto](public/data/manifiesto.json).
- [Dos contratos de recolección](https://www.datos.gov.co/resource/jbjy-vk9h.json?%24select=id_contrato,referencia_del_contrato,proveedor_adjudicado,nombre_entidad,valor_del_contrato,valor_facturado,valor_pagado,fecha_de_inicio_del_contrato,fecha_de_fin_del_contrato,objeto_del_contrato&%24where=id_contrato%20in%20%28%27CO1.PCCNTR.9869727%27,%27CO1.PCCNTR.9994955%27%29). Vigencias coincidentes del 29 de septiembre al 30 de octubre de 2026, ambos inclusive.
- [Objeto del contrato municipal de demolición](https://www.datos.gov.co/resource/jbjy-vk9h.json?id_contrato=CO1.PCCNTR.9838100&%24select=id_contrato,referencia_del_contrato,objeto_del_contrato). El retiro de residuos forma parte del alcance. La [Alcaldía](https://centrodeinformacion.manizales.gov.co/sabes-hasta-cuando-estaran-habilitadas-las-rutas-especiales-de-recoleccion-de-escombros/) informó sobre rutas urbanas y rurales y distintos destinos.
- [Reto detallado del PNUD](https://hack.usecroma.com/retos/gasto-de-la-emergencia/md) y [entregables generales](https://latamgovtech.com/hackathon/retos#reconstruccion). El guion cabe en el intervalo recomendado de 60 a 90 segundos. Para la entrega se necesita un enlace accesible al jurado. La dirección local funciona en el equipo que ejecuta Tectra.
