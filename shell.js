import {createElement, Map as MapIcon, ChartNoAxesCombined, Files, ReceiptText, ScanSearch, CircleHelp,
  TriangleAlert, Inbox, ChartPie, Database, LogOut, LockKeyhole, Menu, X, PanelLeftClose,
  PanelLeftOpen, Paperclip, ChevronRight, FolderOpen} from 'lucide'
import {agency,mark,safe} from './entities.js'
import {invoiceId} from './ledger.js'
import {reviewTone} from './signals.js'
import {workload} from './workload.js'
import './shell.css'

const glyph=i=>createElement(i,{attrs:{'aria-hidden':'true'}}).outerHTML
// El middleware privado solo se sirve en loopback, incluso en vite preview.
export const localOffice=['localhost','127.0.0.1','[::1]'].includes(location.hostname)
const header=document.getElementById('header')
const mobile=matchMedia('(max-width:760px)')
const narrow=matchMedia('(max-width:1100px)')
const auth=typeof BroadcastChannel==='function'?new BroadcastChannel('tectra-session'):null
const changes=typeof BroadcastChannel==='function'?new BroadcastChannel('tectra-cases'):null
let page,active,identity,work,compact=false,drawer=false,refresh,navigate
try{compact=localStorage.getItem('tectra-nav')==='compact'}catch{}
function layout(){
  const overlay=drawer&&narrow.matches
  const mini=!mobile.matches&&(narrow.matches?!drawer:compact)
  const expanded=narrow.matches?drawer:!mini
  document.body.classList.toggle('mini-nav',mini)
  document.body.classList.toggle('open-nav',overlay)
  document.querySelector('main').inert=overlay
  const name=expanded?'Contraer navegación':'Abrir navegación'
  for(const b of header.querySelectorAll('[data-toggle]')){
    b.setAttribute('aria-expanded',String(expanded))
    b.setAttribute('aria-label',name)
    b.title=name
    b.innerHTML=glyph(mobile.matches?drawer?X:Menu:expanded?PanelLeftClose:PanelLeftOpen)
  }
}
function closeNavigation(){
  drawer=false
  layout()
}
export function setActive(view){
  active=view
  for(const el of header.querySelectorAll('[data-area]')){
    if(el.dataset.area===view){
      el.setAttribute('aria-current','page')
      header.querySelector('.mobile-title').textContent=el.querySelector('span').textContent
    }else el.removeAttribute('aria-current')
  }
}
function draw(ledger){
  const label=work?.org.short
  const item=(area,icon,title,href,num,remark='')=>`<a class="nav-item" data-area="${area}" ${num>0&&['office','alerts'].includes(area)?'data-tone="warn"':''} href="${href}" title="${title}" aria-label="${title}${num!=null?', '+num:''}${remark?' · '+remark:''}">${glyph(icon)}<span>${title}</span>${num!=null?'<b>'+num+'</b>':remark?'<small>'+remark+'</small>':''}</a>`
  const brand='<a class="wordmark" href="/" aria-label="Inicio de Tectra"><img src="/tectra.svg" alt=""><img src="/tectra-nombre.svg" alt="Tectra"></a>'
  const toggle='<button data-toggle aria-controls="navigation"></button>'
  const scope=work||ledger
  const section=(map,table)=>page==='mapa'?'/visor.html?'+map:'/datos.html?v='+table

  header.innerHTML=`<div class="mobile-line">${toggle}${brand}<span class="mobile-title"></span></div>
    <button class="scrim" tabindex="-1" aria-label="Cerrar menú" data-dismiss></button>
    <div id="navigation">
      <div class="desktop-line">${brand}${toggle}</div>
      <nav aria-label="Espacio de trabajo">
        <div class="nav-group">
          <div class="nav-caption">Explorar</div>
          ${item('home',MapIcon,'Mapa 3D','/visor.html')}
          ${item('datos',ChartNoAxesCombined,'Datos','/datos.html')}
        </div>
        <div class="nav-group">
          <div class="nav-caption">${work?'Mi entidad':'Seguimiento'}</div>
          ${work?item('office',Inbox,'Bandeja','/funcionarios.html',work.error?null:work.open.length):''}
          ${item('contracts',Files,'Contratos',section('contratos','contratos'),scope?.contracts.length)}
          ${item('invoices',ReceiptText,'Cobros',section('facturas','cobros'),scope?.invoices.length)}
          ${item('alerts',TriangleAlert,'Alertas',section('alertas','alertas'),scope?.alerts.length)}
        </div>
        <div class="nav-group">
          <div class="nav-caption">Presupuesto</div>
          ${item('plan',ChartPie,'Cupos por rubro','/visor.html?cupos')}
          ${item('control',ScanSearch,'Control previo','/visor.html?control',null,'Ensayo')}
        </div>
        <div class="nav-group foot-nav">
          ${item('sources',Database,'Fuentes',page==='datos'?'#fuentes':'/visor.html?fuentes')}
          ${item('info',CircleHelp,'Ayuda del mapa','/visor.html?ayuda')}
        </div>
      </nav>
      <div class="user-block">
        ${work?`<div class="user-tag" title="${safe(identity.email)}">${mark(identity.entity)}<span>${safe(label)}<small>${safe(identity.email)}</small></span></div>
          <button class="nav-item" data-logout title="Cerrar sesión" aria-label="Cerrar sesión">${glyph(LogOut)}<span>Cerrar sesión</span></button>`:
          item('office',LockKeyhole,'Funcionarios','/funcionarios.html'+(page==='office'?'':'?volver='+page))}
      </div>
    </div>`
  setActive(active)
  layout()
}
function reset(){
  document.body.replaceChildren()
  location.reload()
}
async function logout(){
  try{
    const r=await fetch('/api/session',{method:'DELETE',headers:{'Content-Type':'application/json'},body:'{}'})
    if(!r.ok||!(r.headers.get('content-type')||'').includes('application/json'))throw Error()
    auth?.postMessage('changed')
    document.body.replaceChildren()
    location.replace(page==='office'?'/funcionarios.html':location.pathname)
  }catch{window.alert('No se pudo cerrar la sesión. Vuelve a intentarlo.')}
}
function bindShell(){
  header.onclick=e=>{
    const target=e.target.closest('button,a')
    if(!target)return
    if(target.hasAttribute('data-toggle')){
      if(narrow.matches)drawer=!drawer
      else{
        compact=!compact
        try{localStorage.setItem('tectra-nav',compact?'compact':'wide')}catch{}
      }
      return layout()
    }
    if(target.hasAttribute('data-dismiss'))return closeNavigation()
    if(target.hasAttribute('data-logout'))return logout()
    if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
    if(drawer)closeNavigation()
    if(navigate&&target.pathname==='/visor.html'){
      e.preventDefault()
      navigate(target.dataset.area)
    }
  }
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!drawer)return
    e.preventDefault()
    e.stopImmediatePropagation()
    closeNavigation()
    header.querySelector(mobile.matches?'.mobile-line button':'.desktop-line button').focus()
  },true)
  for(const query of [mobile,narrow])query.addEventListener('change',closeNavigation)
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-office]')
    if(b){e.preventDefault();openOffice(b.dataset.office,b.dataset.record)}
  })
  window.addEventListener('pageshow',e=>{if(e.persisted)reset()})
}

