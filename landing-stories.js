import {createElement,ArrowUpRight} from 'lucide'
import {agency,mark} from './entities.js'
const $ = s => document.querySelector(s)
const money = n => '$'+n.toLocaleString('es-CO')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const el = (tag, text) => {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  return node
}
const ease = t => 1-(1-Math.max(0,Math.min(t,1)))**3

// One illuminated vane per contract with a positive value in the current stage.
// The sculpture counts records, while the adjacent totals display the pesos.
function vanes(total, initial) {
  const canvas = $('.orbit-chart canvas')
  const ctx = canvas.getContext('2d')
  const tau = Math.PI * 2
  const speed = .00041
  let lit = initial, before = 0, visible = false, entered = 0, change = 0
  let frame, last = 0, tiltX = 0, tiltY = 0, clock = 0
  const update = () => {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw)
  }
  function draw(now) {
    frame = null
    if (!visible) return
    if (!entered) entered = now
    const still = reduced.matches || document.body.classList.contains('motion-off')
    const elapsed = still ? 8000 : now-entered
    const interval = still ? 8000 : now-change
    if (now-last < 30 && !still) return update()
    clock += still ? 0 : Math.min(50,now-last)
    last = now
    const t = clock*speed
    const entrance = ease(elapsed/1550)
    const count = before+(lit-before)*ease(interval/820)
    const size = canvas.width
    ctx.setTransform(size/1000,0,0,size/1000,size/2,size/2)
    ctx.clearRect(-500,-500,1000,1000)
    ctx.rotate((1-entrance)*-.62)
    const shapes = []
    // Project the twisted rectangular fins onto a shallow perspective plane.
    for (let i=0; i<total; i++) {
      const a = (i+.5)/total*tau-Math.PI/2
      const open = ease((elapsed-620*i/total)/900)
      const active = Math.max(0,Math.min(1,count-i))
      const wave = Math.sin(3*a-t)*.66 + Math.cos(a*2+t*.64)*.34
      const twist = wave*.76
      const inner = 268 + 18*wave
      const outer = 386+47*active + 33*wave
      const radial = open*(outer-inner)
      const cos = Math.cos(a),sin = Math.sin(a)
      const point = (r,u,z) => {
        const x = cos*r-sin*u, y = sin*r+cos*u
        const k = 1400/(1400-z)
        return [(x+z*tiltX)*k,(y+z*(.24+tiltY))*k]
      }
      const depth = 56+39*Math.cos(2*a-t)
      const w = 5+3*Math.sin(a*3-t)
      const reach = inner+radial
      const drift = Math.sin(twist)*74*open
      const near = -depth*.55, far = depth*.45
      const p = point(inner,0,near), q = point(reach,drift,near)
      const r = point(reach,drift+30+twist*26,far), s = point(inner,18,far)
      const v = point(reach,drift+30+twist*26+w,far)
      const u = point(inner,18+w,far)
      const shine = .5+.5*Math.cos(2*a+t*1.7)
      shapes.push({p,q,r,s,u,v,open,active,shine,order:sin*drift+depth})
    }
    const face = (corners,fill) => {
      ctx.beginPath()
      for (const xy of corners) ctx.lineTo(...xy)
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
    }
    const grey = l => 'rgb('+l+' '+l+' '+l+')'
    for (const {p,q,r,s,u,v,open,active,shine} of shapes.sort((a,b)=>a.order-b.order)) {
      ctx.globalAlpha = open
      const value = 35+shine*58+active*145
      const edge = 101+shine*49+active*105
      const finish = ctx.createLinearGradient(...p,...r)
      finish.addColorStop(0,grey(15+40*active))
      finish.addColorStop(.52,grey(value*.71))
      finish.addColorStop(1,grey(value))
      face([p,q,r,s],finish)
      face([s,r,v,u],grey(edge))
      face([q,r,v],grey(edge*.68))
    }
    ctx.globalAlpha = 1
    if (!still) update()
  }
  const resize = () => {
    const side = Math.min(1600,Math.round(canvas.clientWidth * Math.min(2,devicePixelRatio)))
    if (side) canvas.width = canvas.height = side
    update()
  }
  new ResizeObserver(resize).observe(canvas)
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting
    if (visible) update()
  }).observe(canvas)
  canvas.onpointermove = e => {
    if (reduced.matches || e.pointerType !== 'mouse') return
    tiltX = (e.offsetX/canvas.clientWidth-.5)*.68
    tiltY = (e.offsetY/canvas.clientHeight-.5)*.55
  }
  canvas.onpointerleave = () => { tiltX = tiltY = 0 }
  reduced.addEventListener('change',update)
  document.addEventListener('visibilitychange',update)
  document.addEventListener('tectra-motion',update)
  return count => {
    before = lit
    lit = count
    change = performance.now()
    update()
  }
}

