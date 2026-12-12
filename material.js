import * as THREE from 'three'
import {sites} from './sites.js'

// Static shadows are refreshed only when the visible neighbourhood changes.
export function materials(renderer,scene,{contrast=1}={}){
  const size=2048
  const target=new THREE.WebGLRenderTarget(size,size,{depthTexture:new THREE.DepthTexture(size,size)})
  const depth=new THREE.MeshBasicMaterial({side:THREE.DoubleSide})
  const sun=new THREE.OrthographicCamera(-810,810,810,-810,2,3800)
  const uniforms={
    sunlight:{value:new THREE.Matrix4()}, depths:{value:target.depthTexture},
    hotspots:{value:sites.map(s=>new THREE.Vector3(s.x,s.z,s.r))},
    brightness:{value:sites.map(()=>1)}, range:{value:800}, damage:{value:0}, contrast:{value:contrast}
  }
  const mat=new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms,
    vertexShader:`
      attribute vec4 meta;
      varying vec4 settings;
      varying vec2 wall;
      varying vec3 world;
      varying vec3 clipSun;
      uniform mat4 sunlight;
      void main(){
        world=position;
        settings=meta;
        wall=uv;
        clipSun=(sunlight*vec4(position,1.)).xyz*.5+.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 settings;
      varying vec2 wall;
      varying vec3 world;
      varying vec3 clipSun;
      uniform sampler2D depths;
      uniform vec3 hotspots[${sites.length}];
      uniform float brightness[${sites.length}];
      uniform float range,damage,contrast;
      float rand(vec2 p){return fract(sin(dot(p,vec2(12.89,78.23)))*43758.54);}
      float shade(){
        float result=0.;
        if(any(lessThan(clipSun,vec3(.001)))||any(greaterThan(clipSun,vec3(.999))))return .78;
        for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
          float d=texture2D(depths,clipSun.xy+vec2(float(x),float(y))/2048.).x;
          result+=step(clipSun.z-.00035,d);
        }
        return .54+.46*result/9.;
      }
      void main(){
        float d=length(world-cameraPosition)/range;
        float type=settings.x;
        float s=settings.y;
        float tone=settings.w;
        float marked=0.,glow=0.;
        for(int i=0;i<${sites.length};i++){
          if(abs(settings.z-float(i))<.1) marked=brightness[i];
          float dist=distance(hotspots[i].xy,world.xz)/hotspots[i].z;
          glow=max(glow,brightness[i]*(1.-smoothstep(.4,1.85,dist)));
        }
        float light=shade();
        // Work in one luminance channel throughout, including the active buildings.
        float col;
        if(type<.5){
          col=.153*(.68+s*.76);
        }else if(type>4.5){
          col=.334*(.76+min(1.,s*.2)*.3);
          col+=.138*smoothstep(.88,.94,abs(wall.x));
          if(s>3. && abs(wall.x)<.023 && mod(wall.y,6.)>3.)col+=.23;
        }else if(type>3.5){
          col=.168*(.64+s)*(.8+tone*.32);
        }else if(type>1.5&&type<2.5){
          col=.385*(.68+tone*.58);
          col+=.02*rand(floor(wall*.4));
          if(marked>.0)col=mix(col,.73+.18*tone,marked);
        }else{
          float v=wall.y;
          col=.382*(.73+tone*.48)*s;
          col*=.55+.45*exp(-v*.068);
          float line=1.-smoothstep(.1,.4,v);
          if(type<1.5){
            vec2 grid=wall/vec2(2.65,3.24);
            vec2 fw=min(fwidth(grid),.5);
            vec2 windowMask=1.-smoothstep(vec2(.34,.285)-fw*.47,vec2(.34,.285)+fw*.47,abs(fract(grid)-.5));
            float pane=windowMask.x*windowMask.y;
            col*=1.-pane*.31;
            col+=.146*pane*step(.967,rand(floor(grid)+tone))*smoothstep(.0,1.,v);
            line+=.25*(1.-smoothstep(.012,.05+fw.y,fract(grid.y)));
          }
          col+=.184*line;
          if(marked>0.){
            col+=marked*(.08+.34*exp(-v*.119)+.64*line+.1*s);
          }
        }
        col*=mix(light,1.,.48*marked);
        col+=.158*glow+.019+.05*marked;
        float fog=smoothstep(1.03,1.63,d)*.95;
        col=mix(col,.075,fog);
        col=.5+(col-.5)*contrast;
        col*=1.-.5*damage;
        // Keep roof texture visible even inside a bright spot.
        if(col>.84)col=1.-.16*exp(-6.25*(col-.84));
        gl_FragColor=vec4(vec3(col),1.);
      }`
  })
  let prev
  function renderShadows(pos){
    if(prev&&prev.distanceTo(pos)<220)return
    prev=pos.clone()
    sun.position.copy(pos).add(new THREE.Vector3(-1100,1450,-520))
    sun.lookAt(pos);sun.updateMatrixWorld()
    uniforms.sunlight.value.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)
    scene.overrideMaterial=depth
    renderer.setRenderTarget(target)
    renderer.render(scene,sun)
    renderer.setRenderTarget(null)
    scene.overrideMaterial=null
  }
  return {mat,renderShadows,uniforms}
}
