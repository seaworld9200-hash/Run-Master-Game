"use strict";
/* =====================================================================
   RUN MASTER 3D PRO — complete game code (Three.js, no build step)
   Sections: 1 helpers/audio  2 scene & neon city  3 runner character
             4 obstacles/coins/power-ups  5 game state & loop  6 input/UI
   ===================================================================== */

/* ---------- 1. Helpers, error surface, sound ---------- */
const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const rand = (a,b)=>a+Math.random()*(b-a);
const randi = (a,b)=>Math.floor(rand(a,b+1));
const pick = arr=>arr[Math.floor(Math.random()*arr.length)];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

window.addEventListener("error", e=>{
  const box=$("errBox"); box.style.display="block";
  box.textContent="Something went wrong loading the game: "+(e.message||"unknown error")+
    " — check your connection and reload.";
});

const Sound = {
  ctx:null, master:null, muted:false,
  init(){
    if (this.ctx) { if (this.ctx.state==="suspended") this.ctx.resume(); return; }
    try{
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }catch(_){ /* audio is optional */ }
  },
  tone(freq, dur, type, vol, slideTo, delay){
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (delay||0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type||"sine"; o.frequency.setValueAtTime(freq,t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30,slideTo),t0+dur);
    g.gain.setValueAtTime(vol||0.25,t0);
    g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0+dur+0.02);
  },
  noise(dur, vol, freq){
    if (!this.ctx || this.muted) return;
    const n = Math.floor(this.ctx.sampleRate*dur);
    const buf = this.ctx.createBuffer(1,n,this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i=0;i<n;i++) d[i]=(Math.random()*2-1)*(1-i/n);
    const src=this.ctx.createBufferSource(); src.buffer=buf;
    const f=this.ctx.createBiquadFilter(); f.type="lowpass"; f.frequency.value=freq||900;
    const g=this.ctx.createGain(); g.gain.value=vol||0.2;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  },
  click(){ this.tone(660,.07,"triangle",.18,880); },
  whoosh(){ this.noise(.16,.10,1400); },
  jump(){ this.tone(320,.22,"sine",.22,720); },
  slide(){ this.noise(.3,.14,650); },
  land(){ this.noise(.09,.10,420); },
  coin(combo){ const base=880+Math.min(combo,12)*45;
    this.tone(base,.09,"sine",.20); this.tone(base*1.5,.14,"sine",.16,null,.05); },
  power(){ [523,659,784,1047].forEach((f,i)=>this.tone(f,.16,"triangle",.2,null,i*.07)); },
  hit(){ this.tone(180,.3,"sawtooth",.28,60); this.noise(.25,.22,500); },
  shieldBreak(){ this.tone(1200,.25,"triangle",.22,300); this.noise(.2,.14,2400); },
  over(){ [392,330,262,196].forEach((f,i)=>this.tone(f,.34,"triangle",.22,null,i*.19)); },
  start(){ [440,554,659,880].forEach((f,i)=>this.tone(f,.15,"triangle",.2,null,i*.06)); }
};

/* ---------- 2. Scene, lights, neon city ---------- */
if (!window.THREE) throw new Error("Three.js failed to load from CDN.");
const LANES = [-2.2, 0, 2.2];
const SPAWN_Z = -96, KILL_Z = 14;

const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:"high-performance"});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
$("game").appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0f2b);
scene.fog = new THREE.Fog(0x0a0f2b, 34, 118);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth/window.innerHeight, 0.1, 260);
camera.position.set(0, 5.1, 8.2);

scene.add(new THREE.HemisphereLight(0x8fb8ff, 0x1a1033, 0.95));
const moonLight = new THREE.DirectionalLight(0xcfe6ff, 1.9);
moonLight.position.set(-9, 16, 7);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(1024,1024);
moonLight.shadow.camera.left=-11; moonLight.shadow.camera.right=11;
moonLight.shadow.camera.top=14;  moonLight.shadow.camera.bottom=-14;
moonLight.shadow.camera.far=45;  moonLight.shadow.bias=-0.0006;
scene.add(moonLight);
const rim = new THREE.DirectionalLight(0xe879f9, 0.85);
rim.position.set(7, 6, -14); scene.add(rim);
const playerGlow = new THREE.PointLight(0x22d3ee, 12, 11, 1.8);
playerGlow.position.set(0, 2.4, 2.2); scene.add(playerGlow);

function mat(color, rough, metal, emissive, eInt){
  return new THREE.MeshStandardMaterial({
    color:color, roughness:rough==null?0.55:rough, metalness:metal||0,
    emissive:emissive||0x000000, emissiveIntensity:eInt||0 });
}
function canvasTex(w,h,draw){
  const c=document.createElement("canvas"); c.width=w; c.height=h;
  draw(c.getContext("2d"), w, h);
  const t=new THREE.CanvasTexture(c);
  t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4;
  return t;
}

/* Sky: gradient dome, stars, moon */
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(220, 24, 16),
  new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, fog:false,
    uniforms:{ top:{value:new THREE.Color(0x05071c)},
               mid:{value:new THREE.Color(0x1b1650)},
               low:{value:new THREE.Color(0x4c1d95)} },
    vertexShader:"varying vec3 vP; void main(){ vP=position; "+
      "gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader:"varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low; "+
      "void main(){ float h=normalize(vP).y; "+
      "vec3 c=h>0.22?mix(mid,top,smoothstep(0.22,0.85,h)):mix(low,mid,smoothstep(-0.08,0.22,h)); "+
      "gl_FragColor=vec4(c,1.0); }"
  }));
scene.add(sky);

(function stars(){
  const n=420, pos=new Float32Array(n*3);
  for (let i=0;i<n;i++){
    const a=rand(0,Math.PI*2), e=rand(0.12,1.35), r=195;
    pos[i*3]=Math.cos(a)*Math.cos(e)*r;
    pos[i*3+1]=Math.sin(e)*r;
    pos[i*3+2]=Math.sin(a)*Math.cos(e)*r-40;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos,3));
  const c=document.createElement("canvas"); c.width=c.height=64;
  const ctx=c.getContext("2d");
  const grad=ctx.createRadialGradient(32,32,0,32,32,32);
  grad.addColorStop(0,"rgba(255,255,255,1)"); grad.addColorStop(0.4,"rgba(190,220,255,.7)");
  grad.addColorStop(1,"rgba(190,220,255,0)");
  ctx.fillStyle=grad; ctx.fillRect(0,0,64,64);
  const tex=new THREE.CanvasTexture(c);
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({
    size:2.6, map:tex, transparent:true, depthWrite:false, fog:false, opacity:0.9 })));
  const moon=new THREE.Mesh(new THREE.SphereGeometry(7,28,28),
    new THREE.MeshBasicMaterial({color:0xf5f0dc, fog:false}));
  moon.position.set(-46,42,-150); scene.add(moon);
  const halo=new THREE.Mesh(new THREE.SphereGeometry(9.4,28,28),
    new THREE.MeshBasicMaterial({color:0xfde68a,transparent:true,opacity:0.14,fog:false,depthWrite:false}));
  halo.position.copy(moon.position); scene.add(halo);
})();

/* Ground + glowing 3-lane track */
const sideGround = new THREE.Mesh(new THREE.PlaneGeometry(300,240),
  mat(0x0d1230, 0.95, 0));
sideGround.rotation.x=-Math.PI/2; sideGround.position.set(0,-0.04,-70);
sideGround.receiveShadow=true; scene.add(sideGround);

const TRACK_W=8.6, TILE_LEN=12;
const trackTex = canvasTex(512,512,(ctx,w,h)=>{
  const grad=ctx.createLinearGradient(0,0,w,0);
  grad.addColorStop(0,"#141a3d"); grad.addColorStop(0.5,"#1c2450"); grad.addColorStop(1,"#141a3d");
  ctx.fillStyle=grad; ctx.fillRect(0,0,w,h);
  ctx.fillStyle="rgba(255,255,255,0.035)";
  for (let i=0;i<260;i++) ctx.fillRect(Math.random()*w,Math.random()*h,2,2);
  const u=x=>(x+TRACK_W/2)/TRACK_W*w;
  /* lane-centre guide glows */
  LANES.forEach(x=>{
    const g2=ctx.createLinearGradient(u(x)-46,0,u(x)+46,0);
    g2.addColorStop(0,"rgba(99,102,241,0)"); g2.addColorStop(0.5,"rgba(99,102,241,0.13)");
    g2.addColorStop(1,"rgba(99,102,241,0)");
    ctx.fillStyle=g2; ctx.fillRect(u(x)-46,0,92,h);
  });
  /* dashed lane dividers */
  ctx.fillStyle="rgba(226,240,255,0.85)";
  [-1.1,1.1].forEach(x=>{ for (let y=8;y<h;y+=128) ctx.fillRect(u(x)-3,y,6,66); });
  /* glowing edges */
  ctx.fillStyle="#22d3ee"; ctx.fillRect(4,0,7,h);
  ctx.fillStyle="#e879f9"; ctx.fillRect(w-11,0,7,h);
  ctx.fillStyle="rgba(34,211,238,0.35)"; ctx.fillRect(13,0,16,h);
  ctx.fillStyle="rgba(232,121,249,0.35)"; ctx.fillRect(w-29,0,16,h);
});
trackTex.wrapS=trackTex.wrapT=THREE.RepeatWrapping;
trackTex.repeat.set(1, 150/TILE_LEN);
const track = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W,150),
  new THREE.MeshStandardMaterial({map:trackTex, roughness:0.42, metalness:0.25}));
track.rotation.x=-Math.PI/2; track.position.set(0,0,-58);
track.receiveShadow=true; scene.add(track);

/* Neon edge rails */
[[-4.45,0x22d3ee],[4.45,0xe879f9]].forEach(([x,col])=>{
  const rail=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.055,150,10),
    mat(col,0.3,0.1,col,1.6));
  rail.rotation.x=Math.PI/2; rail.position.set(x,0.16,-58); scene.add(rail);
});

/* Moving city dressing (recycled pools) */
const movers=[];  /* {obj, span} — drift toward camera, wrap around */
function addMover(obj, span, limit){ scene.add(obj); movers.push({obj:obj, span:span, limit:limit||17}); }

const buildingTexes=[0x22d3ee,0xfbbf24,0xe879f9].map(accent=>
  canvasTex(128,256,(ctx,w,h)=>{
    ctx.fillStyle="#111736"; ctx.fillRect(0,0,w,h);
    const hex="#"+accent.toString(16).padStart(6,"0");
    for (let y=12;y<h-12;y+=24) for (let x=10;x<w-12;x+=22){
      const lit=Math.random();
      ctx.fillStyle=lit>0.72?hex:(lit>0.42?"rgba(191,219,254,0.85)":"rgba(51,65,110,0.9)");
      ctx.globalAlpha=lit>0.42?rand(0.55,1):1;
      ctx.fillRect(x,y,13,15);
    }
    ctx.globalAlpha=1;
  }));
