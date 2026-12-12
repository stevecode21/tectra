import {loadLedger,icon,$,pairs,download} from './workspace.js'
import {startShell,officeActions} from './shell.js'
import {paymentTone,reviewTone} from './signals.js'
import './datos-trabajo.css'
import {agency,entities,mark,pesos,safe,shortDate} from './entities.js'
import {normalize,invoiceId,summary} from './ledger.js'

const stages={contracted:'Contratado',billed:'Facturado',paid:'Pagado'}
const states={
  enviados:{label:'Enviados por proveedor',value:'Enviado Por Proveedor'},
  aprobados:{label:'Aprobados sin pago',value:'Aprobado'},
  pagados:{label:'Pagados',value:'Pagado'}
}
let work,inspected
const queue=()=>work&&filter.view==='cobros'&&filter.stage==='contracted'
const isOwn=c=>work?.org.entity===c.entity
const documents=({c,f})=>isOwn(c)?(f?work.byInvoice.get(invoiceId(f)):work.byContract.get(c.id))??[]:[]
const invoiceTotal=rows=>rows.reduce((n,f)=>n+Math.round(f.amount*100),0)/100
const views={contratos:'Contratos',cobros:'Cobros',alertas:'Alertas'}
let ledger,categories,selection,rows,links,exportRows,page=0,sort='value',dir=-1
const pageSize=12
const params=new URLSearchParams(location.search)
const filter={
  stage:Object.hasOwn(stages,params.get('etapa'))?params.get('etapa'):'contracted',
  view:Object.hasOwn(views,params.get('v'))?params.get('v'):'contratos',
  state:Object.hasOwn(states,params.get('estado'))?params.get('estado'):'',
  org:agency(params.get('entidad'))?.id||'',cat:params.get('rubro')||'',q:params.get('q')||''
}
const toggle=(field,value)=>{filter[field]=filter[field]===value?'':value;render()}
const matchOrg=c=>!filter.org||agency(c.entity).id===filter.org
const matchCat=c=>!filter.cat||c.category===filter.cat
const count=(n,s)=>n+' '+s+(n===1?'':'s')
const amount=data=>summary(data)[filter.stage]
const state=f=>f.state==='Enviado Por Proveedor'?'Enviado':f.state
const textFor=c=>normalize([c.ref,c.title,c.id,c.entity,agency(c.entity).short,c.vendor,c.object,c.category,c.city].join(' '))
const search=f=>normalize([f.number,f.cufe,f.state].join(' '))
function render(reset=true){
  if(reset)page=0
  const active=document.activeElement?.dataset?.focus
  const q=normalize(filter.q)
  const scope=ledger.contracts.filter(c=>!q||textFor(c).includes(q)||ledger.related(c.id).some(f=>search(f).includes(q)))
  const context=scope.filter(c=>matchOrg(c)&&matchCat(c))
  const sums=summary(context)
  const base=scope.filter(c=>c[filter.stage]>0)
  selection=base.filter(c=>matchOrg(c)&&matchCat(c))
  const ids=new Set(selection.map(c=>c.id))
  const bills=ledger.invoices.filter(f=>ids.has(f.contract)&&(!q||textFor(ledger.byId.get(f.contract)).includes(q)||search(f).includes(q))&&
    (filter.stage==='contracted'||f.state==='Pagado'||filter.stage==='billed'&&f.state==='Aprobado'))
  const visibleBills=new Set(bills.map(invoiceId))
  const alerts=ledger.alerts.filter(a=>ids.has(a.contract)&&(!a.invoice||visibleBills.has(a.invoice)))
  const groups={contratos:selection,cobros:bills,alertas:alerts}
  const byState=filter.view==='cobros'&&filter.state
  const group=byState?bills.filter(f=>f.state===states[filter.state].value):groups[filter.view]
  const p=new URLSearchParams()
  const route={entidad:filter.org||(work?'todas':''),rubro:filter.cat,etapa:filter.stage==='contracted'?'':filter.stage,
    v:!work&&filter.view==='contratos'?'':filter.view,estado:byState||'',q:work?'':filter.q}
  for(const [key,v] of Object.entries(route))if(v)p.set(key,v)
  history.replaceState(null,'',location.pathname+(p.size?'?'+p.toString():''))
  $('stages').hidden=!!work&&filter.view==='alertas'&&filter.stage==='contracted'
  $('stages').setAttribute('aria-label',queue()?'Estado del cobro en SECOP II, en pesos colombianos':'Etapa del gasto en pesos colombianos')
  if(queue()){
    $('stages').innerHTML=Object.entries(states).map(([k,{label,value}])=>{
      const members=bills.filter(f=>f.state===value)
      return `<button data-state="${k}" data-tone="${members.length?paymentTone(members[0]):''}" data-focus="${k}" aria-pressed="${filter.state===k}"><span>${label} <small>${members.length}</small></span><strong>${pesos(invoiceTotal(members))}</strong></button>`
    }).join('')
  }else{
    $('stages').innerHTML=Object.entries(stages).map(([k,name])=>`<button data-stage="${k}" data-tone="${k==='paid'&&sums.paid?'good':''}" data-focus="${k}" aria-pressed="${filter.stage===k}"><span>${name}</span><strong>${pesos(sums[k])}</strong></button>`).join('')
  }
  function node(k,label,data,chosen,org){
    return `<button data-${org?'org':'cat'}="${safe(k)}" data-focus="${safe(k)}" aria-pressed="${chosen}" class="${!data.length?'empty':''}" ${org?'title="'+agency(k).name+'"':''}>
      ${org?mark(k):''}<span><b>${safe(label)}</b><small>${pesos(amount(data))}</small></span></button>`
  }
  $('orgs').innerHTML=entities.map(e=>node(e.id,e.id==='municipio'?e.name:e.short,base.filter(c=>matchCat(c)&&c.entity===e.entity),filter.org===e.id,true)).join('')
  $('purposes').innerHTML=categories.map(k=>node(k,k,base.filter(c=>matchOrg(c)&&c.category===k),filter.cat===k,false)).join('')
  links=[]
  for(const [i,e] of entities.entries())for(const [j,k] of categories.entries()){
    const data=base.filter(c=>c.entity===e.entity&&c.category===k)
    if(data.length)links.push({i,j,value:amount(data),on:matchOrg(data[0])&&matchCat(data[0])})
  }
  draw()
  const narrowed=filter.org||filter.cat||filter.q||filter.stage!=='contracted'
  const name=[agency(filter.org)?.name,filter.cat].filter(Boolean).join(' · ')
  if(work){
    const org=agency(filter.org)
    $('org-filter').value=filter.org
    $('current-org').innerHTML=(org?mark(org.id):icon('Database'))+'<b>'+safe(org?.short||'Todas las entidades')+'</b>'+icon('ChevronsUpDown')
    $('attach').hidden=org!==work.org
    const stageLabel=stages[filter.stage]
    const clear=filter.cat||filter.q||filter.stage!=='contracted'
    $('selection').innerHTML=`<button data-network data-focus="network" aria-controls="network" aria-expanded="${!$('network').hidden}">${icon('ChevronRight')}${stageLabel} por rubro</button>
      ${filter.cat?'<span>'+safe(filter.cat)+'</span>':''}
      ${clear?'<button data-clear>Limpiar filtros '+icon('X')+'</button>':''}
      ${byState?'<button data-all>Ver todos los cobros ('+bills.length+') '+icon('ArrowRight')+'</button>':''}`
  }else{
    $('selection').innerHTML=`<span>${name?safe(name)+' · ':''}${count(selection.length,'contrato')}${filter.stage==='paid'?' con pagos':filter.stage==='billed'?' con facturación':''}${filter.q?' · Búsqueda por expediente':''}</span>${narrowed?'<button data-clear>Limpiar filtros '+icon('X')+'</button>':'<span>Elige una entidad, una línea o un rubro</span>'}`
    if(byState)$('selection').innerHTML=`<span>${states[filter.state].label} · ${group.length}</span><button data-all>Ver todos los cobros ${icon('X')}</button>`
  }
  $('views').innerHTML=Object.entries(views).map(([k,name])=>`<button data-view="${k}" data-focus="${k}" aria-pressed="${filter.view===k}">${name} <small ${k==='alertas'&&alerts.length?'data-tone="warn"':''}>${groups[k].length}</small></button>`).join('')
  rows=group.map(item=>{
    const c=item.id?item:ledger.byId.get(item.contract)
    const f=filter.view==='cobros'?item:filter.view==='alertas'?ledger.byPayment.get(item.invoice):null
    const alert=filter.view==='alertas'?item:null
    const signal=work&&!alert&&ledger.alerts.find(a=>a.contract===c.id&&(!f||!a.invoice||a.invoice===invoiceId(f)))
    const row={c,f,alert,signal,title:alert?.title||c.title,org:agency(c.entity).name,date:f?.issued||c.date,ref:f?.number||c.ref,value:f?.amount??c[filter.stage],status:f?state(f):c.category}
    const files=documents(row)
    const open=files.filter(file=>!file.reviewed&&!file.linkedTo)
    row.docs=work?.error?'Sin conexión':open.length?open.length+' por revisar':files.length?count(files.length,'expediente'):''
    row.docTone=work?.error?'bad':files.some(file=>reviewTone(file)==='warn')?'warn':files.length?'good':''
    row.record=files.length===1?files[0].id:null
    return row
  })
  table()
  if(active)document.querySelector('[data-focus="'+CSS.escape(active)+'"]')?.focus({preventScroll:true})
}
function draw(){
  const svg=$('chart')
  // El navegador puede entregar un último resize al retirar la vista privada.
  if(!svg||!links)return
  const {width:w,height:h,top}=svg.getBoundingClientRect()
  if(!w||!h)return
  const sides=[$('orgs'),$('purposes')].map((side,s)=>[...side.children].map((el,i)=>{
    const r=el.getBoundingClientRect()
    return {el,y:r.top-top+r.height/2,value:links.filter(x=>i===(s?x.j:x.i)).reduce((n,x)=>n+x.value,0)}
  }))
  const scale=Math.min(...sides.flat().filter(n=>n.value).map(n=>n.el.offsetHeight*.77/n.value),1)
  for(const node of sides.flat()){
    node.el.style.setProperty('--width',Math.max(2,node.value*scale)+'px')
    node.y-=node.value*scale/2
  }
  svg.replaceChildren()
  const add=(parent,tag,attrs)=>{
    const e=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v)
    parent.append(e)
    return e
  }
  links.forEach(({i,j,value,on},index)=>{
    const a=sides[0][i],b=sides[1][j],size=value*scale
    const path=y=>'M0 '+(a.y+y)+' C'+w*.45+' '+(a.y+y)+' '+w*.55+' '+(b.y+y)+' '+w+' '+(b.y+y)
    const g=add(svg,'g',{class:on?'current':'away'})
    add(g,'title',{}).textContent=entities[i].name+' · '+categories[j]+' · '+pesos(value)
    add(g,'path',{d:path(size/2),'stroke-width':Math.max(1,size),class:'rib'})
    const n=Math.max(1,Math.floor(size/2.6))
    for(let t=0;t<n;t++){
      const d=path((t+.5)*size/n)
      add(g,'path',{d,class:'thread'})
      if(t%3===0)add(g,'path',{d,class:'run',pathLength:100,style:'animation-delay:-'+(t+index)*.37+'s'})
    }
    add(g,'path',{d:path(size/2),'stroke-width':Math.max(size,8),stroke:'transparent'})
    g.onclick=()=>{
      const same=filter.org===entities[i].id&&filter.cat===categories[j]
      filter.org=same?'':entities[i].id;filter.cat=same?'':categories[j]
      render()
    }
    a.y+=size;b.y+=size
  })
}
function table(){
  const type=filter.view
  const headings={title:type==='alertas'?'Señal por verificar':'Necesidad',org:'Entidad',date:type==='contratos'?'Firma':'Fecha',status:type==='contratos'?'Rubro':'Estado',value:type==='contratos'?stages[filter.stage]:type==='alertas'?'Valor asociado':'Valor del cobro'}
  const own=work&&filter.org===work.org.id
  if(sort==='docs'&&!own||sort==='org'&&own)sort='priority'
  rows.sort((a,b)=>sort==='priority'?Number(!!b.signal)-Number(!!a.signal)||b.value-a.value:
    dir*(sort==='value'?a.value-b.value:String(a[sort]||'').localeCompare(String(b[sort]||''),'es',{numeric:true})))
  // Solo se exportan columnas del corte de SECOP II, incluso con una sesión activa.
  const publicRows=sort==='docs'?[...rows].sort((a,b)=>b.value-a.value):rows
  exportRows=[['Municipio','Contrato','Factura',...Object.values(headings)],...publicRows.map(r=>[r.c.city,r.c.ref,r.f?.number,...Object.keys(headings).map(k=>r[k])])]
  const columns=own?{title:headings.title,docs:'Documentos',date:headings.date,status:headings.status,value:headings.value}:headings
  const ref=r=>`${r.f?'Factura '+safe(r.f.number||'s/n')+' · ':''}${safe(r.c.ref)}`
  const signal=r=>r.signal?`<small class="data-signal">${icon('TriangleAlert')}${safe(r.signal.title)}</small>`:''
  const status=r=>{
    const label=safe(r.status),tone=paymentTone(r.f)
    return tone?`<span class="status-tag" data-tone="${tone}">${tone==='good'?icon('Check'):''}${label}</span>`:label
  }
  const mobile=r=>work||r.f?`<small class="data-mobile">${status(r)}${own&&r.docs?' · '+safe(r.docs):''}</small>`:''
  const docCell=r=>{
    if(!own)return safe(agency(r.c.entity).short)
    if(work.error||r.docs&&!r.record)return `<span class="tone" data-tone="${r.docTone}">${safe(r.docs)}</span>`
    const label=r.docs||'Adjuntar'
    return `<button class="data-file" data-tone="${r.docTone}" data-office="${safe(r.c.id)}" ${r.record?'data-record="'+safe(r.record)+'"':''}
      aria-label="${safe(label)} · Contrato ${safe(r.c.ref)}">${icon(r.record?'FileText':'Paperclip')}${safe(label)}</button>`
  }
  $('export').disabled=!rows.length
  const slice=rows.slice(page*pageSize,(page+1)*pageSize)
  $('list').innerHTML=rows.length?`<table>
    <thead><tr>${Object.entries(columns).map(([k,name])=>`<th aria-sort="${sort!==k?'none':dir===1?'ascending':'descending'}"><button data-sort="${k}">${name}${icon(sort!==k?'ChevronsUpDown':dir===1?'ArrowUp':'ArrowDown')}</button></th>`).join('')}</tr></thead>
    <tbody>${slice.map((r,i)=>`<tr data-row="${page*pageSize+i}"><td><button><strong>${r.alert?icon('TriangleAlert'):''}${safe(r.title)}</strong><small>${ref(r)}</small>${signal(r)}${mobile(r)}</button></td>
      <td>${docCell(r)}</td><td>${shortDate(r.date)}</td><td>${status(r)}</td><td>${pesos(r.value)}${icon('ChevronRight')}</td></tr>`).join('')}</tbody></table>
    <div class="pages"><span>${page*pageSize+1}–${page*pageSize+slice.length} de ${rows.length}</span>
      <button aria-label="Anterior" data-page="-1" ${page?'':'disabled'}>${icon('ChevronLeft')}</button><button data-page="1" aria-label="Siguiente" ${(page+1)*pageSize>=rows.length?'disabled':''}>${icon('ChevronRight')}</button></div>`:
    '<div class="blank">Sin registros para esta selección. '+
      (work&&!filter.q&&!filter.cat&&!filter.state&&filter.stage==='contracted'
        ?'<button data-view="contratos">Ver contratos</button>':'<button data-clear>Limpiar filtros</button>')+'</div>'
}
function detail(row){
  inspected=row
  const {c,f}=row
  const related=ledger.related(c.id)
  const alerts=ledger.alerts.filter(a=>a.contract===c.id&&(!work||!f||!a.invoice||a.invoice===invoiceId(f)))
  const evidence=alerts.some(a=>a.title==='Registro repetido en origen')
    ?'<a href="/visor.html?evidencia">Ver cruce con TypeSafe '+icon('ArrowUpRight')+'</a>':''
  const focused=work&&f
  const contract=pairs([['Rubro',c.category],['Proveedor',c.vendor||'Nombre omitido'],['Estado',c.status],['Firma',shortDate(c.date)],['Inicio',shortDate(c.start)],['Terminación',shortDate(c.end)],['Contratado',pesos(c.contracted)],['Facturado',pesos(c.billed)],['Pagado',pesos(c.paid)]])
  const d=$('detail')
  d.innerHTML=`<div class="line"><span>Contrato ${safe(c.ref)}</span><button aria-label="Cerrar detalle" data-close>${icon('X')}</button></div>
    <h2 id="detail-title">${safe(c.title)}</h2>
    <div class="identity">${mark(c.entity)}<div>${agency(c.entity).name}<small>${safe(c.city)} · ${safe(c.department)}</small></div></div>
    ${focused?`<div class="data-bill"><span>Factura ${safe(f.number||'s/n')} · ${safe(f.state==='Enviado Por Proveedor'?'Enviado por proveedor':f.state)}</span>
      <strong class="tone" data-tone="${paymentTone(f)}">${pesos(f.amount)}</strong>
      ${pairs([['Proveedor',c.vendor||'Nombre omitido'],['Emisión',shortDate(f.issued)],['Recepción',shortDate(f.received)],['Pago',f.paidOn?shortDate(f.paidOn):'Sin pago reportado']])}</div>`:''}
    ${alerts.map(a=>'<p class="notice" data-tone="warn">'+icon('TriangleAlert')+safe(a.note)+'</p>').join('')}
    ${work&&evidence?`<div class="data-evidence">${evidence}</div>`:''}
    ${isOwn(c)?'<div id="case-actions">'+officeActions(work,c,f)+'</div>':''}
    ${focused?`<details><summary>Datos del contrato</summary>${contract}</details>`:contract}
    <details><summary>Identificadores y modalidad</summary>${pairs([['Contrato',c.id],['Proceso',c.process],['Tipo',c.type],['Modalidad',c.method],['Actualización',shortDate(c.updated)]])}</details>
    <details><summary>Objeto del contrato</summary><p>${safe(c.object)}</p></details>
    <h3>Cobros publicados (${related.length})</h3>
    ${related.length?related.map(x=>`<details ${x===f&&!work?'open':''}><summary>${safe(x.number||x.seq)} · ${pesos(x.amount)} · <span class="tone" data-tone="${paymentTone(x)}">${safe(state(x))}</span></summary>
      ${pairs([['Emisión',shortDate(x.issued)],['Recepción',shortDate(x.received)],['Pago',shortDate(x.paidOn)],['CUFE',x.cufe]])}
      <button class="quiet" data-json="${invoiceId(x)}">${icon('Download')} Datos del cobro</button></details>`).join(''):'<p>Sin cobros en el corte consultado.</p>'}
    <div class="links">
    ${work?'':evidence}
    <a href="${safe(c.url)}" target="_blank" rel="noopener">Expediente en SECOP II ${icon('ArrowUpRight')}</a>
    <a href="/visor.html?${focused?'cobro='+invoiceId(f):'contrato='+c.id}">Abrir en el visor 3D ${icon('ArrowRight')}</a>
    ${work?'':`<a href="/funcionarios.html?contrato=${c.id}">${icon('LockKeyhole')} Contrastar un documento</a>`}</div>`
  d.showModal()
  d.scrollTop=0
}
$('detail').onclick=e=>{
  const btn=e.target.closest('button')
  if(btn?.dataset.json)download('tectra-'+btn.dataset.json+'.json',JSON.stringify(ledger.byPayment.get(btn.dataset.json),null,2))
  if(btn?.hasAttribute('data-close')||e.target===$('detail')&&e.clientX<$('detail').getBoundingClientRect().left)$('detail').close()
}
$('explorer').onclick=e=>{
  const target=e.target.closest('button,[data-row]')
  if(!target||target.dataset.office!==undefined)return
  const item=target.closest('[data-row]')
  if(item)return detail(rows[+item.dataset.row])
  const d=target.dataset
  if(d.cat||d.org)return toggle(d.cat?'cat':'org',d.cat||d.org)
  if(d.sort){dir=sort===d.sort?-dir:d.sort==='value'?-1:1;sort=d.sort;page=0;table();document.querySelector('[data-sort="'+sort+'"]').focus({preventScroll:true});return}
  if(d.page){page+=+d.page;table();$('views').scrollIntoView({block:'start'});return}
  if(d.state)return toggle('state',d.state)
  if('network' in d){
    $('network').hidden=!$('network').hidden
    target.setAttribute('aria-expanded',String(!$('network').hidden))
    draw()
    return
  }
  if(d.stage){filter.stage=d.stage;filter.state=''}
  else if(d.view){
    if(work&&filter.view!==d.view)sort='priority'
    filter.view=d.view
    filter.state=''
  }else if('all' in d)filter.state=''
  else if('clear' in d){
    Object.assign(filter,{org:work?filter.org:'',cat:'',stage:'contracted',state:'',q:''})
    $('search').value=''
  }else return
  render()
}
$('org-filter').onchange=e=>{
  filter.org=e.target.value
  filter.state=''
  filter.stage='contracted'
  filter.cat=''
  render()
}
$('search').oninput=e=>{filter.q=e.target.value;render()}
$('export').onclick=()=>{
  const quote=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"'
  download('Tectra-'+filter.view+'.csv','\uFEFF'+exportRows.map(r=>r.map(quote).join(';')).join('\r\n'),'text/csv;charset=utf-8')
}
function officeMode(){
  document.title='Control del gasto · Tectra'
  $('explorer').classList.add('data-office')
  $('headline').textContent='Control del gasto'
  $('source').hidden=true
  $('workspace-actions').hidden=false
  $('org-filter').innerHTML='<option value="">Todas las entidades</option>'+entities.map(e=>
    `<option value="${e.id}">${safe(e.name)}${e.id===work.org.id?' · Mi entidad':''}</option>`).join('')
  $('attach').innerHTML=icon('Paperclip')+'Adjuntar documento'
  $('stages').before($('data-tools'))
  $('network').hidden=true
  $('network').before($('selection'))
  if(!filter.org&&params.get('entidad')!=='todas')filter.org=work.org.id
  const initial=!['entidad','rubro','q','etapa','v','estado'].some(k=>params.has(k))
  if(initial){
    filter.view=work.invoices.length?'cobros':'contratos'
    if(work.submitted.length)filter.state='enviados'
  }
  sort='priority'
}
function refreshOffice(next){
  work=next
  if(!next||!categories)return
  render(false)
  if($('detail').open&&$('case-actions')){
    const {c,f}=inspected
    $('case-actions').innerHTML=officeActions(work,c,f)
  }
}
async function init(){
  ledger=await loadLedger()
  work=await startShell('datos',ledger,refreshOffice)
  if(work)officeMode()
  categories=ledger.categories.map(r=>r.name)
  if(!categories.includes(filter.cat))filter.cat=''
  $('scope').innerHTML=icon('MapPin')+' Manizales, Caldas · SECOP II · '+shortDate(ledger.meta.through)+' · COP'
  $('lens').innerHTML=icon('Search')
  $('search').value=filter.q
  $('export').innerHTML=icon('Download')
  $('explorer').hidden=false
  render()
  $('loading').hidden=true
  new ResizeObserver(draw).observe($('network'))
}
init().catch(err=>{$('loading').textContent='No se pudo verificar el corte de SECOP II. Vuelve a cargar la página.';console.error(err)})