// La bandeja ya administra la sesión y recibe la lista al autenticar.
export function officeShell(ledger,account,rows=[]){
  if(!page)bindShell()
  active=page='office'
  identity=account
  work=account?workload(ledger,account,rows):null
  draw(ledger)
}

async function currentUser(){
  if(!localOffice)return null
  try{
    const response=await fetch('/api/session',{cache:'no-store'})
    if(response.ok)return (await response.json()).user||null
  }catch{}
  return null
}
export async function startShell(area,ledger,onChange,onNavigate){
  page=area
  active=area==='mapa'?'home':area
  navigate=onNavigate
  bindShell()
  if(auth)auth.onmessage=reset
  identity=await currentUser()
  const verify=async()=>{
    const account=await currentUser()
    if(account?.email!==identity?.email||account?.entity!==identity?.entity){reset();return false}
    return true
  }
  let revision=0
  refresh=async(initial=false)=>{
    const id=++revision
    if(identity){
      let rows,error=false
      try{
        const r=await fetch('/api/cases',{cache:'no-store'})
        if(!r.ok)throw Error()
        rows=(await r.json()).rows
        if(!Array.isArray(rows))throw Error()
      }catch{error=true;rows=[]}
      if(id!==revision||!await verify()||id!==revision||!header.isConnected)return
      work={...workload(ledger,identity,rows),error}
    }
    draw(ledger)
    if(!initial&&header.isConnected)onChange?.(work)
  }
  await refresh(true)
  if(changes)changes.onmessage=()=>{if(identity&&!document.getElementById('private-office'))refresh()}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)verify()})
  setInterval(()=>{if(identity&&!document.hidden)verify()},60000)
  return work||null
}