const roofMat=mat(0x0b1029,0.9,0);
(function buildings(){
  const SPAN=182, COUNT=26, step=SPAN/COUNT;
  for (const side of [-1,1]) for (let i=0;i<COUNT;i++){
    const hgt=rand(6,19), wid=rand(4.2,6.4), dep=rand(4.5,6);
    const tex=pick(buildingTexes);
    const face=new THREE.MeshStandardMaterial({map:tex,roughness:0.75,metalness:0.1,
      emissive:0xffffff, emissiveMap:tex, emissiveIntensity:0.34});
    const b=new THREE.Mesh(new THREE.BoxGeometry(wid,hgt,dep),
      [face,face,roofMat,roofMat,face,face]);
    b.position.set(side*rand(8.6,12.5), hgt/2-0.1, 12-i*step+rand(-1,1));
    addMover(b,SPAN);
    if (Math.random()<0.55){ /* rooftop neon strip */
      const col=pick([0x22d3ee,0xe879f9,0xfbbf24,0x34d399]);
      const strip=new THREE.Mesh(new THREE.BoxGeometry(wid*0.92,0.14,0.14),
        mat(col,0.3,0,col,1.8));
      strip.position.set(b.position.x, hgt+0.02, b.position.z+dep/2);
      addMover(strip,SPAN);
    }
  }
})();
(function archesAndLamps(){
  const archCols=[0x22d3ee,0xe879f9,0x818cf8,0x34d399];
  for (let i=0;i<7;i++){
    const col=archCols[i%archCols.length];
    const arch=new THREE.Mesh(new THREE.TorusGeometry(4.75,0.085,12,42,Math.PI),
      mat(col,0.25,0.2,col,1.7));
    arch.position.set(0,0.05,-8-i*24);
    addMover(arch,168,5.2);
    for (const s of [-1,1]){
      const foot=new THREE.Mesh(new THREE.SphereGeometry(0.24,16,16),
        mat(0x1e293b,0.4,0.6,col,0.7));
      foot.position.set(s*4.75,0.12,arch.position.z);
      addMover(foot,168,5.2);
    }
  }
  for (let i=0;i<14;i++) for (const s of [-1,1]){
    const g=new THREE.Group();
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.07,3.4,10),
      mat(0x334155,0.4,0.7));
    pole.position.y=1.7; g.add(pole);
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(0.17,16,16),
      mat(0xbfefff,0.2,0,0x7dd3fc,2.2));
    bulb.position.set(-s*0.35,3.45,0); g.add(bulb);
    const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,0.75,8),
      mat(0x334155,0.4,0.7));
    arm.rotation.z=Math.PI/2; arm.position.set(-s*0.18,3.42,0); g.add(arm);
    g.position.set(s*5.3,0,6-i*12+(s>0?-6:0));
    addMover(g,168,7);
  }
})();

/* ---------- 3. The runner (smooth, rounded, glossy) ---------- */
let RUNNER_MATS=null;
function buildRunner(){
  const skin=mat(0xf2b98a,0.55,0), jacket=mat(0x0ea5b7,0.32,0.15),
        pants=mat(0x27306b,0.5,0.05), shoeM=mat(0xfb923c,0.35,0.1,0xfb923c,0.25),
        capM=mat(0xe879f9,0.35,0.1,0xe879f9,0.3), dark=mat(0x111827,0.18,0.6),
        packM=mat(0xf59e0b,0.4,0.1), white=mat(0xf8fafc,0.4,0),
        accent=mat(0x22d3ee,0.3,0.1,0x22d3ee,1.15),
        boardM=mat(0xe879f9,0.25,0.25,0xe879f9,0.85);
  RUNNER_MATS={skin:skin,jacket:jacket,pants:pants,shoe:shoeM,cap:capM,
               pack:packM,accent:accent,board:boardM};
  const group=new THREE.Group(), body=new THREE.Group();
  group.add(body);
  const add=(parent,mesh,x,y,z)=>{ mesh.position.set(x,y,z);
    mesh.castShadow=true; parent.add(mesh); return mesh; };

  const hips=add(body,new THREE.Mesh(new THREE.SphereGeometry(0.33,24,20),pants),0,0.86,0);
  hips.scale.set(1,0.78,0.86);
  const torso=add(body,new THREE.Mesh(new THREE.CapsuleGeometry(0.345,0.5,8,24),jacket),0,1.22,0);
  torso.scale.set(1.08,1,0.84);
  const stripe=add(body,new THREE.Mesh(new THREE.TorusGeometry(0.36,0.045,10,32),
    accent),0,1.08,0);
  stripe.rotation.x=Math.PI/2; stripe.scale.set(1.08,0.86,1);
  const pack=add(body,new THREE.Mesh(new THREE.SphereGeometry(0.3,24,20),packM),0,1.26,0.31);
  pack.scale.set(0.92,1.18,0.55);
  const packStripe=add(body,new THREE.Mesh(new THREE.TorusGeometry(0.21,0.035,10,28),
    accent),0,1.3,0.46);

  add(body,new THREE.Mesh(new THREE.SphereGeometry(0.3,28,24),skin),0,1.82,0); /* head */
  const visor=add(body,new THREE.Mesh(new THREE.SphereGeometry(0.3,28,20),dark),0,1.84,-0.13);
  visor.scale.set(0.86,0.42,0.72);
  const cap=add(body,new THREE.Mesh(
    new THREE.SphereGeometry(0.325,28,18,0,Math.PI*2,0,1.45),capM),0,1.86,0.015);
  cap.scale.set(1,0.92,1);
  const brim=add(body,new THREE.Mesh(new THREE.SphereGeometry(0.3,24,16),capM),0,1.94,-0.34);
  brim.scale.set(0.72,0.13,0.62);
  add(body,new THREE.Mesh(new THREE.SphereGeometry(0.07,14,12),white),0,2.16,0.02);
  for (const s of [-1,1]){ /* glowing earphones */
    const cup=add(body,new THREE.Mesh(new THREE.SphereGeometry(0.115,18,14),
      accent),s*0.3,1.82,0);
    cup.scale.set(0.55,1,1);
  }

  function limb(x,y,r,len,material,endMesh){
    const pivot=new THREE.Group(); pivot.position.set(x,y,0); body.add(pivot);
    add(pivot,new THREE.Mesh(new THREE.CapsuleGeometry(r,len,6,18),material),0,-len/2-r*0.4,0);
    if (endMesh) pivot.add(endMesh);
    return pivot;
  }
  const handL=new THREE.Mesh(new THREE.SphereGeometry(0.105,16,14),skin);
  handL.position.y=-0.62; handL.castShadow=true;
  const handR=handL.clone();
  const armL=limb(-0.44,1.46,0.115,0.36,jacket,handL);
  const armR=limb( 0.44,1.46,0.115,0.36,jacket,handR);
  for (const s of [-1,1])
    add(body,new THREE.Mesh(new THREE.SphereGeometry(0.16,18,14),jacket),s*0.44,1.48,0);

  function shoe(){
    const g=new THREE.Group();
    const s=new THREE.Mesh(new THREE.SphereGeometry(0.16,20,16),shoeM);
    s.scale.set(0.82,0.55,1.55); s.castShadow=true; g.add(s);
    const sole=new THREE.Mesh(new THREE.SphereGeometry(0.16,20,12),white);
    sole.scale.set(0.86,0.28,1.6); sole.position.y=-0.06; g.add(sole);
    g.position.set(0,-0.68,-0.08);
    return g;
  }
  const legL=limb(-0.18,0.84,0.135,0.4,pants,shoe());
  const legR=limb( 0.18,0.84,0.135,0.4,pants,shoe());

  const bubble=new THREE.Mesh(new THREE.SphereGeometry(1.02,28,22),
    new THREE.MeshStandardMaterial({color:0x22d3ee,transparent:true,opacity:0.16,
      roughness:0.1,metalness:0,emissive:0x22d3ee,emissiveIntensity:0.55,depthWrite:false}));
  bubble.position.y=1.18; bubble.visible=false; group.add(bubble);
  const bubbleRing=new THREE.Mesh(new THREE.TorusGeometry(1.02,0.022,8,48),
    mat(0x67e8f9,0.25,0.1,0x22d3ee,1.6));
  bubbleRing.position.y=1.18; bubbleRing.visible=false; group.add(bubbleRing);

  /* Magnet aura: spinning ring at the runner's feet while the magnet is on */
  const magnetRing=new THREE.Mesh(new THREE.TorusGeometry(0.88,0.04,10,44),
    mat(0xf0abfc,0.25,0.1,0xe879f9,2));
  magnetRing.rotation.x=Math.PI/2; magnetRing.position.y=0.14;
  magnetRing.visible=false; group.add(magnetRing);
  const magnetRing2=new THREE.Mesh(new THREE.TorusGeometry(0.62,0.028,8,40),
    mat(0xffffff,0.25,0.1,0xe879f9,1.5));
  magnetRing2.rotation.x=Math.PI/2; magnetRing2.position.y=0.3;
  magnetRing2.visible=false; group.add(magnetRing2);

  /* Hoverboard (power-up): glossy board + glow underside */
  const board=new THREE.Group();
  const deck=new THREE.Mesh(new THREE.CapsuleGeometry(0.3,0.85,8,20),boardM);
  deck.rotation.x=Math.PI/2; deck.scale.set(1,1,0.32); deck.castShadow=true;
  board.add(deck);
  const underGlow=new THREE.Mesh(new THREE.CapsuleGeometry(0.24,0.7,6,16),
    mat(0x67e8f9,0.25,0.1,0x22d3ee,1.9));
  underGlow.rotation.x=Math.PI/2; underGlow.scale.set(1,1,0.2);
  underGlow.position.y=-0.09; board.add(underGlow);
  board.position.y=0.1; board.visible=false; group.add(board);

  /* Jetpack (power-up): twin tanks + flames */
  const jetpack=new THREE.Group();
  const flames=[];
  for (const s of [-1,1]){
    const tank=new THREE.Mesh(new THREE.CapsuleGeometry(0.14,0.42,8,18),
      mat(0xcbd5e1,0.25,0.8));
    tank.position.set(s*0.2,0,0); tank.castShadow=true; jetpack.add(tank);
    const capTop=new THREE.Mesh(new THREE.SphereGeometry(0.1,16,12),
      mat(0xef4444,0.35,0.3,0xef4444,0.5));
    capTop.position.set(s*0.2,0.36,0); jetpack.add(capTop);
    const flame=new THREE.Mesh(new THREE.ConeGeometry(0.13,0.6,16),
      new THREE.MeshBasicMaterial({color:0xfb923c,transparent:true,opacity:0.9}));
    flame.rotation.z=Math.PI; flame.position.set(s*0.2,-0.58,0);
    jetpack.add(flame); flames.push(flame);
  }
  jetpack.position.set(0,1.28,0.52); jetpack.visible=false; body.add(jetpack);

  return {group,body,armL,armR,legL,legR,bubble,bubbleRing,magnetRing,magnetRing2,board,jetpack,flames};
}
const runner=buildRunner();
scene.add(runner.group);
const blobShadow=new THREE.Mesh(new THREE.CircleGeometry(0.52,28),
  new THREE.MeshBasicMaterial({color:0x02040f,transparent:true,opacity:0.42,depthWrite:false}));
blobShadow.rotation.x=-Math.PI/2; blobShadow.position.y=0.015; scene.add(blobShadow);

