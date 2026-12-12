# Manizales · Cómo leer los puntos de intervención

El visor vincula **11 lugares con 7 contratos** relacionados con el sismo del 10 de agosto de 2026. Cada marcador permite abrir el expediente que menciona ese lugar. La ubicación se aproxima a la escala que permite la evidencia disponible, desde un edificio hasta un barrio.

## Fuentes de cada punto

La columna «Contrato» enlaza al proceso de SECOP II. Los números corresponden al sufijo de `CO1.PCCNTR.`. Las coordenadas `(x, z)` están en metros del plano local de [sites.js](sites.js). Sirven para reproducir la vista y su redondeo no indica precisión topográfica.

| Punto | (x, z) | Contrato | Referencia y alcance |
| --- | --- | --- | --- |
| Edificio Bolívar · `bolivar` | (−77, 95) | [9868340][diagnostico] | Aproximación sobre la calle 21 entre las carreras 22 y 23 según el [informe de inspección de InfiManizales](https://infimanizales.com/wp-content/uploads/2026/09/INFORME-DE-INSPECCION-DE-EDIFICIO-BOLIVAR-1.pdf). |
| CIAC · `ciac` | (517, −53) | [9868340][diagnostico] | Aproximación sobre la carrera 21 entre las calles 29 y 30. [InfiManizales ubica el Centro Integrado de Atención al Ciudadano](https://infimanizales.com/negocio-2/gestion/ciac/) en la carrera 21 n.º 29-29. |
| Plaza de Mercado · `galeria` | (33, −400) | [9868340][diagnostico] | El objeto incluye los pabellones 1 a 4. La planta circular central permite ubicar el conjunto en el mapa, como muestra la [guía de Manizales, p. 52](https://feriademanizales.gov.co/wp-content/uploads/2025/12/Guia-de-Viaje-MZL-31-12-25-1.pdf#page=52). |
| Teatro Fundadores · `fundadores` | (791, −41) | [9868340][diagnostico] | Punto de interés del teatro en OpenStreetMap. [Informe de inspección del Teatro Fundadores](https://infimanizales.com/wp-content/uploads/2026/09/INFORME-DE-INSPECCION_TEATRO-FUNDADORES.pdf). |
| Chipre · `chipre` | (−827, −492) | [9868340][diagnostico] | El objeto solo dice «Chipre». La asociación con la [Torre Mirador de Chipre](https://www.openstreetmap.org/node/8821570343) es una **inferencia** apoyada en el [informe de inspección de InfiManizales, p. 8](https://infimanizales.com/wp-content/uploads/2026/09/INFORME-DE-INSPECCION-DE-TORRE-DE-CHIPRE-1.pdf#page=8). |
| Catedral Basílica · `catedral` | (19, 74) | [9868223][templos] | Punto de interés de la Catedral Basílica de Nuestra Señora del Rosario en OpenStreetMap. El desmonte corresponde al ángel de la torre sur. El punto representa el templo completo. |
| La Inmaculada · `inmaculada` | (593, 25) | [9868223][templos] | Punto de interés de la Basílica Menor de la Inmaculada Concepción en OpenStreetMap. El contrato se refiere a elementos de la cruz de la torre central. El punto representa el templo completo. |
| San Jorge · `sanjorge` | (1787, 197) | [9976579][sanjorge] | Tramo de la calle 46A en el barrio San Jorge, según la vía de OpenStreetMap. El objeto identifica la calle pero carece de número predial. |
| La Avanzada · `avanzada` | (413, −968) | [10126364][obra] y [10150739][interventoria] | Etiqueta de barrio «Avanzada» en OpenStreetMap. La obra y su interventoría corresponden a la Torre 46. La ubicación exacta de la torre queda por verificar. |
| Estambul · `estambul` | (−945, 1715) | [10156722][estambul] | Etiqueta del sector en OpenStreetMap. La Dirección Territorial de Salud de Caldas identifica un inmueble en comodato en el km 50 de la vía Panamericana. El marcador solo ubica el sector. |
| Belén · `belen` | (2762, 767) | [10172054][belen] | Etiqueta del barrio en OpenStreetMap. El objeto menciona un inmueble arrendado por la Dirección Territorial de Salud de Caldas sin precisar la dirección. |

## Cómo verificar las ubicaciones

1. Consultar el objeto completo en [SECOP II · Contratos electrónicos](https://www.datos.gov.co/d/jbjy-vk9h) por identificador de contrato. El [corte local](public/data/secop.json) conserva el texto en `object`, el enlace en `url` y los lugares asociados en `sites`. La selección manual está en `places` de [scripts/secop.mjs](scripts/secop.mjs). El domicilio del proveedor y la ciudad de la entidad se descartan como prueba de ubicación.
2. Contrastar el nombre o la dirección con las teselas vectoriales de [OpenFreeMap](https://openfreemap.org/), con el esquema de [OpenMapTiles](https://openmaptiles.org/) y datos de [© colaboradores de OpenStreetMap, ODbL](https://www.openstreetmap.org/copyright). Se revisaron los puntos de interés (`poi`), barrios (`place`), nombres de vías (`transportation_name`), numeración (`housenumber`) y contornos de edificios (`building`). Los informes de inspección ayudan a identificar inmuebles y no añaden gastos al corte.
3. Para repetir la revisión, usar la plantilla `tiles` de [manizales.json](public/data/manizales.json). La versión consultada fue `20261122_124456_pt`, nivel 14, columnas 4754 a 4757 y filas 7960 a 7961. [scripts/descargar.sh](scripts/descargar.sh) solicita la versión disponible en ese momento, que puede cambiar. Las etiquetas originales se consultan en las teselas, pues el archivo compacto del visor solo conserva parte de las capas.
4. Aplicar la proyección de [scripts/extraer.mjs](scripts/extraer.mjs). El origen es 5,06805° N y 75,51749° O. Se usa Web Mercator con escala local corregida por la latitud del origen. El eje X crece hacia el este y el eje Z hacia el sur. Los marcadores se fijaron manualmente y requieren revisión al cambiar la cartografía o el objeto contractual.

## Qué se puede concluir sobre el gasto

- Los cinco puntos del contrato 9868340 comparten un diagnóstico y la preparación de un presupuesto de reparación. La ejecución de esas reparaciones requiere evidencia adicional. Los dos templos también comparten un contrato. **Contar cada contrato una sola vez** por su identificador. Sin desglose documental no se pueden distribuir los montos entre sedes.
- El valor contratado, el facturado y el pagado son campos distintos. Un marcador no acredita un desembolso, una entrega ni la terminación de una obra. Un contrato sin referencia espacial suficiente se conserva a escala municipal. La ausencia de un punto tampoco demuestra gasto cero.
- El halo ayuda a navegar. Su radio no delimita el área intervenida, la zona afectada ni el alcance del dinero. Las observaciones satelitales constituyen una capa independiente. La cercanía a una señal de daño no demuestra que un contrato financie ese edificio.

[diagnostico]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.10788059&isFromPublicArea=True&isModal=true&asPopupView=true
[templos]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.10747193&isFromPublicArea=True&isModal=true&asPopupView=true
[sanjorge]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.10938151&isFromPublicArea=True&isModal=true&asPopupView=true
[obra]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.11142696&isFromPublicArea=True&isModal=true&asPopupView=true
[interventoria]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.11176354&isFromPublicArea=True&isModal=true&asPopupView=true
[estambul]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.11186636&isFromPublicArea=True&isModal=true&asPopupView=true
[belen]: https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.11207094&isFromPublicArea=True&isModal=true&asPopupView=true
