import {createElement,Map as MapIcon,ClipboardList,Info,Menu,MapPin,ChevronDown,LocateFixed,Box,Plus,Minus,RotateCcw,RotateCw,Wallet,Satellite,PanelRightOpen,PanelRightClose,House,HeartPulse,ChevronRight,ArrowLeft,TriangleAlert,ArrowUpRight,FileText,Church,Store,Building2,Theater,Database,Upload,Search,HardHat,ScanLine,HandHeart,BriefcaseBusiness,ChartPie,Download,Paperclip,ArrowRight,CircleCheck,ShieldAlert,X} from 'lucide'
import {normalize,summary,invoiceId,references} from './ledger.js'
import {sites} from './sites.js'
import {LockKeyhole} from 'lucide'
import {mark} from './entities.js'
import {officeActions} from './shell.js'
import {paymentTone,reviewTone,capacityTone} from './signals.js'
const icons={forward:ArrowRight,checked:CircleCheck,blocked:ShieldAlert,x:X,map:MapIcon,list:ClipboardList,info:Info,menu:Menu,pin:MapPin,down:ChevronDown,center:LocateFixed,box:Box,plus:Plus,minus:Minus,left:RotateCcw,right:RotateCw,wallet:Wallet,satellite:Satellite,panel:PanelRightOpen,close:PanelRightClose,health:HeartPulse,go:ChevronRight,back:ArrowLeft,warning:TriangleAlert,link:ArrowUpRight,doc:FileText,church:Church,store:Store,building:Building2,theater:Theater,database:Database,upload:Upload,search:Search,plan:ChartPie,download:Download,attach:Paperclip,
  Arrendamientos:House,'Obras y escombros':HardHat,'Evaluación técnica':ScanLine,'Respuesta y atención':HandHeart,'Reactivación económica':BriefcaseBusiness}
export const icon=n=>createElement(n==='lock'?LockKeyhole:icons[n]||FileText).outerHTML
export const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const btn=(key,label,cls='secondary')=>'<button class="'+cls+'" data-do="'+esc(key)+'">'+label+'</button>'
export const link=(url,label)=>'<a class="out" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+icon('link')+'</a>'
export const arrow=icon('go')
const cop=v=>v==null?'Sin dato':'$'+v.toLocaleString('es-CO')
const millions=v=>v>=1e6?'$'+(v/1e6).toLocaleString('es-CO',{maximumFractionDigits:2})+' M':cop(v)
const accent=tone=>tone?' class="tone" data-tone="'+tone+'"':''
const amount=(v,tone='')=>'<div class="amount"><span'+accent(tone)+'>'+cop(v)+'</span> <small>COP</small></div>'
const date=iso=>iso?new Date(iso.slice(0,10)+'T12:00Z').toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).replaceAll(' de ',' '):'Sin dato'
const dl=items=>'<dl>'+items.map(([k,v,tone])=>'<dt>'+esc(k)+'</dt><dd'+accent(tone)+'>'+esc(v)+'</dd>').join('')+'</dl>'
const line=(key,title,note,value='',tone='')=>btn(key,'<span><b>'+esc(title)+'</b><small'+accent(tone)+'>'+esc(note)+'</small></span><strong>'+esc(value)+'</strong>'+arrow,'line')
const alert=(msg,tone='warn')=>'<p class="notice" data-tone="'+tone+'">'+esc(msg)+'</p>'
const where=id=>sites.find(s=>s.id===id)
const entity=c=>c.entity.includes('INFI-MANIZALES')?'InfiManizales':c.entity.includes('TERRITORIAL')?'DTSC':'Municipio de Manizales'
const states=['Pagado','Aprobado','Enviado Por Proveedor']
const stateName=f=>['Pagado','Aprobado','Enviado'][states.indexOf(f.state)]||f.state
const label=f=>f.number||'Registro '+f.seq
const searchBar=(bills)=>'<div class="search">'+icon('search')+'<input type="search" aria-label="Buscar en los resultados" placeholder="'+(bills?'Factura, contrato o proveedor':'Contrato, lugar o proveedor')+'" autocomplete="off"></div><div id="results"></div>'
const searchKey=c=>[c.id,c.ref,c.vendor,c.object,c.title,c.entity,entity(c),c.category,...c.sites.map(s=>where(s).name)].join(' ')
const contractRows=rows=>rows.map(c=>line('contract:'+c.id,c.title,entity(c)+' · '+c.ref,millions(c.contracted))).join('')
const invoiceRows=(rows,byId,full=false)=>rows.map(f=>{
  const c=byId.get(f.contract)
  return line('invoice:'+invoiceId(f),full?c.title:label(f),stateName(f)+' · '+(full?label(f)+' · ':'')+c.ref,cop(f.amount),paymentTone(f))
}).join('')
const groupTotal=s=>dl([['Contratado',cop(s.contracted)],['Facturado',cop(s.billed)],['Pagado',cop(s.paid),s.paid?'good':'']])
const tabs=(values,selected,key)=>'<div class="tabs" role="group" aria-label="Filtrar resultados">'+values.map((v,i)=>btn(key+':'+i,v,i===selected?'current':'')).join('')+'</div>'
const count=(n,noun)=>n+' '+noun+(n===1?'':'s')
const empty='<p>Sin coincidencias. Prueba otra referencia.</p>'
const base='https://centrodeinformacion.manizales.gov.co/'
const acuerdo=base+'fondo-milagro-y-alcaldia-de-manizales-firman-convenio-para-la-reconstruccion/'
const upload=(id='')=>btn('office:'+id,icon('lock')+'Contrastar un documento','secondary')
const agencyBlock=c=>'<div class="agency-block">'+mark(c.entity)+'<span>'+esc(entity(c))+'<small>'+esc(c.city)+' · '+esc(c.category)+'</small></span></div>'
const citedPayments=f=>'https://www.datos.gov.co/resource/uymx-8p3j.json?'+new URLSearchParams({id_del_contrato:f.contract,id_de_pago:f.seq,$select:'id_del_contrato,id_de_pago,numero_de_factura,valor_a_pagar,estado,fecha_de_emision,fecha_de_recepcion,fecha_real_de_pago,cufe'})

