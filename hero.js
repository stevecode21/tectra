import {manizales} from './hero-manizales.js'

// Paths are drawn in the same 1672 × 941 frame as the panoramas. Stagger
// the structural elements so a crossing, a building or a school takes shape.
const bridge = [
  ['M-5 800 Q482 733 921 705 T1472 668', .3, 2.4, 2.6],
  ['M-5 830 Q445 755 917 719 T1457 682', .53, 2.6, 1.6],
  ['M359 742 L405 428 L429 426 L471 727 L472 769 L458 829 L462 850 L360 852 L365 831 L364 773', .72, 1.85, 2.1],
  ['M385 744 L413 552 L439 738 L441 772 L431 830 L378 830 L386 774', 1.05, 1.52, 1.4],
  ['M1214 675 L1227 528 H1235 L1259 679 V691 L1248 737 H1216 L1219 691', 2.04, 1.27, 1.7],
  ['M1216 737 L1199 740 L1200 746 L1278 742 L1278 735 L1247 734', 2.87,.54,1.1],
]
// Radiating stays with foreshortening towards the far bank.
for (let i=0; i<14; i++) {
  const t=i/13
  const y=451+t*84, x=413-t*13
  bridge.push(
    ['M'+x+' '+y+' L'+(-88+t*412)+' '+(799-t*58),1.5+t*1.6,1.1,1.45],
    ['M'+(430+t*10)+' '+(y+4)+' L'+(900-t*389)+' '+(696+t*31),1.62+t*1.64,1.13,1.4],
    ['M'+(1228-t*6)+' '+(542+t*38)+' L'+(1032+t*159)+' '+(683-t*9),2.6+t*1.42,.84,1.22],
    ['M'+(1235+t*6)+' '+(542+t*38)+' L'+(1344-t*74)+' '+(666+t*4),2.69+t*1.47,.89,1.16]
  )
}

const homes = [
  ['M1268 773 V627 L1394 611 L1447 609 L1542 600 L1644 608 L1647 784',.49,1.99,2.2],
  ['M1396 611 L1399 779 L1435 784 L1434 627 L1445 628 V785',1.25,1.87,1.7],
  ['M1541 789 V601 L1553 598 L1557 788',1.69,1.93,2],
  ['M1537 587 V490 L1558 489 V591 M1530 491 L1565 491 V478 L1530 478 Z',.67,1.23,2.1],
  ['M1535 451 L1651 437 L1652 454 L1200 517 L1207 506 L1535 451',1.47,1.76,1.68],
  ['M1436 485 L1438 574 M1436 526 h4',2.38,.81,1.7],
  ['M0 724 L183 736 L418 771 L327 782 L0 744 M325 782 V851 M406 778 V846',2.75,1.4,1.7],
  ['M388 797 L492 811 L462 821 V876 L484 884 M0 862 L315 906',3.34,1.62,1.6],
]
for (let f=0;f<7;f++) {
  const right=789-31*f
  homes.push(['M1269 '+(771-24*f)+' L1397 '+(779-28*f)+' M1443 '+(784-29*f)+' L1543 '+right+' L1647 '+(785-29*f),.84+f*.38,1.38,1.84])
}
for (const [i,x] of [1299,1331,1366,1466,1490,1513,1593,1619].entries()){
  homes.push(['M'+x+' 780 V'+(x<1400?620:608),1.38+i*.33,1.04,1.18])
}

const schools = [
  ['M0 678 L132 608 L795 717 L325 718 Z',.42,2.12,2.4],
  ['M0 690 L130 619 L325 726 L800 724',.76,1.95,1.45],
  ['M589 682 L948 677 L1074 718 L800 715 M1030 691 L1672 669',1.03,1.59,2.1],
  ['M1672 718 L1287 727 L1090 725 M1300 776 L1672 779',1.71,1.82,1.9],
  ['M0 916 L398 874 L794 795 L905 792 L1085 810 L1568 841',2.3,2.16,1.9],
  ['M26 686 V892 M56 693 V883 M103 698 V860 M206 714 V868 M326 725 V888',2.24,1.54,1.4],
  ['M1116 802 C982 817 1069 838 1166 833 C1271 835 1293 812 1185 801',3.96,1.44,1.65],
]
for(const [i,x] of [375,463,535,590,639,682,712,740,761,783,814,855,889,941,985,1351,1451,1579].entries()){
  schools.push(['M'+x+' 725 V'+(x<815?875-(x-375)*.18:787),1.56+i*.152,.98,1.8])
}

const drawings = {puentes:bridge,vivienda:homes,escuelas:schools,...manizales}
const svgNS = 'http://www.w3.org/2000/svg'
function trace(scene){
  const svg=document.createElementNS(svgNS,'svg')
  svg.setAttribute('viewBox','0 0 1672 941')
  svg.setAttribute('fill','none')
  svg.setAttribute('stroke','white')
  for(const [line,start,duration,width] of drawings[scene.dataset.scene]){
    const path=document.createElementNS(svgNS,'path')
    path.setAttribute('d',line)
    path.setAttribute('pathLength',1)
    path.setAttribute('stroke-width',width)
    path.style.setProperty('--delay',start+'s')
    path.style.setProperty('--duration',duration+'s')
    svg.append(path)
  }
  scene.append(svg)
}

export function panoramas(journey){
  const hero=journey.querySelector('.hero')
  const slides=[...journey.querySelectorAll('.landscape')]
  const buttons=[...journey.querySelectorAll('[data-show]')]
  const reduce=matchMedia('(prefers-reduced-motion:reduce)')
  let current=0
  for(const slide of slides)trace(slide)
  function show(index){
    if(current===index)return
    const old=current
    current=index
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(index===i)))
    slides.forEach((slide,i)=>{
      slide.classList.toggle('leaving',i===old)
      slide.classList.toggle('playing',i===current)
    })
  }
  // The visible progress line is the clock. Pausing it, leaving the viewport
  // or switching tabs also suspends the illustrations, without a second timer.
  buttons.forEach((button,i)=>{
    button.onclick=()=>show(i)
    button.onanimationend=event=>{
      if(event.animationName==='timeline' && current===i && !reduce.matches)show((i+1)%slides.length)
    }
  })
  let visible=true
  const sync=()=>journey.classList.toggle('offstage',document.hidden||!visible)
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    sync()
  }).observe(hero)
  document.addEventListener('visibilitychange',sync)
}
