export const entities=[
  {id:'municipio',name:'Municipio de Manizales',short:'Municipio',entity:'MUNICIPIO DE MANIZALES'},
  {id:'infi',name:'InfiManizales',short:'InfiManizales',entity:'INSTITUTO DE FINANCIAMIENTO PROMOCIÓN Y DESARROLLO DE MANIZALES - INFI-MANIZALES'},
  {id:'dtsc',name:'Dirección Territorial de Salud de Caldas',short:'DTSC',entity:'DIRECCIÓN TERRITORIAL DE SALUD DE CALDAS'}
]
export const agency=value=>entities.find(e=>e.entity===value||e.id===value)
export function mark(value){
  const org=agency(value)
  if(!org)return ''
  return `<img class="org-logo ${org.id}" src="/entidades/${org.id}.png" alt="" aria-hidden="true" title="${org.name}">`
}
export const pesos=n=>n==null?'Sin dato':'$'+n.toLocaleString('es-CO',{maximumFractionDigits:2})
export function safe(value){
  return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
}
export const shortDate=s=>s?new Date(s.slice(0,10)+'T12:00:00').toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric'}):'Sin fecha'