export function views(ledger,caseData,work){
  const {meta,byId,byPayment,related}=ledger
  const {contracts,invoices,totals,alerts}=work||ledger
  const categories=work?[]:ledger.categories
  const withSites=contracts.filter(c=>c.sites.length)
  const paid=invoices.filter(f=>f.state==='Pagado')
  const bars=categories.map((c,i)=>{
    const share=c.contracted/totals.contracted*100
    const bar='<span class="bar" aria-hidden="true"><i style="width:'+share+'%"></i></span>'
    return btn('category:'+i,'<span class="pict">'+icon(c.name)+'</span><span class="rubro"><span><b>'+esc(c.name)+'</b><strong title="'+cop(c.contracted)+'">'+millions(c.contracted)+'</strong></span>'+bar+'</span>'+arrow,'category')
  }).join('')
  const orgLine=()=>work?'<div class="org-line">'+mark(work.org.id)+'<b>'+esc(work.org.short)+'</b>'+btn('sources','SECOP II · '+date(meta.through),'sub')+'</div>':''
  const alertLine=a=>{
    const f=byPayment.get(a.invoice),c=byId.get(a.contract)
    return btn(f?'invoice:'+a.invoice:'contract:'+a.contract,icon('warning')+
      '<span><b>'+esc(a.title)+'</b><small>'+esc(c.ref)+' · '+cop(f?f.amount:c.contracted)+'</small></span>'+arrow,'line alert-row')
  }
  function desk(){
    const {open,flagged,missing,submitted,submittedAmount,approved,approvedAmount,org}=work
    const row=(i,title,n,value)=>btn('state:'+i,'<span>'+esc(title)+' <small>'+n+'</small></span><b'+accent(n?(i===1?'good':'warn'):'')+'>'+cop(value)+'</b>'+arrow,'desk-state')
    const first=open[0]
    const issue=first&&(first.issues.length?'Con alertas':missing.includes(first)?'Falta recibido':'Por revisar')
    const type=first?.kind==='supplier'?'Proveedor':first?.kind==='receipt'?'Recibido':'Factura'
    const itemName=first?.fields.number?type+' '+first.fields.number:first?.files[0].name
    return `<div class="desk">
      ${btn('sources','SECOP II · Corte del '+date(meta.through)+icon('info'),'caption')}
      ${invoices.length?`<button class="desk-total" data-do="state:3">
        <span><span>${count(submitted.length,'cobro')} ${submitted.length===1?'enviado':'enviados'} por proveedor</span>
        <strong>${cop(submittedAmount)} <small>COP</small></strong></span>${arrow}</button>
        ${row(2,'Aprobados sin pago',approved.length,approvedAmount)}
        ${row(1,'Pagados',paid.length,totals.paid)}`:
        `<button class="desk-total" data-do="contracts"><span>${contracts.length} contratos<strong>${cop(totals.contracted)} <small>COP</small></strong></span>${arrow}</button><p>Sin cobros publicados para ${esc(org.short)} en este corte.</p>`}
      ${btn('mapped',icon('pin')+'<span>'+count(withSites.length,'contrato')+' con ubicación</span>'+arrow,'mapnote')}
      ${alerts.length?`<div class="section"><h3>Alertas de SECOP II</h3>${btn('alerts','Ver '+alerts.length+arrow,'sub')}</div>
      ${alerts.slice(0,2).map(alertLine).join('')}`:''}
      <div class="section"><h3>${icon('lock')} Bandeja privada</h3>
        <a class="sub" href="/funcionarios.html">${work.error?'Abrir':count(open.length,'pendiente')}${arrow}</a></div>
      ${work.error?'<p>La bandeja no está disponible. Vuelve a cargar para consultar tus expedientes.</p>':
        first?`<button class="line" data-office="" data-record="${esc(first.id)}"><span><b>${esc(itemName)}</b>
        <small class="tone" data-tone="${reviewTone(first)}">${esc(issue)}${first.contract?' · '+esc(byId.get(first.contract)?.ref):''}</small></span>${arrow}</button>`:''}
      ${open.length>1?`<small>${flagged.length} con alertas · ${missing.length} sin recibido</small>`:''}
      <div class="office-actions"><button data-office="">${icon('attach')}Adjuntar documento</button></div>
    </div>`
  }
  function dashboard(){
    if(work)return desk()
    return amount(totals.paid,totals.paid?'good':'')+
      btn('sources','SECOP II · Corte parcial del '+date(meta.through)+icon('info'),'caption')+
      btn('payments','Ver los '+paid.length+' pagos '+icon('forward'),'primary')+
      '<div class="overview">'+btn('contracts','<small>Contratado</small><b>'+cop(totals.contracted)+'</b>','')+
      btn('billed','<small>Facturado</small><b>'+cop(totals.billed)+'</b>','')+'</div>'+
      '<div class="section"><h3>Contratado por rubro</h3>'+btn('contracts','Ver contratos'+arrow,'sub')+'</div>'+bars+
      btn('mapped',icon('pin')+'<span>'+withSites.length+' contratos con ubicación</span>'+arrow,'mapnote')+
      btn('plan',icon('plan')+'<span>Consultar cupos por rubro</span>'+arrow,'mapnote')
  }
  function queueRows(filtered,bills){
    return filtered.map(row=>{
      const c=bills?byId.get(row.contract):row
      const f=bills?invoiceId(row):null
      const signal=alerts.find(a=>bills?a.invoice===f:a.contract===c.id)
      const records=(bills?work.byInvoice.get(f):work.byContract.get(c.id))||[]
      const pending=records.filter(r=>!r.reviewed&&!r.linkedTo).length
      const info=bills?stateName(row)+' · '+label(row)+' · '+c.ref:c.ref+' · '+c.category
      const action=(bills?'invoice:'+f:'contract:'+c.id)
      const note=signal?icon('warning')+esc(signal.title):pending?icon('attach')+pending+' por revisar':''
      return btn(action,'<span><b>'+esc(c.title)+'</b><small'+accent(bills?paymentTone(row):'')+'>'+esc(info)+'</small>'+
        (note?'<small class="queue-flag">'+note+'</small>':'')+'</span><strong>'+cop(bills?row.amount:c.contracted)+'</strong>'+arrow,'line')
    }).join('')
  }
  function listView(route,paint,onResults){
    const {view,id,filter=0}=route
    const bills=['invoices','payments','billed'].includes(view)
    const category=view==='category'?categories[+id]:null
    const heading=category?.name||({invoices:'Facturas y cobros',payments:'Pagos reportados',billed:'Facturación reportada',contracts:'Contratos'})[view]
    let data,above=''
    if(bills){
      data=view==='payments'?paid:view==='billed'?invoices.filter(f=>states.slice(0,2).includes(f.state)):
        invoices.filter(f=>!filter||f.state===states[filter-1])
      if(view==='payments')above=amount(totals.paid,totals.paid?'good':'')+(paid.every(f=>!byId.get(f.contract).sites.length)?'<p>Estos pagos corresponden a contratos sin ubicación precisa dentro de Manizales.</p>':'')
      else if(view==='billed')above=amount(totals.billed)+'<p>Incluye cobros pagados y aprobados. Los envíos del proveedor se consultan en Cobros.</p>'
      else above=(work?'':upload()+'<p class="hint">La carga de documentos requiere acceso de funcionario.</p>')+tabs(['Todos','Pagados','Aprobados','Enviados'],filter,'filter')
    }else{
      data=category?category.rows:filter===1?withSites:filter===2?contracts.filter(c=>c.paid):contracts
      if(category)above=groupTotal(category)+btn('plan',icon('plan')+'Consultar cupos','sub')
      else above=tabs(['Todos','En el mapa','Con pagos'],filter,'filter')
    }
    const tableState=view==='payments'?1:view==='invoices'?filter:0
    const tableUrl='/datos.html?v='+(bills?'cobros':'contratos')+(tableState?'&amp;estado='+['','pagados','aprobados','enviados'][tableState]:'')+(view==='billed'?'&amp;etapa=billed':'')
    const tableLink=work?'<a class="open-table" href="'+tableUrl+'">Abrir en Datos '+icon('forward')+'</a>':''
    const body=paint(heading,orgLine()+tableLink+above+(work&&bills?'<button data-office="" class="secondary">'+icon('attach')+'Adjuntar documento</button>':'')+searchBar(bills))
    const input=body.querySelector('input'),result=body.querySelector('#results')
    input.value=route.query||''
    input.oninput=()=>{
      route.query=input.value
      const q=normalize(input.value)
      const filtered=data.filter(r=>normalize(bills?[r.number,r.cufe,searchKey(byId.get(r.contract))].join(' '):searchKey(r)).includes(q))
      const places=filtered.flatMap(r=>(bills?byId.get(r.contract):r).sites)
      onResults([...new Set(places)])
      if(!work)filtered.sort(bills?(a,b)=>states.indexOf(a.state)-states.indexOf(b.state)||b.amount-a.amount:(a,b)=>b.paid-a.paid||b.contracted-a.contracted)
      const value=bills?filtered.reduce((s,f)=>s+f.amount,0):summary(filtered).contracted
      const text=bills?(view==='payments'?'pagados':view==='billed'?'facturados':work&&filter?['','pagados','aprobados','enviados'][filter]:null):'contratados'
      result.innerHTML='<small class="count">'+count(filtered.length,bills?'registro':'contrato')+(text?' · '+cop(value)+' '+text:'')+'</small>'+
        (filtered.length?work?queueRows(filtered,bills):bills?invoiceRows(filtered,byId,true):contractRows(filtered):q?empty:'<p>Sin registros en este corte para el filtro seleccionado.</p>')
    }
    input.oninput()
  }
  function contractSummary(c,site,invoices,notices){
    const miniBar=value=>'<span class="meter" aria-hidden="true"><i style="width:'+Math.min(100,c.contracted?value/c.contracted*100:0)+'%"></i></span>'
    const stages=[['Contratado',c.contracted],['Facturado',c.billed],['Pagado',c.paid]]
    const signal=f=>ledger.alerts.find(a=>a.invoice===invoiceId(f))
    return `<div class="contract-summary">
      <h3 class="heading">${esc(c.title)}</h3>
      <div class="org-line">${mark(c.entity)}<span>${esc(entity(c))}<small>${esc(c.category)}${site?' · '+esc(c.ref):''}</small></span></div>
      <div class="desk-stages">${stages.map(([k,v])=>'<div'+accent(k==='Pagado'&&v?'good':'')+'><span>'+k+'</span>'+miniBar(v)+'<b>'+cop(v)+'</b></div>').join('')}</div>
      ${c.sites.length>1?'<small>Valor conjunto para '+c.sites.length+' sedes. Sin desglose por sede.</small>':''}
      ${dl([['Proveedor',c.vendor||'Nombre omitido']])}
      ${notices.length?dl([['Firma',date(c.date)],['Terminación',date(c.end)]]):''}
      ${notices.map(a=>alert(a.note)).join('')}
      ${officeActions(work,c)}
      ${invoices.length?'<div class="section"><h3>Cobros</h3><small>'+invoices.length+'</small></div>'+
       invoices.map(f=>line('invoice:'+invoiceId(f),label(f),stateName(f)+(signal(f)?' · '+signal(f).title:''),cop(f.amount),signal(f)?'warn':paymentTone(f))).join(''):
        '<small>Sin cobros publicados en este corte.</small>'}
    </div>`
  }
  function contract(c,site){
    const invoices=related(c.id)
    const shared=c.sites.length>1
    const peers=references(c,ledger.contracts)
    const notices=ledger.alerts.filter(a=>a.contract===c.id&&!a.invoice)
    const overview=work?contractSummary(c,site,invoices,notices):'<p class="eyebrow">'+esc(c.category)+(site?' · '+esc(c.ref):'')+'</p><h3 class="heading">'+esc(c.title)+'</h3>'+
      (shared?'<p class="notice">Un contrato para '+c.sites.length+' lugares. SECOP II no desglosa el valor por sede.</p>':'')+
      groupTotal(c)+
      '<p class="hint">'+(c.paid?'Pago reportado por SECOP II.':'Sin pagos reportados en este corte.')+'</p>'+
      agencyBlock(c)+dl([['Proveedor',c.vendor||'Nombre omitido']])+
      (notices.length?dl([['Firma',date(c.date)],['Terminación',date(c.end)]]):'')+
      notices.map(a=>alert(a.note)).join('')+
      '<div class="section"><h3>Facturas y cobros</h3><small>'+count(invoices.length,'registro')+'</small></div>'+
      (invoices.length?invoiceRows(invoices,byId):'<small>Sin cobros publicados en este corte.</small>')
    return overview+
      (caseData&&[caseData.a.id,caseData.b.id,caseData.c.id].includes(c.id)?btn('evidence','Contrastar el retiro de escombros '+arrow):'')+
      (!work&&c.id==='CO1.PCCNTR.9900826'?btn('control','Ensayar control previo '+arrow):'')+
      link(c.url,'Abrir expediente en SECOP II')+(work?'':upload(c.id))+
      (c.sites.length?'<h3>Ubicación aproximada</h3><div class="locations">'+c.sites.map(s=>btn('site:'+s,icon('pin')+esc(where(s).name),s===site?'selected':'')).join('')+'</div>':'<p>Alcance municipal. El objeto no identifica una ubicación precisa.</p>')+
      (c.sites.includes('catedral')?'<details><summary>Otro aporte para la Catedral</summary><p>El Fondo Milagro anunció $1.000 millones para la Catedral el 3 de diciembre. El compromiso se registra aparte de este contrato.</p>'+link(acuerdo,'Convenio con el Fondo Milagro')+'</details>':'')+
      '<details><summary>Comparar importes en SECOP II</summary>'+
      (peers?dl([['Contrato actual',cop(c.contracted)],['Mediana de '+peers.peers.length+' referencias',cop(peers.median)]])+contractRows(peers.peers):
        '<p>Menos de dos referencias comparables en este corte.</p>')+
      '<p class="hint">Se exige coincidencia de entidad, municipio, tipo, objeto y fechas de inicio y fin. Confirmar cantidades y precios unitarios requiere revisar los anexos.</p></details>'+
      '<details><summary>Fechas y objeto del contrato</summary>'+dl([['Firma',date(c.date)],['Terminación',date(c.end)]])+'<p>'+esc(c.entity)+'</p><p>'+esc(c.object)+'</p><small>'+esc(c.id)+' · '+esc(c.status)+'</small></details>'
  }
  function invoice(f){
    const c=byId.get(f.contract)
    const notice=ledger.alerts.filter(a=>a.invoice===invoiceId(f)).map(a=>alert(a.note)).join('')
    const status=f.state==='Pagado'?'Pagado · '+date(f.paidOn):f.state==='Aprobado'?'Aprobado sin pago':'Enviado por proveedor'
    const overview=work?`<div class="contract-summary">
      <div class="org-line">${mark(c.entity)}<span>${esc(entity(c))}<small${accent(paymentTone(f))}>${esc(status)}</small></span></div>
      ${amount(f.amount,f.state==='Pagado'?'good':'')}
      ${dl([['Factura',label(f)],['Proveedor',c.vendor||'Nombre omitido'],['Emisión',date(f.issued)]])}
      ${notice}
      ${officeActions(work,c,f)}
      ${caseData?.f===f?btn('evidence','Ver cruce con TypeSafe '+arrow,'sub'):''}
      ${line('contract:'+c.id,c.title,'Contrato '+c.ref+' · '+c.category)}
      </div>`:'<p class="eyebrow">'+esc(stateName(f))+' · '+esc(label(f))+'</p>'+amount(f.amount,f.state==='Pagado'?'good':'')+
      (f.state==='Pagado'?'<p class="notice" data-tone="good">Pago reportado el '+date(f.paidOn)+'.</p>':
        '<p>'+esc(f.state==='Aprobado'?'Aprobado, sin pago reportado.':'Enviado por el proveedor. Aún no figura como aprobado ni pagado en este corte.')+'</p>')+
      notice+(caseData?.f===f?btn('evidence','Ver cruce con TypeSafe '+arrow):'')+line('contract:'+c.id,c.title,'Contrato '+c.ref+' · '+entity(c))+
      agencyBlock(c)+dl([['Proveedor',c.vendor||'Nombre omitido'],['Emisión',date(f.issued)],['Recepción de factura',date(f.received)],['ID de pago',f.seq]])
    return overview+'<details><summary>Soportes y CUFE</summary>'+(work?dl([['Recepción de factura',date(f.received)],['ID de pago',f.seq]]):'')+
      '<p>La recepción de una factura no acredita la entrega del bien o servicio. Este conjunto no incluye el acta ni el archivo original de la factura.</p><small>CUFE</small><p class="code">'+esc(f.cufe||'Sin código verificable en este corte')+'</p>'+btn('export:'+invoiceId(f),icon('download')+'Descargar datos del cobro')+'</details>'+
      link(citedPayments(f),'Ver registro en Datos Abiertos')+link(c.url,'Abrir expediente en SECOP II')+(work?'':upload(c.id))
  }
  function alertList(){
    if(work)return orgLine()+(alerts.length?alerts.map(alertLine).join('')+
      '<p class="hint">Verifica cada señal con el documento original. Los valores corresponden al registro asociado.</p>':'<p>Sin alertas de tu entidad en este corte.</p>')
    return (caseData?btn('evidence',icon('blocked')+'<span><b>Retiro de escombros</b><small>Ver cruce con TypeSafe y probar el bloqueo</small></span>'+icon('forward'),'line featured'):'')+'<p>Son señales para revisar en la fuente. Por sí solas no prueban irregularidades.</p>'+
      alerts.map(a=>line(a.invoice?'invoice:'+a.invoice:'contract:'+a.contract,a.title,'Contrato '+byId.get(a.contract).ref+(a.invoice?' · '+label(byPayment.get(a.invoice)):''))).join('')+
      '<p class="hint">Se revisan registros repetidos, fechas inconsistentes y diferencias entre lo contratado, facturado y pagado.</p>'
  }
  return {dashboard,listView,contract,invoice,alertList}

}