/* ---------- 4. Obstacles, coins, power-ups, particles ---------- */
const stripeTex=canvasTex(256,64,(ctx,w,h)=>{
  ctx.fillStyle="#f97316"; ctx.fillRect(0,0,w,h);
  ctx.fillStyle="#fff7ed";
  for (let x=-h;x<w+h;x+=64){
    ctx.beginPath(); ctx.moveTo(x,h); ctx.lineTo(x+32,0);
    ctx.lineTo(x+64,0); ctx.lineTo(x+32,h); ctx.closePath(); ctx.fill();
  }
});
stripeTex.wrapS=THREE.RepeatWrapping;
const signTex=canvasTex(256,128,(ctx,w,h)=>{
  ctx.fillStyle="#2b1065"; ctx.fillRect(0,0,w,h);
  ctx.strokeStyle="#e879f9"; ctx.lineWidth=8; ctx.strokeRect(6,6,w-12,h-12);
  ctx.strokeStyle="#f0abfc"; ctx.lineWidth=15; ctx.lineCap="round"; ctx.lineJoin="round";
  for (const cx of [64,128,192]){
    ctx.beginPath(); ctx.moveTo(cx-26,34); ctx.lineTo(cx,66); ctx.lineTo(cx+26,34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx-26,66); ctx.lineTo(cx,98); ctx.lineTo(cx+26,66); ctx.stroke();
  }
});
const wallTex=canvasTex(256,256,(ctx,w,h)=>{
  ctx.fillStyle="rgba(127,16,44,0.88)"; ctx.fillRect(0,0,w,h);
  ctx.strokeStyle="rgba(255,120,150,0.9)"; ctx.lineWidth=5;
  const r=30;
  for (let row=0;row<6;row++) for (let col=0;col<6;col++){
    const cx=col*r*1.5+(row%2?r*0.75:0), cy=row*r*1.32;
    ctx.beginPath();
    for (let k=0;k<6;k++){
      const a=Math.PI/3*k+Math.PI/6;
      const px=cx+Math.cos(a)*r*0.62, py=cy+Math.sin(a)*r*0.62;
      k?ctx.lineTo(px,py):ctx.moveTo(px,py);
    }
    ctx.closePath(); ctx.stroke();
  }
  ctx.fillStyle="rgba(255,220,230,0.95)";
  ctx.font="900 74px Arial"; ctx.textAlign="center";
  ctx.fillText("!",w/2,h/2+26);
});

const obstacles=[], coinsArr=[], powerups=[];
const shared={
  hurdleBar:new THREE.CapsuleGeometry(0.17,1.55,6,18),
  post:new THREE.CylinderGeometry(0.055,0.075,1,12),
  foot:new THREE.SphereGeometry(0.16,16,12),
  panel:new THREE.BoxGeometry(1.95,0.78,0.14),
  wall:new THREE.BoxGeometry(1.95,2.45,0.16),
  coin:new THREE.CylinderGeometry(0.34,0.34,0.09,28),
  coinRing:new THREE.TorusGeometry(0.22,0.035,10,28),
  orb:new THREE.IcosahedronGeometry(0.34,1)
};
const coinMat=mat(0xfbbf24,0.22,0.85,0xb45309,0.45);
const coinRingMat=mat(0xfde68a,0.25,0.8,0xf59e0b,0.7);

function shadowed(mesh){ mesh.castShadow=true; return mesh; }

/* Small train: short + low, jump onto its roof. Big train: long + tall.
   Ramp train: big train with glowing stairs (siri) in front — run up the
   stairs and surf the roof. Group origin = front-most point (closest to the
   player); the body extends toward -z. */
const TRAIN_CFG={
  trainSmall:{len:8, roofY:1.55,rampLen:0,big:false,body:0x0e7490,accent:0xfb923c},
  trainBig:  {len:19,roofY:2.75,rampLen:0,big:true, body:0x4338ca,accent:0xe879f9},
  trainRamp: {len:19,roofY:2.75,rampLen:6,big:true, body:0x3730a3,accent:0xfbbf24},
  train:     {len:19,roofY:2.75,rampLen:0,big:true, body:0x4338ca,accent:0xe879f9}
};
function buildStairs(g,rampLen,roofY){
  const steps=rampLen;
  for (let i=0;i<steps;i++){
    const h=roofY*(i+1)/steps;
    const step=shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.9,h,1.04),
      mat(i%2?0x2b3170:0x232a5e,0.5,0.25)));
    step.position.set(0,h/2,-(i+0.5)); g.add(step);
    const tread=shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.0,0.1,1.1),
      mat(0x3b447f,0.4,0.3)));
    tread.position.set(0,h-0.05,-(i+0.5)); g.add(tread);
    const nosing=new THREE.Mesh(new THREE.BoxGeometry(1.72,0.08,0.08),
      mat(0xa5f3fc,0.25,0.1,0x22d3ee,2.1));
    nosing.position.set(0,h-0.07,-i+0.04); g.add(nosing);
  }
  for (const sd of [-1,1]){                 /* glowing handrails */
    const railLen=Math.sqrt(rampLen*rampLen+roofY*roofY);
    const rail=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,railLen,10),
      mat(0x67e8f9,0.25,0.2,0x22d3ee,1.9));
    rail.rotation.x=-Math.atan2(rampLen,roofY);
    rail.position.set(sd*1.04,roofY/2+0.85,-rampLen/2); g.add(rail);
    for (const i of [0,2,5]){
      const h=roofY*(i+1)/steps;
      const post=new THREE.Mesh(new THREE.CylinderGeometry(0.04,0.04,0.85,8),
        mat(0x475569,0.35,0.7));
      post.position.set(sd*1.04,h+0.42,-(i+0.5)); g.add(post);
    }
  }
  const baseGlow=new THREE.Mesh(new THREE.BoxGeometry(1.9,0.14,0.09),
    mat(0xfde68a,0.25,0.1,0xfbbf24,2.1));
  baseGlow.position.set(0,0.2,0.06); g.add(baseGlow);
}
function buildTrainBody(g,cfg){
  const len=cfg.len, roofY=cfg.roofY, frontZ=-cfg.rampLen, centerZ=frontZ-len/2;
  const bodyH=roofY-0.43;
  const hull=shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.92,bodyH,len),
    mat(cfg.body,0.3,0.45,cfg.body,0.28)));
  hull.position.set(0,0.25+bodyH/2,centerZ); g.add(hull);
  const nose=shadowed(new THREE.Mesh(new THREE.SphereGeometry(1,26,20),
    mat(cfg.body,0.28,0.45,cfg.body,0.3)));
  nose.scale.set(0.96,roofY/2,0.55);
  nose.position.set(0,roofY/2,frontZ-0.08); g.add(nose);
  const shield=shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.8,26,20),
    mat(0x0f172a,0.12,0.7,0x164e63,0.65)));
  shield.scale.set(0.95,0.55,0.42);
  shield.position.set(0,roofY-0.58,frontZ+0.3); g.add(shield);
  const frontStripe=new THREE.Mesh(new THREE.BoxGeometry(1.66,0.24,0.09),
    mat(cfg.accent,0.3,0.15,cfg.accent,1.5));
  frontStripe.position.set(0,0.42,frontZ+0.42); g.add(frontStripe);
  for (const sd of [-1,1]){
    const light=new THREE.Mesh(new THREE.SphereGeometry(cfg.big?0.16:0.13,16,14),
      mat(0xfef9c3,0.2,0,0xfde047,2.6));
    light.position.set(sd*0.58,cfg.big?0.85:0.72,frontZ+0.44); g.add(light);
  }
  /* flat roof you can run on: slab + clear centre walkway + glowing edges */
  const roof=shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.02,0.18,len+0.2),
    mat(0x1e2450,0.45,0.35)));
  roof.position.set(0,roofY-0.09,centerZ); g.add(roof);
  const walkway=new THREE.Mesh(new THREE.BoxGeometry(1.12,0.035,len),
    mat(0x4c569e,0.5,0.2));
  walkway.position.set(0,roofY+0.01,centerZ); g.add(walkway);
  for (const sd of [-1,1]){
    const edge=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.08,len),
      mat(cfg.accent,0.25,0.1,cfg.accent,1.9));
    edge.position.set(sd*0.93,roofY+0.02,centerZ); g.add(edge);
    const sideStripe=new THREE.Mesh(new THREE.BoxGeometry(0.05,0.3,len-0.6),
      mat(cfg.accent,0.3,0.15,cfg.accent,1.25));
    sideStripe.position.set(sd*0.97,cfg.big?0.78:0.62,centerZ); g.add(sideStripe);
    const winCount=Math.floor(len/1.7);
    for (let i=0;i<winCount;i++){
      const win=new THREE.Mesh(new THREE.BoxGeometry(0.06,cfg.big?0.62:0.44,1.05),
        mat(0xa5f3fc,0.2,0.2,0x67e8f9,1.2));
      win.position.set(sd*0.97,roofY-0.78,frontZ-1.25-i*1.7); g.add(win);
    }
    for (let i=0;i<Math.floor(len/4.5);i++){   /* roof pods, kept off the walkway */
      const pod=shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.42,0.18,1.15),
        mat(0x2b3170,0.45,0.35)));
      pod.position.set(sd*0.68,roofY+0.1,frontZ-2.2-i*4.5); g.add(pod);
    }
  }
  if (cfg.big){                                /* carriage seam */
    const seam=new THREE.Mesh(new THREE.BoxGeometry(2.04,roofY-0.35,0.2),
      mat(0x171d42,0.5,0.3));
    seam.position.set(0,(roofY-0.35)/2+0.18,centerZ); g.add(seam);
  }
  const skirt=shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.68,0.42,len-1),
    mat(0x141a3d,0.55,0.4)));
  skirt.position.set(0,0.21,centerZ); g.add(skirt);
  for (const bz of [frontZ-1.5,frontZ-len+1.5]){
    const bogie=shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.55,0.36,1.7),
      mat(0x0b1029,0.6,0.4)));
    bogie.position.set(0,0.18,bz); g.add(bogie);
  }
}
function makeObstacle(type,lane,z){
  const g=new THREE.Group();
  if (type==="hurdle"){                       /* JUMP over it */
    const bar=shadowed(new THREE.Mesh(shared.hurdleBar,
      new THREE.MeshStandardMaterial({map:stripeTex,roughness:0.4,metalness:0.1,
        emissive:0xffffff,emissiveMap:stripeTex,emissiveIntensity:0.28})));
    bar.rotation.z=Math.PI/2; bar.position.y=0.58; g.add(bar);
    for (const s of [-1,1]){
      const post=shadowed(new THREE.Mesh(shared.post,mat(0x475569,0.35,0.7)));
      post.scale.y=0.58; post.position.set(s*0.82,0.29,0); g.add(post);
      const foot=shadowed(new THREE.Mesh(shared.foot,mat(0x1e293b,0.45,0.5)));
      foot.scale.set(1.3,0.45,1.3); foot.position.set(s*0.82,0.06,0); g.add(foot);
      const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.075,14,12),
        mat(0xffedd5,0.25,0,0xfb923c,2));
      lamp.position.set(s*0.82,0.82,0); g.add(lamp);
    }
  } else if (type==="overhead"){              /* SLIDE under it */
    const panel=shadowed(new THREE.Mesh(shared.panel,
      new THREE.MeshStandardMaterial({map:signTex,roughness:0.35,metalness:0.2,
        emissive:0xffffff,emissiveMap:signTex,emissiveIntensity:0.75})));
    panel.position.y=1.78; g.add(panel);
    const trim=new THREE.Mesh(new THREE.TorusGeometry(0.09,0.028,8,20),
      mat(0xe879f9,0.3,0.1,0xe879f9,1.8));
    trim.position.y=2.3; g.add(trim);
    for (const s of [-1,1]){
      const post=shadowed(new THREE.Mesh(shared.post,mat(0x475569,0.35,0.7)));
      post.scale.y=2.18; post.position.set(s*1.02,1.09,0); g.add(post);
      const foot=shadowed(new THREE.Mesh(shared.foot,mat(0x1e293b,0.45,0.5)));
      foot.scale.set(1.2,0.45,1.2); foot.position.set(s*1.02,0.06,0); g.add(foot);
    }
    const glowBar=new THREE.Mesh(new THREE.CapsuleGeometry(0.04,1.8,4,10),
      mat(0xf0abfc,0.3,0,0xe879f9,2));
    glowBar.rotation.z=Math.PI/2; glowBar.position.y=1.36; g.add(glowBar);
  } else if (TRAIN_CFG[type]){               /* choto / boro train (+ siri) */
    const cfg=TRAIN_CFG[type];
    if (cfg.rampLen>0) buildStairs(g,cfg.rampLen,cfg.roofY);
    buildTrainBody(g,cfg);
  } else {                                    /* energy WALL — change lane */
    const wall=shadowed(new THREE.Mesh(shared.wall,
      new THREE.MeshStandardMaterial({map:wallTex,transparent:true,opacity:0.94,
        roughness:0.25,metalness:0.1,emissive:0xffffff,emissiveMap:wallTex,
        emissiveIntensity:0.55,side:THREE.DoubleSide})));
    wall.position.y=1.28; g.add(wall);
    for (const s of [-1,1]){
      const post=shadowed(new THREE.Mesh(
        new THREE.CapsuleGeometry(0.09,2.3,6,14),mat(0x7f1d3a,0.35,0.5,0xfb4d6d,0.55)));
      post.position.set(s*1.0,1.28,0); g.add(post);
      const orb=new THREE.Mesh(new THREE.SphereGeometry(0.14,16,14),
        mat(0xffc2d1,0.25,0,0xfb4d6d,2.1));
      orb.position.set(s*1.0,2.62,0); g.add(orb);
      const foot=shadowed(new THREE.Mesh(shared.foot,mat(0x1e293b,0.45,0.5)));
      foot.scale.set(1.25,0.5,1.25); foot.position.set(s*1.0,0.07,0); g.add(foot);
    }
    const topBar=new THREE.Mesh(new THREE.CapsuleGeometry(0.055,1.9,4,10),
      mat(0xfb7185,0.3,0.1,0xfb4d6d,1.8));
    topBar.rotation.z=Math.PI/2; topBar.position.y=2.55; g.add(topBar);
  }
  g.position.set(LANES[lane],0,z);
  const cfg=TRAIN_CFG[type];
  g.userData={type:type,lane:lane,hitDone:false,passed:false,roofBonus:false,
    roofY:cfg?cfg.roofY:0, rampLen:cfg?cfg.rampLen:0,
    totalLen:cfg?cfg.rampLen+cfg.len:0};
  scene.add(g); obstacles.push(g);
  return g;
}

