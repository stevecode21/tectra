import * as THREE from 'three'
import {buildCity,sampler} from './geometry.js'
import {materials} from './material.js'
import {sites} from './sites.js'
const clamp=THREE.MathUtils.clamp
const midpoint=values=>(Math.min(...values)+Math.max(...values))/2
const json=async name=>{const r=await fetch('/data/'+name+'.json');if(!r.ok)throw Error(name);return r.json()}
const small=()=>innerWidth<=760
export async function startMap(canvas,markers,onDamage){
  const [data,alt,points]=await Promise.all(['manizales','alturas','observaciones'].map(json))
  if(!canvas.isConnected)return
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8))
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,2,26000)
  scene.background=new THREE.Color('#090909')
  const h=sampler(data.terrain),{mat,renderShadows,uniforms}=materials(renderer,scene,{contrast:1.09})
  buildCity(data,alt,mat,scene,h)
  const focus=new THREE.Vector3(),v=new THREE.Vector3()
  const panel=document.querySelector('#panel'),tools=document.querySelector('#tools')
  const reduced=matchMedia('(prefers-reduced-motion:reduce)')
  // Read the actual panel edge, including the outer gutter. A folded panel has no width.
  const mapWidth=()=>!small()&&panel.offsetWidth?panel.offsetLeft:canvas.clientWidth
  let edge,bottom,height
  // Project the pin relative to the focus, in camera axes and metres.
  function pin(s,x,z,a,p){
    const right=(s.x-x)*Math.cos(a)-(s.z-z)*Math.sin(a)
    const along=(s.z-z)*Math.cos(a)+(s.x-x)*Math.sin(a)
    const up=h(s.x,s.z)-h(x,z)+10
    return {right,depth:along*Math.cos(p)+up*Math.sin(p),down:along*Math.sin(p)-up*Math.cos(p)}
  }
  // Fit the four downtown sites to the usable part of the canvas at any aspect ratio.
  function home(){
    const x=211,z=-81,a=small()?-.22:-.57,p=small()?.8:.64
    const half=mapWidth()/2
    const focal=innerHeight/(2*Math.tan(Math.PI/10))
    let d=605
    for(const s of sites.slice(0,4)){
      const {right,depth,down}=pin(s,x,z,a,p)
      const padding=small()?(right<0?79:43):(right<0?128:108)
      const height=innerHeight/2-(down<0?154:108)
      d=Math.max(d,depth+Math.abs(right)*focal/Math.max(75,half-padding),
        depth+Math.abs(down)*focal/Math.max(75,height))
    }
    return {x,z,a,p,d}
  }
  function frameSites(group){
    const w=mapWidth(),H=innerHeight,mobile=small(),focal=H/(2*Math.tan(Math.PI/10))
    // On mobile the sheet hides the markers. Fit the map as it will appear
    // once the sheet closes, using the same optical centre as resize().
    const cx=w/2+(mobile?12:0),cy=H/2+(mobile?20:28)
    const rail=tools.getBoundingClientRect().right-canvas.getBoundingClientRect().left
    const bounds={left:rail+26,right:w-35}
    const top=Math.min(H*.41,mobile?270:215)
    const base=document.querySelector('#switch').getBoundingClientRect().top-18
    const angle=Math.atan2(Math.max(1,base-top),Math.max(1,bounds.right-bounds.left))+.12
    const p=mobile?.82:.67
    function frame(a,{left,right}=bounds){
      let x=midpoint(group.map(s=>s.x)),z=midpoint(group.map(s=>s.z)),d
      // Re-centre twice in screen space. Terrain and perspective shift the
      // midpoint of the projected bounds away from the geographic midpoint.
      for(let i=0;i<3;i++){
        const pins=group.map(s=>pin(s,x,z,a,p))
        d=535
        for(const {right:r,down,depth} of pins){
          d=Math.max(d,depth+Math.abs(r)*focal/Math.max(16,r<0?cx-left:right-cx),
            depth+Math.abs(down)*focal/Math.max(16,down<0?cy-top:base-cy))
        }
        if(i===2)break
        const dx=(cx+midpoint(pins.map(s=>s.right*focal/(d-s.depth)))-(left+right)/2)*d/focal
        const dz=(cy+midpoint(pins.map(s=>s.down*focal/(d-s.depth)))-(top+base)/2)*d/focal/Math.sin(p)
        x+=dx*Math.cos(a)+dz*Math.sin(a)
        z+=dz*Math.cos(a)-dx*Math.sin(a)
      }
      return {x,z,d,a,p}
    }
    let view=frame(angle)
    if(view.d<=15600)return view
    // A citywide selection on a narrow viewport can exceed the zoom limit.
    // Try alternate bearings with smaller gutters before clipping any pins.
    for(let i=-6;i<6;i++){
      const candidate=frame(i*Math.PI/12,{left:Math.max(76,rail+12),right:w-18})
      if(candidate.d<view.d)view=candidate
    }
    return view
  }
  function fitSites(ids){
    const group=sites.filter(s=>ids.includes(s.id))
    if(group.length)fly(()=>frameSites(group))
  }
  let framing=home,state=home(),travel,renderId,damage=false,selection,mask,filter='all'
  const labels=sites.map((s,i)=>({id:s.id,x:s.x,z:s.z,node:markers[i],chip:markers[i].querySelector('.chip'),high:18}))
  const obs=points.map(([x,z,level],i)=>{
    const node=document.createElement('button')
    node.className='observation '+(level?'seen':'maybe')
    node.title=(level?'Daño observado':'Daño posible')+' · '+(i+1)
    node.setAttribute('aria-label',node.title)
    node.onclick=()=>{onDamage(i);fly({x,z,d:385})}
    node.hidden=true
    document.querySelector('#markers').append(node)
    return {node,x,z,level,high:12}
  })
  function resize(){
    if(!canvas.isConnected)return
    const w=canvas.clientWidth,H=innerHeight,width=mapWidth()
    renderer.setSize(w,H,false)
    if(framing&&edge!==undefined&&(edge!==width||height!==H)){
      const end=framing()
      end.d=clamp(end.d,110,15600)
      if(travel)travel.end=end
      else state=end
    }
    edge=width
    height=H
    bottom=small()&&panel.offsetHeight?panel.offsetTop:H
    const centerY=small()?Math.min(H/2+20,(bottom+76)/2):H/2+28
    camera.aspect=w/H
    camera.setViewOffset(w,H,small()?-12:(w-edge)/2,H/2-centerY,w,H)
    request()
  }
  function display(){
    renderId=null
    if(!canvas.isConnected)return
    if(travel){
      const t=clamp((performance.now()-travel.time)/travel.duration,0,1)
      for(const key in travel.end)state[key]=THREE.MathUtils.lerp(travel.begin[key],travel.end[key],t*t*(3-2*t))
      state.d+=Math.sin(t*Math.PI)*travel.rise
      if(t===1) travel=null
      else request()
    }
    const {x,z,d,a,p}=state
    focus.set(x,h(x,z)+8,z)
    camera.position.set(Math.sin(a)*Math.cos(p)*d,Math.sin(p)*d,Math.cos(a)*Math.cos(p)*d+0.001).add(focus)
    camera.lookAt(focus);camera.updateMatrixWorld()
    uniforms.range.value=d
    renderShadows(focus)
    renderer.render(scene,camera)
    const used=[]
    const mobile=small(),bar=tools.getBoundingClientRect(),origin=canvas.getBoundingClientRect().left
    const brief=(d>1500||mobile)&&!selection
    const half=brief?(mobile?73:82):96
    for(const mark of damage?obs:labels){
      const {x,z,node,high}=mark
      v.set(x,h(x,z)+high,z).project(camera)
      const px=(1+v.x)*canvas.clientWidth*.5,py=(1-v.y)*innerHeight*.5
      const skip=damage?(filter==='seen'&&!mark.level||filter==='maybe'&&mark.level):mask&&!mask.includes(mark.id)
      const nearTools=py>=bar.top-12&&py<=bar.bottom+94
      const inset=nearTools?Math.max(72,bar.right-origin+8):8
      node.hidden=!!skip||v.z>1||v.z<0||px<inset||py<87||px>edge-12||py>bottom-12
      if(!node.hidden){
        node.style.left=px+'px';node.style.top=py+'px'
        if(!damage){
          // Slide only the chip at the edges. The pin stays on the projected building.
          const cx=clamp(px,inset+half,edge-half-8)
          const close=used.some(([u,v])=>Math.abs(cx-u)<2*half&&Math.abs(py-v)<(brief?75:102))
          const behindHeading=cx-half<260&&py<(mobile?265:212)
          const selected=mark.id===selection
          const fitted=framing&&framing!==home
          const dot=behindHeading||py<180||edge<inset+2*half+8||(!selected&&(close||d>5400&&!fitted))
          node.classList.toggle('cluster',py<150||(behindHeading&&py<260)||(!selected&&close))
          node.classList.toggle('tiny',dot)
          node.classList.toggle('brief',brief)
          mark.chip.style.setProperty('--label-x',(cx-px)+'px')
          if(!dot)used.push([cx,py])
        }
      }
    }
    document.querySelector('#north').style.transform='rotate('+a+'rad)'
    document.querySelector('#coord').textContent=(data.lat-z/110583).toFixed(4)+'° N  '+(-data.lon-x/110888).toFixed(4)+'° O'
    const mpp=d*.64984/innerHeight,dist=[10,20,50,100,200,500,1000].find(x=>x/mpp>46)||1000
    const scale=document.querySelector('#scale')
    scale.textContent=dist+' m';scale.style.width=dist/mpp+'px'
  }
  function request(){renderId??=requestAnimationFrame(display)}
  function fly(params,duration){
    framing=typeof params==='function'?params:null
    const end={...state,...(framing?framing():params)}
    end.d=clamp(end.d,110,15600)
    if(reduced.matches){state=end;travel=null}
    else{
      const len=Math.hypot(state.x-end.x,state.z-end.z)
      travel={begin:{...state},end,time:performance.now(),duration:duration??(len>100?820:320),rise:Math.min(940,len*.25)}
    }
    request()
  }
  function setLayer(isDamage,selected=null,scope=null,choice='all'){
    damage=isDamage;selection=selected;mask=scope;filter=choice
    uniforms.damage.value=damage?.42:0
    uniforms.brightness.value=sites.map(s=>damage||mask&&!mask.includes(s.id)?0:selection&&selection!==s.id?.1:1)
    for(const item of damage?labels:obs)item.node.hidden=true
    for(let i=0;i<markers.length;i++)markers[i].classList.toggle('selected',sites[i].id===selection)
    request()
  }
  function pan(dx,dy){
    framing=null
    const {a,d,p}=state, k=d*.65/innerHeight
    state.x=clamp(state.x-k*(Math.cos(a)*dx+Math.sin(a)*dy/Math.sin(p)),-2120,6460)
    state.z=clamp(state.z-k*(-Math.sin(a)*dx+Math.cos(a)*dy/Math.sin(p)),-2240,1960)
  }
  const pointers=new Map()
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.onpointerdown=e=>{travel=null;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)}
  canvas.onlostpointercapture=e=>pointers.delete(e.pointerId)
  canvas.onpointermove=e=>{
    const old=pointers.get(e.pointerId)
    if(!old)return
    framing=null
    const dx=e.clientX-old.clientX,dy=e.clientY-old.clientY
    if(pointers.size>1){
      const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId)
      const dist=p=>Math.max(8,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY))
      state.d=clamp(state.d*dist(old)/dist(e),110,15600)
    }else if(e.buttons===2||e.shiftKey){
      state.a-=dx*.005;state.p=clamp(state.p+dy*.005,.36,1.568)
    }else pan(dx,dy)
    pointers.set(e.pointerId,e);request()
  }
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();travel=null;framing=null;state.d=clamp(state.d*Math.exp(clamp(e.deltaY,-145,145)*.0018),110,15600);request()
  },{passive:false})
  canvas.ondblclick=()=>fly({d:state.d*.66})
  canvas.onkeydown=e=>{
    if(e.key.startsWith('Arrow')){e.preventDefault();travel=null;pan(({ArrowLeft:55,ArrowRight:-55})[e.key]||0,({ArrowUp:55,ArrowDown:-55})[e.key]||0);request()}
    if(['+','-','='].includes(e.key))fly({d:state.d*(e.key==='-'?1.35:.74)})
  }
  window.addEventListener('resize',resize)
  resize()
  const observer=new ResizeObserver(resize)
  observer.observe(panel)
  observer.observe(canvas)
  if(!location.search&&!reduced.matches){
    state={...state,d:state.d*1.14,p:state.p+.09,a:state.a-.11}
    fly(home,1150)
  }
  return {fly,fitSites,setLayer,resize,points,home:()=>fly(home),zoom:k=>fly({d:state.d*k}),north:()=>fly({a:0}),turn:k=>fly({a:state.a+k}),tilt:()=>fly({p:state.p>1.3?.66:1.56})}
}