function balance({stages,ledger},date) {
  const sections = [
    ['contratos','Consulta los contratos','en el corte'],
    ['facturas','Examina las facturas','con facturación reportada'],
    ['pagos','Rastrea los pagos','con pagos reportados']
  ]
  const ring = vanes(ledger.contracts.length,stages[2].count)
  const controls = stages.map((stage,i) => {
    const button = el('button')
    if(stage.key==='paid'&&stage.amount>0)button.dataset.tone='good'
    button.append(el('span',stage.label),el('strong',money(stage.amount)))
    button.onclick = () => select(i)
    $('.stages').append(button)
    return button
  })
  function select(i) {
    const [target,action,explanation] = sections[i]
    controls.forEach((b,j) => b.setAttribute('aria-pressed',String(i===j)))
    $('#trace').href = '/visor.html?'+target
    $('#trace').firstChild.textContent = action+' '
    ring(stages[i].count)
    $('.stage-count').textContent = stages[i].count
    $('.stage-info').textContent = explanation
    if (!reduced.matches && !document.body.classList.contains('motion-off')) {
      $('.orbit-chart figcaption').animate([{opacity:.15,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:520,easing:'ease-out'})
    }
  }
  select(2)
  $('#cut').textContent = 'Valores en pesos colombianos al '+date+'. Cada lámina representa un contrato. Las tres etapas no se suman.'
}

// The rows on each side always refer to the same extract. A filter highlights
// its paths and updates the opposite column to show just the matching totals.
function diagram({entities,categories,flows,stages}) {
  const chart = $('.flowchart'), svg = $('.ribbons')
  let chosen, selected = stages[0]
  const records = $('#records')
  const groups = [entities,categories]
  const columns = [$('.entities'),$('.categories')]
  const display = group => group.name==='MUNICIPIO DE MANIZALES' ? 'Municipio de Manizales' : group.name === group.name.toUpperCase() ? group.label : group.name
  const nodes = groups.map((groupsOnSide,side) => groupsOnSide.map((group,i) => {
    const button = el('button')
    const label = el('span',display(group))
    label.dataset.small = group.label
    const data = el('strong',money(group.amount))
    button.title = group.name
    if(!side)button.insertAdjacentHTML('beforeend',mark(group.name))
    button.append(label,data)
    button.onclick = () => choose(chosen?.group === group ? null : {group,side,i})
    columns[side].append(button)
    return {button,data,group}
  }))
  const NS = 'http://www.w3.org/2000/svg'
  const add = (parent,tag,attrs) => {
    const node = document.createElementNS(NS,tag)
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value)
    parent.append(node)
    return node
  }
  const paths = flows.map(() => add(svg,'g',{}))
  function layout() {
    const {width,height,top} = svg.getBoundingClientRect()
    if (!width || !height) return
    const scale = Math.min(height*.285/entities[0].amount,height*.16/categories[0].amount)
    const totals = nodes.map(side => side.map(({button,group}) => {
      const b = button.getBoundingClientRect()
      button.style.setProperty('--node',Math.max(12,group.amount*scale)+'px')
      return b.y+b.height/2-top-group.amount*scale/2
    }))
    flows.forEach(({source,target,amount},i) => {
      const g = paths[i]
      g.replaceChildren()
      const y0 = totals[0][source], y1 = totals[1][target], h = amount*scale
      totals[0][source] += h
      totals[1][target] += h
      const line = y => 'M0 '+(y0+y)+' C'+(width*.46)+' '+(y0+y)+' '+(width*.54)+' '+(y1+y)+' '+width+' '+(y1+y)
      const w = Math.max(.7,h)
      add(g,'path',{d:line(h/2),'stroke-width':w,class:'band'})
      const threads = Math.max(1,Math.ceil(h/3))
      for (let j=0; j<threads; j++) {
        const d = line((j+.5)*h/threads)
        add(g,'path',{d,class:'strand'})
        if ((j+i)%3===0 || threads<3) {
          const pulse = add(g,'path',{d,pathLength:100,class:'pulse'})
          pulse.style.animationDelay = -((j*7+i*1.68)%5)+'s'
          pulse.style.animationDuration = (2.5+(j%5)*.45+i*.09)+'s'
        }
      }
    })
  }
  function choose(next) {
    chosen = next
    selected = next ? next.group : stages[0]
    const inScope = ({source,target}) => !next || (next.side ? target : source) === next.i
    paths.forEach((g,i) => {
      g.classList.toggle('muted',!inScope(flows[i]))
      g.classList.toggle('active',!!chosen && inScope(flows[i]))
    })
    nodes.forEach((sideNodes,side) => sideNodes.forEach(({button,data,group},i) => {
      const amount = flows.filter(f => inScope(f) && (side ? f.target : f.source)===i)
        .reduce((sum,f) => sum+f.amount,0)
      const narrow = next && next.side !== side
      button.setAttribute('aria-pressed',String(group === next?.group))
      button.classList.toggle('dim',!!next && !amount)
      data.textContent = narrow && !amount ? '—' : money(narrow?amount:group.amount)
      button.setAttribute('aria-label',display(group)+' · '+data.textContent)
    }))
    $('#clear').hidden = !chosen
    $('#explore-data').href='/datos.html'+(!chosen?'':next.side?'?rubro='+encodeURIComponent(next.group.name):'?entidad='+agency(next.group.name).id)
    const count = selected.count
    const scope = chosen ? display(chosen.group) : 'Total contratado en el piloto'
    const detail = chosen ? ' en '+count+(count===1?' contrato':' contratos') : ''
    $('.flow-info').textContent = scope+' · '+money(selected.amount)+detail
    $('#review').firstChild.textContent = count===1 ? 'Consulta el contrato ' : 'Consulta los contratos '
  }
  $('#clear').onclick = () => {
    const back = chosen && nodes[chosen.side][chosen.i].button
    choose(null)
    back?.focus({preventScroll:true})
  }
  $('#review').onclick = () => {
    $('#records-title').textContent = chosen ? display(chosen.group) : 'Contratos del piloto'
    const list = $('.record-list')
    list.replaceChildren(...selected.rows.map(row => {
      const link = el('a')
      link.href = '/visor.html?contrato='+encodeURIComponent(row.id)
      const title = el('span',row.title)
      title.append(el('small',row.ref+' · '+entities.find(e=>e.name===row.entity).label))
      link.append(title,el('strong',money(row.contracted)),createElement(ArrowUpRight))
      return link
    }))
    records.showModal()
    list.scrollTop = 0
  }
  $('.records-heading button').onclick = () => records.close()
  records.addEventListener('click',e => { if (e.target===records) records.close() })
  new ResizeObserver(layout).observe(svg)
  document.fonts.ready.then(layout)
  choose(null)
  new IntersectionObserver(([entry]) => {
    chart.classList.toggle('running',entry.isIntersecting)
    if (entry.isIntersecting) chart.classList.add('shown')
  },{threshold:.12}).observe(chart)
}

export function stories(data,date) {
  balance(data,date)
  diagram(data)
}
