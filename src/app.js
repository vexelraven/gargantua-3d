const $=id=>document.getElementById(id);
const canvas=$('space'), R=Math.PI/180;
const clamp=(x,a,b)=>Math.min(Math.max(x,a),b);
let gl, draw, needsFrame=true, ready=false, phase=0;
const vertex=`#version 300 es
out vec2 uv;
void main(){
 vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 uv=p;
 gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const post=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 pixel;
vec3 decode(vec3 c){return (exp2(13.*c)-1.)/32.;}
vec3 encode(vec3 c){return log2(1.+32.*c)/13.;}
vec3 readL(sampler2D t,vec2 p){return decode(texture(t,p).rgb);}
`;
const reduce=post+`
uniform sampler2D src;
uniform int first;
void main(){
  vec2 stepUV=.69/vec2(textureSize(src,0));
  vec3 p=readL(src,uv)*.2;
  for(int i=0;i<4;i++){
     vec2 s=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.);
     p+=.20*readL(src,uv+s*stepUV);
  }
  if(first==1){
    float mx=max(max(p.r,p.g),p.b);
    p*=smoothstep(.1,1.6,mx)*min(1.,10./(mx+.001));
  }
  pixel=vec4(encode(p),1.);
}`;
const tone=post+`
uniform sampler2D scene,b0,b1,b2,b3,b4,b5;
vec3 tent(sampler2D t,vec2 pos){
  vec2 p=.54/vec2(textureSize(t,0));
  vec2 v=vec2(p.x,-p.y);
  return .25*(readL(t,pos+p)+readL(t,pos-p)+readL(t,pos+v)+readL(t,pos-v));
}
vec3 printFilm(vec3 v){
  v=max(vec3(0.),v*vec3(.78,.708,.612)-.00021);
  float l=dot(v,vec3(.24,.68,.08));
  v=mix(v,vec3(l),.055);
  vec3 a=pow(v,vec3(.91));
  a=a/(a+vec3(.67));
  return pow(a,vec3(.63));
}
void main(){
  vec3 original=readL(scene,uv);
  vec3 glow= .109*tent(b0,uv)+.111*tent(b1,uv)+.107*tent(b2,uv)+.091*tent(b3,uv)+.047*tent(b4,uv)+.023*tent(b5,uv);
  vec3 light=original+glow*vec3(1.,.78,.60);
  float v=dot(uv-.5,uv-.5);
  vec3 c=printFilm(light*(1.-.85*v));
  c*=1.-.24*smoothstep(.11,.52,v);
  float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  pixel=vec4(c+(seed-.5)*.004,1.);
}`;
function buildProgram(source){
  const p=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,source]]){
    const s=gl.createShader(type);
    gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p,s);gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const locations={};
  for(let j=0;j<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);j++){
    const name=gl.getActiveUniform(p,j).name;
    locations[name]=gl.getUniformLocation(p,name);
  }
  return {p,...locations};
}
function tex2(w,h,internal,format,type,data,filter=gl.LINEAR,wrap=gl.CLAMP_TO_EDGE){
  const id=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,id);
  gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,type,data);
  for (const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,filter);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  return id;
}
function bind(uniform,unit,id,kind=gl.TEXTURE_2D){
  gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(kind,id);gl.uniform1i(uniform,unit);
}
function renderer(tables,atlas){
  const linear=gl.getExtension('OES_texture_float_linear'),floatColor=gl.getExtension('EXT_color_buffer_float');
  const f=linear?gl.LINEAR:gl.NEAREST;
  let frag=$('ray').textContent.trim();
  if(!linear)frag=frag.replace('precision highp float;','#define MANUAL\nprecision highp float;');
  const ray=buildProgram(frag),bloom=buildProgram(reduce),film=buildProgram(tone);
  const map=tex2(tables.n,tables.h+1,gl.RGBA32F,gl.RGBA,gl.FLOAT,tables.lut,f);
  const esc=tex2(tables.n,1,gl.RGBA32F,gl.RGBA,gl.FLOAT,tables.esc,f);
  const gas=tex2(2048,2304,gl.R8,gl.RED,gl.UNSIGNED_BYTE,atlas,gl.LINEAR,gl.REPEAT);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const noise=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D,noise);
  let rand=257812;
  const data=new Uint8Array(96**3);
  for(let j=0;j<data.length;j++){
    rand^=rand<<13;rand^=rand>>>17;rand^=rand<<5;data[j]=rand>>>24;
  }
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,96,96,96,0,gl.RED,gl.UNSIGNED_BYTE,data);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  const targets=[];
  function allocate(w,h){
    for(const x of targets){gl.deleteTexture(x.tex);gl.deleteFramebuffer(x.buf)}
    targets.length=0;
    canvas.width=w;canvas.height=h;
    for(let i=0;i<7;i++){
      const tex=tex2(w,h,floatColor?gl.RGBA16F:gl.RGBA8,gl.RGBA,floatColor?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
      const buf=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,buf);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Framebuffer');
      targets.push({tex,buf,w,h});
      w=Math.max(1,w>>1);h=Math.max(1,h>>1);
    }
  }
  function output(x){
    gl.bindFramebuffer(gl.FRAMEBUFFER,x?.buf||null);
    gl.viewport(0,0,x?.w||canvas.width,x?.h||canvas.height);
  }
  function tri(){gl.drawArrays(gl.TRIANGLES,0,3)}
  return (view,phase,force=0)=>{
    const W=innerWidth,H=innerHeight;
    const scale=force||Math.min(devicePixelRatio,2,Math.sqrt(2950000/(W*H)),4096/Math.max(W,H))*resolution;
    const w=Math.round(W*scale),h=Math.round(H*scale);
    if(!targets.length||w!==canvas.width||h!==canvas.height)allocate(w,h);
    output(targets[0]); gl.useProgram(ray.p);
    const az=view.yaw*R-.95,el=view.el*R,bank=view.bank*R;
    const a=Math.cos(az),b=Math.sin(az),c=Math.cos(el),d=Math.sin(el),C=Math.cos(bank),D=Math.sin(bank);
    gl.uniform3f(ray.eye,b*c,-a*c,d);
    gl.uniform3f(ray.rightV,a*C-b*d*D,b*C+a*d*D,c*D);
    gl.uniform3f(ray.upV,-a*D-b*d*C,-b*D+a*d*C,c*C);
    const size=Math.max(4.63/H,4.32/W)/view.zoom;
    gl.uniform2f(ray.span,W*size,H*size);gl.uniform2f(ray.center,view.x,view.y);
    gl.uniform1f(ray.px,size/scale);
    gl.uniform1f(ray.hemi,d>=0?1:-1);
    gl.uniform1f(ray.time,phase);
    bind(ray.orbitMap,0,map);bind(ray.escapeMap,1,esc);bind(ray.plasma,2,gas);bind(ray.grains,3,noise,gl.TEXTURE_3D);
    tri();
    gl.useProgram(bloom.p);
    for(let i=1;i<targets.length;i++){
      output(targets[i]);bind(bloom.src,0,targets[i-1].tex);gl.uniform1i(bloom.first,i===1?1:0);tri();
    }
    output(null);gl.useProgram(film.p);
    targets.forEach((t,i)=>bind(i?film['b'+(i-1)]:film.scene,i,t.tex));tri();
  };
}
const presets=[
  ['经典视角',0,4.4,1,-3.2],['掠过盘面',32,1.25,1.13,0],['斜俯视角',55,34,.77,-7],['极轴俯视',95,89.9,.64,0],['下方仰视',-38,-17,.84,4]
];
const camera={yaw:0,el:4.4,zoom:1,bank:-3.2,x:0,y:0},target={...camera};
const motion=$('motion'),pan=$('auto'),menu=$('presets'),info=$('instructions');
let playing=true,auto=false,resolution=1,hidden=false,mode=0,then=0,hintTimer,toastTimer,fadeTimer;
const pointers=new Map();
function icon(btn,id,label,tip){
  btn.querySelector('use').setAttribute('href','#'+id);btn.setAttribute('aria-label',label);btn.dataset.tip=tip;
}
function message(txt){
  $('notice').textContent=txt;$('notice').classList.add('on');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('notice').classList.remove('on'),2000);
}
function interacted(){ $('tip').classList.add('fade');clearTimeout(hintTimer) }
function select(n){
  if(mode===n)return;
  mode=n;$('presetName').textContent=presets[n]?.[0]||'自由视角';
  Array.from(menu.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===mode)));
}
function toggleAuto(on){
  auto=on;pan.setAttribute('aria-pressed',String(on));
  if(on)select(-1);
  interacted();
}
function changeMode(n){
  toggleAuto(false);
  const [,yaw,el,zoom,bank]=presets[n];
  target.yaw=camera.yaw+((yaw-camera.yaw)%360+540)%360-180;
  Object.assign(target,{el,bank,zoom,x:0,y:0});
  select(n);showMenu(false);needsFrame=true;
}
function pause(){
  playing=!playing;interacted();
  icon(motion,playing?'pause':'play',playing?'暂停动画':'继续动画',(playing?'暂停动画':'继续动画')+'  空格');
  needsFrame=true;
}
function showMenu(on){menu.hidden=!on;$('open').setAttribute('aria-expanded',String(on));if(on)interacted()}
presets.forEach(([name,az,el],i)=>{
  const bt=document.createElement('button');
  bt.innerHTML='<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="8"/><ellipse cx="16" cy="16" rx="14" ry="'+[3,1,7,13.9,5][i]+'" transform="rotate('+[-9,0,-23,0,20][i]+' 16 16)"/></svg><span>'+name+'</span><small>'+el.toFixed(1)+'°</small>';
  bt.setAttribute('aria-pressed',String(i===0));bt.onclick=()=>changeMode(i);menu.append(bt);
});
$('open').onclick=()=>showMenu(menu.hidden);
$('auto').onclick=()=>toggleAuto(!auto);
$('reset').onclick=()=>changeMode(0);
motion.onclick=pause;
function slide(dx,dy){
  toggleAuto(false);select(-1);needsFrame=true;
  target.x=clamp(target.x+dx/innerWidth,-.48,.48);
  target.y=clamp(target.y-dy/innerHeight,-.48,.48);
}
function zoom(v){
  target.zoom=clamp(v,.42,2.85);interacted();needsFrame=true;
}
$('in').onclick=()=>zoom(target.zoom*1.22);
$('out').onclick=()=>zoom(target.zoom/1.22);
$('mag').onclick=()=>zoom(1);
function move(dx,dy){
  toggleAuto(false);select(-1);needsFrame=true;
  target.yaw+=dx;target.el=clamp(target.el+dy,-89.95,89.95);
}
function touchUpdate(){
  const finger=matchMedia('(pointer:coarse)').matches;
  $('guide').textContent=finger?'单指旋转　·　双指缩放':'拖动旋转　·　滚轮缩放';
  $('tip').querySelector('use').setAttribute('href',finger?'#hand':'#mouse');
}
touchUpdate();
function fingerDist(){
  const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);
}
function wake(){
  if(hidden){$('restore').classList.remove('away');clearTimeout(fadeTimer);fadeTimer=setTimeout(()=>$('restore').classList.add('away'),2100)}
}
document.addEventListener('pointerdown',e=>{if(!$('pick').contains(e.target))showMenu(false)});
document.addEventListener('pointermove',wake,{passive:true});
let tap=null;
canvas.oncontextmenu=e=>{e.preventDefault()};
canvas.onpointerdown=e=>{
  if(e.button!==0&&e.button!==2)return;
  wake();interacted();canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,ox:e.clientX,oy:e.clientY,pan:e.button===2||e.shiftKey,ts:e.timeStamp});
  if(pointers.size>1){for(const p of pointers.values())p.multi=true;tap=null}
};
canvas.onpointermove=e=>{
  const p=pointers.get(e.pointerId);if(!p)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  const prev=pointers.size===2?fingerDist():0;
  p.x=e.clientX;p.y=e.clientY;
  if(pointers.size===1 && (dx||dy)){
    if(p.pan||e.shiftKey){slide(dx,dy);return}
    const sensitivity=clamp(165/Math.min(innerWidth,innerHeight),.14,.37)/Math.sqrt(camera.zoom);
    move(-dx*sensitivity,dy*sensitivity*.82);
  }else if(prev>2){
    zoom(target.zoom*fingerDist()/prev);slide(dx*.5,dy*.5);
  }
};
canvas.addEventListener('pointerup',e=>{
  const p=pointers.get(e.pointerId);
  if(e.pointerType!=='touch'||!p||p.multi||e.timeStamp-p.ts>330||Math.hypot(p.x-p.ox,p.y-p.oy)>9)return;
  if(tap&&e.timeStamp-tap.ts<350&&Math.hypot(p.x-tap.x,p.y-tap.y)<24){
    changeMode(0);tap=null;
  }else tap={ts:e.timeStamp,x:p.x,y:p.y};
});
for(const k of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(k,e=>pointers.delete(e.pointerId));
canvas.ondblclick=()=>changeMode(0);
canvas.addEventListener('wheel',e=>{
  e.preventDefault();const rate=e.deltaMode===1?.044:e.ctrlKey?.009:.00135;
  zoom(target.zoom*Math.exp(clamp(-e.deltaY*rate,-.36,.36)));
},{passive:false});
function hide(on){
  hidden=on;lastPose='';needsFrame=true;showMenu(false);interacted();$('hud').hidden=on;$('restore').hidden=!on;
  $('veil').style.opacity=on?'0':'1';wake();canvas.focus();
}
$('hide').onclick=()=>{info.close();hide(true)};
$('restore').onclick=()=>hide(false);
$('help').onclick=()=>{interacted();info.showModal()};
info.onclick=e=>{if(e.target===info){let r=info.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)info.close()}};
async function full(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else if(document.documentElement.webkitRequestFullscreen)document.documentElement.webkitRequestFullscreen();
    else hide(!hidden);
  }catch{hide(!hidden)}
}
$('fullscreen').onclick=full;
document.onfullscreenchange=()=>{const yes=!!document.fullscreenElement;icon($('fullscreen'),yes?'collapse':'expand',yes?'退出全屏':'全屏',yes?'退出全屏  F':'全屏  F');needsFrame=true};
function snap(){
  if(!ready)return;
  interacted();
  const scale=Math.min(4096/Math.max(innerWidth,innerHeight),Math.sqrt(8900000/(innerWidth*innerHeight)),Math.max(2,devicePixelRatio));
  draw(camera,phase,scale);
  canvas.toBlob(blob=>{
    if(!blob){message('保存失败，请重试');return}
    const link=document.createElement('a');link.href=URL.createObjectURL(blob);
    link.download='Gargantua-'+Date.now()+'.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),3000);message('已导出无界面截图');
  },'image/png');
  needsFrame=true;
}
$('shot').onclick=snap;
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||info.open)return;
  if(e.code==='Escape'){showMenu(false);if(hidden)hide(false);return}
  const command={Space:pause,KeyA:()=>toggleAuto(!auto),KeyR:()=>changeMode(0),KeyF:full,KeyH:()=>hide(!hidden),KeyS:snap,Slash:()=>info.showModal(),ArrowLeft:()=>move(-4,0),ArrowRight:()=>move(4,0),ArrowUp:()=>move(0,3),ArrowDown:()=>move(0,-3),Equal:()=>zoom(target.zoom*1.13),Minus:()=>zoom(target.zoom/1.13),NumpadAdd:()=>zoom(target.zoom*1.13),NumpadSubtract:()=>zoom(target.zoom/1.13)}[e.code];
  if(command){e.preventDefault();if(!e.repeat||/Arrow|Equal|Minus|Numpad/.test(e.code))command()}
});
let lastPose='';
function instruments(){
  const az=(camera.yaw%360+360)%360,el=camera.el;
  const tag=[az.toFixed(1),el.toFixed(1),camera.zoom.toFixed(2)].join('_');
  if(tag===lastPose||hidden)return;
  lastPose=tag;
  $('yaw').textContent=(Math.round(az)%360+'').padStart(3,'0')+'°';
  $('pitch').textContent=(el>=0?'+':'')+el.toFixed(1)+'°';
  $('mag').textContent=camera.zoom.toFixed(2)+'×';
  $('out').disabled=target.zoom<=.4201;$('in').disabled=target.zoom>=2.8499;
  const g=$('axis').getContext('2d');
  g.clearRect(0,0,168,160);g.save();g.translate(84,80);
  g.lineWidth=2;g.strokeStyle='rgba(226,227,230,.34)';
  function ring(rx,ry,rotation=0){
    g.beginPath();g.ellipse(0,0,rx,ry,rotation,0,2*Math.PI);g.stroke();
  }
  ring(57,57);
  g.strokeStyle='rgba(226,227,230,.24)';
  ring(26,57,.24);ring(52,57,.24);
  g.rotate(.24);
  g.setLineDash([4,6]);g.beginPath();g.moveTo(0,-70);g.lineTo(0,70);g.stroke();g.setLineDash([]);
  const h=13+Math.abs(Math.sin(el*R))*42;
  g.strokeStyle='#edbf8fbf';g.lineWidth=2.6;
  ring(76,h);
  const phi=az*R+.89;
  g.translate(76*Math.cos(phi),h*Math.sin(phi));
  g.shadowColor='#ffac61';g.shadowBlur=11;g.fillStyle='#ffcf94';g.beginPath();g.arc(0,0,6.5,0,2*Math.PI);g.fill();g.restore();
}
let times=[];
function run(stamp){
  if(!ready)return;
  const dt=then?Math.min(.1,(stamp-then)/1000):0;then=stamp;
  if(playing)phase=(phase+dt/12)%1;
  if(auto)target.yaw+=dt*4.8;
  const ease=1-Math.exp(-dt*(pointers.size?27:10));
  let moving=false;
  for(const k in camera){
    const delta=target[k]-camera[k];
    if(delta!==0){
      camera[k]=Math.abs(delta)<.00008?target[k]:camera[k]+delta*ease;
      moving=true;
    }
  }
  if(needsFrame||moving||playing||auto){
    draw(camera,phase);instruments();needsFrame=false;
    if(dt>0&&playing){
      times.push(dt);
      if(times.length===50){
        let average=times.reduce((a,b)=>a+b,0)/50;times=[];
        if(average>.032&&resolution>.57)resolution=Math.max(.56,resolution-.13);
        else if(average<.0175&&resolution<1)resolution=Math.min(1,resolution+.05);
      }
    }
  }
  requestAnimationFrame(run);
}
window.onresize=()=>{needsFrame=true};
document.onvisibilitychange=()=>{then=0;times=[];needsFrame=true};
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;$('wait').hidden=false});
canvas.addEventListener('webglcontextrestored',init);
async function init(){
  try{
    gl=canvas.getContext('webgl2',{antialias:false,depth:false,stencil:false,alpha:false,powerPreference:'high-performance'});
    if(!gl)throw Error('WebGL 2');
    const atlas=await loadGas();
    draw=renderer(traceOrbits(),atlas);
    draw(camera,phase);instruments();ready=true;
    $('wait').hidden=true;
    hintTimer=setTimeout(interacted,8500);
    requestAnimationFrame(run);
  }catch(e){
    console.error(e);
    $('wait').textContent='无法启动实时画面。请使用支持 WebGL 2 的新版浏览器，并开启硬件加速。';
  }
}
init();
