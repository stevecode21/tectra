import {createElement,Bridge,CableCar,House,Church,School,ChevronRight,ArrowUpRight,ArrowUp,Menu,X,Pause,Play,RotateCcw,RotateCw,Plus} from 'lucide'
import {panoramas} from './hero.js'
import {landingData} from './landing-data.js'
import {stories} from './landing-stories.js'

const $ = selector => document.querySelector(selector)
const icons = {bridge:Bridge,cable:CableCar,house:House,church:Church,school:School,go:ChevronRight,upRight:ArrowUpRight,up:ArrowUp,menu:Menu,x:X,pause:Pause,play:Play,left:RotateCcw,right:RotateCw,plus:Plus}
for (const el of document.querySelectorAll('[data-icon]')) {
  const icon = createElement(icons[el.dataset.icon])
  icon.setAttribute('aria-hidden','true')
  el.replaceWith(icon)
}

const journey = $('.journey')
const stage = $('.stage')
const hero = $('.hero')
const canvas = $('#city')
const menu = $('.menu')
function navigation(open) {
  menu.setAttribute('aria-expanded',String(open))
  $('header').classList.toggle('nav-open',open)
}
menu.onclick = () => navigation(menu.getAttribute('aria-expanded') !== 'true')
document.addEventListener('click',e => { if (!menu.contains(e.target)) navigation(false) })
document.addEventListener('keydown',e => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    navigation(false)
    menu.focus()
  }
})

async function loadData() {
  const cut = await Promise.all(['secop','plan-pagos','manifiesto'].map(async name => {
    const response = await fetch('/data/'+name+'.json')
    if (!response.ok) throw Error(name)
    return response.json()
  }))
  const data = landingData(...cut)
  const {meta} = data.ledger
  const date = new Date(meta.through+'T12:00:00').toLocaleDateString('es-CO',{dateStyle:'long'})
  $('#scope').textContent = 'El piloto de Manizales reúne una selección de contratos y pagos de SECOP II con corte al '+date+'. Las cifras corresponden a los expedientes incluidos.'
  stories(data,date)
}
loadData().catch(error => {
  console.error(error)
  for (const block of [$('#cifras'),$('#destinos')]) {
    const note = document.createElement('p')
    note.textContent = 'No se pudo comprobar el corte local de SECOP II. '
    const link = document.createElement('a')
    link.textContent = 'Consulta las fuentes originales'
    link.href = '#fuentes'
    note.append(link)
    block.replaceChildren(note)
  }
})

panoramas(journey)

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = n => Math.max(0,Math.min(1,n))
const smooth = t => t*t*(3-2*t)
const view = {w:0,H:0,small:false,angle:0,progress:0}
let paused = reduced.matches, visible = true
let render, preparation, failed = false, frame, last = 0
let reveal = 0, goal = 0, turn = 0, orbit = 0, hover = 0, pointer
let heroHeight, length, dirty = true
const request = () => {
  if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw)
}

function size() {
  view.w = stage.clientWidth
  view.H = stage.clientHeight
  view.small = matchMedia('(max-width:700px)').matches
  heroHeight = hero.offsetHeight
  length = journey.offsetHeight
  dirty = true
  scroll()
}

function unavailable() {
  failed = true
  render = null
  journey.classList.add('fallback')
  journey.classList.remove('in-model','ready')
  $('.status').textContent = 'Vista 3D no disponible. Aún puedes consultar las alertas y el gasto.'
}
function prepare() {
  if (preparation || failed) return
  preparation = import('./landing-scene.js').then(({createScene}) => createScene(canvas,$('.hotspots')))
    .then(scene => {
      if (failed) return
      render = scene
      dirty = true
      journey.classList.add('ready')
      $('.status').textContent = ''
      request()
    }).catch(unavailable)
}
canvas.addEventListener('webglcontextlost',unavailable)

function scroll() {
  const top = journey.getBoundingClientRect().top
  visible = top < innerHeight && top + length > 0
  if (!visible) return
  const progress = clamp(-top/heroHeight)
  journey.style.setProperty('--progress',String(progress))
  journey.classList.toggle('past-hero',progress>.3)
  const sweep = clamp(progress/.8)
  goal = smooth(sweep)
  if (reduced.matches) goal = Number(goal >= .5)
  if (goal && !render && !failed) {
    prepare()
  }
  if (!failed && !render) $('.status').textContent = progress>.55 ? 'Preparando Manizales en 3D…' : ''
  view.progress = reduced.matches ? Number(progress >= .5) : progress
  dirty = true
  request()
}
function approach(a,b,rate) {
  return Math.abs(b-a) < .0006 ? b : a+(b-a)*rate
}
function draw(time) {
  frame = null
  if (!visible || !render) return
  const dt = Math.min(50,time-last)
  last = time
  const fast = paused || reduced.matches
  const ease = fast ? 1 : 1-Math.exp(-dt/135)
  const prev = reveal
  reveal = goal
  if (prev !== reveal) {
    journey.classList.toggle('in-model',reveal>.96)
    dirty = true
  }
  if (reveal === 0) return
  const active = !fast && !pointer && !readingMarker
  if (active) orbit += dt*.00018
  const target = turn+.21*Math.sin(orbit)+hover
  const moving = view.angle !== target
  if (dirty || moving) {
    view.angle = approach(view.angle,target,pointer ? .48 : ease)
    render(view)
    dirty = false
  }
  if (active || moving) request()
}

function pause(value) {
  paused = value
  journey.classList.toggle('paused',paused)
  document.body.classList.toggle('motion-off',paused)
  document.dispatchEvent(new Event('tectra-motion'))
  const label = paused ? 'Reanudar animación' : 'Pausar animación'
  $('.pause').setAttribute('aria-label',label)
  $('.pause').title = label
  request()
}
$('.pause').onclick = () => pause(!paused)
let readingMarker = false
const markers = $('.hotspots')
markers.onpointerenter = () => { readingMarker = true }
markers.onpointerleave = () => { readingMarker = false; request() }
reduced.onchange = () => { pause(reduced.matches); scroll() }
pause(paused)

for (const control of document.querySelectorAll('[data-turn]')) {
  control.onclick = () => { turn += Number(control.dataset.turn)*.6; request() }
}
stage.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return
  pointer = {x:e.clientX,turn}
  stage.setPointerCapture(e.pointerId)
}
stage.onlostpointercapture = () => { pointer = null; request() }
stage.onpointermove = e => {
  if (pointer) turn = pointer.turn+(pointer.x-e.clientX)*.006
  else if (!paused && e.pointerType === 'mouse') hover = (e.clientX/view.w-.65)*.42
  request()
}
document.addEventListener('visibilitychange',request)
addEventListener('scroll',scroll,{passive:true})
new ResizeObserver(size).observe(stage)
size()
if (!navigator.connection?.saveData && !reduced.matches) {
  // Prepare the pilot after first paint. The hero does not keep WebGL running.
  if ('requestIdleCallback' in window) requestIdleCallback(prepare,{timeout:1800})
  else setTimeout(prepare,800)
}
