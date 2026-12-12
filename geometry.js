import * as THREE from 'three'
import {sites} from './sites.js'

// Coordinates in metres. Interpolate the Terrarium samples at their pixel centres.
export function sampler({height,step,x,z}) {
  return (e,s)=>{
    const a=THREE.MathUtils.clamp((e-x)/step-.5,0,510.99)
    const b=THREE.MathUtils.clamp((s-z)/step-.5,0,254.99)
    const i=Math.floor(b)*512+Math.floor(a), u=a%1, v=b%1
    return ((height[i]*(1-u)+height[i+1]*u)*(1-v)+(height[i+512]*(1-u)+height[i+513]*u)*v)/10-2126
  }
}
const seed=(x,z)=>{const h=Math.sin(x*41.263+z*13.1)*43758.5;return h-Math.floor(h)}
// Shared indexed batches, culled per city block. uv contains local façade coordinates.
// meta = material id, diffuse shading, intervention index, random variation.
class Batch {
  pos=[];uv=[];meta=[];idx=[]
  point(x,y,z,u,v,mode,shade,site=-1,tone=0){
    this.pos.push(x,y,z);this.uv.push(u,v);this.meta.push(mode,shade,site,tone)
  }
  face(){const i=this.pos.length/3-4;this.idx.push(i,i+1,i+2,i,i+2,i+3)}
  mesh(mat){
    const g=new THREE.BufferGeometry()
    for(const [name,array,size] of [['position',this.pos,3],['uv',this.uv,2],['meta',this.meta,4]])g.setAttribute(name,new THREE.Float32BufferAttribute(array,size))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return new THREE.Mesh(g,mat)
  }
}
const ring = (x,z,w,d,angle=0)=>[[x-w,z-d],[x+w,z-d],[x+w,z+d],[x-w,z+d]].map(([a,b])=>new THREE.Vector2(x+(a-x)*Math.cos(angle)-(b-z)*Math.sin(angle),z+(b-z)*Math.cos(angle)+(a-x)*Math.sin(angle)))
function solid(b,points,y,top,i,tone,roof=true,scale=1,mode=1){
  const n=points.length
  let cap=points
  if(scale!==1){
    const mid=points.reduce((a,p)=>a.add(p),new THREE.Vector2()).divideScalar(n)
    cap=points.map(p=>p.clone().lerp(mid,1-scale))
  }
  for(let j=0;j<n;j++){
    const k=(j+1)%n,p=points[j],q=points[k],a=cap[j],c=cap[k]
    const len=p.distanceTo(q)
    if(len<.05)continue
    const shade=.46+.27*(.9*(p.y-q.y)+.44*(p.x-q.x))/len
    b.point(p.x,y,p.y,0,top-y,mode,shade,i,tone)
    b.point(q.x,y,q.y,len,top-y,mode,shade,i,tone)
    b.point(c.x,top,c.y,len,0,mode,shade,i,tone)
    b.point(a.x,top,a.y,0,0,mode,shade,i,tone)
    b.face()
  }
  if(!roof)return
  const first=b.pos.length/3
  for(const p of cap)b.point(p.x,top,p.y,p.x,p.y,2,1,i,tone)
  const tri=n===4?[[0,1,2],[0,2,3]]:THREE.ShapeUtils.triangulateShape(cap,[])
  for(const f of tri)b.idx.push(first+f[0],first+f[1],first+f[2])
}
function cathedral(b,h){
  // Schematic landmark set on the mapped footprint, not a scan of its structure.
  const base=h(18,74),style=sites.findIndex(s=>s.id==='catedral')
  // Local coordinates, in metres above the plaza. A shared batch keeps all
  // tracery, glass and stone in the same draw call as the surrounding block.
  const masonry=(poly,bottom,top,taper=1,tone=.64)=>
    solid(b,poly,base+bottom,base+top,style,tone,true,taper,3)
  const box=(x,z,w,d,bottom,top,taper)=>masonry(ring(18+x,74+z,w,d),bottom,top,taper)
  const octagon=(x,z,r)=>Array.from({length:8},(_,j)=>{
    const a=(j+.5)*Math.PI/4
    return new THREE.Vector2(18+x+r*Math.cos(a),74+z+r*Math.sin(a))
  })
  // Use the wall material's existing edge illumination for pale stone ribs.
  // Glass and slate are unlit so the outlines remain legible when selected.
  const glass=[.055,-1,18], trim=[.92,style,.27], stone=[.65,style,6]
  function face(vertices,[shade,site,v]){
    const i=b.pos.length/3
    for(const [x,y,z] of vertices)b.point(x+18,base+y,z+74,0,v,3,shade,site,.7)
    b.idx.push(i,i+1,i+2)
    if(vertices.length===4)b.idx.push(i,i+2,i+3)
  }
  // Construct a pointed arch on any vertical plane from its outward normal.
  const plane=(x,z,nx,nz)=>(u,y,offset=0)=>[x+nz*u+nx*offset,y,z-nx*u+nz*offset]
  function lancet(point,u,sill,tip,width){
    const r=width/2, shoulder=tip-r*1.55
    const outline=[[0,tip],[r*.76,shoulder+r*.82],[r,shoulder],[r,sill],[-r,sill],[-r,shoulder],[-r*.76,shoulder+r*.82]]
    const at=(i,scale,depth)=>{
      const [a,y]=outline[i%outline.length]
      return point(u+a*scale,sill+(y-sill)*(1+(scale-1)*.4),depth)
    }
    for(let i=0;i<outline.length;i++){
      face([at(i,1.18,.09),at(i+1,1.18,.09),at(i+1,1,.14),at(i,1,.14)],trim)
      if(i>0&&i<outline.length-1)face([at(0,1,.13),at(i,1,.13),at(i+1,1,.13)],glass)
    }
  }
  box(0,0,19.6,26.8,-7,19)
  box(0,0,20,27,18.5,19.6)
  // Nave and transept, each with a pitched roof and two gabled façades.
  for(const [nx,nz,span,w] of [[0,1,28.5,10],[1,0,21.4,9]]){
    box(0,0,nx?span:w,nx?w:span,-7,27)
    for(const sign of [-1,1]){
      const p=plane(sign*nx*span,sign*nz*span,sign*nx,sign*nz)
      face([p(-w,27),p(0,37),p(w,27)],stone)
      face([p(0,37),p(w,27),p(w,27,-2*span),p(0,37,-2*span)],[.68+sign*.19,-1,5])
      for(const edge of [-w,w])face([p(0,37.5,.1),p(edge,27.5,.1),p(edge,26.5,.1),p(0,36.5,.1)],trim)
      for(const u of [-6,0,6])lancet(p,u,0,u?11:14,u?3.9:5.6)
      for(const u of [-7.5,-5.8,5.8,7.5])lancet(p,u,15,24,1.28)
      // Radial stone mullions and deeply contrasting rose window.
      const rose=(i,r,d)=>p(r*Math.cos(i*Math.PI/8),20+r*Math.sin(i*Math.PI/8),d)
      for(let i=0;i<16;i++){
        face([rose(i,4.9,.15),rose(i+1,4.9,.15),rose(i+1,4.26,.15),rose(i,4.26,.15)],trim)
        face([rose(i,4.26,.14),rose(i+1,4.26,.14),p(0,20,.14)],glass)
        if(i%2===0)face([rose(i-.12,4.27,.19),rose(i+.12,4.27,.19),p(0,20,.19)],trim)
      }
      for(const u of [-w+.65,w-.65]){
        const [x,,z]=p(u,0,-.35)
        box(x,z,.82,.82,-7,29,.73)
        box(x,z,.7,.7,29,34,.04)
      }
    }
  }
  for(const s of [-1,1])for(const z of [-18,-12,12,18]){
    box(s*20,z,1.55,.85,-7,21,.58)
    box(s*20,z,1,.65,21,25,.035)
    lancet(plane(s*19.6,z-Math.sign(z)*2.75,s,0),0,4,17,2.5)
  }
  // Each octagonal bell tower narrows at the gallery. The ribs run from
  // the eaves to the apex, leaving the slate facets visible between them.
  function tower(x,z,r,deck,tip,central){
    const shape=octagon(x,z,r),side=r*Math.cos(Math.PI/8)
    masonry(shape,central?28:-7,deck)
    const low=central?39:22
    for(const y of [low-1,deck-1.5])masonry(octagon(x,z,r*1.08),y,y+1.3,.98,1)
    masonry(octagon(x,z,r*1.13),deck-.15,deck+.85,.96)
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4,nx=Math.cos(a),nz=Math.sin(a)
      const p=plane(x+nx*side,z+nz*side,nx,nz)
      if(central){
        for(const u of [-1.54,1.54])lancet(p,u,low+.5,deck-3,2.15)
      }else{
        lancet(p,0,low+.3,deck-2.55,2.28)
        lancet(p,0,5,18,2.12)
      }
      const q=shape[j],u=q.x-18,v=q.y-74,ox=u-x,oz=v-z
      const corner=(i,k,y)=>{
        const t=shape[i%8]
        return [x+(t.x-18-x)*k,y,z+(t.y-74-z)*k]
      }
      const peak=[x,tip,z]
      face([corner(j,1,deck+.85),corner(j+1,1,deck+.85),peak],[.62-.38*Math.cos(a+.15),-1,3])
      // The bevel straddles both faces. The ridge peaks break the silhouette.
      const size=central ? .76 : .47,extra=central?7:4
      const pier=ring(q.x,q.y,size,size,a+Math.PI/8)
      masonry(pier,central?33:-7,deck+1.4,.84,.94)
      masonry(pier,deck+1.4,deck+extra,.035)
      const tx=-oz/r*size*.4,tz=ox/r*size*.4
      face([[u+tx,deck+1,v+tz],[u-tx,deck+1,v-tz],peak],trim)
    }
  }
  for(const sx of [-1,1])for(const sz of [-1,1])tower(15*sx,22*sz,5.8,34,58,false)
  tower(0,0,9.4,56,102,true)
  box(0,0,.27,.27,100,106)
  box(0,0,1.35,.23,104,104.45)
  box(0,0,.23,1.35,104,104.45)
}
function tree(b,x,z,y,r) {
  const points=Array.from({length:6},(_,i)=>new THREE.Vector2(x+Math.cos(i*Math.PI/3)*r,z+Math.sin(i*Math.PI/3)*r))
  solid(b,ring(x,z,.22,.22),y-1,y+3,-1,.1,false,1,4)
  solid(b,points,y+2,y+2+r*1.45,-1,seed(x,z),true,.52,4)
}
export function buildCity(data,alt,mat,root,h) {
  const chunks=new Map()
  const at=(x,z)=>{
    const key=Math.floor(x/420)+','+Math.floor(z/420)
    if(!chunks.has(key))chunks.set(key,new Batch())
    return chunks.get(key)
  }
  const {terrain:t}=data
  const floor=new Batch()
  for(let j=0;j<=256;j++)for(let i=0;i<=512;i++){
    const x=t.x+(i+.5)*t.step,z=t.z+(j+.5)*t.step,y=h(x,z)
    const l=THREE.MathUtils.clamp(.52+(h(x+10,z+4)-y)*.058,.18,.9)
    floor.point(x,y-.22,z,0,0,0,l)
    const k=j*513+i
    if(i<512&&j<256)floor.idx.push(k,k+1,k+513,k+513,k+1,k+514)
  }
  root.add(floor.mesh(mat))
  for(const road of data.roads){
    const w=road[0]*.5
    for(let i=1;i<road.length-2;i+=2){
      const [x,z,u,v]=road.slice(i,i+4), dx=u-x,dz=v-z,len=Math.hypot(dx,dz)
      if(!len)continue
      const b=at(x,z),n=Math.ceil(len/8),nx=dz/len,nz=-dx/len
      for(let j=0;j<n;j++){
        for(const [a,m] of [[j,-1],[j,1],[j+1,1],[j+1,-1]]){
          const px=x+dx*a/n+m*nx*w,pz=z+dz*a/n+m*nz*w
          b.point(px,h(px,pz)+.34,pz,m,a*len/n,5,w)
        }
        b.face()
      }
      if(w>2.3&&seed(x,z)>.5 && Math.abs(x)<4500){
        const px=x+nx*(w+1.8),pz=z+nz*(w+1.8)
        tree(b,px,pz,h(px,pz),1.25+seed(z,x)*1.5)
      }
    }
  }
  for(const [index,f] of data.buildings.entries()){
    let x=0,z=0,lo=Infinity,hi=-Infinity
    const points=[]
    for(let j=1;j<f.length;j+=2){
      const p=new THREE.Vector2(f[j],f[j+1])
      points.push(p); x+=p.x;z+=p.y
      const y=h(p.x,p.y);lo=Math.min(lo,y);hi=Math.max(hi,y)
    }
    x/=points.length; z/=points.length
    if(Math.abs(x-18)<20&&z>43&&z<106)continue
    const area=THREE.ShapeUtils.area(points)
    const b=at(x,z),tone=seed(x,z)
    const site=sites.findIndex(s=>Math.hypot(s.x-x,s.z-z)<s.r*(.82+tone*.36))
    const guess=area>450? 12+Math.floor(tone*7)*3:6+Math.floor(tone*3)*3
    const height=f[0]!==5?f[0]:alt?.[index]||guess
    const y=hi+height
    solid(b,points,lo-2,y,site,tone)
    if((area>115&&tone>.29||height>20) && points.length<=8){
      const size=Math.min(4,Math.sqrt(area)*.16)
      const angle=Math.atan2(points[1].y-points[0].y,points[1].x-points[0].x)
      solid(b,ring(x,z,size,size*.62,angle),y-.1,y+1.5+tone,site,tone*.82,true,1,3)
    }
  }
  cathedral(at(18,74),h)
  for(const [x,z] of [[0,0],[490,-15]]){
    const b=at(x,z)
    for(let i=-3;i<=3;i++)for(const sign of [-1,1])tree(b,x+sign*32,z+i*9,h(x+sign*32,z+i*9),2.1+seed(i,sign))
  }
  for(const b of chunks.values())root.add(b.mesh(mat))
}
