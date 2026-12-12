import {createPreflight,stepPreflight} from './preflight.js'
import {evidence,ingest} from './typesafe.js'
import {evidenceView,trialView,comparisonFigure,trialFigure} from './decision-view.js'
import {startShell,setActive,openOffice,localOffice} from './shell.js'
import {loadLedger} from './workspace.js'
import {views,esc,btn,icon,arrow,link,sources,siteView,planView} from './controls.js'
import {planTemplate,parsePlan} from './plan.js'
import {startMap} from './city.js'
import {agency,mark} from './entities.js'
import {sites} from './sites.js'

const $=s=>document.querySelector(s)
const panel=$('#panel')
const isMobile=()=>innerWidth<=760
const locationById=id=>sites.find(s=>s.id===id)
const stack=[{view:'home'}],plans=[]
const current=()=>stack.at(-1)
const damageViews=['damage','point']
let trial,caseData,latestCSV
let map,ledger,ui,work,toastTimer,damageFilter='all',fileJob=0
for(const el of document.querySelectorAll('[data-icon]'))el.outerHTML=icon(el.dataset.icon)
const markers=sites.map(s=>{
  const b=document.createElement('button')
  b.className='marker'
  b.dataset.do='site:'+s.id
  b.hidden=true
  b.title=s.name+' · '+s.work
  b.setAttribute('aria-label',b.title)
  b.innerHTML='<span class="chip">'+icon(s.icon)+'<span><b>'+esc(s.name)+'</b><small>'+esc(s.work)+'</small></span></span><span class="stem"></span>'
  $('#markers').append(b)
  return b
})
function toast(message){
  const node=$('#toast')
  node.hidden=false
  node.textContent=message
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>node.hidden=true,5300)
}
function expand(){
  document.body.classList.remove('compact')
  if(isMobile())panel.classList.add('sheet')
  if(document.activeElement===$('#restore'))$('.paneltitle h2')?.focus({preventScroll:true})
  map?.resize()
}
function collapse(){
  const returnFocus=panel.contains(document.activeElement)
  panel.classList.remove('sheet')
  document.body.classList.add('compact')
  if(returnFocus)$('#restore').focus({preventScroll:true})
  map?.resize()
}
function paint(title,html,main=false){
  const mode=current().view
  panel.dataset.view=mode
  panel.innerHTML='<div class="paneltitle">'+(main?(work?mark(work.org.id):''):btn('back',icon('back'),'icon back'))+'<h2 tabindex="-1">'+esc(title)+'</h2>'+btn('fold',icon('x'),'icon fold')+'</div><div id="body">'+html+'</div>'
  $('.fold').setAttribute('aria-label','Minimizar panel')
  $('.back')?.setAttribute('aria-label','Volver')
  setActive(({evidence:'alerts',site:'home',damage:'home',point:'home',contract:'contracts',category:'contracts',payments:'invoices',billed:'invoices',invoice:'invoices'})[mode]||mode)
  const satellite=damageViews.includes(mode)
  $('#damage-key').hidden=!satellite
  for(const b of document.querySelectorAll('#switch button')){
    const selected=b.dataset.do===(satellite?'damage':'home')
    b.classList.toggle('active',selected)
    b.setAttribute('aria-pressed',String(selected))
  }
  for(const button of panel.querySelectorAll('.tabs button,.filter,.locations button'))
    button.setAttribute('aria-pressed',String(button.matches('.current,.chosen,.selected')))
  for(const note of panel.querySelectorAll('.notice')){
    const symbol=({bad:'blocked',warn:'warning',good:'checked'})[note.dataset.tone]||'info'
    note.insertAdjacentHTML('afterbegin',icon(symbol))
  }
  $('#restore span').textContent=mode==='home'?work?'Mi gestión':'Ver gasto':mode==='damage'?'Señales':'Ver detalle'
  return $('#body')
}
function render(focusMap=true,refresh=false){
  const route=current(),{view,id}=route
  // Los enlaces públicos se pueden compartir. Se excluyen búsquedas y archivos personales.
  const query=({evidence:'?evidencia',control:'?control',site:'?lugar='+id,contract:'?contrato='+id,invoice:'?cobro='+id,payments:'?pagos',
    info:'?ayuda',plan:'?cupos',sources:'?fuentes',alerts:'?alertas',contracts:'?contratos',invoices:'?facturas'})[view]||''
  if(location.search!==query)history.replaceState(null,'',location.pathname+query)
  const onMap=damageViews.includes(view)
  if(!refresh){
    if(view==='home'&&isMobile())collapse()
    else expand()
  }
  const site=view==='site'?locationById(id):null
  const contract=view==='contract'?ledger.byId.get(id):view==='invoice'?ledger.byId.get(ledger.byPayment.get(id).contract):null
  const scoped=['evidence','control'].includes(view)?[]:site?[id]:contract?.sites??null
  map?.setLayer(onMap,site?.id,scoped,damageFilter)
  if(focusMap){
    if(site)map?.fly({x:site.x,z:site.z,d:505,p:.65})
    else if(contract?.sites.length===1){
      const {x,z}=locationById(contract.sites[0])
      map?.fly({x,z,d:535,p:.65})
    }else if(contract?.sites.length>1)map?.fitSites(contract.sites)
    else if(view==='contracts'&&route.filter===1)map?.fitSites((work||ledger).contracts.flatMap(c=>c.sites))
    else if(view==='home'||view==='contracts'||view==='category')map?.home()
  }
  if(view==='home')paint(work?work.org.short:'Pagos reportados',ui.dashboard(),true)
  else if(view==='site'){
    const rows=ledger.contracts.filter(c=>c.sites.includes(id))
    paint(site.name,rows.length===1?ui.contract(rows[0],id):siteView(site,rows))
  }
  else if(view==='contract')paint('Contrato '+contract.ref,ui.contract(contract))
  else if(view==='invoice')paint('Detalle del cobro',ui.invoice(ledger.byPayment.get(id)))
  else if(['contracts','invoices','category','payments','billed'].includes(view))ui.listView(route,paint,ids=>map?.setLayer(false,null,ids))
  else if(view==='control'){
    if(!trial)trial=beginTrial()
    paint('Control previo',trialView(trial,route.funding))
  }
  else if(view==='evidence')paint('Cruce de contratos',evidenceView(caseData,route.attempt))
  else if(view==='alerts')paint('Alertas · '+(work||ledger).alerts.length,ui.alertList())
  else if(view==='sources')paint('Fuentes y cobertura',sources(ledger.meta))
  else if(view==='plan')paint('Cupos por rubro',planView(plans))
  else if(view==='damage')damage(focusMap)
  else if(view==='point')observation(+id)
  else if(view==='info')info()
  const figure=$('#decision-figure')
  figure.innerHTML=view==='evidence'&&caseData?comparisonFigure(caseData):view==='control'&&trial?trialFigure(trial):''
  figure.hidden=!figure.innerHTML
  $('#body').scrollTop=route.scroll||0
  if(!refresh&&!document.body.classList.contains('compact'))$('.paneltitle h2').focus({preventScroll:true})
}
function go(view,id,data={}){
  const last=current()
  last.scroll=$('#body')?.scrollTop||0
  if(view==='home'||['contracts','invoices','alerts','damage'].includes(view))stack.length=1
  if(view==='home')stack[0]={view}
  else if(view!==last.view||id!==last.id||stack.length===1)stack.push({view,id,...data})
  render()
}
function back(){
  const old=stack.pop()
  if(!stack.length)stack.push({view:'home'})
  render(old.view!=='point')
}
let planOwner=null
function clearPlan(){
  if(!planOwner)return
  planOwner=null
  fileJob++
  plans.length=0
  latestCSV=null
  trial=null
  if(ledger)go('home')
}
window.addEventListener('pagehide',clearPlan)
setInterval(()=>{if(planOwner)authorizedPlan(false)},60000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&planOwner)authorizedPlan(false)})
async function authorizedPlan(redirect=true){
  if(!localOffice){
    if(redirect)location.assign('/funcionarios.html?volver=cupos')
    return false
  }
  const result=await fetch('/api/session',{cache:'no-store'}).then(r=>r.json()).catch(()=>null)
  if(result?.user&&(!planOwner||planOwner===result.user.email)){
    planOwner=result.user.email
    return true
  }
  clearPlan()
  if(redirect)location.assign('/funcionarios.html?volver=cupos')
  return false
}
async function readFile(){
  if(!await authorizedPlan()||current().view!=='plan')return
  const input=$('#file')
  input.accept='.csv'
  input.value=''
  input.onchange=()=>processFile(input.files[0])
  input.click()
}
async function processFile(file){
  if(!file)return
  const page=current(),job=++fileJob
  const active=()=>job===fileJob&&page===current()
  try{
    if(!await authorizedPlan()||!active())return
    if(file.size>1e6)throw Error('El archivo CSV supera 1 MB.')
    const csv=await file.text()
    const plan=parsePlan(csv,ledger.contracts)
    if(active()){latestCSV=csv;plans.push(plan);render(false)}
  }catch(e){if(active())toast(e.message)}
}
function template(){
  download(planTemplate(ledger.contracts),'tectra-cupos.csv','text/csv')
}
function download(data,name,mime){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
document.addEventListener('dragover',e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  panel.classList.toggle('drag',!!$('.drop'))
})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)panel.classList.remove('drag')})
document.addEventListener('drop',e=>{
  e.preventDefault()
  panel.classList.remove('drag')
  if(!ledger)return
  if(e.dataTransfer.files.length!==1)return toast('Revisa un archivo a la vez.')
  const file=e.dataTransfer.files[0]
  if(current().view==='plan')return processFile(file)
  if(work)return toast('Abre «Adjuntar documento» y suelta el archivo allí.')
  toast('Para incorporar documentos, entra a Funcionarios.')
})

