import {loadLedger,icon,$,pairs} from './workspace.js'
import {agency,mark,safe,shortDate,pesos} from './entities.js'
import {assess,checkAttachment,types,cleanFields,canLink} from './contrast.js'
import {normalize} from './ledger.js'
import {officeShell,localOffice} from './shell.js'
import {reviewTone} from './signals.js'
import './office.css'

const params=new URLSearchParams(location.search)
const embedded=window.parent!==window&&params.get('panel')==='1'
const office=$('office')
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('tectra-session'):null
const changes=typeof BroadcastChannel==='function'?new BroadcastChannel('tectra-cases'):null
const requested=params.get('contrato')
if(embedded){
  document.body.classList.add('embedded')
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')window.parent.postMessage('office-close',location.origin)
  })
}
let user,ledger,rows=[],draft,opened='',filter='all',q='',job=0,locked=false,selected='',uploadOpen=false
const current=()=>rows.find(r=>r.id===opened)
const own=id=>agency(ledger.byId.get(id)?.entity)?.id===user.entity
const org=()=>agency(user.entity)
const role=(kind)=>kind==='receipt'?'Recibido':kind==='supplier'?'Proveedor':'Factura'
const button=(action,label,i,style='quiet')=>`<button class="${style}" data-action="${action}">${i?icon(i):''}${safe(label)}</button>`
const alertText=s=>`<p class="notice" data-tone="warn">${icon('TriangleAlert')}${safe(s)}</p>`
const errorText=s=>`<p class="notice" data-tone="bad">${icon('TriangleAlert')}${safe(s)}</p>`
const statusTag=r=>`<span class="status-tag" data-tone="${reviewTone(r)}">${status(r)}</span>`
const missing=r=>r.kind==='invoice'&&!r.files.some(f=>f.kind==='receipt')
const status=r=>r.reviewed?r.issues.length?'Revisado con alertas':'Revisado':r.issues.length?'Con alertas':r.linkedTo?'Vinculado':missing(r)?'Falta recibido':'Por revisar'
async function api(path,body,method=body?'POST':'GET'){
  const res=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('La bandeja requiere el servidor local de Tectra. Abre la versión con servidor e inténtalo de nuevo.')
  const value=await res.json()
  if(!res.ok){
    if(res.status===401&&path!=='session')login('La sesión terminó. Vuelve a ingresar.')
    throw Object.assign(new Error(value.error||'No se completó la operación.'),{caseId:value.caseId})
  }
  return value
}
function login(message=''){
  job++
  user=null;rows=[];draft=null;opened='';q='';filter='all';selected='';uploadOpen=false
  $('loading').hidden=true
  if(embedded){
    office.replaceChildren()
    window.parent.postMessage('office-expired',location.origin)
    return
  }
  officeShell(ledger,null)
  office.innerHTML=`<div class="signin">
    <div class="invitation">
      <h1>Acceso de funcionarios</h1>
      <p>Revisa cobros, contrasta facturas con SECOP II y consulta los documentos privados de tu entidad.</p>
      <a href="/datos.html">Consultar datos públicos ${icon('ArrowRight')}</a>
    </div>
    <form id="login" method="post" action="/api/session">
      <h2>Iniciar sesión</h2>
      <label>Correo de acceso<input type="email" name="email" autocomplete="username" required maxlength="254"></label>
      <label>Contraseña<span class="password"><input name="password" autocomplete="current-password" type="password" required maxlength="512"><button type="button" data-action="eye" aria-label="Mostrar contraseña">${icon('Eye')}</button></span></label>
      <p class="error" role="alert" id="error">${safe(message)}</p>
      <button class="solid" type="submit">Iniciar sesión ${icon('ArrowRight')}</button>
      <p class="private-note">${icon('LockKeyhole')} Solo los usuarios habilitados por tu entidad pueden acceder a sus archivos.</p>
    </form></div>`
  $('login').onsubmit=async e=>{
    e.preventDefault()
    const form=e.currentTarget,btn=form.querySelector('[type=submit]')
    btn.disabled=true;$('error').textContent=''
    try{
      const result=await api('session',Object.fromEntries(new FormData(form)))
      form.reset()
      channel?.postMessage('changed')
      await enter(result.user)
    }catch(error){if($('error'))$('error').textContent=error.message}
    finally{btn.disabled=false}
  }
}
async function enter(account){
  if(!account)return login()
  const back=new Map([['cupos','/visor.html?cupos'],['mapa','/visor.html'],['datos','/datos.html']])
  if(!embedded&&back.has(params.get('volver')))return location.replace(back.get(params.get('volver')))
  const id=++job
  const [cut,list]=await Promise.all([ledger||loadLedger(),api('cases')])
  if(id!==job)return
  ledger=cut;user=account;rows=list.rows
  selected=own(requested)?requested:''
  $('loading').hidden=true
  if(!embedded){
    officeShell(ledger,user,rows)
    return home()
  }
  const receive=e=>{
    if(e.source!==window.parent||e.origin!==location.origin||e.data?.type!=='open-office')return
    window.removeEventListener('message',receive)
    if(e.data.record)viewCase(e.data.record)
    else home()
  }
  window.addEventListener('message',receive)
  window.parent.postMessage('office-ready',location.origin)
}
function layout(body){
  window.scrollTo(0,0)
  office.innerHTML=`<div class="titleline">
    <div class="identity">${mark(user.entity)}<div>${org().name}</div></div>
    <span class="visibility">${icon('LockKeyhole')} Bandeja privada</span></div>
    <div id="message" role="alert"></div>${body}
    <input id="intake" type="file" hidden accept=".json,.xml,.pdf,.png,.jpg,.jpeg,.txt">
    <footer>Los documentos y las revisiones permanecen en la bandeja de tu entidad. El corte público de SECOP II se conserva sin cambios.</footer>`
}
function home(){
  if(!user)return
  job++;draft=null;opened=''
  const c=ledger.byId.get(selected)
  const toggleUpload=!embedded&&rows.length&&!c
  layout(`<div class="inbox-title"><h1>${embedded?'Adjuntar documento':'Bandeja'}</h1>
    <div>${button('refresh','Actualizar','RefreshCw')}${toggleUpload?'<button class="solid" data-action="toggle" aria-expanded="'+uploadOpen+'" aria-controls="drop">'+icon('Paperclip')+'Adjuntar documento</button>':''}</div></div>
    ${c?`<div class="context">${safe(c.title)} · ${safe(c.ref)}${button('unselect','Quitar vínculo','X')}</div>`:
    requested&&ledger.byId.has(requested)&&!own(requested)?alertText('El contrato consultado pertenece a otra entidad. Solo puedes incorporar documentos de '+org().name+'.'):''}
    <section id="drop" ${toggleUpload&&!uploadOpen?'hidden':''}>
      <button class="upload" data-action="invoice">${icon('UploadCloud')}<span>Subir factura</span></button>
      <p>Arrastra un documento o elige un archivo. La lectura se hace en este equipo.</p>
      <small>PDF, foto, XML UBL, JSON o TXT · Máximo 10 MB</small>
      <div class="actions">${button('supplier','Soporte del proveedor','FileText')}${button('receipt','Constancia de entrega','Paperclip')}</div>
      ${examples()}
    </section>
    <div class="tools">
      <div id="views">${[['all','Todos'],['pending','Pendientes'],['alerts','Con alertas'],['done','Revisados']].map(([k,label])=>`<button data-action="filter:${k}" aria-pressed="${filter===k}">${label} <small ${k==='alerts'&&rows.some(r=>include(r,k))?'data-tone="warn"':''}>${rows.filter(r=>include(r,k)).length}</small></button>`).join('')}</div>
      <label class="query">${icon('Search')}<input type="search" aria-label="Buscar en la bandeja" id="find" value="${safe(q)}" placeholder="Archivo, factura o contrato"></label>
    </div>
    <section id="tray"></section>`)
  if(embedded){
    office.querySelector('.tools').remove()
    $('tray').remove()
    return
  }
  $('find').oninput=e=>{q=e.target.value;list()}
  list()
}
function examples(){
  const items=ledger.invoices.filter(f=>own(f.contract)&&(!selected||f.contract===selected)).sort((a,b)=>b.copies-a.copies)
  const demo=items.find(f=>f.copies>1)||items[0]
  if(!demo)return ''
  const photo=items.some(f=>f.number==='CCFE5691'&&f.contract==='CO1.PCCNTR.9900826'&&f.amount===83408290)
  return '<details class="samples"><summary>Usar un extracto de SECOP II</summary><div class="examples">'+(photo?button('photo','Leer imagen de ejemplo con IA',null,'sample'):'')+
    button('sample:'+demo.contract+'~'+demo.seq,demo.copies>1?'Probar registro repetido de SECOP II':'Probar con un cobro de SECOP II',null,'sample')+'</div></details>'
}
function include(r,k){
  return k==='all'||k==='done'&&r.reviewed||k==='pending'&&!r.reviewed&&!r.linkedTo||k==='alerts'&&r.issues.length>0
}
function list(){
  const visible=rows.filter(r=>include(r,filter)&&normalize([r.files.map(f=>f.name).join(' '),...Object.values(r.fields),ledger.byId.get(r.contract)?.ref].join(' ')).includes(normalize(q)))
  $('tray').innerHTML=visible.map(r=>`<button class="case" data-tone="${reviewTone(r)}" data-action="open:${r.id}">
    ${icon(r.issues.length?'TriangleAlert':r.reviewed?'ShieldCheck':'FileText')}
    <span>${safe(r.fields.number?role(r.kind)+' '+r.fields.number:r.files[0].name)}
      <small>${safe(ledger.byId.get(r.contract)?.ref||'Sin contrato')} · ${shortDate(r.created)} · ${r.files.length} archivo${r.files.length===1?'':'s'}</small></span>
    <span>${r.fields.amount?pesos(r.fields.amount):'—'}</span><span>${statusTag(r)}</span>${icon('ChevronRight')}</button>`).join('')||
      `<p class="blank">${rows.length?'No hay documentos con estos filtros.':'Todavía no hay documentos guardados en esta bandeja.'}</p>`
}
const fieldsView=f=>pairs([['Factura',f.number],['Contrato',f.contract],['Importe',f.amount?pesos(f.amount):null],['Fecha',f.date?shortDate(f.date):null],['Proveedor',f.vendor],['NIT',f.nit],['Entidad',f.entity],['Recibido por',f.receiver],['CUFE',f.cufe]])||''
function comparison(result){
  const c=ledger.byId.get(result.contract)
  const matches=result.matches.map(f=>`<div class="reference"><b>${safe(f.number)} · ${safe(f.state)}</b>
    ${pairs([['Valor publicado',pesos(f.amount)],['Diferencia',result.fields.amount?pesos(Math.abs(f.amount-result.fields.amount)):null],['Pago',f.paidOn?shortDate(f.paidOn):'Sin pago reportado'],['CUFE',f.cufe]])}</div>`).join('')
  return `<h2>Contraste con SECOP II</h2>
    <p>Corte del ${shortDate(ledger.meta.through)} · Manizales</p>
    ${result.issues.map(result.privateId||result.contract&&!own(result.contract)?errorText:alertText).join('')}
    ${result.notes.map(n=>'<p class="notice">'+safe(n)+'</p>').join('')}
    ${result.counted?'<p class="notice">Sin coincidencias en este corte. El importe cabe en el saldo calculado. Revisa el original antes de continuar.</p>':''}
    ${matches}
    ${c?`<h3>${safe(c.title)}</h3><p>${agency(c.entity).name} · ${safe(c.ref)}</p>
      ${pairs([['Proveedor',c.vendor||'Nombre omitido en el corte'],['Rubro',c.category],['Contratado',pesos(c.contracted)],['Facturado',pesos(c.billed)],['Pagado',pesos(c.paid)],['Otros cobros privados',result.prior?pesos(result.prior):null],['Saldo al contrastar',result.remaining==null?null:pesos(result.remaining)]])}
      <a href="${safe(c.url)}" target="_blank" rel="noopener">Consultar SECOP II ${icon('ArrowUpRight')}</a>`:''}`
}
function selectContract(r){
  if(r.contract&&!draft.selected)return ''
  const contracts=ledger.contracts.filter(c=>own(c.id))
  return `<label class="picker">Vincular al contrato
    <select id="pick"><option value="">Sin asociación manual</option>
    ${contracts.map(c=>`<option value="${c.id}" ${draft.selected===c.id?'selected':''}>${safe(c.ref)} · ${safe(c.title)}</option>`).join('')}</select>
    ${r.suggestion?button('suggest:'+r.suggestion,'Usar posible coincidencia '+ledger.byId.get(r.suggestion).ref,'Search'):''}
    </label>`
}
function viewDraft(){
  const parent=current(),f=draft.fields
  const result=assess(draft,ledger,rows,user.entity)
  const issues=parent?checkAttachment(parent,draft.kind,f,ledger):result.issues
  const blocked=parent?issues.length:result.privateId||result.contract&&!own(result.contract)
  const cta=parent?'Adjuntar soporte':issues.length?'Guardar para revisión':'Guardar en la bandeja'
  layout(`<div class="line">${button('cancel',parent?'Volver al expediente':'Volver a la bandeja','ChevronLeft','back')}</div>
    <div class="review-grid">
    <section><h1>${types[draft.kind]}</h1><p class="filename">${safe(draft.file.name)} · ${safe(draft.method)}</p>
      ${draft.sample?'<p class="notice">Extracto del plan de pagos de SECOP II. No contiene la factura original.</p>':''}
      ${Object.keys(f).length?fieldsView(f):alertText('No se encontraron datos claros. Prueba con un documento más legible.')}
      ${parent?'':selectContract(result)}
      <details><summary>Ver texto leído</summary><pre>${safe(draft.text)}</pre></details>
      <p class="privacy">Comprueba los datos con el original. Si la lectura falla, carga una copia más clara.</p>
    </section>
    <section>${parent?`<h2>Contraste con la factura</h2>
       <p>${safe(parent.fields.number||parent.files[0].name)} · ${pesos(parent.fields.amount)}</p>
       ${issues.length?issues.map(errorText).join(''):'<p class="notice">Los datos leídos son compatibles. Comprueba la validez del soporte.</p>'}`:comparison(result)}
      <div class="actions">${blocked?result.privateId&&!parent?button('open:'+result.privateId,'Abrir expediente existente','ArrowRight','solid'):'':button('save',cta,'Check','solid')}${button('cancel','Descartar','X')}</div>
      <p class="privacy">Guardar un soporte no autoriza un pago.</p>
    </section></div>`)
  if($('pick'))$('pick').onchange=e=>{draft.selected=e.target.value;viewDraft()}
}
function viewCase(id){
  draft=null;opened=id
  const r=current()
  if(!r)return home()
  const needs=missing(r)
  const compatible=rows.filter(s=>canLink(r,s,ledger))
  layout(`${button('home',embedded?'Adjuntar otro documento':'Todos los documentos','ChevronLeft','back')}
    <div class="review-grid"><section>
      <h1>${safe(types[r.kind])} ${safe(r.fields.number)}</h1><p class="filename">${statusTag(r)} · ${shortDate(r.created)}</p>
      ${fieldsView(r.fields)}
      <h3>Archivos privados</h3>
      ${r.linkedTo?button('open:'+r.linkedTo,'Ver factura vinculada','ArrowRight'):''}
      ${compatible.map(s=>'<details><summary>Soporte compatible · '+safe(s.files[0].name)+'</summary>'+fieldsView(s.fields)+button('link:'+s.id,'Vincular '+role(s.kind).toLowerCase(),'Paperclip')+'</details>').join('')}
      ${r.files.map(f=>`<details><summary>${safe(f.name)}</summary>
        ${fieldsView(f.fields)}<p>${safe(f.method)}</p><small>SHA-256 · ${f.hash}</small>
        <a class="quiet" href="/api/files/${f.id}" download="${safe(f.name)}">Descargar original ${icon('Download')}</a></details>`).join('')}
      ${!r.reviewed?`<div class="actions">${r.kind==='invoice'?button('receipt','Adjuntar recibido','Paperclip'):''}${button('supplier','Soporte del proveedor','FileText')}</div>`:''}
      <details><summary>Historial del expediente</summary>${r.history.map(event=>`<p>${safe(event.action)}<small>${safe(event.email)} · ${new Date(event.at).toLocaleString('es-CO')}</small></p>`).join('')}</details>
    </section><section>
      ${comparison(r)}
      ${r.reviewed?`<p class="notice" data-tone="${reviewTone(r)}">Revisión cerrada. Se conserva el resultado del contraste inicial.</p>`:
        needs&&!r.issues.length?'<p class="notice" data-tone="warn">Adjunta una constancia de entrega para completar la revisión.</p>':
        '<div class="actions">'+button('review',r.issues.length?'Cerrar con alertas':'Marcar como revisado','ShieldCheck','solid')+'</div><p class="privacy">Al cerrar se conserva el expediente sin más cambios. La revisión no autoriza un pago.</p>'}
    </section></div>`)
}
function errorLine(error){
  const line=$('message')||$('error')
  if(!line)return
  line.innerHTML=errorText(error.message)+(error.caseId?button('lookup:'+error.caseId,'Abrir expediente','ArrowRight'):'')
  line.scrollIntoView({block:'nearest'})
}
async function read(file,kind,sample=false){
  if(!file||!user)return
  const id=++job
  draft=null
  layout(`<div class="reading">${icon('FileText')}<h2>${safe(file.name)}</h2><p role="status" id="progress">Preparando la lectura…</p>${button('cancel','Cancelar','X')}</div>`)
  const progress=text=>{if(job===id&&$('progress'))$('progress').textContent=text}
  try{
    const {readIntake}=await import('./intake-reader.js')
    const result=await readIntake(file,progress)
    if(job!==id)return
    if(!['JSON','XML UBL'].includes(result.method)){
      progress('Identificando campos con el modelo local…')
      const text=result.text.length>6000?result.text.slice(0,3400)+'\n[…]\n'+result.text.slice(-2500):result.text
      const {fields}=await api('extract',{text})
      if(job!==id)return
      if(Object.keys(fields).length){
        result.method+=' · IA local'
        result.fields={...fields,...result.fields}
      }
    }
    draft={file,kind,...result,fields:cleanFields(result.fields),selected,sample}
    if(kind==='receipt'&&!opened){
      const possible=rows.filter(r=>r.kind==='invoice'&&!r.reviewed&&
        (draft.fields.number&&normalize(draft.fields.number)===normalize(r.fields.number)||
        draft.fields.cufe&&normalize(draft.fields.cufe)===normalize(r.fields.cufe))&&
        (!selected||r.contract===selected))
      if(possible.length===1)opened=possible[0].id
    }
    viewDraft()
  }catch(error){
    if(job!==id)return
    if(current())viewCase(opened);else home()
    errorLine(error)
  }
}
async function reloadRows(){
  const account=user
  const result=await api('cases')
  if(user===account)rows=result.rows
}
async function save(){
  const item=draft
  const path=opened?'cases/'+opened+'/files':'cases'
  const result=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('No se pudo abrir el archivo.'))
    reader.readAsDataURL(item.file)
  })
  if(item!==draft||!user)return
  const {row}=await api(path,{name:item.file.name,content:result,kind:item.kind,fields:item.fields,method:item.method,selected:item.selected})
  if(!user)return
  rows=[row,...rows.filter(r=>r.id!==row.id)]
  selected='';uploadOpen=false
  viewCase(row.id)
  $('message').innerHTML='<p class="notice" role="status" data-tone="good">'+icon('Check')+'Documento guardado en la bandeja de '+org().name+'.</p>'
}
office.onclick=async e=>{
  const b=e.target.closest('[data-action]')
  if(!b||locked)return
  const [action,id]=b.dataset.action.split(':')
  if(action==='eye'){
    const input=$('login').elements.password
    input.type=input.type==='password'?'text':'password'
    b.innerHTML=icon(input.type==='password'?'Eye':'EyeOff')
    b.setAttribute('aria-label',input.type==='password'?'Mostrar contraseña':'Ocultar contraseña')
    return
  }
  if(!user)return
  if(Object.hasOwn(types,action)){
    const input=$('intake')
    input.value=''
    input.onchange=()=>read(input.files[0],action)
    input.click()
    return
  }
  if(action==='sample'){
    const f=ledger.byPayment.get(id)
    return read(new File([JSON.stringify(f)],'SECOP-II-'+f.number+'.json',{type:'application/json'}),'invoice',true)
  }
  if(action==='photo'){
    const id=job
    b.disabled=true
    try{
      const res=await fetch('/data/extracto-CCFE5691.png')
      if(!res.ok)throw Error('No se pudo abrir la imagen de ejemplo.')
      const blob=await res.blob()
      if(id===job&&user)await read(new File([blob],'Extracto-CCFE5691.png',{type:'image/png'}),'invoice',true)
    }catch(error){errorLine(error)}
    finally{b.disabled=false}
    return
  }
  if(action==='cancel'){job++;if(current())viewCase(opened);else home();return}
  if(action==='suggest'){draft.selected=id;return viewDraft()}
  if(action==='open'){viewCase(id);window.scrollTo(0,0);return}
  if(action==='home')return home()
  if(action==='toggle'){
    uploadOpen=!uploadOpen
    b.setAttribute('aria-expanded',String(uploadOpen))
    $('drop').hidden=!uploadOpen
    return
  }
  if(action==='filter'){filter=id;return home()}
  if(action==='unselect'){selected='';if(!embedded)history.replaceState(null,'',location.pathname);return home()}
  try{
    locked=true;b.disabled=true
    if(action==='save')await save()
    if(action==='link'){
      const {row}=await api('cases/'+opened+'/link',{source:id})
      await reloadRows()
      if(user)viewCase(row.id)
    }
    if(action==='review'){
      const {row}=await api('cases/'+opened+'/review',{version:current().history.length})
      rows=rows.map(r=>r.id===row.id?row:r)
      viewCase(row.id)
    }
    if(action==='refresh'||action==='lookup'){await reloadRows();if(action==='lookup')viewCase(id);else home()}
    if(user){
      if(!embedded)officeShell(ledger,user,rows)
      if(['link','save','review'].includes(action))changes?.postMessage('changed')
    }
  }catch(error){errorLine(error)}
  finally{locked=false;b.disabled=false}
}
document.addEventListener('dragover',e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  if($('drop')?.hidden)office.querySelector('[data-action=toggle]')?.click()
  $('drop')?.classList.add('drag')
})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop')?.classList.remove('drag')})
document.addEventListener('drop',e=>{
  e.preventDefault()
  if(!user||!$('drop')||locked)return
  $('drop').classList.remove('drag')
  if(e.dataTransfer.files.length!==1)return errorLine(Error('Revisa un documento a la vez.'))
  read(e.dataTransfer.files[0],'invoice')
})
if(channel)channel.onmessage=()=>{
  office.replaceChildren()
  if(embedded)window.parent.postMessage('office-expired',location.origin)
  else location.reload()
}
if(!embedded&&changes)changes.onmessage=async()=>{
  if(!user||locked||draft||$('progress'))return
  try{
    await reloadRows()
    if(!user)return
    officeShell(ledger,user,rows)
    if(opened)viewCase(opened)
    else home()
  }catch(error){errorLine(error)}
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
async function verify(){
  try{
    const {user:account}=await api('session')
    if(user&&(!account||account.email!==user.email||account.entity!==user.entity))login('La sesión terminó. Vuelve a ingresar.')
  }catch{if(user)login('No se pudo verificar la sesión.')}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user)verify()})
setInterval(()=>{if(user)verify()},60000)
if(localOffice){
  api('session').then(({user})=>enter(user)).catch(error=>login(error.message))
}else{
  $('loading').hidden=true
  officeShell(null,null)
  office.innerHTML=`<div class="local-info">
    <span class="visibility">${icon('LockKeyhole')} Acceso de funcionarios</span>
    <h1>La bandeja privada funciona en local</h1>
    <p>Para revisar facturas, adjuntar soportes o importar un plan de cupos, abre Tectra en el equipo de tu entidad. Los documentos se guardan en ese equipo.</p>
    <div class="actions">
      <a class="solid" href="/datos.html">Consultar datos públicos ${icon('ArrowRight')}</a>
      <a class="quiet" href="https://github.com/stevecode21/tectra#bandeja-de-funcionarios" target="_blank" rel="noopener">Configuración local ${icon('ArrowUpRight')}</a>
    </div>
  </div>`
}
