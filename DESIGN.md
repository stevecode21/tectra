---
name: Tectra
description: Portada y visor 3D de Manizales para seguir el gasto de la emergencia reportado en SECOP II.
colors:
  fg: "#ffffff"
  ink: "#0a0a0a"
  soft: "#bdbdbd"
  muted: "#a8a8a8"
  panel: "#101010f2"
  glass: "#101010df"
  marker: "#0c0c0ce8"
  field: "#1a1a1a"
  track: "#393939"
  line: "#ffffff26"
  warning: "#ffca62"
  warningSurface: "#382b14"
  critical: "#ff918b"
  criticalSurface: "#421e23"
  success: "#61e6ac"
  successSurface: "#103328"
  warningOnLight: "#804700"
  warningSurfaceLight: "#fff0cb"
  criticalOnLight: "#a51f32"
  criticalSurfaceLight: "#ffe3e3"
  successOnLight: "#076445"
  successSurfaceLight: "#dbf5e8"
typography:
  display:
    fontFamily: "Archivo, Arial, sans-serif"
    fontSize: "clamp(36px,3.1vw,46px)"
    fontWeight: 510
    lineHeight: 1.15
    letterSpacing: "-.04em"
  title:
    fontFamily: "Archivo, Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 515
    lineHeight: 1.17
    letterSpacing: "-.033em"
  body:
    fontFamily: "Archivo, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 425
    lineHeight: 1.45
  label:
    fontFamily: "Archivo, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 430
    lineHeight: 1.45
rounded:
  field: "10px"
  notice: "12px"
  button: "28px"
  layers: "45px"
  panel: "20px"
spacing:
  field: "11px"
  control: "11px 15px"
  inset: "clamp(20px,1.8vw,28px)"
  gutter: "24px"
components:
  primary:
    backgroundColor: "{colors.fg}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "5px 6px 5px 18px"
  secondary:
    backgroundColor: "#ffffff06"
    textColor: "{colors.fg}"
    rounded: "{rounded.button}"
    padding: "{spacing.control}"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.fg}"
    rounded: "{rounded.field}"
    padding: "{spacing.field}"
  nav-active:
    textColor: "{colors.fg}"
    height: "42px"
  marker:
    backgroundColor: "{colors.marker}"
    rounded: "{rounded.button}"
    padding: "9px 14px"
  layers:
    backgroundColor: "{colors.glass}"
    rounded: "{rounded.layers}"
    padding: "5px"
  balance:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.fg}"
    rounded: "{rounded.panel}"
    width: "clamp(346px,29vw,414px)"
  warning:
    backgroundColor: "{colors.warningSurface}"
    textColor: "{colors.warning}"
    rounded: "{rounded.notice}"
    padding: "13px 13px 13px 41px"
---

# Tectra

## Overview

La portada invita a seguir el dinero de la reconstrucción de Colombia. El visor muestra el alcance del piloto y conecta el mapa de Manizales con los contratos, las facturas, los pagos y sus soportes. Smart City OS de Riotters es la referencia de iluminación e interacción.

## Colors

La marca, los edificios y los controles mantienen una base neutra. La interfaz usa el color para destacar estados y siempre lo acompaña de cifras, texto, símbolos o patrones. [signals.css](signals.css) define variantes para fondos claros y oscuros.

- El verde identifica pagos reportados, cupo disponible y acciones completadas. Un expediente revisado que conserva alertas se mantiene en ámbar.
- El ámbar indica alertas por verificar, documentos pendientes y cobros aprobados sin pago reportado. Una alerta por sí sola no prueba una irregularidad.
- El rojo señala errores, bloqueos y rubros sin cupo. Las franjas diagonales distinguen los topes alcanzados en el simulador.
- En la capa satelital un círculo ámbar hueco señala daño posible y un rombo coral señala daño observado. La leyenda conserva los símbolos. Las observaciones requieren verificación en terreno.

## Typography

Archivo variable se usa en ambas superficies. El titular de portada se centra sobre el cielo en dos líneas y se adapta al ancho móvil. En el visor, los valores usan cifras tabulares y formato colombiano. El total se expresa en pesos con la sigla COP. La abreviatura «M» indica millones.

## Layout

El mapa ocupa la ventana. La cámara se centra en el espacio libre entre los controles y el panel derecho. La navegación se ubica arriba y el selector de capas abajo. El panel mide 334 px entre 961 y 1100 px de ancho y 318 px entre 761 y 960 px. Hasta 760 px, «Ver gasto» abre una hoja inferior de hasta 78 dvh.

## Elevation & Depth

Las sombras y la neblina dan profundidad a la maqueta. El fondo se desenfoca 16 px bajo los controles y 24 px bajo el panel. La cámara se acerca al centro al entrar. Con movimiento reducido, salta al destino y se desactivan las animaciones.

## Shapes

Una diagonal divide la T en dos piezas. Los iconos lineales de Lucide acompañan las acciones. Los botones principales son blancos, con texto oscuro y la flecha dentro de un círculo negro. Los campos tienen esquinas más cerradas que los paneles.

## Components

- **Portada.** Los trazos arquitectónicos recorren cinco paisajes ilustrativos. El Cable Aéreo y la Catedral de Manizales se intercalan con puentes, vivienda y escuelas. La franja inferior permite elegir la escena y pausar el recorrido. Los importes y recuentos pertenecen al desglose del piloto.
- **Mapa.** Una línea conecta cada rótulo con su ubicación aproximada. Al alejar la cámara o coincidir varios rótulos, se conserva un icono o un punto.
- **Balance.** Se destacan los pagos reportados. Debajo figuran lo contratado y lo facturado. Las barras segmentadas representan la participación de cada rubro en el valor contratado.
- **Control previo.** El ensayo muestra cada paso, el cupo y los motivos de bloqueo. Identificar los valores simulados y distinguirlos del presupuesto documentado.
- **Navegación.** Un subrayado identifica la sección activa y un contorno blanco señala el foco del teclado.

## Do's and Don'ts

- Mostrar la fecha y el alcance parcial del corte de SECOP II. Aclarar que Tectra agrupa los rubros.
- Mantener el importe por contrato cuando la fuente carezca de desglose por sede.
- Indicar que las alturas son aproximadas y las observaciones satelitales requieren verificación en terreno.
- Evitar interpretar la intensidad de la luz como medida del gasto o del daño.
- Explicar qué dato requiere revisión antes de atribuir una irregularidad.