export function officeActions(state,c,f=null){
  if(!state||state.org!==agency(c.entity))return ''
  const records=(f?state.byInvoice.get(invoiceId(f)):state.byContract.get(c.id))||[]
  const items=records.map(r=>{
    const name=r.kind==='receipt'?'Recibido':r.kind==='supplier'?'Proveedor':'Factura'
    const status=r.reviewed?(r.issues.length?'Revisado con alertas':'Revisado'):r.linkedTo?'Vinculado':r.issues.length?'Con alertas':'Por revisar'
    return `<button data-office="${safe(c.id)}" data-record="${safe(r.id)}">${glyph(FolderOpen)}<span>${safe(name+' '+(r.fields.number||r.files[0].name))}<small class="tone" data-tone="${reviewTone(r)}">${status}</small></span>${glyph(ChevronRight)}</button>`
  }).join('')
  return `<div class="office-actions">${state.error?'<small>La bandeja no está disponible. Vuelve a cargar para ver tus expedientes.</small>':items}
    <button data-office="${safe(c.id)}">${glyph(Paperclip)}Adjuntar documento</button></div>`
}

// El contrato es público. El identificador de un expediente se transmite
// únicamente al panel de esta pestaña, nunca a una URL.
export function openOffice(contract='',record=''){
  if(!identity||!work||document.getElementById('private-office'))return
  if(contract&&!work.contracts.some(c=>c.id===contract))return
  const panel=document.createElement('dialog')
  panel.id='private-office'
  panel.setAttribute('aria-label','Bandeja privada')
  panel.innerHTML=`<div>${glyph(LockKeyhole)}${safe(work.org.short)} · Bandeja privada<button title="Cerrar bandeja" aria-label="Cerrar bandeja">${glyph(X)}</button></div>
    <iframe title="Documentos de la entidad" src="/funcionarios.html?panel=1${contract?'&amp;contrato='+encodeURIComponent(contract):''}"></iframe>`
  const frame=panel.querySelector('iframe')
  function receive(e){
    if(e.origin!==location.origin||e.source!==frame.contentWindow)return
    if(e.data==='office-ready')frame.contentWindow.postMessage({type:'open-office',record},location.origin)
    if(e.data==='office-close')panel.close()
    if(e.data==='office-expired')reset()
  }
  window.addEventListener('message',receive)
  panel.onclose=()=>{
    window.removeEventListener('message',receive)
    panel.remove()
    const opener=document.activeElement
    const label=opener?.getAttribute('aria-label')
    const id=opener?.id
    refresh().then(()=>{
      if(document.activeElement!==document.body)return
      const target=(id&&document.getElementById(id))||[...document.querySelectorAll('[data-office]')].find(b=>
        b.dataset.office===contract&&(b.dataset.record||'')===record&&b.getAttribute('aria-label')===label)
      if(target)target.focus({preventScroll:true})
    })
  }
  panel.querySelector('button').onclick=()=>panel.close()
  document.body.append(panel)
  panel.showModal()
}
