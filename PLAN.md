# Cupos con un plan documentado

SECOP II permite conocer importes contratados, facturados y pagados. Para calcular un cupo también hacen falta los aportes y porcentajes aprobados para el mismo conjunto de contratos y la misma fecha de corte. Sin ese documento, el saldo presupuestal queda sin determinar.

1. Descarga la plantilla del visor. Conserva los nombres de los rubros.
2. Agrega una fila de tipo `aporte` por cada actor. Consolida sus aportes vigentes en pesos colombianos enteros.
3. Completa una fila de tipo `tope` por cada rubro. Los porcentajes deben ser enteros y sumar 100.
4. Cita el soporte y su corte o referencia en cada fila. Guarda el CSV en UTF-8 y cárgalo. Para un cambio, importa el plan completo actualizado, con su nueva referencia. No cargues solo la diferencia.

| Columna | Contenido |
| --- | --- |
| `tipo` | `aporte` o `tope`. |
| `nombre` | Entidad aportante o rubro exacto de la plantilla. |
| `valor` | COP por aportante o porcentaje del rubro. Sin decimales, signos ni separadores de miles. El cero debe escribirse explícitamente. |
| `fuente` | Documento que respalda el dato o motivo documentado del cambio. También admite el encabezado `motivo`. |
| `referencia` | Identificador del soporte o fecha de corte. También admite el encabezado `corte`. |

El CSV acepta punto y coma o coma entre columnas. Usa comillas dobles para campos que incluyan el separador. El importador comprueba el formato y las sumas. La autenticidad del documento y la correspondencia entre sus rubros y los de Tectra requieren revisión humana.

## Cómo se calcula

El cupo de cada rubro es la suma de aportes multiplicada por su porcentaje. Los pesos indivisibles se distribuyen por mayores restos, con desempate según el orden de los rubros en el conjunto de contratos. Cada contrato cuenta una sola vez, aunque mencione varios sitios. Se usa el valor contratado de los registros seleccionados, sin volver a sumar facturas ni pagos.

El disponible del rubro es su cupo menos lo contratado, con piso en cero. Si disminuyen los aportes y lo contratado supera el nuevo límite, se conserva el valor histórico y se muestra el exceso. En ese rubro no queda cupo para asignar. El cálculo es local y orientativo. No modifica SECOP ni autoriza pagos.

La plantilla y el cálculo se generan con `planTemplate(contracts)` y `parsePlan(text, contracts)` en [plan.js](plan.js). Ejecuta `node --test plan.test.js` para verificar el modelo.
