// Convertir las teselas al mismo plano métrico local, con el norte hacia -Z.
// Las coordenadas compactas de la demo están redondeadas a medio metro.
import fs from 'node:fs'
import {VectorTile} from '@mapbox/vector-tile'
import Pbf from 'pbf'
import {PNG} from 'pngjs'

const lat = 5.06805, lon = -75.51749, radians = Math.PI / 180
const tileSize = 40075016.686*Math.cos(lat*radians)/16384
const tx = l => (l+180)/360*16384
const ty = l => (1-Math.asinh(Math.tan(l*radians))/Math.PI)*8192
const mx = t => Math.round((t-tx(lon))*tileSize*2)/2
const mz = t => Math.round((t-ty(lat))*tileSize*2)/2
const buildings = [], roads = [], trees = [], seen = new Set()
const widths = {trunk:12,motorway:14,primary:10,secondary:8,tertiary:7,minor:5.6,service:3.6,track:3,path:1.8}
const write = (name,data) => fs.writeFileSync('public/data/'+name+'.json',JSON.stringify(data))
for(let x=4754;x<=4757;x++) for(let y=7960;y<=7961;y++){
  const t = new VectorTile(new Pbf(fs.readFileSync('.tmp/'+x+'-'+y+'.pbf'))).layers
  for(const layer of ['building','transportation','poi']){
    const l=t[layer]
    for(let i=0;i<(l?.length||0);i++){
      const feat=l.feature(i), props=feat.properties, size=feat.extent
      const project = p => [mx(x+p.x/size),mz(y+p.y/size)]
      if(layer==='poi' && props.class!=='tree') continue
      const width = widths[props.class]
      if(layer==='transportation' && (!width || props.brunnel==='tunnel'||feat.type!==2)) continue
      for(let path of feat.loadGeometry()){
        if(layer==='building'){
          path = path.slice(0,-1)
          const center = path.reduce((a,p)=>[a[0]+p.x/path.length,a[1]+p.y/path.length],[0,0])
          if(center.some(v=>v<0 || v>=size)) continue
          const xy=path.map(project)
          const area = xy.reduce((s,[x,y],j)=>{ const [u,v]=xy[(j+1)%xy.length]; return s+(x*v-u*y)/2 },0)
          if(area<9 || props.render_min_height>0) continue
          const key = xy.flat().join()
          if(seen.has(key))continue
          seen.add(key)
          buildings.push([props.render_height||5,...xy.flat()])
        } else if(layer==='transportation'){
          roads.push([width,...path.flatMap(project)])
        } else trees.push(project(path[0]))
      }
    }
  }
}
const height=[]
for(let i=0;i<2;i++){
  const tile=PNG.sync.read(fs.readFileSync('.tmp/'+(2377+i)+'-3980.png'))
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const p=(y*256+x)*4,d=tile.data
    height[y*512+x+256*i]=Math.round(10*(d[p]*256+d[p+1]+d[p+2]/256-32768))
  }
}
const terrain={x:mx(4754),z:mz(7960),step:tileSize/128,height}
const evidence=JSON.parse(fs.readFileSync('.tmp/evidencia.json')).capas.unosat.features
const points=evidence.filter(f=>f.properties.event_code==='EQ20260810COL' && f.properties.sensor_date==20260811 &&
  ['Damaged','Possible Damage'].includes(f.properties.dano)).map(f=>{
  const [lng,lat]=f.geometry.coordinates
  return [mx(tx(lng)),mz(ty(lat)),f.properties.dano==='Damaged'?1:0]
})
if(!buildings.length||!points.length)throw new Error('Faltan geometrías o señales, verifica la fuente')
write('manizales',{buildings,roads,terrain,trees,lat,lon,tiles:JSON.parse(fs.readFileSync('.tmp/ofm.json')).tiles[0]})
write('observaciones',points)
console.log({edificios:buildings.length,vias:roads.length,arboles:trees.length,origen:[terrain.x,terrain.z],puntos:points.length,observados:points.filter(p=>p[2]).length})
