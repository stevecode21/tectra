import * as THREE from 'three'
import {buildCity, sampler} from './geometry.js'
import {materials} from './material.js'
import {sites} from './sites.js'

const json = async name => {
  const response = await fetch('/data/' + name + '.json')
  if (!response.ok) throw Error(name)
  return response.json()
}

// Keep the viewer's terrain and height indices for the central district.
function district(data, heights) {
  const inside = (x,z) => Math.abs(x-300) < 1110 && Math.abs(z-50) < 850
  const alt = []
  const buildings = data.buildings.filter((f,i) => {
    if (!inside(f[1],f[2])) return false
    alt.push(heights[i])
    return true
  })
  const roads = data.roads.filter(r => {
    for (let i=1; i<r.length; i+=2) if (inside(r[i],r[i+1])) return true
    return false
  })
  return [{terrain:data.terrain,roads,buildings},alt]
}

export async function createScene(canvas,labels) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false})
  const [data,alt] = district(...await Promise.all(['manizales','alturas'].map(json)))
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#090909')
  const camera = new THREE.PerspectiveCamera(36,1,2,15000)
  const {mat,renderShadows,uniforms} = materials(renderer,scene)
  const h = sampler(data.terrain)
  buildCity(data,alt,mat,scene,h)
  const focus = new THREE.Vector3()
  const locations = ['galeria','bolivar','ciac','fundadores','inmaculada','catedral'].map(id => sites.find(s=>s.id===id))
  const markers = locations.map(site => {
    const link = document.createElement('a')
    link.href = '/visor.html?lugar='+site.id
    link.setAttribute('aria-label','Supervisa el gasto en '+site.name)
    const name = document.createElement('span')
    name.textContent = site.name+' ↗'
    link.append(name)
    labels.append(link)
    return {site,link,anchor:new THREE.Vector3(site.x,h(site.x,site.z)+(site.id==='catedral'?92:24),site.z)}
  })
  const vector = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const center = new THREE.Vector3(200,h(200,-140)+8,-140)
  const bounds = new THREE.Box2()
  // Fit the first three independent sites inside the area clear of text and controls.
  function overview(w,H,small) {
    const left = small ? 72 : w*.51+5
    const right = w-(small ? 72 : 87)
    const top = (small ? .61 : .22)*H
    const bottom = (small ? .825 : .76)*H
    camera.setViewOffset(w,H,0,0,w,H)
    let distance = 1150
    for (let i=0; i<4; i++) {
      camera.position.copy(center).addScaledVector(direction,distance)
      camera.lookAt(center)
      camera.updateMatrixWorld()
      bounds.makeEmpty()
      for (let j=0; j<3; j++) {
        vector.copy(markers[j].anchor).project(camera)
        bounds.expandByPoint(vector)
      }
      const ratio = Math.max((bounds.max.x-bounds.min.x)*w/(2*Math.max(80,right-left)),
                             (bounds.max.y-bounds.min.y)*H/(2*(bottom-top)))
      if (ratio <= 1 || i===3) break
      distance *= ratio*1.015
    }
    return {distance,px:(left+right)/(2*w)-(bounds.max.x+bounds.min.x)/4,
                     py:(top+bottom)/(2*H)+(bounds.max.y+bounds.min.y)/4}
  }
  uniforms.brightness.value = sites.map(s => Number(locations.includes(s)))
  let width, height
  function render({w,H,angle,progress,small}) {
    if (width !== w || height !== H) {
      width = w
      height = H
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(2200000/(w*H))))
      renderer.setSize(w,H,false)
    }
    const lerp = THREE.MathUtils.lerp
    const x = lerp(19,center.x,progress)
    const z = lerp(74,center.z,progress)
    const a = angle+2.94-.3*progress
    direction.setFromSphericalCoords(1,Math.PI/2-.84,a)
    const frame = overview(w,H,small)
    const d = lerp(399,frame.distance,progress)
    const px = lerp(small?.5:.76,frame.px,progress)
    const py = lerp(small?1.59:.62,frame.py,progress)
    camera.setViewOffset(w,H,w*(.5-px),H*(.5-py),w,H)
    focus.set(x,h(x,z)+lerp(44,8,progress),z)
    camera.position.setFromSphericalCoords(d,Math.PI/2-.36-.48*progress,a).add(focus)
    camera.lookAt(focus)
    uniforms.range.value = d * 1.13
    renderShadows(focus)
    renderer.render(scene,camera)
    if (progress<.7) return
    const placed = []
    for (const {anchor,link} of markers) {
      vector.copy(anchor).project(camera)
      const px = (vector.x+1)/2*w, py = (1-vector.y)/2*H
      const covered = placed.some(([x,y])=>Math.abs(x-px)<(small?118:153) && Math.abs(y-py)<54)
      link.hidden = covered || px < (small?65:w*.51) || px>w-(small ? 65 : 82) || py<(small ? .58 : .12)*H || py>H*.84
      if (link.hidden) continue
      link.style.transform = 'translate3d('+px+'px,'+py+'px,0)'
      placed.push([px,py])
    }
  }
  return render
}