function makeCoin(x,y,z){
  const g=new THREE.Group();
  const disc=shadowed(new THREE.Mesh(shared.coin,coinMat));
  disc.rotation.x=Math.PI/2; g.add(disc);
  const ring=new THREE.Mesh(shared.coinRing,coinRingMat);
  ring.position.z=0.055; g.add(ring);
  const ring2=ring.clone(); ring2.position.z=-0.055; g.add(ring2);
  g.position.set(x,y,z);
  g.userData={taken:false,phase:rand(0,Math.PI*2),baseY:y};
  scene.add(g); coinsArr.push(g);
}
function coinLine(lane,z,count,y){
  for (let i=0;i<count;i++) makeCoin(LANES[lane],y||0.85,z-i*1.7);
}
function coinArc(lane,z){ /* arc over a hurdle — rewards the jump */
  for (let i=0;i<7;i++){
    const t=i/6;
    makeCoin(LANES[lane],0.8+Math.sin(t*Math.PI)*1.35,z+3.4-t*6.8);
  }
}
function coinZigzag(z){
  const seq=[0,1,2,1,0,1,2];
  seq.forEach((lane,i)=>makeCoin(LANES[lane],0.85,z-i*1.9));
}

function makePowerup(kind,lane,z){
  const cols={shield:0x22d3ee,magnet:0xe879f9,hoverboard:0xf472b6,
              sneakers:0xfb923c,jetpack:0xef4444,key:0xfbbf24};
  const col=cols[kind]||0x22d3ee;
  const g=new THREE.Group();
  if (kind==="key"){
    const bow=new THREE.Mesh(new THREE.TorusGeometry(0.26,0.085,12,28),
      mat(0xfbbf24,0.22,0.85,0xb45309,0.6));
    bow.position.y=0.34; bow.castShadow=true; g.add(bow);
    const stem=new THREE.Mesh(new THREE.CapsuleGeometry(0.075,0.5,6,14),
      mat(0xfbbf24,0.22,0.85,0xb45309,0.6));
    stem.position.y=-0.18; g.add(stem);
    for (const dy of [-0.34,-0.52]){
      const tooth=new THREE.Mesh(new THREE.BoxGeometry(0.24,0.1,0.1),
        mat(0xf59e0b,0.25,0.8,0xb45309,0.5));
      tooth.position.set(0.14,dy,0); g.add(tooth);
    }
  } else if (kind==="magnet"){               /* red-and-white U-magnet */
    const red=mat(0xef4444,0.3,0.25,0xef4444,0.55);
    const whiteM=mat(0xf8fafc,0.35,0.1);
    for (const sd of [-1,1]){
      const leg=new THREE.Mesh(new THREE.CapsuleGeometry(0.13,0.42,6,16),red);
      leg.position.set(sd*0.26,-0.08,0); leg.castShadow=true; g.add(leg);
      const tip=new THREE.Mesh(new THREE.CylinderGeometry(0.135,0.135,0.2,16),whiteM);
      tip.position.set(sd*0.26,-0.42,0); g.add(tip);
    }
    const arc=new THREE.Mesh(new THREE.TorusGeometry(0.26,0.13,12,24,Math.PI),red);
    arc.position.y=0.2; arc.castShadow=true; g.add(arc);
  } else if (kind==="hoverboard"){
    const deck=new THREE.Mesh(new THREE.CapsuleGeometry(0.3,0.8,8,20),
      mat(col,0.25,0.25,col,0.9));
    deck.rotation.x=Math.PI/2; deck.rotation.z=0.5; deck.scale.set(1,1,0.3);
    deck.castShadow=true; g.add(deck);
  } else if (kind==="sneakers"){
    for (const sd of [-1,1]){
      const shoe=new THREE.Mesh(new THREE.SphereGeometry(0.24,20,16),
        mat(0xfb923c,0.32,0.15,0xfb923c,0.55));
      shoe.scale.set(0.8,0.55,1.6); shoe.position.set(sd*0.24,0,0);
      shoe.rotation.y=sd*0.25; shoe.castShadow=true; g.add(shoe);
      const sole=new THREE.Mesh(new THREE.SphereGeometry(0.24,20,12),
        mat(0xf8fafc,0.4,0));
      sole.scale.set(0.84,0.26,1.65); sole.position.set(sd*0.24,-0.11,0);
      sole.rotation.y=sd*0.25; g.add(sole);
    }
  } else if (kind==="jetpack"){
    for (const sd of [-1,1]){
      const tank=new THREE.Mesh(new THREE.CapsuleGeometry(0.16,0.44,8,18),
        mat(0xcbd5e1,0.25,0.8));
      tank.position.set(sd*0.22,0,0); tank.castShadow=true; g.add(tank);
      const capTop=new THREE.Mesh(new THREE.SphereGeometry(0.11,16,12),
        mat(0xef4444,0.35,0.3,0xef4444,0.6));
      capTop.position.set(sd*0.22,0.4,0); g.add(capTop);
    }
  } else {
    const core=new THREE.Mesh(shared.orb,mat(col,0.2,0.3,col,1.5));
    core.castShadow=true; g.add(core);
  }
  const ring=new THREE.Mesh(new THREE.TorusGeometry(0.56,0.04,10,36),
    mat(col,0.25,0.2,col,1.7));
  ring.rotation.x=Math.PI/2.6; g.add(ring);
  const ring2=new THREE.Mesh(new THREE.TorusGeometry(0.66,0.028,8,36),
    mat(0xffffff,0.3,0.1,col,1.2));
  ring2.rotation.y=Math.PI/2.4; g.add(ring2);
  g.position.set(LANES[lane],1.05,z);
  g.userData={kind:kind,taken:false,phase:rand(0,6)};
  scene.add(g); powerups.push(g);
}

/* Particle bursts (coins, hits, landings) */
const particles=[];
const particleGeo=new THREE.SphereGeometry(0.055,8,8);
function burst(x,y,z,color,count,power){
  for (let i=0;i<(count||14);i++){
    const m=new THREE.Mesh(particleGeo,
      new THREE.MeshBasicMaterial({color:color,transparent:true,opacity:1}));
    m.position.set(x,y,z);
    const a=rand(0,Math.PI*2), sp=rand(0.6,1)*(power||3);
    particles.push({m:m,life:rand(0.35,0.7),max:0.7,
      vx:Math.cos(a)*sp, vy:rand(1,3.4), vz:Math.sin(a)*sp+1.2});
    scene.add(m);
  }
}
function updateParticles(dt){
  for (let i=particles.length-1;i>=0;i--){
    const p=particles[i]; p.life-=dt;
    if (p.life<=0){ scene.remove(p.m); p.m.material.dispose(); particles.splice(i,1); continue; }
    p.vy-=7*dt;
    p.m.position.x+=p.vx*dt; p.m.position.y+=p.vy*dt; p.m.position.z+=p.vz*dt;
    if (p.m.position.y<0.05){ p.m.position.y=0.05; p.vy*=-0.4; }
    p.m.material.opacity=p.life/p.max;
    const s=0.6+p.life/p.max*0.7; p.m.scale.set(s,s,s);
  }
}
function clearEntities(){
  for (const list of [obstacles,coinsArr,powerups])
    for (const o of list) scene.remove(o);
  obstacles.length=coinsArr.length=powerups.length=0;
  for (const p of particles){ scene.remove(p.m); p.m.material.dispose(); }
  particles.length=0;
}