function damage(zoom=true){

  const pts=map?.points||[],count=pts.filter(p=>p[2]).length
  map?.setLayer(true,null,null,damageFilter)
  if(zoom)map?.fly({x:2400,z:68,d:1680,p:.92})
  paint('Señales satelitales','<p>Manizales · 11 de agosto de 2026</p><div class="amount">'+pts.length+' <small>observaciones</small></div>'+
    '<p>Lectura de imágenes Pléiades Neo tras el sismo. Pendiente de verificación en terreno.</p>'+
    [['all','Todas las señales',pts.length],['seen','Daño observado',count],['maybe','Daño posible',pts.length-count]].map(([key,n,v])=>btn('filter:'+key,'<span>'+n+'</span><b>'+v+'</b>','filter '+key+(key===damageFilter?' chosen':''))).join('')+
    '<div class="notice">Un punto indica una observación satelital. No confirma destrucción ni determina si un inmueble es habitable.</div>'+
    btn('overview',icon('map')+'Ver toda la cobertura')+
    link('https://unosat.org/products/4250','UNITAR · UNOSAT 4250')+link('https://storymaps.arcgis.com/stories/9e33831511e047f8b4509d4cafc4bd53','Ver fotogrametría en ArcGIS'))
}
function observation(i){
  const [x,z,level]=map.points[i]

  paint('Observación '+(i+1),'<h3 class="assessment '+(level?'seen':'maybe')+'">'+(level?'Daño observado':'Daño posible')+'</h3><p>Clasificación satelital sin validación de campo.</p><dl><dt>Sensor</dt><dd>Pléiades Neo</dd><dt>Captura</dt><dd>11 ago 2026</dd><dt>Latitud aprox.</dt><dd>'+(5.06805-z/110583).toFixed(5)+'°</dd><dt>Longitud aprox.</dt><dd>'+(-75.51749+x/110888).toFixed(5)+'°</dd></dl>'+link('https://unosat.org/products/4250','Consultar fuente UNOSAT')+btn('damage','Vista de señales'))
}
function info(){
  paint('Acerca del mapa','<h3>Recorre Manizales</h3><p>Arrastra para moverte, usa la rueda para acercarte y pulsa Mayús mientras arrastras para girar o inclinar la cámara. También puedes usar los controles laterales.</p><h3>Intervenciones</h3><p>Los puntos identifican lugares mencionados en el objeto de un contrato. La luz resalta una zona aproximada. No indica el valor del gasto, los predios intervenidos ni la gravedad de daños.</p>'+btn('sources','Fuentes del gasto')+'<h3>Modelo aproximado</h3><p>Contornos y calles de OpenStreetMap. Alturas cartográficas, estimaciones de 2023 y valores de referencia. El relieve se basa en datos de USGS. La catedral y las cubiertas son esquemáticas.</p>'+
    link('https://openfreemap.org/','OpenFreeMap')+link('https://openmaptiles.org/','© OpenMapTiles')+link('https://www.openstreetmap.org/copyright','© OpenStreetMap · ODbL')+link('https://sites.research.google/gr/open-buildings/temporal/','Google Open Buildings 2023')+
    link('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0 · mediana por planta')+link('https://registry.opendata.aws/terrain-tiles/','Mapzen · SRTM, USGS')+
    '<h3>Daños satelitales</h3><p>Fuente UNITAR-UNOSAT vía Datos del Terremoto. Se excluyeron ocho registros con código de evento discordante. El mapa no muestra una comparación de vuelos antes y después del sismo.</p>'+link('https://unosat.org/products/4250','UNITAR · UNOSAT 4250')+link('https://datosdelterremoto.org/municipio/manizales/','Datos del Terremoto')+link('https://storymaps.arcgis.com/stories/9e33831511e047f8b4509d4cafc4bd53','Fotogrametría de Manizales'))

}
$('#options').innerHTML=btn('home','Centro'+arrow,'option')+btn('overview','Vista general'+arrow,'option')+
  [...sites].sort((a,b)=>a.name.localeCompare(b.name,'es')).map(s=>btn('site:'+s.id,esc(s.name)+arrow,'option')).join('')
