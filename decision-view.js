import {btn,esc,icon,link,arrow} from './controls.js'
import {invoiceId} from './ledger.js'
import {capacityTone} from './signals.js'
const money=value=>'$'+value.toLocaleString('es-CO')
const percent=value=>value.toLocaleString('es-CO',{maximumFractionDigits:2})+' %'
const summary=rows=>'<dl>'+rows.map(([name,v])=>'<dt>'+esc(name)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'
const more=(name,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+esc(name)+'</summary>'+body+'</details>'
const action=(target,name,primary=false)=>btn(target,esc(name)+(primary?icon('forward'):''),primary?'primary':'secondary')
const field=(name,value)=>'<span>'+esc(name)+'</span><strong>'+esc(value)+'</strong>'
const pct=n=>percent(100*n)
const signal=(name,n)=>'<div class="signal">'+field(name,pct(n))+'</div>'
const ref=(c,title)=>btn('contract:'+c.id,'<span>'+esc(title)+'<small>'+esc(c.ref)+'</small></span>'+arrow,'line')
const municipio='https://centrodeinformacion.manizales.gov.co/sabes-hasta-cuando-estaran-habilitadas-las-rutas-especiales-de-recoleccion-de-escombros/'
export function evidenceView(e,attempt){
  if(!e)return '<p>El corte actual no permite reproducir este caso. Consulta las alertas vigentes.</p>'+action('alerts','Ver alertas')
  const {a,b,c,d,pair,f,scores,candidates,record}=e
  const blocked=attempt&&!attempt.ok
  const compare= scores?`
    <div class="section"><h3>¿Incluyen el mismo servicio?</h3></div>
    <p class="hint">TypeSafe · ${esc(record.response.model)} · resultado guardado</p>
    <p>¿Qué contratos municipales incluyen cargue, transporte y disposición final, como el de InfiManizales?</p>
    ${signal('Demolición de edificios',scores.A_C)}
    ${signal('Recolección de escombros',scores.B_C)}
    ${signal('Desmonte en dos templos',scores.D_C)}
    <p class="hint">Jev estima si cada par describe ese servicio. La cifra no indica probabilidad de corrupción.</p>
    ${candidates.some(x=>x.contract.id===a.id)?'<p class="notice" data-tone="warn">La demolición también incluye el retiro. Verifica el origen de cada carga antes de aprobar el cobro.</p>':''}
    ${more('Ver comparación y fuentes',
      '<p>El análisis usa cuatro objetos seleccionados. Tectra prioriza coincidencias desde el 80 % cuando se cruzan municipio y vigencia. El umbral es una regla de prueba.</p>'+
      ref(c,'C · InfiManizales')+ref(a,'A · Demolición')+ref(b,'B · Recolección')+ref(d,'D · Desmonte en templos')+
      '<p>¿Se identifica el mismo lote por origen, fecha y cantidad? Jev dio '+pct(scores.mismo_lote)+' a «sí». Hace falta revisar los soportes de ejecución.</p>'+
      link('/data/typesafe.json','Preguntas y respuesta de TypeSafe')+link('https://docs.typesafe.ai/primitives/noul','Cómo interpretar Noul'))}`:
    '<p>El contenido del corte cambió o falta la respuesta de TypeSafe. Solo se muestran las coincidencias verificables por reglas.</p>'
  const raw='https://www.datos.gov.co/resource/uymx-8p3j.json?'+new URLSearchParams({
    id_del_contrato:f.contract,id_de_pago:f.seq,$select:'id_del_contrato,id_de_pago,numero_de_factura,valor_a_pagar,estado,fecha_real_de_pago,cufe'})
  return `<div class="review">
    <p class="eyebrow">Manizales · Retiro de escombros</p>
    <h3 class="heading">Dos registros, un solo cobro</h3>
    <div class="amount">${money(f.amount)} <small>COP</small></div>
    <p>${esc(c.ref)} · ${esc(f.state==='Enviado Por Proveedor'?'Enviado por el proveedor':f.state)}. ${!f.paidOn&&!c.paid?'Sin pago reportado.':'Verificar pagos en la fuente.'}</p>
    <div class="trace">${e.copies.map((row,i)=>'<div class="signal">'+field('Fila '+(i+1)+' · ID '+row.seq,'CUFE '+row.cufe.slice(0,6)+'…'+row.cufe.slice(-6))+'</div>').join('')}</div>
    ${blocked?'<div role="status" class="notice" data-tone="bad"><b>Segunda entrada bloqueada</b><br>El ID de pago y el CUFE ya existen. Queda un cobro en revisión y ningún giro de Tectra.</div>':action('retry','Probar segunda entrada',true)}
    <p class="hint">Ensayo local. La repetición puede haberse originado en la publicación de los datos.</p>
    ${link(raw,'Comprobar las filas en Datos Abiertos')}
    <p>El Municipio e InfiManizales contrataron al mismo proveedor con idéntico objeto y <b>${pair.days} días de vigencia en común</b>.</p>
    ${more('Contratos y soportes por verificar',
      ref(b,'Municipio · '+money(b.contracted))+ref(c,'InfiManizales · '+money(c.contracted))+
      '<p>'+esc(b.vendor)+' · '+esc(pair.start)+' a '+esc(pair.end)+'. Los valores son contractuales.</p>'+
      '<p>Los trabajos pueden corresponder a rutas, residuos o volúmenes diferentes. Cruza los tiquetes de báscula con las actas de cada recorrido. Los objetos no acreditan que se haya cobrado dos veces el mismo viaje.</p>'+
      link(municipio,'Rutas y destinos según la Alcaldía')+action('invoice:'+invoiceId(f),'Abrir el cobro'))}
    ${compare}
    ${action('control','Ensayar el control previo',true)}
  </div>`
}
function cap(row){
  const flag=row.excess?'Exceso':row.available?'Disponible':'Cupo agotado'
  return `<div class="limit" data-tone="${capacityTone(row)}">
    <div class="signal">${field(row.category,percent(row.percent))}</div>
    <div class="bar"><i style="width:${row.limit?Math.min(100,100*row.assigned/row.limit):row.assigned?100:0}%"></i></div>
    ${summary([['Tope',money(row.limit)],['Asignado',money(row.assigned)],[flag,money(row.excess||row.available)],['Facturado',money(row.billed)],['Pago de ensayo',money(row.paid)]])}
  </div>`
}
function controls(s){
  const {registered,reserved,invoiced,receipt,released,invoice,contract}=s
  if(!registered)return action('trial:register','Inscribir y validar proveedor',true)+
    more('Otras verificaciones',action('trial:late','Probar inscripción tardía')+action('trial:missing','Probar verificación incompleta'))
  if(!reserved)return action('trial:reserve','Intentar asignar '+money(contract.contracted),true)
  if(!invoiced)return action('trial:invoice','Cargar '+invoice.number+' de SECOP II',true)+action('office:'+contract.id,'Revisar factura en la bandeja privada')
  if(!receipt)return action('trial:receipt','Simular constancia de entrega',true)+action('office:'+contract.id,'Abrir bandeja privada')+action('trial:release','Intentar pago sin constancia')+action('trial:invoice','Intentar repetir factura')
  if(!released)return action('trial:release','Comprobar pago de ensayo',true)+action('trial:invoice','Intentar repetir factura')
  return action('trial:invoice','Intentar repetir factura',true)+action('evidence','Examinar el caso de escombros')
}
export function trialView(s,openFunding=false){
  if(!s)return '<p>Este corte no contiene el contrato y el cobro necesarios para el ensayo.</p>'
  const {contract,invoice,row,last}=s
  const stage=!s.registered?0:!s.reserved?1:!s.invoiced?2:!s.receipt?3:!s.released?4:5
  const municipal=s.actors.find(a=>a.id==='municipio')
  const statuses=['Inscribir al proveedor','Comprobar cupo','Verificar la factura','Comprobar la entrega','Revisar el giro','Pago de ensayo conciliado']
  const change=(actor,title)=>action('fund:'+actor.id,title)
  const alternate=s.rows.find(r=>r.category==='Obras y escombros')
  return `<div class="review">
    <p class="eyebrow">Simulación local · Sin giros reales</p>
    <h3 class="heading">${statuses[stage]}</h3>
    <div class="steps" aria-label="${stage} de 5 etapas completadas">${[1,2,3,4,5].map(i=>'<i class="'+(i<=stage?'done':'')+'"></i>').join('')}</div>
    <p class="hint">InfiManizales · ${esc(contract.ref)}<br><b>${esc(contract.vendor)}</b> · ${money(contract.contracted)}</p>
    ${stage>=2?'<div class="signal">'+field(invoice.number,money(invoice.amount))+'</div>':''}
    ${last.type==='start'||last.type==='reset'?'<p>Repite un contrato ya pagado. El ensayo usa valores de SECOP II, topes de prueba y verificaciones simuladas de RUES y DIAN.</p>':
      '<div role="status" class="notice" data-tone="'+(last.ok?'good':'bad')+'">'+(last.ok?'':'<b>Operación bloqueada</b><br>')+esc(last.message)+'</div>'}
    ${controls(s)}
    ${municipal?change(municipal,municipal.active?'Retirar aporte municipal':'Restituir aporte municipal'):''}
    ${cap(row)}
    ${more('Aportes y topes · '+money(s.total),
      '<p class="hint">'+(s.documented?'Plan CSV local. Comprueba los soportes de cada aporte.':'Los topes de prueba se calculan según la distribución por rubro del valor contratado en el piloto. No representan el presupuesto oficial.')+'</p>'+
      s.actors.map(a=>btn('fund:'+a.id,'<span>'+esc(a.name)+'<small>'+money(a.amount)+'</small></span><strong>'+(a.active?'Retirar':'Incluir')+'</strong>','line')).join('')+
      '<p>Transfiere un punto porcentual entre '+esc(row.category)+' y '+esc(alternate.category)+'.</p>'+
      action('trial:reduce','Pasar 1 punto a Obras')+action('trial:increase','Pasar 1 punto a Respuesta')+
      action('plan','Importar plan documentado'),openFunding)}
    ${more('Cuadre de los cinco rubros',summary([['Aportes',money(s.total)],['Asignado',money(s.assigned)],['Facturado',money(s.billed)],['Pagado',money(s.paid)],['Exceso global',money(s.excess)]])+s.rows.map(cap).join(''))}
    ${more('Proveedor y soportes',
      '<p>'+esc(contract.vendor)+'. El ensayo representa la revisión de existencia legal, RUT, beneficiarios finales, experiencia y antecedentes. Ninguna consulta se realiza en registros oficiales.</p>'+
      summary([['Verificación simulada',s.registered?'Completa':'Pendiente'],['Inscripción',s.late?'Tardía':s.registered?'Ordinaria':'Pendiente'],['Límite de ensayo',money(s.vendorLimit)],['DIAN simulada',s.dian?'Completa':'Pendiente'],['Constancia',s.receipt?s.receiptProof.simulated?'Simulada':'Archivo local':'Pendiente']])+
      '<p class="hint">En inscripción tardía el límite del ensayo se reduce al valor del primer cobro. La constancia original no figura en esta tabla de SECOP II.</p>'+
      ref(contract,'Abrir el contrato original')+link(contract.url,'Expediente oficial'))}
    ${more('Historial · '+s.log.length+(s.log.length===1?' evento':' eventos'),action('exportLog','Descargar bitácora JSON')+'<p class="hint">Se registra en esta pestaña. Descarga una copia antes de cerrarla. El reinicio conserva la bitácora.</p>'+
      [...s.log].reverse().map(l=>'<p><small>'+esc(new Date(l.at).toLocaleString('es-CO'))+'</small><br>'+esc(l.message)+'</p>').join(''))}
    ${action('trial:reset','Reiniciar ensayo')}
  </div>`
}

const day=iso=>Date.parse(iso)/86400000
const date=iso=>new Date(iso+'T12:00Z').toLocaleDateString('es-CO',{day:'numeric',month:'short',timeZone:'UTC'}).replace(' de ',' ')
export function comparisonFigure({b,c,pair}){
  const start=Math.min(day(b.start),day(c.start))
  const span=Math.max(day(b.end),day(c.end))+1-start
  const width=days=>(100*days/span)+'%'
  const lane=(row,title)=>{
    const left=width(day(row.start)-start)
    const length=width(day(row.end)-day(row.start)+1)
    const common=width(day(pair.start)-start)
    return `<button class="lane" data-do="contract:${esc(row.id)}">
      <span>${esc(title)}<small>${date(row.start)} – ${date(row.end)}</small></span>
      <span class="rail"><i style="left:${left};width:${length}"></i><i class="match" style="left:${common};width:${width(pair.days)}"></i></span>
    </button>`
  }
  return `<figcaption>Vigencias en SECOP II · 2026</figcaption>
    <h3>${pair.days} días en común</h3>
    ${lane(b,'Municipio de Manizales')+lane(c,'InfiManizales')}
    <small class="legend">Coincidencia del ${date(pair.start)} al ${date(pair.end)}</small>`
}
export function trialFigure(s){
  return `<figcaption>Simulación · Cupo por rubro</figcaption>
    <h3>${s.rows.some(r=>r.excess)?'Revisar topes':'Asignación frente al tope'}</h3>
    ${s.rows.map(r=>{
      const ratio=r.limit?100*r.assigned/r.limit:r.assigned?100:0
      const label=r.excess?'Exceso':!r.available?'Sin cupo':percent(ratio)
      return '<div class="fund-row" data-tone="'+capacityTone(r)+'"><span>'+esc(r.category)+'</span><span class="rail"><i style="width:'+Math.min(100,ratio)+'%"></i></span><b>'+label+'</b></div>'
    }).join('')}
    <small>${s.documented?'Plan importado':'Base de ensayo'} · ${money(s.total)} COP</small>`
}