/* ---------- 5. Game state, spawning, collisions, loop ---------- */
const DIFFS={
  chill:{start:10.5,max:25,accel:0.14,mult:1},
  pro:  {start:13,  max:33,accel:0.19,mult:1.5},
  turbo:{start:16.5,max:41,accel:0.25,mult:2}
};
const G={
  mode:"menu", diff:"pro", best:0,
  lane:1,x:0,y:0,vy:0,grounded:true,groundY:0,slideT:0,slideQueued:false,jumpBuffer:0,
  runPhase:0,squashT:0,speed:7,distance:0,score:0,coins:0,
  combo:0,comboT:0,lives:3,invincibleT:0,shieldT:0,magnetT:0,slowT:0,
  shake:0,spawnCursor:-26,rowCount:0,powerIn:420,powerKind:"shield",
  nextMile:500,dieT:0,time:0,newBest:false
};
const diff=()=>DIFFS[G.diff];
const effSpeed=()=>G.mode==="menu"?7:G.speed*(G.slowT>0?0.55:1);
const sliding=()=>G.slideT>0&&G.grounded;

function nextGap(){ return clamp(G.speed*0.8,13.5,26)+rand(0,5); }
function obstacleType(){
  const r=Math.random();
  return r<0.30?"hurdle":(r<0.54?"overhead":(r<0.68?"wall":
    (r<0.81?"trainSmall":(r<0.91?"trainRamp":"trainBig"))));
}
function rowBonus(z){ /* extra spacing so the next row clears a train's tail */
  let bonus=0;
  for (const o of obstacles)
    if (o.position.z===z) bonus=Math.max(bonus,o.userData.totalLen||0);
  return bonus;
}
function spawnRow(z){
  G.rowCount++;
  if (G.rowCount===1){ coinLine(1,z,7); return 0; }
  if (G.rowCount===2){ makeObstacle("hurdle",1,z); coinArc(1,z); return 0; }
  if (G.rowCount===3){ makeObstacle("overhead",1,z); coinLine(1,z+3.2,5,0.55); return 0; }
  if (G.rowCount===4){                       /* choto train: jump on its roof */
    const lane=pick([0,2]);
    makeObstacle("trainSmall",lane,z);
    coinLine(lane,z-1.2,4,2.4);              /* coins along the small roof */
    coinLine(1,z+2,6);
    return rowBonus(z);
  }
  if (G.rowCount===5){                       /* boro train + siri: climb & surf */
    makeObstacle("trainRamp",1,z);
    makeCoin(LANES[1],1.35,z-1.5);
    makeCoin(LANES[1],2.2,z-3.5);
    makeCoin(LANES[1],3.1,z-5.5);
    coinLine(1,z-7.5,9,3.6);                 /* coins along the big roof */
    return rowBonus(z);
  }
  if (G.rowCount===6){                       /* magnet, then coins in every lane */
    makePowerup("magnet",1,z);
    coinLine(0,z-3.5,7); coinLine(1,z-3.5,7); coinLine(2,z-3.5,7);
    return 0;
  }
  if (G.rowCount===7){
    const wallLane=pick([0,2]);
    makeObstacle("wall",wallLane,z); coinLine(1,z+2,6); return 0;
  }
  if (G.rowCount===8){
    makeObstacle("hurdle",0,z); makeObstacle("hurdle",2,z);
    coinLine(1,z+2,6); return 0;
  }
  const hard=clamp(G.distance/1100,0,1);
  const roll=Math.random();
  if (roll<0.16){                                   /* coin breather */
    if (Math.random()<0.4) coinZigzag(z); else coinLine(randi(0,2),z,8);
  } else if (roll<0.16+0.10*hard+0.04){             /* triple: all jump / all slide */
    const type=Math.random()<0.55?"hurdle":"overhead";
    for (let lane=0;lane<3;lane++) makeObstacle(type,lane,z);
    if (type==="hurdle") coinArc(1,z); else coinLine(1,z+3.2,5,0.55);
  } else if (roll<0.62){                            /* double — one lane stays free */
    const free=randi(0,2);
    for (let lane=0;lane<3;lane++)
      if (lane!==free) makeObstacle(obstacleType(),lane,z);
    if (Math.random()<0.55) coinLine(free,z+2.4,6);
  } else {                                          /* single */
    const lane=randi(0,2), type=obstacleType();
    makeObstacle(type,lane,z);
    if (type==="trainRamp"){
      coinLine(lane,z-7.5,9,3.6);
    } else if (type==="trainSmall"&&Math.random()<0.7){
      coinLine(lane,z-1.2,4,2.4);
    } else if (type==="hurdle"&&Math.random()<0.5) coinArc(lane,z);
    else if (type==="overhead"&&Math.random()<0.5) coinLine(lane,z+3.2,5,0.55);
    else if (Math.random()<0.45)
      coinLine(pick([0,1,2].filter(l=>l!==lane)),z+2.4,6);
  }
  return rowBonus(z);
}
function seedTrack(){
  G.rowCount=0; G.spawnCursor=-26;
  while (G.spawnCursor>SPAWN_Z){ const b=spawnRow(G.spawnCursor)||0; G.spawnCursor-=nextGap()+b; }
}

function resetPlayer(){
  G.lane=1; G.x=0; G.y=0; G.vy=0; G.grounded=true; G.groundY=0;
  G.slideT=0; G.slideQueued=false; G.jumpBuffer=0; G.squashT=0;
  runner.group.position.set(0,0,0);
  runner.body.rotation.set(0,0,0); runner.body.position.y=0;
  runner.body.scale.set(1,1,1); runner.body.visible=true;
  runner.bubble.visible=runner.bubbleRing.visible=false;
}
function startGame(){
  Sound.init();
  clearEntities(); resetPlayer();
  const d=diff();
  G.mode="playing"; G.speed=d.start; G.distance=0; G.score=0; G.coins=0;
  G.combo=0; G.comboT=0; G.lives=3; G.invincibleT=0;
  G.shieldT=0; G.magnetT=0; G.hoverT=0; G.sneakersT=0; G.jetpackT=0; G.slowT=0; G.shake=0;
  G.stats.runs++;
  G.powerIn=rand(240,360); G.powerKind="magnet"; G.powerIndex=0;
  G.nextMile=500; G.newBest=false;
  seedTrack();
  updateHearts(); updateHUD(true);
  $("menu").classList.add("hidden");
  $("pauseMenu").classList.add("hidden");
  $("overMenu").classList.add("hidden");
  $("hud").classList.add("on"); $("hud").setAttribute("aria-hidden","false");
  $("touch").classList.add("on");
  toast("GO!");
  Sound.start();
}
function toMenu(){
  clearEntities(); resetPlayer();
  G.mode="menu"; G.speed=7; G.shieldT=0; G.magnetT=0; G.hoverT=0; G.sneakersT=0; G.jetpackT=0; G.invincibleT=0;
  $("menu").classList.remove("hidden");
  $("pauseMenu").classList.add("hidden");
  $("overMenu").classList.add("hidden");
  $("hud").classList.remove("on"); $("hud").setAttribute("aria-hidden","true");
  $("touch").classList.remove("on");
  $("menuBest").textContent=G.best>0?"BEST  "+G.best.toLocaleString():"";
}
function pauseGame(){
  if (G.mode!=="playing") return;
  G.mode="paused"; $("pauseMenu").classList.remove("hidden");
}
function resumeGame(){
  if (G.mode!=="paused") return;
  Sound.init(); G.mode="playing";
  $("pauseMenu").classList.add("hidden");
}
function gameOver(){
  G.mode="dying"; G.dieT=0;
  Sound.over();
  burst(G.x,1.2,0,0xfb4d6d,26,4.5);
}
function showGameOver(){
  G.mode="over";
  const final=Math.floor(G.score);
  G.newBest=final>G.best&&final>0;
  if (G.newBest) G.best=final;
  $("finalScore").textContent=final.toLocaleString();
  $("finalBest").textContent=G.best.toLocaleString();
  $("finalCoins").textContent=G.coins;
  $("finalDist").textContent=Math.floor(G.distance)+" m";
  $("overLine").textContent=
    G.distance>1500?"Legendary run — the city barely caught you.":
    G.distance>800?"Great run. One more and that best score falls.":
    G.distance>350?"Solid sprint. Watch for the energy walls.":
    "The city wins this round. Run it back!";
  $("newBest").classList.toggle("on",G.newBest);
  $("reviveBtn").style.display=G.keys>0?"block":"none";
  $("reviveBtn").textContent="REVIVE \u00B7 1 KEY ("+G.keys+" LEFT)";
  updateWallet();
  $("overMenu").classList.remove("hidden");
  $("touch").classList.remove("on");
}

function onHit(ob){
  ob.userData.hitDone=true;
  if (G.invincibleT>0||G.mode!=="playing") return;
  burst(G.x,1.1,0,0xfb7185,20,4);
  const flash=$("flash");
  flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go");
  if (!reducedMotion) G.shake=0.55;
  G.combo=0; G.comboT=0;
  if (G.hoverT>0){
    G.hoverT=0; G.invincibleT=1.6; G.slowT=0.5;
    toast("BOARD SAVED YOU!"); Sound.shieldBreak();
    burst(G.x,0.5,0,0xf472b6,24,4);
    return;
  }
  if (G.shieldT>0){
    G.shieldT=0; G.invincibleT=1.5;
    toast("SHIELD SAVED YOU!"); Sound.shieldBreak();
    burst(G.x,1.2,0,0x22d3ee,24,4);
    return;
  }
  G.lives--; updateHearts(); Sound.hit();
  G.invincibleT=1.7; G.slowT=0.9;
  if (G.lives<=0) gameOver();
  else toast(G.lives===1?"LAST LIFE!":"OUCH!");
}

/* Player actions */
function move(dir){
  if (G.mode!=="playing") return;
  const next=clamp(G.lane+dir,0,2);
  if (next!==G.lane){ G.lane=next; Sound.whoosh(); }
}
function jump(){
  if (G.mode!=="playing"||G.jetpackT>0) return;
  if (G.grounded){
    G.vy=G.sneakersT>0?15.4:11.9; G.grounded=false; G.slideT=0; G.jumpBuffer=0;
    G.stats.jumps++;
    Sound.jump(); burst(G.x,0.12,0.3,0x93c5fd,7,1.6);
  } else G.jumpBuffer=0.16;
}
function slide(){
  if (G.mode!=="playing"||G.jetpackT>0) return;
  if (!G.grounded){
    G.vy=Math.min(G.vy,-19); G.slideQueued=true; Sound.whoosh();
  } else if (G.slideT<=0){
    G.slideT=0.8; G.stats.slides++; Sound.slide(); burst(G.x,0.1,0.5,0xf0abfc,8,1.8);
  } else G.slideT=Math.max(G.slideT,0.55);
}

function collectCoin(coin){
  coin.userData.taken=true; scene.remove(coin);
  G.coins++; G.walletCoins++; G.stats.coins++; G.combo++; G.comboT=2.6;
  const pts=Math.round((10+Math.min(G.combo,20)*2)*diff().mult);
  G.score+=pts;                       /* coins add to the score */
  scorePopup("+"+pts);
  burst(coin.position.x,coin.position.y,coin.position.z,0xfbbf24,10,2.4);
  Sound.coin(G.combo);
  const plate=$("coinPlate");
  plate.classList.remove("pulse"); void plate.offsetWidth; plate.classList.add("pulse");
}
function collectPowerup(p){
  p.userData.taken=true; scene.remove(p);
  G.stats.powerups++;
  const kind=p.userData.kind;
  if (kind==="shield"){ G.shieldT=12; toast("SHIELD ON!"); }
  else if (kind==="magnet"){ G.magnetT=12; toast("COIN MAGNET!"); }
  else if (kind==="hoverboard"){ G.hoverT=14; toast("HOVERBOARD!"); }
  else if (kind==="sneakers"){ G.sneakersT=11; toast("SUPER SNEAKERS!"); }
  else if (kind==="jetpack"){ G.jetpackT=6.5; G.jetCoinT=0; toast("JETPACK!"); }
  else if (kind==="key"){ G.keys++; toast("+1 KEY!"); updateWallet(); }
  burst(p.position.x,p.position.y,p.position.z,
    {shield:0x22d3ee,magnet:0xe879f9,hoverboard:0xf472b6,
     sneakers:0xfb923c,jetpack:0xef4444,key:0xfbbf24}[p.userData.kind]||0xffffff,22,3.6);
  Sound.power();
}

