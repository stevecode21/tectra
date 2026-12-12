import {createElement,ArrowUpRight,ArrowRight,ArrowDown,ArrowUp,Check,ChevronsUpDown,ChevronRight,ChevronLeft,Database,Download,FileText,Fingerprint,Inbox,LockKeyhole,LogOut,MapPin,Paperclip,RefreshCw,Search,ShieldCheck,TriangleAlert,UploadCloud,X,Eye,EyeOff} from 'lucide'
import {createLedger} from './ledger.js'
import {safe} from './entities.js'
const icons={ArrowUpRight,ArrowRight,ArrowDown,ArrowUp,Check,ChevronsUpDown,ChevronRight,ChevronLeft,Database,Download,FileText,Fingerprint,Inbox,LockKeyhole,LogOut,MapPin,Paperclip,RefreshCw,Search,ShieldCheck,TriangleAlert,UploadCloud,X,Eye,EyeOff}
export const icon=name=>createElement(icons[name],{attrs:{'aria-hidden':'true'}}).outerHTML
export const $=id=>document.getElementById(id)
export async function loadLedger(){
  const data=await Promise.all(['secop','plan-pagos','manifiesto'].map(async key=>{
    const response=await fetch('/data/'+key+'.json')
    if(!response.ok)throw Error('No se pudo cargar el corte.')
    return response.json()
  }))
  return createLedger(...data)
}
export const pairs=rows=>'<dl>'+rows.filter(([,value])=>value!==null&&value!==undefined&&value!=='').map(([key,value])=>'<dt>'+safe(key)+'</dt><dd>'+safe(value)+'</dd>').join('')+'</dl>'
export function download(name,content,type='application/json'){
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(new Blob([content],{type}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