export function siteView(s,rows){
  return '<p>Manizales · Ubicación aproximada</p>'+groupTotal(summary(rows))+'<h3>Contratos en el sector</h3>'+contractRows(rows)
}
export function sources(meta){
  return `<h3>Sismo del 10 de agosto de 2026</h3>
    <p>${meta.count} de ${meta.candidates} contratos revisados. Las cifras cubren al Municipio de Manizales, InfiManizales y obras locales de la Dirección Territorial de Salud de Caldas. El objeto debe mencionar la emergencia y su fecha.</p>
    <p>Consulta del ${date(meta.through)}. SECOP II actualizó los datos de contratos el ${date(meta.sourceUpdated)} y los del plan de pagos el ${date(meta.paymentSource.sourceUpdated)}. El visor usa una copia local.</p>
    ${link(meta.source,'SECOP II · Contratos electrónicos')}
    ${link(meta.paymentSource.source,'SECOP II · Plan de pagos')}
    <details><summary>Cómo se calcularon las cifras</summary>
    <p>Los contratos se cuentan una sola vez, incluso si incluyen varias sedes. Se excluyen, entre otros, convenios que podrían duplicar las transferencias entre entidades.</p>
    <p>${meta.paymentSource.raw} filas del plan de pagos dan ${meta.paymentSource.unique} registros únicos por contrato e ID de pago. Lo aprobado y lo pagado suman lo facturado en este corte. Solo «Pagado» cuenta como desembolso.</p>
    <p>Un cero significa que SECOP II no reporta un importe en ese campo. Los rubros y los títulos cortos son agrupaciones de Tectra. M indica millones de pesos.</p>
    <p>${esc(meta.attribution)}</p>${link(meta.licenseUrl,'Licencia CC BY-SA 4.0')}
    ${link('/data/manifiesto.json','Criterios y exclusiones (JSON)')}${link('/data/secop.json','Contratos del corte (JSON)')}${link('/data/plan-pagos.json','Plan de pagos del corte (JSON)')}</details>
    <h3>Otras fuentes</h3><p>Las siguientes cifras tienen fechas y alcances distintos. Se presentan por separado para evitar contar dos veces el mismo gasto.</p>
    <details><summary>Alcaldía de Manizales</summary><p>El 19 de octubre informó $15.933 millones en 28 contratos y adiciones. Incluye obligaciones y pagos.</p>
    ${link(base+'alcaldia-de-manizales-entrega-balance-financiero-al-concejo-de-manizales-tras-el-sismo-del-10-de-agosto/','Balance ante el Concejo')}</details>
    <details><summary>Fondo Milagro</summary><p>El convenio del 3 de diciembre compromete $18.000 millones para demoliciones. Incluye $1.000 millones para la Catedral. Un compromiso no acredita un giro.</p>${link(acuerdo,'Convenio con la Alcaldía')}</details>
    <details><summary>Cruz Roja Caldas</summary><p>La Alcaldía reportó $71.041.000 entregados en subsidios de arrendamiento a 199 personas al 17 de agosto. Sin conciliación individual con las facturas de SECOP II.</p>
    ${link(base+'en-la-sede-de-la-cruz-roja-seccional-caldas-ya-se-entregan-los-subsidios-de-arrendamiento/','Reporte de entregas')}</details>
    <details><summary>Aportes privados</summary><p>El 31 de agosto la Alcaldía reportó 5,5 toneladas de donaciones de TP. No se les atribuye un valor monetario.</p>${link(base+'55-toneladas-de-solidaridad-llegaron-a-manizales-para-acompanar-a-las-familias-afectadas-por-el-sismo/','Aportes en especie')}</details>
    <details><summary>SIIF Nación</summary><p>Registra la ejecución del Presupuesto General de la Nación. No se identificó una referencia que permita conciliar giros nacionales únicos con estos contratos municipales.</p>${link('https://www.minhacienda.gov.co/siif/siif-nacion/informacion-general','Ministerio de Hacienda')}</details>
    ${btn('plan',icon('plan')+'Contrastar con un plan de cupos')}${btn('info','Fuentes del mapa')}`
}
export function planView(history){
  const plan=history.at(-1)
  const result=plan?'<p class="eyebrow">Aportes del archivo local</p>'+amount(plan.total)+
    plan.rows.map(r=>'<section><h3>'+esc(r.category)+' · '+r.percent+' %</h3>'+
    dl([['Tope',cop(r.limit)],['Contratado',cop(r.assigned)],['Disponible',cop(r.available),capacityTone(r)]])+
    (!r.available?alert('Sin cupo para nuevas asignaciones.'+(r.excess?' Exceso de '+cop(r.excess)+'.':''),'bad'):'')+'</section>').join('')+
    '<details><summary>Versiones en esta sesión</summary>'+history.map((p,i)=>'<h3>Versión '+(i+1)+' · '+cop(p.total)+'</h3><p>'+p.sources.map(esc).join('<br>')+'</p><small>'+p.rows.map(r=>esc(r.category)+' '+r.percent+' %').join(' · ')+'</small>').join('')+'</details>':
    '<h3>Falta el plan de aportes y topes</h3><p>SECOP II registra contratos y pagos. Para calcular cuánto se puede asignar hace falta el presupuesto aprobado para estos mismos contratos.</p>'
  return (plan?btn('applyPlan','Usar este plan en el ensayo '+arrow,'primary'):btn('control','Ensayar con contratos de SECOP II '+arrow))+result+btn('csv',icon('lock')+(plan?'Actualizar plan':'Importar plan CSV'),'primary drop')+btn('template',icon('download')+'Descargar plantilla')+
    '<details><summary>Cómo preparar la hoja</summary><p>Incluye un aporte consolidado por entidad en pesos y un tope porcentual entero por rubro. Los topes deben sumar 100 %. Indica la fuente y referencia de cada fila.</p><p>Cada versión reemplaza el plan completo y recalcula los topes. El disponible descuenta lo contratado una sola vez. Verifica que los rubros coincidan.</p></details><p class="hint">Cálculo local orientativo. El archivo no modifica las cifras públicas ni autoriza gastos. Se descarta al recargar.</p>'
}