function updateWorld(dt){
  const dz=effSpeed()*dt;
  trackTex.offset.y+=dz/TILE_LEN;
  for (const m of movers){
    m.obj.position.z+=dz;
    if (m.obj.position.z>m.limit) m.obj.position.z-=m.span;
  }
  return dz;
}

/* Height of whatever is under the player's feet right now: the track (0),
   a stair step while climbing the siri, or a train roof while surfing it.
   Obstacle progress d = ob.position.z (player sits at z=0, front arrives
   first, then stairs, then the train body). */
function supportHeight(){
  let best=0;
  for (const ob of obstacles){
    const u=ob.userData;
    if (!u.roofY) continue;
    if (Math.abs(G.x-LANES[u.lane])>1.08) continue;
    const d=ob.position.z;
    if (d<-0.15||d>u.totalLen+0.15) continue;
    let h;
    if (u.rampLen>0&&d<u.rampLen)
      h=u.roofY*clamp((Math.floor(Math.max(0,d))+1)/u.rampLen,0,1);
    else h=u.roofY;
    if (h>best) best=h;
  }
  return best;
}

function updateEntities(dt,dz){
  const centerY=G.y+(sliding()?0.55:0.98);
  for (let i=obstacles.length-1;i>=0;i--){
    const ob=obstacles[i], u=ob.userData;
    ob.position.z+=dz;
    const total=u.totalLen||0, d=ob.position.z;
    const sameLane=Math.abs(G.x-LANES[u.lane])<0.92;
    if (G.mode==="playing"&&sameLane&&u.roofY){
      const front=u.rampLen||0;
      if (!u.hitDone){
        let hit=false;
        if (d>=front-0.55&&d<=total&&G.y<u.roofY-0.45) hit=true;
        else if (front>0&&d>=-0.55&&d<front-0.55){
          const stairH=u.roofY*clamp((Math.floor(Math.max(0,d))+1)/front,0,1);
          if (G.y<stairH-0.7) hit=true;      /* ran into the side of the stairs */
        }
        if (hit) onHit(ob);
      }
      if (!u.roofBonus&&d>front+0.5&&d<total&&G.y>=u.roofY-0.15){
        u.roofBonus=true;                    /* surfing the roof pays out */
        const pts=Math.round(50*diff().mult);
        G.score+=pts; scorePopup("+"+pts+" TRAIN SURF");
        Sound.coin(8);
      }
    } else if (G.mode==="playing"&&!u.hitDone&&sameLane&&Math.abs(d)<0.62){
      const hit=u.type==="hurdle"?G.y<0.8:
                u.type==="overhead"?(!sliding()&&G.y<2.3):
                G.y<2.45;
      if (hit) onHit(ob);
    }
    if (!u.passed&&d>total+0.85){
      u.passed=true;
      if (G.mode==="playing"&&!u.hitDone&&sameLane&&(u.type==="hurdle"||u.type==="overhead"))
        G.score+=12*diff().mult;               /* clean jump / slide bonus */
    }
    if (d>total+(total?24:KILL_Z)){ scene.remove(ob); obstacles.splice(i,1); }
  }
  for (let i=coinsArr.length-1;i>=0;i--){
    const coin=coinsArr[i];
    if (coin.userData.taken){ coinsArr.splice(i,1); continue; }
    coin.position.z+=dz;
    coin.rotation.y+=dt*4.2;
    if (G.mode==="playing"&&G.magnetT>0&&!coin.userData.magnetized){
      const dx=G.x-coin.position.x, dy=centerY-coin.position.y, dzz=-coin.position.z;
      if (dx*dx+dy*dy+dzz*dzz<7.5*7.5&&coin.position.z<3.5)
        coin.userData.magnetized=true;       /* magnet grabs it */
    }
    if (G.mode==="playing"&&coin.userData.magnetized){
      /* the coin flies straight to the player, faster as it closes in */
      const dx=G.x-coin.position.x, dy=centerY-coin.position.y, dzz=-coin.position.z;
      const dist=Math.sqrt(dx*dx+dy*dy+dzz*dzz);
      if (dist>0.01){
        const step=Math.min(dist,dt*(17+(7.5-Math.min(dist,7.5))*2.2));
        coin.position.x+=dx/dist*step;
        coin.position.y+=dy/dist*step;
        coin.position.z+=dzz/dist*step;
      }
    } else {
      coin.position.y=coin.userData.baseY+Math.sin(G.time*3+coin.userData.phase)*0.07;
    }
    if (G.mode==="playing"&&Math.abs(coin.position.z)<0.9&&
        Math.abs(coin.position.x-G.x)<1.0&&
        Math.abs(coin.position.y-centerY)<1.25){
      collectCoin(coin); coinsArr.splice(i,1); continue;
    }
    if (coin.position.z>KILL_Z){ scene.remove(coin); coinsArr.splice(i,1); }
  }
  for (let i=powerups.length-1;i>=0;i--){
    const p=powerups[i];
    if (p.userData.taken){ powerups.splice(i,1); continue; }
    p.position.z+=dz;
    p.rotation.y+=dt*2.6;
    p.position.y=1.05+Math.sin(G.time*2.6+p.userData.phase)*0.14;
    const s=1+Math.sin(G.time*5+p.userData.phase)*0.09;
    p.scale.set(s,s,s);
    if (G.mode==="playing"&&Math.abs(p.position.z)<0.9&&
        Math.abs(p.position.x-G.x)<1.0&&Math.abs(p.position.y-centerY)<1.25){
      collectPowerup(p); powerups.splice(i,1); continue;
    }
    if (p.position.z>KILL_Z){ scene.remove(p); powerups.splice(i,1); }
  }
}

function updatePlayer(dt){
  const targetX=LANES[G.lane];
  G.x=lerp(G.x,targetX,1-Math.exp(-dt*11));
  if (G.jumpBuffer>0) G.jumpBuffer-=dt;
  if (G.slideT>0) G.slideT-=dt;

  G.groundY=(G.mode==="playing"||G.mode==="menu")?supportHeight():G.groundY;
  if (G.mode==="dying"||G.mode==="over"){
    /* keep the height where the crash happened */
  } else if (G.jetpackT>0&&G.mode==="playing"){
    G.grounded=false; G.vy=0; G.slideT=0;
    G.y=lerp(G.y,Math.max(3.05,G.groundY+0.6),1-Math.exp(-dt*3.4));
    if (Math.random()<dt*26)
      burst(G.x+rand(-0.25,0.25),G.y+0.45,0.55,0xfb923c,2,1.1);
  } else if (G.grounded){
    if (G.y<G.groundY-0.01){
      if (G.groundY-G.y<=0.7){
        /* climbing the siri, one glowing step at a time */
        G.y=Math.min(G.groundY,G.y+dt*Math.max(6.5,effSpeed()*0.6));
      }
      /* a bigger jump in height is a train side — collision handles it */
    } else if (G.y>G.groundY+0.03){
      G.grounded=false; G.vy=0;              /* roof ended: drop off */
    } else G.y=G.groundY;
  } else {
    const prevY=G.y;
    G.vy-=30*dt; G.y+=G.vy*dt;
    if (G.vy<=0&&prevY>=G.groundY-0.25&&G.y<=G.groundY){
      G.y=G.groundY; G.vy=0; G.grounded=true; G.squashT=0.16;
      Sound.land(); burst(G.x,G.groundY+0.08,0.25,0x93c5fd,6,1.4);
      if (G.slideQueued){ G.slideQueued=false; G.slideT=0.8; Sound.slide(); }
      else if (G.jumpBuffer>0) jump();
    }
  }
  if (G.squashT>0) G.squashT-=dt;

  const running=G.grounded&&!sliding()&&G.mode!=="over";
  if (running) G.runPhase+=dt*(6.5+effSpeed()*0.5);
  const swing=Math.sin(G.runPhase), swing2=Math.sin(G.runPhase+Math.PI);
  const blend=1-Math.exp(-dt*15);
  const pose=(obj,rx)=>{ obj.rotation.x=lerp(obj.rotation.x,rx,blend); };

  if (G.mode==="dying"||G.mode==="over"){
    pose(runner.body,-1.45);
    runner.body.position.y=lerp(runner.body.position.y,-0.55,blend);
    pose(runner.armL,-2.6); pose(runner.armR,-0.5);
    pose(runner.legL,0.25); pose(runner.legR,-0.2);
  } else if (G.jetpackT>0){
    pose(runner.body,-0.05);
    runner.body.position.y=lerp(runner.body.position.y,0,blend);
    pose(runner.legL,0.18); pose(runner.legR,-0.12);
    pose(runner.armL,-0.45); pose(runner.armR,-0.45);
  } else if (sliding()){
    pose(runner.body,0.84);
    runner.body.position.y=lerp(runner.body.position.y,-0.38,blend);
    pose(runner.legL,0.55); pose(runner.legR,0.35);
    pose(runner.armL,-0.9); pose(runner.armR,-1.15);
  } else if (!G.grounded){
    pose(runner.body,-0.16);
    runner.body.position.y=lerp(runner.body.position.y,0,blend);
    pose(runner.legL,0.85); pose(runner.legR,-0.55);
    pose(runner.armL,-2.5); pose(runner.armR,-1.7);
  } else {
    pose(runner.body,-0.09);
    runner.body.position.y=lerp(runner.body.position.y,
      Math.abs(Math.sin(G.runPhase))*0.07,blend);
    runner.legL.rotation.x=swing*1.05;
    runner.legR.rotation.x=swing2*1.05;
    runner.armL.rotation.x=swing2*0.95;
    runner.armR.rotation.x=swing*0.95;
  }
  runner.body.rotation.z=lerp(runner.body.rotation.z,
    clamp((G.x-targetX)*0.22,-0.42,0.42),blend);
  const squash=G.squashT>0?0.86:(!G.grounded?1.05:1);
  runner.body.scale.y=lerp(runner.body.scale.y,squash,blend);
  runner.group.position.set(G.x,G.y+(G.hoverT>0&&G.grounded?0.24:0),0);

  runner.body.visible=G.invincibleT<=0||Math.floor(G.time*13)%2===0||G.mode!=="playing";
  runner.bubble.visible=runner.bubbleRing.visible=G.shieldT>0;
  runner.magnetRing.visible=runner.magnetRing2.visible=
    G.magnetT>0&&G.mode==="playing";
  if (runner.magnetRing.visible){
    runner.magnetRing.rotation.z+=dt*3.2;
    runner.magnetRing2.rotation.z-=dt*4.4;
    const ms=1+Math.sin(G.time*7)*0.09;
    runner.magnetRing.scale.set(ms,ms,1);
    if (Math.random()<dt*9)
      burst(G.x+rand(-0.7,0.7),G.y+rand(0.3,1.5),rand(-0.4,0.4),0xe879f9,1,0.7);
  }
  runner.board.visible=G.hoverT>0;
  if (G.hoverT>0) runner.board.rotation.z=Math.sin(G.time*7)*0.07;
  runner.jetpack.visible=G.jetpackT>0;
  if (G.jetpackT>0) for (const f of runner.flames){
    const fs=0.85+Math.random()*0.5; f.scale.set(1,fs,1);
  }
  if (G.shieldT>0){
    runner.bubbleRing.rotation.x+=dt*2.2;
    runner.bubbleRing.rotation.y+=dt*1.4;
    const s=1+Math.sin(G.time*6)*0.035;
    runner.bubble.scale.set(s,s,s);
  }
  blobShadow.position.x=G.x;
  blobShadow.position.y=G.groundY+0.015;
  const above=Math.max(0,G.y-G.groundY);
  const bs=clamp(1-above*0.15,0.45,1);
  blobShadow.scale.set(bs,bs,1);
  blobShadow.material.opacity=clamp(0.42-above*0.1,0.14,0.42);
  playerGlow.position.x=G.x;
  playerGlow.position.y=G.y+2.2;
}