function closeOptions(){ $('#options').hidden=true;$('.location').setAttribute('aria-expanded','false') }
const smallOverview=()=>Math.max(3900,Math.min(15600,innerHeight*7400/($('#map').clientWidth-(isMobile()?0:panel.offsetWidth+50))))
const logKey=()=> 'tectra-public-review-'+ledger.meta.sourceUpdated
function beginTrial(){
  try{
    const state=createPreflight(ledger)
    try{
      const previous=JSON.parse(sessionStorage.getItem(logKey())||'[]')
      if(Array.isArray(previous)&&previous.length){
        state.last.seq=previous.length+1
        state.log=[...previous,state.last]
      }
    }catch{}
    return state
  }catch{return null}
}
function changeTrial(action){
  if(!trial)return
  trial=stepPreflight(trial,action)
  if(!planOwner)try{sessionStorage.setItem(logKey(),JSON.stringify(trial.log))}catch{toast('Exporta el historial antes de salir. No hay espacio en la pestaña.')}
  current().scroll=0
  current().funding=action.type==='shift'||action.type==='actor'&&action.id!=='municipio'
  render(false)
}
function trialAction(id){
  const other='Obras y escombros',focus=trial.contract.category
  const choices={
    late:{type:'register',late:true},missing:{type:'register',checks:{rues:true,rut:true}},
    reduce:{type:'shift',from:focus,to:other,percent:1,reason:'Ensayo de mayor demanda en obras'},
    increase:{type:'shift',from:other,to:focus,percent:1,reason:'Ensayo de mayor demanda en respuesta'}
  }
  changeTrial(choices[id]||{type:id})
}
function run(cmd){
  const [key,id]=cmd.split(':')
  const action={
    back,fold:collapse,expand,template,
    state:()=>go('invoices',null,{filter:+id}),
    office:()=>work?openOffice(id):location.assign('/funcionarios.html'+(id?'?contrato='+encodeURIComponent(id):'')),
    retry:()=>{
      const first=ingest([],caseData.copies[0])
      current().attempt=ingest(first.queue,caseData.copies[1])
      current().scroll=0
      render(false)
    },
    trial:()=>trialAction(id),fund:()=>changeTrial({type:'actor',id}),
    exportLog:()=>download(JSON.stringify(trial.log,null,2),'tectra-bitacora-ensayo.json','application/json'),
    applyPlan:()=>{go('control');changeTrial({type:'plan',csv:latestCSV})},
    mapped:()=>go('contracts',null,{filter:1}),
    export:()=>download(JSON.stringify(ledger.byPayment.get(id),null,2),'tectra-'+id+'.json','application/json'),
    balance:()=>{go('home');expand()},
    places:()=>{
      if(isMobile()&&panel.classList.contains('sheet'))collapse()
      $('#options').hidden=!$('#options').hidden
      $('.location').setAttribute('aria-expanded',String(!$('#options').hidden))
    },
    damage:()=>{damageFilter='all';go('damage');if(isMobile())collapse()},
    filter:()=>{
      if(current().view==='damage'){damageFilter=id;damage(false);if(isMobile())collapse()}
      else {current().filter=+id;current().scroll=0;render(current().view==='contracts')}
    },
    overview:()=>{
      if(!damageViews.includes(current().view))go('home')
      map?.fly({x:damageViews.includes(current().view)?1640:900,z:damageViews.includes(current().view)?-980:325,p:1.54,a:0,d:smallOverview()})
      if(isMobile())collapse()
    },
    csv:readFile,
    plus:()=>map?.zoom(.72),minus:()=>map?.zoom(1.39),center:()=>damageViews.includes(current().view)?go('damage'):map?.home(),
    north:()=>map?.north(),tilt:()=>map?.tilt(),left:()=>map?.turn(-.38),right:()=>map?.turn(.38)
  }[key]
  if(action)action()
  else go(key,id)
}
document.addEventListener('click',event=>{
  const b=event.target.closest('[data-do]')
  if(b?.dataset.do!=='places')closeOptions()
  if(b&&ledger)run(b.dataset.do)
})
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&ledger&&!document.querySelector('dialog[open]')){
    if(!$('#options').hidden)closeOptions()
    else if(isMobile()&&panel.classList.contains('sheet'))collapse()
    else back()
  }
})
async function init(){
  ledger=await loadLedger()
  const modelRecord=await fetch('/data/typesafe.json').then(r=>r.ok?r.json():null).catch(()=>null)
  caseData=evidence(ledger,modelRecord)
  work=await startShell('mapa',ledger,next=>{
    work=next
    ui=views(ledger,caseData,work)
    current().scroll=$('#body')?.scrollTop||0
    render(false,true)
  },view=>run(view))
  ui=views(ledger,caseData,work)
  document.body.classList.toggle('official',!!work)
  if(work)markers.forEach((button,i)=>{
    const owners=new Set(ledger.contracts.filter(c=>c.sites.includes(sites[i].id)).map(c=>c.entity))
    if(owners.size!==1)return
    const owner=agency([...owners][0])
    if(!owner)return
    button.title+=' · '+owner.name
    button.setAttribute('aria-label',button.title)
    button.querySelector('.chip svg').outerHTML=mark(owner.id)
  })
  const params=new URLSearchParams(location.search)
  const contractId=params.get('contrato')
  if(ledger.byId.has(contractId))go('contract',contractId)
  else if(locationById(params.get('lugar')))go('site',params.get('lugar'))
  else if(ledger.byPayment.has(params.get('cobro')))go('invoice',params.get('cobro'))
  else if(params.has('cupos'))go('plan')
  else if(params.has('control'))go('control')
  else if(params.has('evidencia'))go('evidence')
  else if(params.has('contratos'))go('contracts')
  else if(params.has('facturas'))go('invoices')
  else if(params.has('pagos'))go('payments')
  else if(params.has('alertas'))go('alerts')
  else if(params.has('fuentes'))go('sources')
  else if(params.has('ayuda'))go('info')
  else render()
  try{
    map=await startMap($('#map'),markers,index=>go('point',String(index)))
    if(!map||!panel.isConnected)return
    $('#loading').hidden=true
    if(current().view!=='home')render()
  }catch(e){
    if(!panel.isConnected)return
    console.error(e)
    $('#loading').innerHTML='El mapa necesita WebGL 2. <button onclick="location.reload()">Reintentar</button>'
  }
}
init().catch(e=>{
  if(!panel.isConnected)return
  console.error(e)
  $('#loading').innerHTML='No se pudo verificar el corte local de SECOP II. <button onclick="location.reload()">Reintentar</button>'
})