const camLook=new THREE.Vector3(0,1.3,-6);
function updateCamera(dt){
  let dx,dy,dzPos,lx,ly;
  if (G.mode==="menu"){
    dx=Math.sin(G.time*0.32)*3.1; dy=3.1+Math.sin(G.time*0.5)*0.35; dzPos=7.4;
    lx=0; ly=1.25;
  } else {
    dx=G.x*0.55; dy=5.0+G.y*0.3; dzPos=8.3; lx=G.x*0.72; ly=1.25+G.y*0.32;
  }
  const k=1-Math.exp(-dt*(G.mode==="menu"?2.4:6));
  camera.position.x=lerp(camera.position.x,dx,k);
  camera.position.y=lerp(camera.position.y,dy,k);
  camera.position.z=lerp(camera.position.z,dzPos,k);
  if (G.shake>0&&!reducedMotion){
    G.shake-=dt;
    camera.position.x+=rand(-1,1)*G.shake*0.22;
    camera.position.y+=rand(-1,1)*G.shake*0.18;
  }
  camLook.x=lerp(camLook.x,lx,k);
  camLook.y=lerp(camLook.y,ly,k);
  camLook.z=-9;
  camera.lookAt(camLook);
  const baseFov=camera.aspect<0.7?80:(camera.aspect<1.05?71:62);
  const targetFov=G.mode==="playing"
    ?clamp(baseFov+(effSpeed()-13)*0.4,baseFov,baseFov+12):baseFov-2;
  if (Math.abs(camera.fov-targetFov)>0.05){
    camera.fov=lerp(camera.fov,targetFov,1-Math.exp(-dt*3));
    camera.updateProjectionMatrix();
  }
}

function updateGame(dt){
  if (G.mode==="paused") return;
  G.time+=dt;
  let dz=0;
  if (G.mode==="playing"){
    const d=diff();
    G.speed=Math.min(d.max,G.speed+d.accel*dt);
    dz=updateWorld(dt);
    G.distance+=dz;
    G.score+=dz*d.mult*1.5;
    G.spawnCursor+=dz;
    while (G.spawnCursor>=SPAWN_Z){
      const b=spawnRow(G.spawnCursor)||0; G.spawnCursor-=nextGap()+b;
    }
    G.powerIn-=dz;
    if (G.powerIn<=0){
      const cycle=["magnet","sneakers","magnet","hoverboard","jetpack","key","shield"];
      const kind=cycle[G.powerIndex%cycle.length]; G.powerIndex++;
      const pz=SPAWN_Z-7;
      const freeLanes=[0,1,2].filter(lane=>!obstacles.some(o=>
        o.userData.lane===lane&&(o.userData.totalLen||0)>0&&
        pz<=o.position.z&&pz>=o.position.z-o.userData.totalLen));
      makePowerup(kind,freeLanes.length?pick(freeLanes):randi(0,2),pz);
      G.powerIn=rand(260,400);
    }
    if (G.distance>=G.nextMile){
      toast(G.nextMile+" m!");
      G.nextMile+=500;
      Sound.power();
    }
    if (G.comboT>0){ G.comboT-=dt; if (G.comboT<=0) G.combo=0; }
    G.stats.distance+=dz;
    if (G.jetpackT>0){
      G.jetCoinT-=dt;
      if (G.jetCoinT<=0){ G.jetCoinT=0.42; makeCoin(LANES[G.lane],3.6,-30); }
    }
    for (const key of ["invincibleT","shieldT","magnetT","hoverT","sneakersT","jetpackT","slowT"])
      if (G[key]>0) G[key]-=dt;
    updateEntities(dt,dz);
    updateHUD(false);
  } else if (G.mode==="dying"){
    G.speed=Math.max(0,G.speed-dt*26);
    dz=updateWorld(dt);
    updateEntities(dt,dz);
    G.dieT+=dt;
    if (G.dieT>0.9) showGameOver();
  } else {                                    /* menu / over: city drifts by */
    dz=updateWorld(dt);
    if (G.mode==="over") updateEntities(dt,dz);
  }
  updatePlayer(dt);
  updateParticles(dt);
  updateCamera(dt);
}

/* ---------- 6. Characters, wallet, missions, daily reward ---------- */
Object.assign(G,{
  keys:1, walletCoins:0, hoverT:0, sneakersT:0, jetpackT:0, jetCoinT:0, powerIndex:0,
  character:"nova", dailyClaimed:false, claimedMissions:{},
  stats:{runs:0,coins:0,distance:0,jumps:0,slides:0,powerups:0}
});

const CHARACTERS=[
  {id:"nova", name:"NOVA",  trait:"Speedster",
   skin:0xf2b98a,jacket:0x0ea5b7,pants:0x27306b,cap:0xe879f9,
   shoe:0xfb923c,pack:0xf59e0b,accent:0x22d3ee,board:0xe879f9},
  {id:"blaze",name:"BLAZE", trait:"Sprinter",
   skin:0xc68642,jacket:0xf97316,pants:0x7c2d12,cap:0xfbbf24,
   shoe:0xef4444,pack:0x991b1b,accent:0xfde68a,board:0xfb923c},
  {id:"volt", name:"VOLT",  trait:"Phantom",
   skin:0x8d5524,jacket:0x7c3aed,pants:0x1e1b4b,cap:0x22d3ee,
   shoe:0xe879f9,pack:0x312e81,accent:0xa5f3fc,board:0x818cf8},
  {id:"mint", name:"MINT",  trait:"Glider",
   skin:0xffdbac,jacket:0x10b981,pants:0x064e3b,cap:0xf8fafc,
   shoe:0x34d399,pack:0x065f46,accent:0x6ee7b7,board:0x34d399}
];
const hexCss=n=>"#"+n.toString(16).padStart(6,"0");
function applyCharacter(id){
  const c=CHARACTERS.find(ch=>ch.id===id)||CHARACTERS[0];
  G.character=c.id;
  const m=RUNNER_MATS;
  m.skin.color.setHex(c.skin);
  m.jacket.color.setHex(c.jacket);
  m.pants.color.setHex(c.pants);
  m.cap.color.setHex(c.cap);       m.cap.emissive.setHex(c.cap);
  m.shoe.color.setHex(c.shoe);     m.shoe.emissive.setHex(c.shoe);
  m.pack.color.setHex(c.pack);
  m.accent.color.setHex(c.accent); m.accent.emissive.setHex(c.accent);
  m.board.color.setHex(c.board);   m.board.emissive.setHex(c.board);
  playerGlow.color.setHex(c.accent);
  document.querySelectorAll(".char-card").forEach(card=>{
    const sel=card.dataset.char===c.id;
    card.classList.toggle("sel",sel);
    card.setAttribute("aria-pressed",sel?"true":"false");
  });
}
function buildCharacterGrid(){
  $("charGrid").innerHTML=CHARACTERS.map(c=>
    '<button type="button" class="char-card" data-char="'+c.id+'" aria-pressed="false" '+
      'aria-label="Play as '+c.name+'">'+
      '<span class="check">✓</span>'+
      '<span class="avatar" style="--skin:'+hexCss(c.skin)+';--jacket:'+hexCss(c.jacket)+
        ';--cap:'+hexCss(c.cap)+';--pants:'+hexCss(c.pants)+';--accent:'+hexCss(c.accent)+'">'+
        '<span class="a-legs"></span><span class="a-body"></span><span class="a-stripe"></span>'+
        '<span class="a-head"></span><span class="a-cap"></span><span class="a-visor"></span>'+
      '</span>'+
      '<span class="char-name">'+c.name+'</span>'+
      '<span class="char-trait">'+c.trait+'</span>'+
    '</button>').join("");
  document.querySelectorAll(".char-card").forEach(card=>{
    card.addEventListener("click",()=>{
      Sound.init(); Sound.click();
      applyCharacter(card.dataset.char);
      burst(G.x,1.4,0.6,0x67e8f9,16,2.6);
    });
  });
}

function updateWallet(){
  $("walletCoins").textContent=G.walletCoins.toLocaleString();
  $("walletKeys").textContent=G.keys;
}

const MISSIONS=[
  {id:"coins", name:"Coin Collector", desc:"Collect 50 coins",
   target:50, progress:()=>G.stats.coins, reward:{keys:1}, rewardText:"+1 KEY"},
  {id:"dist", name:"City Sprinter", desc:"Run 1,000 m in total",
   target:1000, progress:()=>Math.floor(G.stats.distance),
   reward:{coins:100}, rewardText:"+100 COINS"},
  {id:"jumps", name:"Frequent Flyer", desc:"Jump 15 times",
   target:15, progress:()=>G.stats.jumps, reward:{keys:1}, rewardText:"+1 KEY"},
  {id:"power", name:"Power Player", desc:"Grab 3 power-ups",
   target:3, progress:()=>G.stats.powerups, reward:{keys:2}, rewardText:"+2 KEYS"},
  {id:"score", name:"High Scorer", desc:"Score 5,000 in one run",
   target:5000, progress:()=>Math.max(G.best,Math.floor(G.score)),
   reward:{keys:3}, rewardText:"+3 KEYS"}
];
function renderMissions(){
  $("missionList").innerHTML=MISSIONS.map((m,i)=>{
    const prog=Math.min(m.progress(),m.target);
    const done=prog>=m.target, claimed=!!G.claimedMissions[m.id];
    return '<div class="mission"><div class="m-main">'+
      '<div class="m-name">'+m.name+'</div>'+
      '<div class="m-prog">'+m.desc+' · '+prog.toLocaleString()+' / '+m.target.toLocaleString()+'</div>'+
      '<div class="m-track"><div class="m-fill" style="width:'+(prog/m.target*100)+'%"></div></div>'+
      '<div class="m-reward">Reward: '+m.rewardText+'</div></div>'+
      '<button type="button" class="claim-btn" data-mission="'+i+'" '+
        (done&&!claimed?"":"disabled")+'>'+(claimed?"CLAIMED":done?"CLAIM":"LOCKED")+'</button></div>';
  }).join("");
  document.querySelectorAll("[data-mission]").forEach(btn=>{
    btn.addEventListener("click",()=>{
      const m=MISSIONS[Number(btn.dataset.mission)];
      if (!m||G.claimedMissions[m.id]||m.progress()<m.target) return;
      G.claimedMissions[m.id]=true;
      if (m.reward.coins) G.walletCoins+=m.reward.coins;
      if (m.reward.keys) G.keys+=m.reward.keys;
      Sound.init(); Sound.power(); updateWallet(); renderMissions();
    });
  });
}

const DAILY=[
  {label:"50 COINS",coins:50},{label:"1 KEY",keys:1},
  {label:"100 COINS",coins:100},{label:"2 KEYS",keys:2},
  {label:"150 COINS",coins:150},{label:"3 KEYS",keys:3},
  {label:"300 COINS",coins:300}
];
function renderDaily(){
  $("dailyGrid").innerHTML=DAILY.map((d,i)=>
    '<div class="day'+(i===0?(G.dailyClaimed?" claimed":" today"):"")+'">'+
      '<div class="d-label">DAY '+(i+1)+'</div>'+
      (d.keys
        ? '<svg viewBox="0 0 24 24"><path d="M14.5 3a6.5 6.5 0 0 0-6.36 7.72L3 15.9V21h5.1v-3h3v-3h3l1.42-1.42A6.5 6.5 0 1 0 14.5 3zm0 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>'
        : '<div class="coin-ico" style="margin:.25rem auto"></div>')+
      '<div class="d-reward">'+d.label+'</div></div>').join("");
  const btn=$("claimDaily");
  btn.disabled=G.dailyClaimed;
  btn.textContent=G.dailyClaimed?"CLAIMED — COME BACK TOMORROW":"CLAIM DAY 1 · 50 COINS";
  btn.style.opacity=G.dailyClaimed?"0.55":"1";
}

function revive(){
  if (G.mode!=="over"||G.keys<=0) return;
  G.keys--; updateWallet();
  for (let i=obstacles.length-1;i>=0;i--)
    if (obstacles[i].position.z>-24){ scene.remove(obstacles[i]); obstacles.splice(i,1); }
  resetPlayer();
  G.lives=2; G.invincibleT=3; G.speed=diff().start;
  G.shieldT=0; G.hoverT=0; G.jetpackT=0; G.slowT=0;
  G.mode="playing";
  updateHearts(); updateHUD(true);
  $("overMenu").classList.add("hidden");
  $("touch").classList.add("on");
  toast("REVIVED!");
  Sound.power();
  burst(G.x,1.3,0,0xfbbf24,26,3.6);
}

/* ---------- 7. HUD ---------- */
function buildHearts(){
  $("hearts").innerHTML=[0,1,2].map(()=>
    '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.9-10-9.3C.4 8.6 2.3 5 5.7 5c2 0 3.4 1.1 4.3 2.4h4C15 6.1 16.4 5 18.4 5c3.4 0 5.3 3.6 3.6 6.7C19.5 16.1 12 21 12 21z" transform="scale(0.92) translate(1,0)"/></svg>'
  ).join("");
}
function updateHearts(){
  const hearts=$("hearts").querySelectorAll("svg");
  hearts.forEach((h,i)=>h.classList.toggle("lost",i>=G.lives));
}
function scorePopup(text){
  const wrap=$("scorePops");
  while (wrap.children.length>=6) wrap.removeChild(wrap.firstChild);
  const el=document.createElement("span");
  el.className="score-pop"; el.textContent=text;
  el.style.marginLeft=Math.round(rand(-46,46))+"px";
  wrap.appendChild(el);
  setTimeout(()=>{ if (el.parentNode) el.parentNode.removeChild(el); },980);
}
function toast(text){
  const t=$("toast");
  t.textContent=text;
  t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
}
const hudCache={};
function setText(id,value){
  if (hudCache[id]!==value){ hudCache[id]=value; $(id).textContent=value; }
}
function updateHUD(force){
  if (force) for (const k in hudCache) delete hudCache[k];
  const score=Math.floor(G.score);
  setText("scoreVal",score.toLocaleString());
  setText("bestVal",Math.max(G.best,score).toLocaleString());
  setText("distVal",Math.floor(G.distance).toLocaleString());
  setText("coinVal",String(G.coins));
  $("speedFill").style.width=clamp(effSpeed()/42*100,4,100)+"%";
  const combo=$("combo");
  if (G.combo>=3){
    combo.textContent="COMBO ×"+G.combo;
    combo.classList.add("on");
  } else combo.classList.remove("on");
  const actives=[];
  if (G.jetpackT>0) actives.push(["JETPACK",G.jetpackT/6.5]);
  if (G.hoverT>0) actives.push(["HOVERBOARD",G.hoverT/14]);
  if (G.shieldT>0) actives.push(["SHIELD",G.shieldT/12]);
  if (G.sneakersT>0) actives.push(["SNEAKERS",G.sneakersT/11]);
  if (G.magnetT>0) actives.push(["MAGNET",G.magnetT/12]);
  const bar=$("powerBar");
  if (actives.length){
    bar.classList.add("on");
    setText("powerName",actives.map(a=>a[0]).join(" · "));
    $("powerFill").style.width=
      clamp(Math.max.apply(null,actives.map(a=>a[1]))*100,0,100)+"%";
  } else bar.classList.remove("on");
}
function soundIcon(){
  $("soundBtn").innerHTML=Sound.muted
    ? '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l6 5V4L8 9H4z"/><path d="m16.5 9.5 5 5m0-5-5 5" stroke="#f4f7ff" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l6 5V4L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" stroke="#f4f7ff" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>';
  $("soundBtn").setAttribute("aria-label",Sound.muted?"Unmute sound":"Mute sound");
}

/* ---------- 8. Input: keys, swipe, touch buttons, UI ---------- */
window.addEventListener("keydown",e=>{
  const k=e.key;
  if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(k)) e.preventDefault();
  if (e.repeat) return;
  Sound.init();
  if (G.mode==="menu"&&["1","2","3","4"].includes(k)){
    applyCharacter(CHARACTERS[Number(k)-1].id); Sound.click(); return;
  }
  if (k==="Enter"){
    if (G.mode==="menu"||G.mode==="over") startGame();
    else if (G.mode==="paused") resumeGame();
    return;
  }
  if (k==="p"||k==="P"||k==="Escape"){
    if (G.mode==="playing") pauseGame();
    else if (G.mode==="paused") resumeGame();
    return;
  }
  if (k==="ArrowLeft"||k==="a"||k==="A") move(-1);
  else if (k==="ArrowRight"||k==="d"||k==="D") move(1);
  else if (k==="ArrowUp"||k==="w"||k==="W"||k===" ") jump();
  else if (k==="ArrowDown"||k==="s"||k==="S") slide();
});

function bindAction(el,fn){
  let last=0;
  const fire=e=>{
    const now=performance.now();
    if (now-last<320) return;
    last=now; Sound.init(); fn();
    if (e) e.preventDefault();
  };
  el.addEventListener("pointerdown",e=>{
    el.classList.add("pressed"); fire(e);
  });
  el.addEventListener("click",fire);
  ["pointerup","pointerleave","pointercancel"].forEach(ev=>
    el.addEventListener(ev,()=>el.classList.remove("pressed")));
}
bindAction($("btnLeft"),()=>move(-1));
bindAction($("btnRight"),()=>move(1));
bindAction($("btnJump"),jump);
bindAction($("btnSlide"),slide);

let swipeStart=null;
$("game").addEventListener("pointerdown",e=>{
  Sound.init();
  swipeStart={x:e.clientX,y:e.clientY,t:performance.now()};
});
$("game").addEventListener("pointerup",e=>{
  if (!swipeStart||G.mode!=="playing"){ swipeStart=null; return; }
  const dx=e.clientX-swipeStart.x, dy=e.clientY-swipeStart.y;
  swipeStart=null;
  if (Math.max(Math.abs(dx),Math.abs(dy))<24) return;
  if (Math.abs(dx)>Math.abs(dy)) move(dx>0?1:-1);
  else if (dy<0) jump();
  else slide();
});
document.addEventListener("contextmenu",e=>e.preventDefault());
document.addEventListener("visibilitychange",()=>{
  if (document.hidden) pauseGame();
});
window.addEventListener("resize",()=>{
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
});

document.querySelectorAll(".diff button").forEach(btn=>{
  btn.addEventListener("click",()=>{
    Sound.init(); Sound.click();
    G.diff=btn.dataset.diff;
    document.querySelectorAll(".diff button").forEach(b=>
      b.classList.toggle("sel",b===btn));
  });
});
$("playBtn").addEventListener("click",startGame);
$("againBtn").addEventListener("click",startGame);
$("restartBtn").addEventListener("click",startGame);
$("reviveBtn").addEventListener("click",revive);
$("resumeBtn").addEventListener("click",()=>{ Sound.click(); resumeGame(); });
$("quitBtn").addEventListener("click",()=>{ Sound.click(); toMenu(); });
$("menuBtn").addEventListener("click",()=>{ Sound.click(); toMenu(); });
$("pauseBtn").addEventListener("click",()=>{ Sound.init(); Sound.click(); pauseGame(); });
$("soundBtn").addEventListener("click",()=>{
  Sound.init();
  Sound.muted=!Sound.muted;
  if (Sound.master) Sound.master.gain.value=Sound.muted?0:0.5;
  soundIcon();
  if (!Sound.muted) Sound.click();
});
$("missionsBtn").addEventListener("click",()=>{
  Sound.init(); Sound.click(); renderMissions();
  $("missionMenu").classList.remove("hidden");
});
$("closeMissions").addEventListener("click",()=>{
  Sound.click(); $("missionMenu").classList.add("hidden");
});
$("dailyBtn").addEventListener("click",()=>{
  Sound.init(); Sound.click(); renderDaily();
  $("dailyMenu").classList.remove("hidden");
});
$("closeDaily").addEventListener("click",()=>{
  Sound.click(); $("dailyMenu").classList.add("hidden");
});
$("claimDaily").addEventListener("click",()=>{
  if (G.dailyClaimed) return;
  G.dailyClaimed=true;
  G.walletCoins+=DAILY[0].coins;
  Sound.init(); Sound.power(); updateWallet(); renderDaily();
});

/* ---------- 9. Boot + main loop (fixed clamp, error-safe) ---------- */
buildHearts();
buildCharacterGrid();
applyCharacter("nova");
updateWallet();
renderMissions();
renderDaily();
soundIcon();
toMenu();

let lastFrameT=performance.now();
let loopErrorShown=false;
function animate(){
  try{
    const now=performance.now();
    const dt=Math.min((now-lastFrameT)/1000,0.05);
    lastFrameT=now;
    updateGame(dt);
    renderer.render(scene,camera);
  }catch(err){
    if (!loopErrorShown){
      loopErrorShown=true;
      const box=$("errBox");
      box.style.display="block";
      box.textContent="Game error: "+(err&&err.message?err.message:err);
    }
  }finally{
    requestAnimationFrame(animate);
  }
}
animate();
