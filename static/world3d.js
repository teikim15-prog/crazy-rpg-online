'use strict';
window.CrazyWorld3D = (() => {
  const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>mul(a,1/(Math.hypot(...a)||1));
  const collisionGrid=new Map();let collisionReady=false;
  if(typeof fetch==='function')fetch('/collision.json?v=033').then(r=>{if(!r.ok)throw Error('colliders');return r.json();}).then(boxes=>{
    for(const b of boxes)for(let x=Math.floor((b[0]-10)/100);x<=Math.floor((b[2]+10)/100);x++)for(let y=Math.floor((b[1]-10)/100);y<=Math.floor((b[3]+10)/100);y++){const k=x+':'+y;if(!collisionGrid.has(k))collisionGrid.set(k,[]);collisionGrid.get(k).push(b);}
    collisionReady=true;
  }).catch(()=>{});
  function blocked(x,y){return (collisionGrid.get(Math.floor(x/100)+':'+Math.floor(y/100))||[]).some(b=>x>b[0]-8&&x<b[2]+8&&y>b[1]-8&&y<b[3]+8);}
  function walkPosition(x,y,dx,dy,w=12800,h=8000){
    if(!collisionReady||blocked(x,y))return [x,y];
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/5));
    for(let i=0;i<steps;i++){const xx=clamp(x+dx/steps,25,w-25),yy=clamp(y+dy/steps,25,h-25);if(!blocked(xx,y))x=xx;if(!blocked(x,yy))y=yy;}return [x,y];
  }
  function nearbyColliders(x,y,w,h){const result=new Set();for(let a=Math.floor(x/100);a<=Math.floor((x+w)/100);a++)for(let b=Math.floor(y/100);b<=Math.floor((y+h)/100);b++)for(const r of collisionGrid.get(a+':'+b)||[])result.add(r);return result;}
  const WALK_FRAMES=12, WALK_MS=800;
  function gaitFrame(p,dist,dt){p.phase=((p.phase||0)+dist/8.4)%1;p.gait=Math.min(1,Math.max(0,(p.gait||0)+(dist>.008?dt*10:-dt*14)));return p.gait>.12?Math.floor(p.phase*WALK_FRAMES):0;}
  function matrixMult(a,b){const out=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];return out;}
  function perspective(aspect){let f=1/Math.tan(Math.PI/4.8),n=.1,z=180;return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0]);}
  function view(eye,center){let z=norm(sub(eye,center)),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
  function color(h){return [parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];}
  const C={grass:color('#476d39'),soil:color('#9b8664'),stone:color('#9a9e91'),wall:color('#b9b09a'),roof:color('#754738'),wood:color('#6d4b34'),leaf:color('#365f38'),leaf2:color('#507744'),metal:color('#9eacba'),gold:color('#c9a052'),dark:color('#313a40'),blue:color('#2a5f88'),red:color('#8b3635'),skin:color('#d5a481'),slime:color('#6cae4b'),monster:color('#ae824e'),chicken:color('#d4c7a1'),boss:color('#642b31')};
  const THEMES={
    1:{ground:color('#638b45'),road:color('#b6a281'),fog:color('#a7c7bb'),sky:color('#76afd3'),light:[-.46,.83,.37],accent:color('#e6c37b'),stone:color('#9a9e91'),tint:.10},
    2:{ground:color('#262746'),road:color('#504b70'),fog:color('#46416e'),sky:color('#302947'),light:[.5,.75,-.4],accent:color('#bf8dff'),stone:color('#3c3859'),tint:.53},
    3:{ground:color('#8bafb0'),road:color('#e5dcb7'),fog:color('#a4cbdc'),sky:color('#b6dce9'),light:[-.65,.9,.2],accent:color('#fff1ae'),stone:color('#e0e4dc'),tint:.47},
    4:{ground:color('#34434b'),road:color('#67777d'),fog:color('#586d77'),sky:color('#3b505a'),light:[.65,.8,-.25],accent:color('#f5a65a'),stone:color('#46545c'),tint:.48}
  };
  const theme=realm=>THEMES[realm]||THEMES[1],mix=(a,b,k)=>a.map((v,i)=>v*(1-k)+b[i]*k);
  // Independent visual identities for every named adventuring region.
  // Hex palettes are shared with the Canvas fallback. All terrain remains walkable.
  const BIOMES={
    astral:   {ground:'#143a40',light:'#39656b',accent:'#9cebe7',obj:'#325e69',sky:'#29475e',fog:'#345c72',form:'starwood'},
    ruin:     {ground:'#82705a',light:'#a79477',accent:'#e8d39b',obj:'#b7aa91',sky:'#c3ae91',fog:'#a6927a',form:'ruins'},
    beast:    {ground:'#657f33',light:'#9db64e',accent:'#f6e681',obj:'#48632d',sky:'#a0bd88',fog:'#829a66',form:'meadow'},
    knight:   {ground:'#333943',light:'#505763',accent:'#bc4c50',obj:'#292e38',sky:'#49505f',fog:'#555d6b',form:'fortress'},
    shadow:   {ground:'#282533',light:'#3f374b',accent:'#a68bcb',obj:'#50465e',sky:'#272338',fog:'#3e344f',form:'ravine'},
    titan:    {ground:'#c89b55',light:'#e9c780',accent:'#ffe1a3',obj:'#a9743f',sky:'#e5c599',fog:'#d4af79',form:'dunes'},
    frost:    {ground:'#a4d4e6',light:'#e5f6fd',accent:'#73c6f4',obj:'#d2e9fa',sky:'#bedff3',fog:'#c5e2f1',form:'ice'},
    inferno:  {ground:'#352626',light:'#60312d',accent:'#ff812f',obj:'#482d29',sky:'#6f3428',fog:'#7e4330',form:'lava'},
    wyrm:     {ground:'#72777b',light:'#9ca6a8',accent:'#dce3c3',obj:'#626c6d',sky:'#a4a8c2',fog:'#8d99b4',form:'dragon'},
    abyss:    {ground:'#311a36',light:'#59274d',accent:'#f070bd',obj:'#412044',sky:'#3c173d',fog:'#5b356a',form:'chaos'},
    nebula:   {ground:'#233064',light:'#4d548f',accent:'#e4baff',obj:'#4b69ac',sky:'#29346e',fog:'#665990',form:'nebula'},
    crystal:  {ground:'#735a9c',light:'#9880ba',accent:'#f4a9ff',obj:'#b4a4ed',sky:'#b1a1d8',fog:'#a68bc2',form:'geode'},
    storm:    {ground:'#405966',light:'#617f86',accent:'#9bf6ff',obj:'#45545e',sky:'#45677a',fog:'#57778d',form:'storm'},
    sanctum:  {ground:'#b39b6b',light:'#f0dfae',accent:'#ffe38b',obj:'#f4ead0',sky:'#e9dbb3',fog:'#d9c89a',form:'temple'},
    void:     {ground:'#171829',light:'#33304d',accent:'#b476ff',obj:'#2e294c',sky:'#211632',fog:'#3e2758',form:'void'},
    meteor:   {ground:'#725049',light:'#ae7762',accent:'#ffbc79',obj:'#6e4039',sky:'#bf806a',fog:'#a86d58',form:'meteor'},
    eternal:  {ground:'#527f85',light:'#8ebdbc',accent:'#f7da87',obj:'#d7ece3',sky:'#9dd2cf',fog:'#8cbab6',form:'clock'},
    eclipse:  {ground:'#24303a',light:'#423746',accent:'#ef545d',obj:'#33333f',sky:'#502f46',fog:'#673748',form:'eclipse'},
    celestial:{ground:'#8ea6bf',light:'#d0e5f1',accent:'#fff4b5',obj:'#e3e8eb',sky:'#c4e4fa',fog:'#ace0f0',form:'sky'},
    oblivion: {ground:'#1c1733',light:'#40345d',accent:'#b38bff',obj:'#383049',sky:'#281c42',fog:'#513d76',form:'oblivion'},
    rustwood:{ground:'#283e36',light:'#507461',accent:'#c3c76d',obj:'#6d5948',sky:'#455d53',fog:'#4a6558',form:'pipes'},
    foundry:{ground:'#492e29',light:'#a65e37',accent:'#ffb649',obj:'#59433a',sky:'#703c2c',fog:'#80523c',form:'lava'},
    archive:{ground:'#34384d',light:'#677697',accent:'#bdd8ff',obj:'#525d76',sky:'#474d6d',fog:'#5d6688',form:'archive'},
    rail:{ground:'#55473d',light:'#92765f',accent:'#e9bd77',obj:'#4e5154',sky:'#776458',fog:'#86705d',form:'rail'},
    reactor:{ground:'#163d46',light:'#387d82',accent:'#54faff',obj:'#3c5965',sky:'#315d69',fog:'#36747d',form:'reactor'},
    glass:{ground:'#9a886c',light:'#c7b49b',accent:'#fff0c0',obj:'#adbbac',sky:'#c1b19e',fog:'#b8aa94',form:'geode'},
    frozenlab:{ground:'#7997a5',light:'#b4d6dd',accent:'#b5f9ff',obj:'#6d8996',sky:'#a2bfce',fog:'#9cb8c7',form:'archive'},
    signal:{ground:'#3d344d',light:'#71617f',accent:'#e4b7ff',obj:'#4e4b61',sky:'#554962',fog:'#665a7a',form:'signal'},
    airship:{ground:'#525e65',light:'#82939f',accent:'#f3bc77',obj:'#606e78',sky:'#879ba5',fog:'#758d9b',form:'rail'},
    engine:{ground:'#382b2c',light:'#895241',accent:'#ff914c',obj:'#534346',sky:'#57352f',fog:'#704943',form:'reactor'}
  };
  const biomeAt=(regions,x,z)=>regions.find(r=>x>=r.bounds[0]&&x<=r.bounds[1]&&z>=r.bounds[2]&&z<=r.bounds[3]);
  function biomeDecor(m,x,z,b,i,h){
    const c=color(b.obj),a=color(b.accent),g=color(b.ground),l=color(b.light),r=.8+h*.14;
    const rock=(xx,zz,rx,ry,rz,co=c)=>m.ell(xx,ry*.35,zz,rx,ry,rz,co,6,3);
    const pillar=(xx,zz,hh,co=c)=>{m.box(xx,0,zz,1.5,.25,1.5,mul(co,.83));m.cyl(xx,.25,zz,.55,.46,hh,co,6);m.box(xx,hh+.25,zz,1.32,.24,1.32,co);};
    const rune=(xx,zz,rr)=>m.ring(xx,.09,zz,rr,.12,a,18);
    switch(b.form){
      case 'pipes': m.cyl(x,0,z,.45,.45,h*.7,c,8);m.cyl(x,h*.7,z,.74,.74,.22,a,8);m.box(x+.9,h*.7,z,1.9,.35,.45,c);m.cyl(x+1.7,h*.23,z,.3,.3,h*.47,c,7);break;
      case 'archive': m.box(x,0,z,2.1,h*.78,1.2,c);for(let k=0;k<3;k++){m.box(x,.45+k*h*.24,z+.62,1.65,.13,.06,a);m.box(x-.63,.62+k*h*.24,z+.64,.15,.15,.07,l);}break;
      case 'rail': m.box(x-1,.05,z,.15,.1,4.7,c);m.box(x+1,.05,z,.15,.1,4.7,c);for(let k=0;k<5;k++)m.box(x,.02,z-2+k,2.6,.08,.23,l);if(i%2===0)m.box(x,0,z,1.6,h*.65,2.3,c,.25);break;
      case 'reactor': m.cyl(x,0,z,1.25,1.25,.45,c,10);m.cyl(x,.45,z,.78,.78,h*.6,l,10);for(let k=0;k<3;k++)m.ring(x,.7+k*h*.2,z,1.05,.13,a,20);m.cyl(x,.45+h*.6,z,1.1,.65,.5,c,10);break;
      case 'signal': m.cyl(x,0,z,.35,.25,h,c,7);for(let k=0;k<3;k++){m.ring(x,h*.55+k*.5,z,1.25-k*.2,.09,a,16);}m.ell(x,h,z,.34,.34,.34,a,6,3);break;
      case 'starwood': m.cyl(x,0,z,.36,.17,h*.8,c,7);m.ell(x,h*.8,z,1.65,h*.44,1.5,l,7,4);for(let k=0;k<3;k++)m.ell(x+Math.cos(k*2.1)*1.25,h*.8+k*.3,z+Math.sin(k*2.1)*1.25,.21,.21,.21,a,5,3);break;
      case 'ruins': if(i%2){pillar(x,z,h*.65);m.box(x+1.2,0,z+1,1.4,.5,2.2,c,.6);}else{m.box(x,0,z,3.5,1.5,1.0,c,.2);m.box(x-1.15,1.5,z,1.1,1.1,1,c,.2);m.box(x+1.15,1.5,z,1.1,.6,1,c,.2);}break;
      case 'meadow': for(let k=0;k<6;k++){let dx=Math.cos(k*1.7)*1.2,dz=Math.sin(k*1.7)*1.2;m.cyl(x+dx,0,z+dz,.11,0,.7+h*.13,k%3?a:c,4);}if(i%4===0)rock(x,z,1.55,.45,1.4,l);break;
      case 'fortress': m.box(x,0,z,2.5,h*.75,2.5,c);for(let dx of [-.9,.9])for(let dz of [-.9,.9])m.box(x+dx,h*.75,z+dz,.55,.75,.55,l);m.box(x,.8,z+1.27,.6,1.8,.07,a);break;
      case 'ravine': rock(x,z,r*1.45,h*.7,r*.65,c);rock(x+.8,z+.4,r*.6,h*.43,r*.8,mul(c,.75));break;
      case 'dunes': rock(x,z,r*2.45,.65+h*.16,r*1.65,l);if(i%3===0){m.cyl(x,0,z,1.55,0,h+1,c,4);m.cyl(x,h+.7,z,.24,0,.35,a,4);}break;
      case 'ice': m.disc(x,.04,z,2.4,1.9,a,10);crystal(m,x,0,z,1.2,h+1,c);crystal(m,x+1.3,0,z-.4,.65,h*.68,a);break;
      case 'lava': m.disc(x,.04,z,2.7,1.9,a,10);m.disc(x,.052,z,1.6,1.2,color('#ffd15f'),9);m.cyl(x,0,z,1.6,.73,h*.8,c,7);m.cyl(x,h*.8,z,.73,.46,.12,a,7);break;
      case 'dragon': rock(x,z,r*1.6,h*.42,r*1.1,c);for(let k=0;k<3;k++)m.cyl(x+(k-1)*1.1,.6,z+.15,.38,0,h*(.55+.10*k),a,5);break;
      case 'chaos': rune(x,z,2.25);m.cyl(x,0,z,1.15,.48,h*.8,c,6);crystal(m,x,h*.8,z,.65,h*.5,a);break;
      case 'nebula': m.cyl(x,0,z,.25,.16,h*.48,c,6);m.ell(x,h*.52,z,1.75,.62,1.75,l,9,4);m.ell(x,h*.68,z,1.25,.6,1.25,a,8,4);for(let k=0;k<3;k++)m.ell(x+Math.cos(k*2.1)*1.5,h*.9,z+Math.sin(k*2.1)*1.5,.16,.16,.16,a,5,3);break;
      case 'geode': m.disc(x,.05,z,2.3,2.2,l,10);for(let k=0;k<4;k++){let ang=k*1.57;crystal(m,x+Math.cos(ang)*1.05,0,z+Math.sin(ang)*1.05,.62,h*(.65+k*.16),k%2?a:c);}break;
      case 'storm': m.cyl(x,0,z,1.05,.44,h*.78,c,5);m.ell(x,h*.8,z,.47,.47,.47,a,7,4);rune(x,z,1.9);m.box(x+1.3,.06,z,2.25,.04,.15,a,.4);break;
      case 'temple': pillar(x,z,h*.8);if(i%2===0){pillar(x+2.4,z,h*.8);m.box(x+1.2,h*.8+.5,z,3.9,.45,1.3,a);}break;
      case 'void': rune(x,z,2.35);m.disc(x,.055,z,1.95,1.6,mul(g,.5),12);m.box(x,h*.35,z,1.55,1.55,1.55,c,.78);m.box(x,h*.35+.55,z,1.62,.10,1.62,a,.78);break;
      case 'meteor': m.disc(x,.045,z,2.75,2.1,mul(g,.6),12);m.ring(x,.055,z,2.6,.25,l,18);rock(x,z,1.2,h*.48,1.1,c);m.box(x,h*.37,z+.8,.75,.13,.12,a,.3);break;
      case 'clock': m.disc(x,.05,z,2.35,2.35,l,16);rune(x,z,2.2);for(let k=0;k<8;k++){let ang=k*TAU/8;m.box(x+Math.cos(ang)*1.75,.07,z+Math.sin(ang)*1.75,.30,.04,.11,a,-ang);}m.cyl(x,0,z,.6,.48,h*.65,c,8);m.ring(x,h*.65+.3,z,1.45,.15,a,20);break;
      case 'eclipse': m.cyl(x,0,z,1.4,.67,h*.7,c,6);m.ell(x,h*.9,z,.91,.91,.91,color('#161723'),9,5);m.ring(x,h*.9,z,1.27,.19,a,24);rune(x,z,1.8);break;
      case 'sky': m.ell(x,.9,z,1.85,.8,1.3,c,8,4);m.ell(x+1.2,.8,z+.3,.8,.58,.8,c,6,4);crystal(m,x,2.0,z,.69,h*.68,a);break;
      case 'oblivion': for(let k=0;k<3;k++){const ang=k*TAU/3;m.box(x+Math.cos(ang)*1.1,.35+k*.5,z+Math.sin(ang)*1.1,.7,h*.65,.7,c,ang);m.box(x+Math.cos(ang)*1.1,.35+k*.5+h*.65,z+Math.sin(ang)*1.1,.75,.13,.75,a,ang);}rune(x,z,2.2);break;
    }
  }
  function crystal(m,x,y,z,r,h,co){m.cyl(x,y,z,r*.55,r,h*.24,mul(co,.72),5);m.cyl(x,y+h*.24,z,r,.83*r,h*.46,co,5);m.cyl(x,y+h*.7,z,.83*r,0,h*.30,mix(co,[1,1,1],.34),5);}
  let seed=174;const rng=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  class Mesh {
    constructor(){this.a=[];}
    tri(a,b,c,col,n){n=n||norm(cross(sub(b,a),sub(c,a)));for(let v of [a,b,c])this.a.push(...v,...n,...col);}
    quad(a,b,c,d,col,n){this.tri(a,b,c,col,n);this.tri(a,c,d,col,n);}
    box(x,y,z,w,h,d,col,angle=0){const t=(a,b,c)=>[x+a*Math.cos(angle)+c*Math.sin(angle),y+b,z-a*Math.sin(angle)+c*Math.cos(angle)];const p=[t(-w/2,0,-d/2),t(w/2,0,-d/2),t(w/2,0,d/2),t(-w/2,0,d/2),t(-w/2,h,-d/2),t(w/2,h,-d/2),t(w/2,h,d/2),t(-w/2,h,d/2)];for(const [a,b,c,d] of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])this.quad(p[d],p[c],p[b],p[a],col);}
    smoothTri(a,b,c,col,na,nb,nc){for(const [v,n] of [[a,na],[b,nb],[c,nc]])this.a.push(...v,...n,...col);}
    ell(x,y,z,rx,ry,rz,col,segments=8,rings=5){
      if(this.low){segments=Math.max(5,Math.ceil(segments*.60));rings=Math.max(3,Math.ceil(rings*.60));}
      const rows=[];for(let k=0;k<=rings;k++){const b=k*Math.PI/rings,row=[];for(let j=0;j<segments;j++){const a=j*TAU/segments,ux=Math.sin(b)*Math.cos(a),uy=Math.cos(b),uz=Math.sin(b)*Math.sin(a);row.push([[x+rx*ux,y+ry*uy,z+rz*uz],norm([ux/rx,uy/ry,uz/rz])]);}rows.push(row);}
      for(let k=0;k<rings;k++)for(let j=0;j<segments;j++){const a=rows[k][j],b=rows[k][(j+1)%segments],c=rows[k+1][(j+1)%segments],d=rows[k+1][j];if(k>0)this.smoothTri(a[0],b[0],c[0],col,a[1],b[1],c[1]);if(k<rings-1)this.smoothTri(a[0],c[0],d[0],col,a[1],c[1],d[1]);}
    }
    cyl(x,y,z,r1,r2,h,col,n=9){if(this.low)n=Math.max(5,Math.ceil(n*.68));const p=(a,r,dy)=>[x+Math.cos(a)*r,y+dy,z+Math.sin(a)*r],normal=a=>norm([Math.cos(a),(r1-r2)/Math.max(.001,h),Math.sin(a)]);for(let j=0;j<n;j++){const a=j*TAU/n,b=(j+1)*TAU/n,A=p(a,r1,0),B=p(b,r1,0),C=p(b,r2,h),D=p(a,r2,h),na=normal(a),nb=normal(b);this.smoothTri(A,D,C,col,na,na,nb);if(r1>0)this.smoothTri(A,C,B,col,na,nb,nb);if(r2>0)this.tri([x,y+h,z],C,D,col,[0,1,0]);}}
    roof(x,y,z,w,d,h,col){let a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2],f=[x,y+h,z-d/2],g=[x,y+h,z+d/2];this.quad(a,f,g,e,col);this.quad(f,b,c,g,col);this.tri(a,b,f,C.wall);this.tri(e,g,c,C.wall);}
    disc(x,y,z,rx,rz,col,segments=18){for(let j=0;j<segments;j++){let a=j*TAU/segments,b=(j+1)*TAU/segments;this.tri([x,y,z],[x+Math.cos(b)*rx,y,z+Math.sin(b)*rz],[x+Math.cos(a)*rx,y,z+Math.sin(a)*rz],col,[0,1,0]);}}
    ring(x,y,z,r,w,col,n=36){for(let i=0;i<n;i++){let a=i*TAU/n,b=(i+1)*TAU/n;let p=(a,r)=>[x+Math.cos(a)*r,y,z+Math.sin(a)*r];this.quad(p(a,r),p(b,r),p(b,r-w),p(a,r-w),col,[0,1,0]);}}
  }
  function terrainChunk(cx,cz,regions,realm=1){const th=theme(realm),m=new Mesh(),x0=cx*20,z0=cz*20;seed=((cx+1)*73856093^(cz+1)*19349663)>>>0;
    const region=(x,z)=>biomeAt(regions,x*20,z*20);
    const flat=(x,z,w,d,co,y=.015)=>m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],co,[0,1,0]);
    for(let z=z0;z<Math.min(z0+20,200);z+=4)for(let x=x0;x<Math.min(x0+20,320);x+=4){
      const r=region(x+2,z+2),b=realm!==1&&BIOMES[r?.id],noise=rng();
      const co=b?mix(color(b.ground),color(b.light),.12+noise*.42):mul(r?mix(color(r.color),th.ground,th.tint):th.ground,.91+noise*.16);
      flat(x+2,z+2,4,4,co,0);
      // Small visual-only meadow blades and wildflowers, no physical obstacles.
      if(realm===1&&noise>.48&&Math.abs(x+2-160)>3&&Math.abs(z+2-100)>3&&!(Math.abs(x+2-160)<17&&Math.abs(z+2-100)<17)){
        for(let i=0;i<4;i++){const xx=x+.38+((noise*17+i*.618)%1)*3.24,zz=z+.38+((noise*31+i*.414)%1)*3.24,h=.16+((noise*7+i*.31)%1)*.24;const co2=mix(co,color('#95b85a'),.42);
          m.tri([xx-.09,.01,zz],[xx+.07,.01,zz],[xx+.06,h,zz+.04],co2,[0,.65,.75]);m.tri([xx,.01,zz-.08],[xx,.01,zz+.08],[xx+.04,h,zz+.04],mul(co2,.85),[.75,.65,0]);
          if(noise>.85&&i===1)m.tri([xx-.085,h-.03,zz],[xx+.085,h-.03,zz],[xx,h+.06,zz],color('#f5d18b'),[0,.65,.75]);
        }
      }
      if(noise>.79&&Math.abs(x+2-160)>18&&Math.abs(z+2-100)>18){const rim=mul(co,.67);m.disc(x+1.5,.017,z+1.5,.83,.57,rim,7);for(let i=0;i<3;i++){const xx=x+1.1+i*.52,zz=z+1.3+(i%2)*.46;if(realm===1)m.cyl(xx,.02,zz,.08,.015,.32+i*.12,mix(co,C.leaf2,.5),4);else m.cyl(xx,.02,zz,.13,.025,.25+i*.13,th.accent,4);}}
      if(b){
        const a=color(b.accent),f=b.form;
        if(['lava','eclipse','ice','void','chaos','storm'].includes(f)&&noise>.56){
          const q=.2+noise*.48, y=.018, z1=z+noise*2,z2=z+4-noise*1.2;
          m.quad([x,y,z1],[x+4,y,z2],[x+4,y,z2+q],[x,y,z1+q],mix(co,a,f==='lava'||f==='eclipse'?.87:.56),[0,1,0]);
        }else if(['dunes','meadow','ruins','fortress','temple','clock','meteor'].includes(f)&&noise>.46){
          flat(x+2,z+1.2,3.6,f==='dunes'?1.0:.18,mix(co,color(b.light),.65),.012);
        }else if(['starwood','nebula','geode','dragon','sky','oblivion','ravine'].includes(f)&&noise>.52){
          m.disc(x+noise*3,.015,z+2,.32+noise*.5,.23+noise*.38,mix(co,a,.48),6);
        }
      }
    }
    if(x0<=160&&x0+20>=160)flat(160,z0+10,2,20,realm!==1&&BIOMES[region(160,z0+10)?.id]?color(BIOMES[region(160,z0+10).id].light):th.road,.025);
    if(z0<=100&&z0+20>=100)flat(x0+10,100,20,2,realm!==1&&BIOMES[region(x0+10,100)?.id]?color(BIOMES[region(x0+10,100).id].light):th.road,.026);
    const tree=(x,z,h,co)=>{m.cyl(x,0,z,.27,.13,h*.65,C.wood,6);for(let k=0;k<3;k++)m.cyl(x,h*(.27+k*.19),z,1.3-k*.24,.06,h*.44,k%2?co:mul(co,.77),7);};
    for(let i=0;i<10;i++){let x=x0+1+rng()*18,z=z0+1+rng()*18,r=region(x,z),kind=r?.id||'wild';kind=({astral:'slime',ruin:'guardian',beast:'wolf',knight:'guardian',shadow:'wolf',titan:'golem',frost:'ice',inferno:'fire',wyrm:'dragon',abyss:'boss',nebula:'slime',crystal:'guardian',storm:'wolf',sanctum:'guardian',void:'wolf',meteor:'golem',eternal:'ice',eclipse:'fire',celestial:'dragon',oblivion:'boss',rustwood:'wolf',foundry:'fire',archive:'guardian',rail:'wolf',reactor:'golem',glass:'golem',frozenlab:'ice',signal:'guardian',airship:'dragon',engine:'boss'})[kind]||kind;if(Math.abs(x-160)<16&&Math.abs(z-100)<16||Math.abs(x-160)<2||Math.abs(z-100)<2||Math.hypot(x-295,z-32.5)<13||r&&Math.hypot(x-r.x/20,z-r.y/20)<4)continue;
      const b=realm!==1&&BIOMES[r?.id];if(b){biomeDecor(m,x,z,b,i,2.5+rng()*3.5);}
      else if(realm===2){const base=r?mix(color(r.color),th.accent,.65):th.accent, h=2.5+rng()*3.8;
        if(i%3===0){m.cyl(x,0,z,1.2,.92,.45,th.stone,6);m.cyl(x,.45,z,.8,.45,h*.63,th.stone,6);crystal(m,x,.45+h*.63,z,.5,h*.5,base);}
        else{m.disc(x,.035,z,1.7,1.5,mul(th.ground,.72),12);crystal(m,x,0,z,.65+rng()*.6,h,base);crystal(m,x+1.05,0,z-.5,.45,h*.49,mix(base,th.accent,.4));}
      }else if(realm===4){biomeDecor(m,x,z,{...BIOMES.rustwood,form:i%3===0?'signal':'pipes'},i,2+rng()*4);
      }else if(realm===3){const base=r?mix(color(r.color),color('#d3f5f0'),.68):color('#d3f5f0'),h=2.7+rng()*3.5;
        if(i%3===0){m.box(x,0,z,1.7,.25,1.7,th.stone);m.cyl(x,.25,z,.58,.48,h*.73,th.stone,8);m.cyl(x,.25+h*.73,z,.72,.72,.22,C.gold,8);crystal(m,x,.65+h*.73,z,.58,h*.36,th.accent);}
        else{m.disc(x,.04,z,1.6,1.6,mul(th.ground,.83),12);m.ring(x,.05,z,1.5,.13,th.accent,18);crystal(m,x,.65,z,.64+rng()*.4,h,base);}
      }else if(['golem','fire','boss','guardian','dragon','wolf'].includes(kind)){let size=.4+rng()*1.6;m.ell(x,size*.25,z,size,size*.9,size*.8,mul(r?color(r.color):C.stone,.65),6,4);if(kind==='fire')m.cyl(x,0,z,.5,.08,2+rng()*2,color('#d97949'),5);}
      else if(kind==='potato'){m.ell(x,.3,z,.48,.36,.45,color('#b99d64'),7,4);m.cyl(x,.5,z,.2,.05,.55,C.leaf,5);}
      else tree(x,z,2.3+rng()*3.0,kind==='ice'?color('#bfdae3'):C.leaf2);
    }
    if(realm!==1)for(const r of regions){const b=BIOMES[r.id];if(!b||['abyss','oblivion','engine'].includes(r.id))continue;const x=r.x/20+7,z=r.y/20-5;
      if(x>=x0&&x<x0+20&&z>=z0&&z<z0+20){
        m.disc(x,.04,z,3.1,2.9,color(b.light),16);
        biomeDecor(m,x,z,b,0,6.5);
      }
    }
    return m;
  }
  function scenic(m,realm,th){
    const royal=realm===3,arcane=realm===2,stone=realm===4?th.stone:royal?color('#d2cbb6'):arcane?color('#4b456a'):color('#8d9086'),trim=th.accent;
    // Grand ceremonial entrance at the edge of the capital, beyond the shop and portal.
    for(const side of [-1,1]){let x=160+side*6.8,z=86.2;
      m.box(x,0,z,3.5,.55,3.5,mul(stone,.72));m.cyl(x,.55,z,1.09,.78,6.1,stone,10);m.cyl(x,6.65,z,1.25,1.25,.4,trim,10);m.cyl(x,7.05,z,1.1,0,2.1,arcane?color('#a484db'):royal?color('#c7ab69'):color('#8b5653'),9);
      m.box(x,2.5,z+1.02,.8,2.4,.07,royal?color('#648aa2'):arcane?color('#7751a7'):color('#7e303d'));m.box(x,2.5,z+1.10,.84,.075,.10,trim);
    }
    m.box(160,6.0,86.2,13.8,.25,1.6,stone);m.box(160,6.25,86.2,13.8,.12,1.75,trim);
    // Distant temple and fortress towers; all geometry stays in the static buffer.
    for(const [x,z] of [[143,84],[177,84],[143,116],[177,116]]){
      m.box(x,0,z,4.0,.5,4,mul(stone,.70));m.box(x,.5,z,3.1,6.0,3.1,stone);
      for(let i=0;i<2;i++)m.box(x,2.1+i*2,z+1.56,.5,1.3,.10,mul(stone,.43));
      m.box(x,6.4,z,3.5,.4,3.5,trim);
      if(realm===4){m.cyl(x,6.8,z,1.5,1.5,1.5,th.stone,8);m.ring(x,8.4,z,1.1,.18,trim,20);m.cyl(x,8.4,z,.35,.35,2.1,trim,8);}else if(royal||arcane){m.cyl(x,6.8,z,1.8,.3,2.3,royal?color('#86b8c5'):color('#785eab'),10);crystal(m,x,9.1,z,.39,1.4,trim);}
      else{for(const dx of [-1.24,1.24])for(const dz of [-1.24,1.24])m.box(x+dx,6.8,z+dz,.72,.9,.72,stone);m.roof(x,6.8,z,2.6,2.6,1.65,C.roof);}
    }
  }
  function landmarks(realm=1){const th=theme(realm),m=new Mesh(),flat=(x,z,w,d,co,y=.03)=>m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],co,[0,1,0]);
    seed=174+realm;scenic(m,realm,th);
    if(realm!==1){
      const royal=realm===3,stone=th.stone,accent=th.accent;
      flat(160,100,30,30,mul(stone,.78));
      for(let z=85.5;z<115;z+=2.5)for(let x=145.5;x<175;x+=2.5)flat(x,z,2.3,2.3,mul(stone,.86+rng()*.25),.04);
      for(const r of [4,7,13.5])m.ring(160,.056,100,r,.16,accent,48);
      for(let i=0;i<8;i++){let a=i*TAU/8; m.box(160+11*Math.cos(a),.06,100+11*Math.sin(a),2.7,.035,.45,accent,-a);}
      const tower=(x,z)=>{
        m.box(x,0,z,5.1,.35,4.8,mul(stone,.73));m.box(x,.35,z,4,2.7,4,stone);m.box(x,.35,z+2.02,1.05,1.8,.12,mul(th.ground,.54));
        if(realm===4){m.box(x,3.05,z,3.8,2.3,3.8,stone);for(let k=0;k<3;k++)m.box(x,3.3+k*.65,z+1.93,2.8,.15,.09,accent);m.cyl(x,5.4,z,1.1,.8,1.8,stone,8);m.ring(x,7.3,z,1.15,.2,accent,20);}else if(royal){for(const dx of [-1.65,1.65])for(const dz of [-1.65,1.65]){m.cyl(x+dx,.35,z+dz,.29,.26,3.25,color('#f8eedc'),8);m.cyl(x+dx,3.6,z+dz,.45,.45,.23,C.gold,8);}m.box(x,3.05,z,4.6,.38,4.6,C.gold);m.cyl(x,3.43,z,2.25,.4,1.15,color('#8fcad1'),12);crystal(m,x,4.7,z,.55,1.55,accent);}
        else{m.cyl(x,3.05,z,2.25,1.35,.9,mul(stone,.82),8);m.cyl(x,3.95,z,1.36,.15,2.5,mul(stone,.63),8);crystal(m,x,6.45,z,.39,1.15,accent);for(const dx of [-1.3,1.3])m.box(x+dx,1.2,z+2.05,.38,1.15,.10,accent);}
      };
      for(const [x,z] of [[155,95],[165.5,95],[150,108],[170,108]])tower(x,z);
      m.cyl(160,.055,100,2.5,2.5,.48,mul(stone,.78),16);m.cyl(160,.535,100,2.1,2.1,.22,accent,16);crystal(m,160,.76,100,1.1,royal?4.8:4.1,royal?color('#b8f4fb'):accent);m.ring(160,2.8,100,2.1,.15,accent,24);
      const bossBiome=BIOMES[realm===4?'engine':royal?'oblivion':'abyss'],bossAccent=color(bossBiome.accent),bossStone=color(bossBiome.obj);
      flat(295,32.5,19,16,color(bossBiome.ground));
      if(realm===4){for(const r of [3,5,8])m.ring(295,.07,32.5,r,.25,bossAccent,32);for(let i=0;i<8;i++){const a=i*TAU/8,x=295+Math.cos(a)*8.5,z=32.5+Math.sin(a)*7;biomeDecor(m,x,z,bossBiome,i,5.5);}}else if(royal){
        for(const r of [3,6,8.7])for(let k=0;k<12;k++){const a=k*TAU/12,b=a+TAU/18;const pt=(ang,rad)=>[295+Math.cos(ang)*rad,.063,32.5+Math.sin(ang)*rad];m.quad(pt(a,r),pt(b,r),pt(b,r-.28),pt(a,r-.28),bossAccent,[0,1,0]);}
        for(let i=0;i<6;i++){const a=i*TAU/6,x=295+Math.cos(a)*9,z=32.5+Math.sin(a)*7;for(let k=0;k<3;k++){m.box(x,.35+k*2.2,z,1.55-k*.27,1.65,1.55-k*.27,bossStone,a+k*.22);m.box(x,.35+k*2.2+1.7,z,1.45-k*.27,.15,1.45-k*.27,bossAccent,a+k*.22);}}
      }else{
        for(const r of [3,5,7.9])m.ring(295,.061,32.5,r,.24,bossAccent,40);
        for(let i=0;i<8;i++){const a=i*TAU/8,x=295+Math.cos(a)*9,z=32.5+Math.sin(a)*7;m.cyl(x,0,z,.95,.81,.4,bossStone,8);m.cyl(x,.4,z,.58,.45,3.7,bossStone,8);crystal(m,x,4.1,z,.72,3.6,bossAccent);}
      }
      return m;
    }
    flat(160,100,30,30,mul(C.stone,.8));for(let z=85;z<115;z+=1.6)for(let x=145;x<175;x+=2){flat(x,z,1.8,1.45,mul(C.stone,.8+rng()*.3),.04);}
    const house=(x,z,w,d,h)=>{m.box(x,0,z,w,h,d,C.wall);m.roof(x,h,z,w+.5,d+.6,1.8,C.roof);m.box(x,0,z+d/2+.03,.95,1.8,.12,C.wood);for(const side of [-1,1])m.box(x+side*w*.28,h*.42,z+d/2+.05,.65,.8,.1,C.gold);};
    house(155,95,4,4,3);house(165.5,95,4,4,3.2);house(150,108,4,4,3);house(170,108,4,4,3);m.cyl(160,.03,100,1.8,1.8,.3,C.stone,16);m.cyl(160,.33,100,1.63,1.55,.12,color('#367e91'),20);m.cyl(160,.45,100,.3,.25,1.1,C.stone);m.ell(160,1.6,100,.5,.2,.5,color('#72b5c1'),10,4);
    flat(295,32.5,19,16,color('#493744'));m.ring(295,.06,32.5,7,.4,color('#dc845e'));for(let a=0;a<TAU;a+=TAU/8){let x=295+Math.cos(a)*9,z=32.5+Math.sin(a)*7;m.box(x,0,z,1.3,4.5,1.3,C.dark);m.cyl(x,4.5,z,.85,.04,2,color('#8d4758'),7);}
    return m;
  }
  const advanced={berserker:'warrior',swordmaster:'swordsman',archmage:'mage',windranger:'archer',nightblade:'assassin',highpriest:'priest',dragonemperor:'dragonknight',abyssmonarch:'shadowlord',timeoverlord:'chronomancer',celestialguard:'paladin',chaossovereign:'chaos',fatebreaker:'chaos',concept:'chaos'};
  const AVATAR_DEFAULT={body:'balanced',skin:'warm',hair:'short',hair_color:'brown',eyes:'brown',cloak:'navy',face:'classic',outfit:'armored',accent:'gold',accessory:'none',style:'sharp'};
  const AVATAR_COLORS={skin:{fair:'#ebc5ad',warm:'#c99673',tan:'#a97551',deep:'#704633',porcelain:'#f2d9c5',olive:'#bd9874'},hair_color:{black:'#24202a',brown:'#51372d',blond:'#c5a15f',silver:'#c6cbd4',auburn:'#8a422d',rose:'#b5788c',midnight:'#263954',white:'#e3dfd3'},eyes:{brown:'#77482d',blue:'#4389bd',green:'#5b9a70',gray:'#7e8c9c',violet:'#9770bd',amber:'#d99a43',ice:'#83c8d5'},cloak:{navy:'#263957',crimson:'#752e43',forest:'#294d42',ivory:'#c6b89e',obsidian:'#26232f',azure:'#315e8a',plum:'#69436d'},accent:{gold:'#d8b36a',silver:'#c8d4e1',jade:'#71c5af',ruby:'#be5865',azure:'#669fd9'}};
  function avatar(e){return {...AVATAR_DEFAULT,...e.appearance};}
  function avatarKey(e){const a=avatar(e);return Object.keys(AVATAR_DEFAULT).map(k=>a[k]).join(':');}
  function avatarColor(k,v){return color(AVATAR_COLORS[k][v]||AVATAR_COLORS[k][AVATAR_DEFAULT[k]]);}
  // Weapon rig: articulated shoulder, elbow, hand and blade, not a ground attack marker.
  const animeSharp=a=>a.style==='soft'?.60:a.style==='razor'?1.65:1.05;
  const attackU=p=>[0,0,.095,.22,.58,.76,.90,1][p]||0;
  const weaponKind=e=>{const family=advanced[e.gear_family]||e.gear_family||advanced[e.job]||e.job||'common';return ['mage','priest','chronomancer'].includes(family)?'staff':family==='archer'?'bow':family==='assassin'?'dagger':family==='dragonknight'?'spear':['warrior','chaos','admin','paladin','shadowlord'].includes(family)?'greatsword':'sword';};
  function orient(m,start,origin,axis){
    const y=norm(axis),x=norm(cross(Math.abs(y[2])>.92?[1,0,0]:[0,0,1],y)),z=cross(x,y);
    for(let i=start;i<m.a.length;i+=9){const a=m.a[i],b=m.a[i+1],c=m.a[i+2],d=m.a[i+3],e=m.a[i+4],f=m.a[i+5];for(let k=0;k<3;k++){m.a[i+k]=origin[k]+x[k]*a+y[k]*b+z[k]*c;m.a[i+3+k]=x[k]*d+y[k]*e+z[k]*f;}}
  }
  function bone(m,a,b,r1,r2,col){const start=m.a.length,d=sub(b,a);m.cyl(0,0,0,r1,r2,Math.hypot(...d),col,7);orient(m,start,a,d);}
  function weaponRig(m,e,phase=0,walk=0,first=false){
    const av=avatar(e),body=(av.body==='strong'?1.13:av.body==='slender'?.87:1)*(1-.035*animeSharp(av)),skin=avatarColor('skin',av.skin),armor=e.gear_armor_color?color(e.gear_armor_color):C.metal,wc=e.gear_weapon_color?color(e.gear_weapon_color):C.metal,edge=mix(wc,[1,1,1],.72),kind=weaponKind(e);
    // The seven bounded pose frames wind up, strike, follow through, then recover.
    const u=attackU(phase),active=phase>0,swing=active?Math.sin(Math.PI*u):0,ang=active?(u<.22?.65+u*5.4:u<.58?1.84-(u-.22)*9.3:-1.51+(u-.58)*5.14):.65;
    const armorEdge=mix(armor,[1,1,1],.35);
    function arm(side,hand){
      const shoulder=[side*.40*body,first?1.45:1.60,first?-.16:0],elbow=add(mul(add(shoulder,hand),.5),[side*.09,-.12,.04]);
      if(!first)m.ell(...shoulder,.137,.109,.155,armor,10,5);
      bone(m,shoulder,elbow,.105,.082,mul(armor,.77));m.ell(...elbow,.095,.085,.094,armorEdge,7,4);
      bone(m,elbow,hand,.090,.061,armor);m.ell(...hand,.079,.084,.079,skin,7,4);
    }
    function blade(hand,axis,kind){
      const start=m.a.length,large=kind==='greatsword',len=kind==='dagger'?.60:large?1.65:kind==='spear'?1.75:kind==='staff'?1.30:1.12;
      if(kind==='staff'){
        m.cyl(0,-.52,0,.055,.045,len+.52,C.wood,7);m.cyl(0,.98,0,.12,.12,.13,C.gold,7);m.ell(0,1.22,0,.18,.23,.18,wc,8,5);
      }else if(kind==='spear'){
        m.cyl(0,-.73,0,.05,.045,len+.52,C.wood,7);m.cyl(0,len-.25,0,.13,.02,.45,wc,5);
      }else{
        m.cyl(0,-.22,0,.055,.055,.30,C.wood,7);m.cyl(0,-.25,0,.08,.08,.08,C.gold,7);m.box(0,.07,0,large?.46:.30,.08,.12,C.gold);
        const w=large?.135:kind==='dagger'?.052:.065,y0=.15,y1=len-.22;
        for(const side of [-1,1]){m.tri([0,y0,.043*side],[-w,y0,0],[-w,y1,0],wc);m.tri([0,y0,.043*side],[-w,y1,0],[0,y1,.043*side],wc);m.tri([0,y0,.043*side],[0,y1,.043*side],[w,y1,0],edge);m.tri([0,y0,.043*side],[w,y1,0],[w,y0,0],edge);m.tri([-w,y1,0],[0,len,0],[0,y1,.043*side],wc);m.tri([0,y1,.043*side],[0,len,0],[w,y1,0],edge);}
      }
      orient(m,start,hand,axis);
    }
    const idleR=[.47,1.02,.17+walk*.08],idleL=[-.47,1.02,.14-walk*.08];
    if(kind==='bow'){
      const recoil=active?Math.sin(Math.PI*u):0,l=[-.31,1.37-.06*recoil,.44+.22*recoil],r=[.19,1.34+.04*recoil,active?.27+.15*recoil-.58*Math.sin(Math.PI*Math.min(1,u*1.65)):.27];arm(-1,l);arm(1,r);
      const pts=[];for(let i=0;i<=10;i++){const a=-Math.PI/2+i*Math.PI/10;pts.push([l[0],l[1]+Math.sin(a)*.62,l[2]+Math.cos(a)*.23]);if(i)bone(m,pts[i-1],pts[i],.042,.042,wc);}
      bone(m,pts[0],r,.013,.013,C.gold);bone(m,r,pts[10],.013,.013,C.gold);
      if(!active||u<.63){bone(m,[r[0],r[1],r[2]],[l[0],l[1],l[2]+.78],.023,.018,C.wood);m.ell(l[0],l[1],l[2]+.78,.045,.045,.07,edge,6,3);}
      return;
    }
    let hand=active?[.56*Math.sin(ang),1.11+.51*swing,.14+.64*swing]:idleR;
    let axis=active?[Math.sin(ang),.19+.76*Math.cos(u*Math.PI),Math.cos(ang)]:[.34,.95,.12];
    if(kind==='staff'||kind==='spear'){
      hand=active?[.41,1.15+.20*swing,.22+.63*swing]:idleR;axis=active?[.16,kind==='staff'?.33:.1,1]:[.12,1,.10];
    }
    if(kind==='dagger'){
      const l=active?[-.37*Math.cos(ang),1.16+.23*swing,.18+.5*swing]:idleL;arm(-1,l);blade(l,active?[-axis[0],axis[1],axis[2]]:[-.25,.92,.12],kind);
    }else if(kind==='greatsword'||kind==='spear')arm(-1,active?[hand[0]-.15,hand[1]-.16,hand[2]-.12]:idleL);
    else arm(-1,idleL);
    arm(1,hand);blade(hand,axis,kind);
  }
  function poseFrame(p,t){const d=p?t-p.start:-1;if(d<0||d>=320)return 0;return d<37?1:d<77?2:d<112?3:d<155?4:d<210?5:d<274?6:7;}
  // Tapered, hand-built anime hair locks with a lit ridge and a dark edge.
  function hairLock(m,root,tip,w,co){const axis=sub(tip,root),mid=add(root,mul(axis,.43)),side=norm(cross(axis,[0,0,1])),l=add(mid,mul(side,w)),r=add(mid,mul(side,-w)),ridge=add(mid,[0,0,.036]);m.tri(root,l,ridge,mul(co,.90));m.tri(root,ridge,r,mix(co,[1,1,1],.13));m.tri(l,tip,ridge,mul(co,.78));m.tri(ridge,tip,r,co);}
  function animeEye(m,x,y,z,side,iris,hair,sharp){const o=.005*sharp,w=.057+.001*sharp,h=.030-.0015*sharp,f=[x-w,y-side*o,z],g=[x+w,y+side*o,z],t=[x+.009*side,y+h,z+.009],b=[x-.006*side,y-h*.73,z+.006],ink=mul(hair,.36),light=color('#fff7e9');
    m.tri(f,g,t,light,[0,0,1]);m.tri(f,b,g,light,[0,0,1]);m.ell(x,y,z+.017,.023,.026-.001*sharp,.009,iris,9,5);m.ell(x,y,z+.024,.011,.017,.006,color('#171825'),7,4);m.ell(x-.007,y+.010,z+.029,.005,.006,.003,color('#ffffff'),5,3);
    const ff=[f[0],f[1],z+.008],gg=[g[0],g[1],z+.008],tt=[t[0],t[1],z+.013];m.quad(ff,tt,[tt[0],tt[1]+.010,tt[2]],[ff[0],ff[1]+.004,ff[2]],ink,[0,0,1]);m.quad(tt,gg,[gg[0]+side*.010,gg[1]+.009,gg[2]],[tt[0],tt[1]+.010,tt[2]],ink,[0,0,1]);
    m.tri([x-w,y+.058-side*.004,z+.004],[x+w,y+.060+side*.005*sharp,z+.004],[x+.012*side,y+.052,z+.012],mul(hair,.67),[0,0,1]);}
  
  function playerModel(m,x,z,e,own,t,vel){
    const a0=avatar(e),sharp=animeSharp(a0),phase=e.pose||0,u=attackU(phase),strike=phase?Math.sin(Math.PI*u):0,walk=phase?0:Math.min(1,vel*4),stride=Math.sin(t/WALK_MS*TAU)*.34*walk,body=(a0.body==='strong'?1.13:a0.body==='slender'?.87:1)*(1-.035*sharp);
    const skin=avatarColor('skin',a0.skin),hair=avatarColor('hair_color',a0.hair_color),iris=avatarColor('eyes',a0.eyes),armor=e.gear_armor_color?color(e.gear_armor_color):C.metal,edge=mix(armor,[1,1,1],.33),leather=color('#252b35'),cloth=color('#384557');
    const shoulders=.36*body,waist=(.235-.008*sharp)*body,trim=avatarColor('accent',a0.accent),fabric=mix(avatarColor('cloak',a0.cloak),color('#25354c'),.25),faceW=(a0.face==='soft'?.179:a0.face==='sharp'?.166:.174)-sharp*.002,faceH=.218,robe=a0.outfit==='robe',scout=a0.outfit==='scout';

    // Proportional 7.3-head figure, rounded joints, layered plate armor and face.
    m.disc(x,.045,z,.57,.38,color('#34463d'),14);
    if(a0.cloak!=='none'){
      const cc=avatarColor('cloak',a0.cloak);const top=[x-shoulders,1.65,z-.20],tr=[x+shoulders,1.65,z-.20],bl=[x-.47*body,.38+strike*.18,z-.32-stride*.3-strike*.36],br=[x+.47*body,.38+strike*.13,z-.32+stride*.3-strike*.42],bm=[x,.37+strike*.15,z-.40-strike*.40];
      m.quad(top,[x,1.65,z-.28],bm,bl,mul(cc,.75));m.quad([x,1.65,z-.28],tr,br,bm,cc);m.quad(bl,bm,[x,.42,z-.40],[bl[0],.43,bl[2]],trim);m.quad(bm,br,[br[0],.43,br[2]],[x,.42,z-.40],trim);
    }
    for(const side of [-1,1]){
      const q=side*stride+side*strike*.26,xx=x+side*(.155+strike*.065)*body,lift=Math.max(0,side*Math.cos(t/WALK_MS*TAU))*.115*walk;
      const ankle=[xx,.14+lift,z+q],knee=[xx,.57+lift*.35-strike*.035,z+q*.46+.04*walk+strike*.11],hip=[x+side*.155*body,1.05-strike*.07,z+strike*.065];
      bone(m,ankle,knee,.090,.112,leather);m.ell(...knee,.111,.102,.124,edge,8,4);
      bone(m,knee,hip,.112,.145,mul(armor,.78));m.ell(xx,.14+lift,z+q+.055,.121,.114,.229,leather,8,4);
      m.ell(xx,.32+lift,z+q+.105,.078,.17,.043,armor,8,4);m.box(xx,.13+lift,z+q+.14,.18,.035,.045,edge);
    }
    const upperStart=m.a.length;
    m.ell(x,1.02,z,waist,.23,.195,robe?fabric:cloth,10,5);
    if(robe||scout){for(const side of [-1,1]){const a=[x+side*.10,1.10,z+.20],b=[x+side*.24,1.10,z+.14],c=[x+side*(robe?.37:.28),robe?.40:.73,z+.12+side*stride*.3],d=[x+side*.06,robe?.40:.73,z+.30+side*stride*.3];m.quad(a,b,c,d,fabric);m.quad(d,c,[c[0],c[1]+.035,c[2]],[d[0],d[1]+.035,d[2]],trim);}}
    m.ell(x,1.39,z,shoulders,.39,.225,robe?fabric:scout?leather:armor,14,8);
    m.ell(x,1.49,z+.075,shoulders*.85,.24,.135,robe?mix(fabric,trim,.25):scout?fabric:edge,14,7);
    for(const side of [-1,1]){bone(m,[x+side*.25,1.65,z+.16],[x+side*.08,1.27,z+.24],.024,.018,trim);if(!robe&&!scout)m.ell(x+side*.22,1.53,z+.12,.088,.17,.083,armor,10,5);}
    m.ell(x,1.42,z+.255,.055,.073,.025,trim,8,5);
    if(!robe&&!scout)for(const side of [-1,1]){const a=[x+side*.23,1.67,z+.02],b=[x+side*(.41*body),1.58,z+.06],c=[x+side*.29,1.44,z+.16];m.tri(a,b,c,edge);m.tri(a,c,[x+side*.24,1.58,z-.09],armor);}

    m.box(x,1.145,z+.205,.075,.38,.042,mul(armor,.58));
    m.box(x,1.05,z+.195,.55*body,.11,.065,leather);m.box(x,1.052,z+.25,.13,.11,.04,trim);
    m.cyl(x,1.66,z,.10,.11,.18,skin,8);
    const faceStart=m.a.length;m.ell(x,1.96,z,faceW,faceH,.147,skin,20,12);
    for(let i=faceStart;i<m.a.length;i+=9){const y=m.a[i+1],f=clamp((1.96-y)/.22,0,1);m.a[i]=x+(m.a[i]-x)*(1-f*(.14+sharp*.075));m.a[i+2]+=f*.036;}
    
    for(const side of [-1,1]){
      const xx=x+side*.071;m.ell(x+side*(faceW+.009),1.94,z,.033,.063,.033,skin,7,4);
      animeEye(m,xx,1.987,z+.138,side,iris,hair,sharp);
      if(a0.accessory==='earrings')m.ell(x+side*(faceW+.013),1.893,z,.018,.041,.018,trim,8,4);
    }
    m.tri([x,1.955,z+.152],[x-.014,1.915,z+.158],[x+.012,1.918,z+.169],mix(skin,[1,1,1],.12),[0,0,1]);m.ell(x,1.868,z+.145,.034,.006,.009,mix(skin,color('#8e4e56'),.48),8,3);
    if(a0.hair!=='shaved'){
      m.ell(x,2.105,z-.031,.178,.128,.156,hair,12,6);m.ell(x,1.99,z-.095,.169,.175,.081,mul(hair,.8),10,5);
      if(a0.hair==='asym'||a0.hair==='wolfcut'){for(let i=0;i<6;i++){const xx=x-.13+i*.052;hairLock(m,[xx,2.17,z+.041],[xx+(a0.hair==='asym'?.085:(i-2)*.025),2.061-(i%3)*.024,z+.168],.045,hair);}if(a0.hair==='wolfcut')for(const side of [-1,1])for(let i=0;i<3;i++)hairLock(m,[x+side*.14,2.07-i*.055,z-.08],[x+side*(.22+i*.028),1.82-i*.05,z-.10],.052,hair);}
      else if(a0.hair!=='swept'){for(let i=0;i<5;i++){const xx=x-.13+i*.065;hairLock(m,[xx,2.185,z+.045],[xx+(i-2)*.02,2.035+(i%2)*.025,z+.17],.047,hair);}}
      if(a0.hair==='swept'){for(let i=0;i<4;i++)m.ell(x-.115+i*.065,2.09+i*.012,z+.095,.065,.105,.077,mix(hair,[1,1,1],i*.025),7,4);}
      else if(a0.hair==='long'||a0.hair==='braid'){for(let side of [-1,1])m.ell(x+side*.15,1.85,z-.06,.073,.235,.10,hair,8,5);if(a0.hair==='braid')for(let i=0;i<5;i++)m.ell(x+.08,1.78-i*.09,z-.16,.078-i*.006,.073,.066,hair,7,4);else m.ell(x,1.67,z-.13,.18,.26,.07,hair,9,5);}
      else if(a0.hair==='bob'||a0.hair==='ponytail'||a0.hair==='spiky'){
        for(let i=0;i<5;i++){let sx=x-.14+i*.07;m.ell(sx,2.115-(i%2)*.025,z+.062,.058,.095,.10,mix(hair,[1,1,1],.022*i),9,5);}
        if(a0.hair==='bob')for(const side of [-1,1])m.ell(x+side*.145,1.93,z-.035,.069,.19,.115,hair,10,6);
        if(a0.hair==='ponytail'){m.ell(x,2.04,z-.18,.086,.09,.09,trim,9,5);for(let i=0;i<3;i++)m.ell(x,1.98-i*.11,z-.21-i*.035,.10-i*.02,.12,.084,hair,10,6);}
        if(a0.hair==='spiky')for(let i=0;i<5;i++)bone(m,[x-.13+i*.065,2.15,z],[x-.18+i*.08,2.29-(i%2)*.05,z-.04],.068,.005,hair);
      }else if(a0.hair==='short')for(let i=0;i<4;i++)hairLock(m,[x-.12+i*.08,2.16,z+.035],[x-.15+i*.09,2.09,z+.169],.045,mix(hair,[1,1,1],.025*i));
    }
    if(a0.accessory==='circlet'){for(let i=0;i<12;i++){const a=i*TAU/12,b=(i+1)*TAU/12;bone(m,[x+Math.cos(a)*.182,2.075,z+Math.sin(a)*.165],[x+Math.cos(b)*.182,2.075,z+Math.sin(b)*.165],.012,.012,trim);}m.ell(x,2.075,z+.176,.029,.037,.017,iris,8,5);}
    if(a0.accessory==='scar')bone(m,[x+.105,1.965,z+.137],[x+.126,1.915,z+.125],.006,.004,mix(skin,color('#873e43'),.50));
    if(a0.accessory==='pendant'){bone(m,[x-.10,1.70,z+.13],[x,1.56,z+.244],.012,.012,trim);bone(m,[x+.10,1.70,z+.13],[x,1.56,z+.244],.012,.012,trim);m.ell(x,1.55,z+.25,.035,.05,.018,iris,8,5);}
    const start=m.a.length;weaponRig(m,e,e.pose||0,stride,false);for(let i=start;i<m.a.length;i+=9){m.a[i]+=x;m.a[i+2]+=z;}
    const twist=phase?(.42*Math.sin(TAU*u)):.045*walk*Math.sin(t/WALK_MS*TAU),co=Math.cos(twist),si=Math.sin(twist),lean=strike*.18+walk*.075;for(let i=upperStart;i<m.a.length;i+=9){const ax=m.a[i]-x,az=m.a[i+2]-z,yy=m.a[i+1],nx=m.a[i+3],nz=m.a[i+5];m.a[i]=x+ax*co+az*si;m.a[i+2]=z-ax*si+az*co+Math.max(0,yy-.97)*lean+strike*.065;m.a[i+1]=yy-strike*.075;m.a[i+3]=nx*co+nz*si;m.a[i+5]=-nx*si+nz*co;}

  }
  function monsterModel(m,x,z,e,t){let bob=Math.sin(t*.004+(e.id||0))*0.09;let kind=({astral:'slime',ruin:'guardian',beast:'wolf',knight:'guardian',shadow:'wolf',titan:'golem',frost:'ice',inferno:'fire',wyrm:'dragon',abyss:'boss',nebula:'slime',crystal:'guardian',storm:'wolf',sanctum:'guardian',void:'wolf',meteor:'golem',eternal:'ice',eclipse:'fire',celestial:'dragon',oblivion:'boss',rustwood:'wolf',foundry:'fire',archive:'guardian',rail:'wolf',reactor:'golem',glass:'golem',frozenlab:'ice',signal:'guardian',airship:'dragon',engine:'boss'})[e.kind]||e.kind;
    const origin=e.kind,second=['astral','ruin','beast','knight','shadow','titan','frost','inferno','wyrm','abyss'].includes(origin),third=['nebula','crystal','storm','sanctum','void','meteor','eternal','eclipse','celestial','oblivion'].includes(origin);
    const fourth=['rustwood','foundry','archive','rail','reactor','glass','frozenlab','signal','airship','engine'].includes(origin);
    const firstVertex=m.a.length;
    if(kind==='boss'){m.disc(x,.06,z,1.8,1.25,color('#30312b'));m.ell(x,1.22+bob,z,1.10,1.14,.76,C.boss,12,8);m.ell(x,2.30+bob,z,.79,.65,.68,C.boss,12,7);for(let side of [-1,1]){m.cyl(x+side*.53,2.57,z,.24,.025,.88,C.gold,7);m.ell(x+side*1.12,1.25,z,.38,.80,.40,C.boss,8,5);m.box(x+side*.29,2.33,z+.63,.22,.12,.09,color('#ffb647'));m.box(x+side*.57,0,z,.45,.63,.60,C.dark);}m.ring(x,.08,z,2.05,.14,color('#c9644a'));}
    else if(kind==='guardian'||kind==='ice'||kind==='golem'){m.disc(x,.05,z,.9,.7,C.dark);m.box(x,1.1,z,.85,1.4,.65,color(kind==='ice'?'#86cce2':kind==='golem'?'#b39463':'#62547d'));m.ell(x,1.86,z,.48,.4,.42,color(kind==='ice'?'#c8f3ff':kind==='golem'?'#e0bd82':'#9086b4'),8,5);m.box(x,1.85,z+.4,.6,.12,.07,color('#f8565c'));for(let side of [-1,1]){m.box(x+side*.7,1.1,z,.38,.85,.45,C.metal);m.box(x+side*.27,.1,z,.35,.6,.48,C.dark);}m.box(x+.8,.8,z+.3,.15,1.6,.14,C.metal);}
    else if(kind==='wolf'||kind==='dragon'||kind==='fire'){const co=color(kind==='fire'?'#d85b36':kind==='dragon'?'#876ab9':'#9eafb4');m.ell(x,.8+bob,z,.78,.62,.95,co,9,5);m.ell(x,1.2,z+.65,.43,.45,.45,co,8,5);for(const side of [-1,1]){m.cyl(x+side*.3,1.47,z+.65,.16,.02,.52,C.dark,5);m.box(x+side*.45,0,z-.35,.25,.8,.28,co);m.box(x+side*.45,0,z+.35,.25,.8,.28,co);m.ell(x+side*.19,1.25,z+1,.09,.1,.07,C.gold,6,4);if(kind==='dragon')m.box(x+side*1.0,.9,z,.95,.13,1.2,co,side*.4);}if(kind==='fire')m.ring(x,.1,z,1.05,.18,color('#e49346'));}
    else if(kind==='slime'){m.disc(x,.04,z,.75,.57,color('#293b25'));m.ell(x,.51+bob,z,.70,.49,.63,C.slime,12,7);for(let side of [-1,1])m.ell(x+side*.21,.64+bob,z+.52,.10,.13,.07,C.dark,7,4);m.ell(x-.28,.79+bob,z+.28,.12,.09,.05,color('#a5d987'),6,3);}
    else if(kind==='chicken'){m.disc(x,.04,z,.65,.48,color('#34402b'));m.ell(x,.6+bob,z,.53,.48,.58,C.chicken,8,5);m.ell(x,.99+bob,z+.35,.32,.36,.31,C.chicken,8,5);m.ell(x,1.35+bob,z+.32,.25,.13,.17,C.red,6,3);m.ell(x,1.02+bob,z+.66,.20,.10,.15,C.gold,7,4);for(let side of [-1,1]){m.box(x+side*.15,.06,z,.08,.35,.08,C.gold);m.ell(x+side*.2,1.05+bob,z+.59,.055,.07,.05,C.dark,6,3);}}
    else {m.disc(x,.04,z,.73,.52,color('#303a28'));m.ell(x,.65+bob,z,.67,.73,.54,C.monster,10,6);for(let side of [-1,1]){m.ell(x+side*.25,.84+bob,z+.48,.10,.15,.08,C.dark,7,4);m.ell(x+side*.64,.52,z,.18,.26,.19,C.monster,7,4);}m.box(x,.47+bob,z+.51,.32,.11,.06,C.dark);}
    if(second||third||fourth){
      const palette={astral:'#7895df',ruin:'#8178ae',beast:'#68aaa9',knight:'#655b88',shadow:'#554078',titan:'#ae8a92',frost:'#b1dce9',inferno:'#b54a88',wyrm:'#a77ee9',abyss:'#7b408e',nebula:'#a5c7ef',crystal:'#bb90f0',storm:'#83dcea',sanctum:'#e6c868',void:'#796aa7',meteor:'#edaf81',eternal:'#b1e8ed',eclipse:'#e67c9f',celestial:'#c1c5ff',oblivion:'#af69e3',rustwood:'#67a98a',foundry:'#df773f',archive:'#8f9ad1',rail:'#ac8a65',reactor:'#4de2e9',glass:'#d8c4a2',frozenlab:'#a4dcea',signal:'#b99ddd',airship:'#a1acb9',engine:'#db7756'};
      const co=color(palette[origin]),accent=fourth?color('#ffb772'):third?color('#fff0b0'):mix(co,color('#d8b4ff'),.6);
      for(let i=firstVertex+6;i<m.a.length;i+=9){const old=m.a.slice(i,i+3);if(Math.max(...old)-Math.min(...old)>.10&&!(old[0]>.85&&old[1]<.45))for(let k=0;k<3;k++)m.a[i+k]=old[k]*.36+co[k]*.64;}
      const big=kind==='boss',h=big?3.45:kind==='slime'?1.13:2.2;
      if(fourth){for(const side of [-1,1]){m.box(x+side*(big?1.15:.55),h*.45,z,big?.66:.34,big?1.1:.55,big?.77:.42,co);m.box(x+side*(big?1.15:.55),h*.65,z+.27,big?.5:.24,.14,.12,accent);}m.ring(x,h+.15,z,big?1.3:.65,.12,accent,16);}else if(second){for(const side of [-1,1])crystal(m,x+side*(big?.92:.46),h*.62,z-.22,big?.32:.16,big?1.1:.65,accent);}
      else{m.ring(x,h+.15,z,big?1.25:.68,.10,accent,18);for(const side of [-1,1]){m.box(x+side*(big?1.32:.65),h*.55,z-.4,big?.65:.34,.1,big?1.3:.63,accent,side*.5);}}
    }
  }
  // Fixed orthographic oblique camera: all combat boundaries are visible, input axes
  // remain aligned, and every ground effect uses the same projection as fighters.
  const arenaPoint=(x,y,h=0)=>[(x-480)/18,h/18,(y-300)/18];
  const arenaEye=[0,45,48],arenaView=view(arenaEye,[0,3,0]);
  const arenaVP=matrixMult(new Float32Array([1/33,0,0,0,0,1/20.625,0,0,0,0,-2/180,0,0,0,-1,1]),arenaView);
  function arenaProject(x,y,h=0){const [a,b,c]=arenaPoint(x,y,h),v=arenaVP;return [(1+v[0]*a+v[4]*b+v[8]*c+v[12])*480,(1-v[1]*a-v[5]*b-v[9]*c-v[13])*300];}
  function arenaArchitecture(divine){
    const m=new Mesh(),stone=color(divine?'#393053':'#626679'),light=color(divine?'#8170ab':'#a9a39a'),dark=color('#23283a'),gold=color(divine?'#d8b1ff':'#e0b36c'),floor=color(divine?'#322748':'#41495b'),flag=color(divine?'#6b3aa4':'#7c293e');
    // Rectangular combat floor framed by sweeping grandstands; front is left open.
    m.box(0,-1.4,0,55,1.4,32,stone);m.box(0,.0,0,50,.08,27.3,floor);
    for(let x=-24;x<24;x+=4)for(let z=-13;z<13;z+=3.25){m.box(x+2,.086,z+1.625,3.91,.026,3.16,mul(floor,1+((Math.round(x/4+z/3.25)&1)? .07:-.08)));}
    for(const r of [4.5,7,9])m.ring(0,.13,0,r,.12,gold,48);
    for(let i=0;i<8;i++){const a=i*TAU/8,x=Math.cos(a)*7.8,z=Math.sin(a)*7.8;m.box(x,.14,z,.25,.02,1.3,gold,-a+Math.PI/2);}
    for(let side of [-1,1]){m.box(side*24.2,.14,0,.16,.03,26.8,gold);m.box(0,.14,side*13.4,48.5,.03,.15,gold);}
    for(let tier=0;tier<4;tier++){const h=.65+tier*.75; m.box(0,0,-15.1-tier*1.7,59+tier*1.3,h,1.75,stone);m.box(0,h,-15.1-tier*1.7,59+tier*1.3,.12,1.75,light);for(let side of [-1,1]){m.box(side*(26.8+tier*1.6),0,-3,1.7,h,24,stone);m.box(side*(26.8+tier*1.6),h,-3,1.7,.12,24,light);}}
    // Back arcade: columns, wedge-built arches, gold cornice, hanging heraldry.
    for(let i=0;i<=8;i++){const x=-28+i*7,z=-22; m.box(x,3,z,1.85,.45,2,light);m.cyl(x,3.45,z,.67,.53,5.8,light,10);m.cyl(x,9,z,.88,.88,.5,gold,10);m.box(x,9.5,z,1.7,.45,1.9,stone);if(i<8){const mid=x+3.5;for(let j=0;j<12;j++){const a=j*Math.PI/12,b=(j+1)*Math.PI/12,pt=(ang,r)=>[mid+Math.cos(ang)*r,9.5+Math.sin(ang)*r,z];const A=pt(a,3.5),B=pt(b,3.5),C=pt(b,2.6),D=pt(a,2.6);m.quad(A,B,C,D,j%2?light:stone);m.quad([A[0],A[1],z-.7],[B[0],B[1],z-.7],[C[0],C[1],z-.7],[D[0],D[1],z-.7],light);}if(i%2===0){m.box(mid,5.3,z+.6,1.5,3.9,.13,flag);m.box(mid,5.3,z+.75,1.6,.12,.12,gold);m.box(mid,6.5,z+.75,.22,1.2,.08,gold);m.box(mid,7,z+.75,.85,.22,.08,gold);}}}
    m.box(0,13,-22,58,.6,2.2,stone);m.box(0,13.6,-22,59,.22,2.4,gold);
    for(let side of [-1,1])for(let z of [-14,-5,7]){const x=side*27.5;m.box(x,0,z,2.3,.55,2.3,light);m.cyl(x,.55,z,.66,.5,4.6,stone,10);m.cyl(x,5.1,z,.85,.85,.3,gold,10);m.cyl(x,5.4,z,.7,0,1.45,gold,6);m.ell(x,6.25,z,.25,.35,.25,color(divine?'#eed2ff':'#ffd18b'),6,4);}
    for(const side of [-1,1]){const x=side*28;for(let i=0;i<5;i++){const z=-20+i*4;m.box(x,2.2,z,1.3,.21,2.75,gold);m.box(x,2.43,z,1.1,.6,2.25,light);}}
    m.box(0,-.65,14.9,55,.6,1.25,stone);m.box(0,-.05,14.9,55,.15,1.35,gold);
    return m;
  }
  // Software projection of the identical character mesh, cached as a sprite on
  // browsers without WebGL. No per-frame triangle generation or rasterization.
  const spriteCache=new Map();
  function paintAvatar(canvas,e,angle=0,walkFrame=0,closeup=false){
    const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,m=new Mesh();m.low=!!walkFrame;playerModel(m,0,0,e,false,walkFrame?((walkFrame-1)*WALK_MS/6):0,walkFrame?1:0);
    const cos=Math.cos(angle),sin=Math.sin(angle),scale=Math.min(w/(closeup?1.1:2.65),h/(closeup?1.1:2.65))*.93,project=(x,y,z)=>[(x*cos-z*sin)*scale+w/2,(closeup?h*.5+1.92*scale:h*.91)-y*scale+(z*cos+x*sin)*scale*.13,z*cos+x*sin+y*.13];
    c.clearRect(0,0,w,h);const faces=[];
    for(let i=0;i<m.a.length;i+=27){const pts=[0,9,18].map(k=>project(m.a[i+k],m.a[i+k+1],m.a[i+k+2]));const depth=(pts[0][2]+pts[1][2]+pts[2][2])/3;
      const nx=m.a[i+3],ny=m.a[i+4],nz=m.a[i+5];const ndl=nx*-.44+ny*.83+nz*.34,lum=ndl>.42?1.0:ndl>-.10?.73:.48;
      const rgb=[6,7,8].map(k=>Math.round(Math.max(0,Math.min(1,m.a[i+k]*lum))*255));faces.push({pts,depth,col:'rgb('+rgb.join(',')+')'});
    }
    faces.sort((a,b)=>a.depth-b.depth);
    for(const face of faces){const [a,b,d]=face.pts;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.lineTo(d[0],d[1]);c.closePath();c.fillStyle=face.col;c.fill();c.strokeStyle=face.col;c.lineWidth=.45;c.stroke();}
  }
  function sprite(e,angle=-.18,pose=0,walkFrame=0){
    angle=Math.round(angle/(Math.PI/4))*(Math.PI/4);const key=JSON.stringify([avatarKey(e),e.job,e.gear_family,e.gear_weapon_color,e.gear_armor_color,angle,pose,walkFrame]);if(spriteCache.has(key)){const v=spriteCache.get(key);spriteCache.delete(key);spriteCache.set(key,v);return v;}
    const c=document.createElement('canvas');c.width=144;c.height=176;paintAvatar(c,{...e,pose},angle,walkFrame);spriteCache.set(key,c);if(spriteCache.size>96)spriteCache.delete(spriteCache.keys().next().value);return c;
  }
  function create(canvas,overlay){try{
    const gl=canvas.getContext('webgl',{alpha:false,antialias:!(typeof navigator!=='undefined'&&navigator.hardwareConcurrency<=4),powerPreference:'high-performance',preserveDrawingBuffer:false});if(!gl)return null;
    const vert='attribute vec3 aPosition;attribute vec3 aNormal;attribute vec3 aColor;uniform mat4 uVP;uniform mediump vec3 uEye;uniform vec4 uModel;varying vec3 vC;varying vec3 vN;varying vec3 vP;varying float vD;void main(){float c=uModel.z,s=uModel.w;vec3 p=vec3(aPosition.x*c+aPosition.z*s+uModel.x,aPosition.y,-aPosition.x*s+aPosition.z*c+uModel.y);gl_Position=uVP*vec4(p,1.);vP=p;vC=aColor;vN=vec3(aNormal.x*c+aNormal.z*s,aNormal.y,-aNormal.x*s+aNormal.z*c);vD=length(p-uEye);}';
    const frag='precision mediump float;varying vec3 vC;varying vec3 vN;varying vec3 vP;varying float vD;uniform vec3 uFog;uniform vec3 uLight;uniform mediump vec3 uEye;uniform float uDetail;uniform float uAnime;void main(){vec3 n=normalize(vN);vec3 l=normalize(uLight);float ndl=dot(n,l);float hemi=.53+.16*n.y;float sun=smoothstep(-.25,.80,ndl);vec3 c=vC*(hemi+.53*sun)*mix(vec3(.83,.92,1.10),vec3(1.12,1.04,.91),sun);if(uDetail>.5){vec3 v=normalize(uEye-vP);float rim=1.-max(0.,dot(n,v));float spec=pow(max(0.,dot(n,normalize(l+v))),24.);float grain=fract(dot(floor(vP.xz*17.),vec2(.75488,.56984)));float detail=smoothstep(.68,.99,n.y)*(1.-smoothstep(4.,23.,vD));c*=1.+(grain-.5)*.105*detail;c+=vec3(.18,.16,.13)*spec+uFog*rim*rim*.12;}if(uAnime>.5){float toon=.65+.15*smoothstep(-.20,-.08,ndl)+.22*smoothstep(.37,.53,ndl);float facing=max(0.,dot(n,normalize(uEye-vP)));float outline=smoothstep(.035,.19,facing);vec3 ink=vC*toon*mix(vec3(.77,.85,1.04),vec3(1.08,1.04,.95),sun);c=mix(ink*.70,ink,outline);c+=vec3(.11,.10,.08)*smoothstep(.79,.82,ndl)*outline;}float fog=smoothstep(24.,82.,vD);c=mix(c,uFog,fog*.90);gl_FragColor=vec4(clamp(c,0.,1.),1.);}';
    function compile(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
    const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vert));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    const attrs=['aPosition','aNormal','aColor'].map(n=>gl.getAttribLocation(program,n));const up=gl.getUniformLocation(program,'uVP'),ue=gl.getUniformLocation(program,'uEye'),uf=gl.getUniformLocation(program,'uFog'),ul=gl.getUniformLocation(program,'uLight'),ud=gl.getUniformLocation(program,'uDetail'),um=gl.getUniformLocation(program,'uModel'),ua=gl.getUniformLocation(program,'uAnime');gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.clearColor(.28,.39,.37,1);
    const skyProgram=gl.createProgram();gl.attachShader(skyProgram,compile(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.999,1.);}'));gl.attachShader(skyProgram,compile(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform vec3 sky;uniform vec3 fog;uniform float yaw;void main(){float h=clamp(uv.y,0.,1.);vec3 c=mix(fog,mix(sky,vec3(.19,.42,.72),.27),smoothstep(.05,1.,h));float x=uv.x*9.+yaw;float cloud=smoothstep(.55,.86,sin(x)+.24*sin(x*2.7+uv.y*19.))*(1.-smoothstep(.06,.20,abs(h-.75-.035*sin(x*.7))));c=mix(c,vec3(.92,.94,.97),cloud*.32);gl_FragColor=vec4(c,1.);}'));gl.linkProgram(skyProgram);const skyOK=gl.getProgramParameter(skyProgram,gl.LINK_STATUS),skyPos=gl.getAttribLocation(skyProgram,'p'),skyC=gl.getUniformLocation(skyProgram,'sky'),skyF=gl.getUniformLocation(skyProgram,'fog'),skyY=gl.getUniformLocation(skyProgram,'yaw'),skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    function drawSky(sky,fog,yaw){if(!skyOK)return;gl.disable(gl.DEPTH_TEST);gl.useProgram(skyProgram);gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.enableVertexAttribArray(skyPos);gl.vertexAttribPointer(skyPos,2,gl.FLOAT,false,0,0);gl.uniform3fv(skyC,sky);gl.uniform3fv(skyF,fog);gl.uniform1f(skyY,yaw||0);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.useProgram(program);}
    function identityModel(){gl.uniform4f(um,0,0,1,0);gl.uniform1f(ua,0);}
    const sectorAt=(x,z)=>z>=200?(x>=320?3:4):(x>=320?2:1);
    const offsets={1:[0,0],2:[320,0],3:[320,200],4:[0,200]};
    function translateMesh(mesh,sector){const [x,z]=offsets[sector];for(let i=0;i<mesh.length;i+=9){mesh[i]+=x;mesh[i+2]+=z;}return mesh;}
    const localRegions=new Map();
    function regionsFor(regions,sector){if(!localRegions.has(sector)){const [x,z]=offsets[sector];localRegions.set(sector,regions.filter(r=>r.sector===sector).map(r=>({...r,id:r.biome,x:r.x-x*20,y:r.y-z*20,bounds:r.bounds.map((v,i)=>v-(i<2?x:z)*20)})));}return localRegions.get(sector);}
    const dynamicBuffer=gl.createBuffer(),handsBuffer=gl.createBuffer(),capacity=new Map(),lands=new Map();function getLand(realm){if(!lands.has(realm)){const mesh=translateMesh(new Float32Array(landmarks(realm).a),realm),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);lands.set(realm,{buffer,count:mesh.length/9});}return lands.get(realm);}
    const chunks=new Map();function getChunk(cx,cz,regions){const key=cx+':'+cz;if(chunks.has(key)){const item=chunks.get(key);chunks.delete(key);chunks.set(key,item);return item;}const realm=sectorAt(cx*20,cz*20),[x,z]=offsets[realm],mesh=translateMesh(new Float32Array(terrainChunk(cx-x/20,cz-z/20,regionsFor(regions,realm),realm).a),realm),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);const item={buffer,count:mesh.length/9};chunks.set(key,item);if(chunks.size>64){const oldest=chunks.keys().next().value;gl.deleteBuffer(chunks.get(oldest).buffer);chunks.delete(oldest);}return item;}
    // Prebuild animation poses once; frame rendering only translates cached vertices.
    const templates=new Map();let templateBytes=0;
    function cached(key,build){if(templates.has(key)){const v=templates.get(key);templates.delete(key);templates.set(key,v);return v;}const mesh=new Mesh();build(mesh);const v=new Float32Array(mesh.a);templates.set(key,v);templateBytes+=v.byteLength;while(templateBytes>32*1024*1024&&templates.size>1){const k=templates.keys().next().value;templateBytes-=templates.get(k).byteLength;templates.delete(k);}return v;}
    const gpuModels=new Map();let gpuBytes=0;
    function drawModel(data,x,z,angle=0,anime=false){let item=gpuModels.get(data);if(!item){const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);item={buffer,n:data.length/9};gpuBytes+=data.byteLength;}else gpuModels.delete(data);gpuModels.set(data,item);
      while(gpuBytes>32*1024*1024&&gpuModels.size>1){const [d,v]=gpuModels.entries().next().value;gpuModels.delete(d);gpuBytes-=d.byteLength;gl.deleteBuffer(v.buffer);}
      gl.uniform4f(um,x,z,Math.cos(angle),Math.sin(angle));gl.uniform1f(ua,anime?1:0);buffers(item.buffer);gl.drawArrays(gl.TRIANGLES,0,item.n);
    }
    let frameBuffer=new Float32Array(262144);
    function appendModel(data,offset,x,z,angle=0,nextData=null,blend=0){if(offset+data.length>frameBuffer.length){let grown=new Float32Array(Math.max(frameBuffer.length*2,offset+data.length));grown.set(frameBuffer);frameBuffer=grown;}frameBuffer.set(data,offset);if(nextData&&nextData.length===data.length&&blend>0)for(let i=0;i<data.length;i+=9)for(let j=0;j<6;j++)frameBuffer[offset+i+j]+= (nextData[i+j]-data[i+j])*blend;const co=Math.cos(angle),si=Math.sin(angle);for(let i=offset;i<offset+data.length;i+=9){const a=frameBuffer[i],b=frameBuffer[i+2],nx=frameBuffer[i+3],nz=frameBuffer[i+5];frameBuffer[i]=x+a*co+b*si;frameBuffer[i+2]=z-a*si+b*co;frameBuffer[i+3]=nx*co+nz*si;frameBuffer[i+5]=-nx*si+nz*co;}return offset+data.length;}
    const ctx=overlay.getContext('2d'),smooth=new Map();let buildingHits=[],lastRealm=0,q='high',last=0,camX=160,camZ=100,lastMe=null,lastState=null,ok=true,sceneFog=null,sceneSky=null;
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ok=false;canvas.hidden=true;});canvas.addEventListener('webglcontextrestored',()=>{ok=false;canvas.hidden=true;});
    function buffers(buf){gl.bindBuffer(gl.ARRAY_BUFFER,buf);attrs.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,i*12);});}
    function upload(buf,data){buffers(buf);if((capacity.get(buf)||0)<data.byteLength){const bytes=Math.max(65536,2**Math.ceil(Math.log2(data.byteLength)));gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.DYNAMIC_DRAW);capacity.set(buf,bytes);}if(data.length)gl.bufferSubData(gl.ARRAY_BUFFER,0,data);}
    // Conservative camera-space culling; keep nearby and edge-crossing meshes.
    function visibleModel(x,z,vp,margin=5){const w=vp[3]*x+vp[7]*1.5+vp[11]*z+vp[15];if(w< -margin)return false;const a=vp[0]*x+vp[4]*1.5+vp[8]*z+vp[12],b=vp[1]*x+vp[5]*1.5+vp[9]*z+vp[13];return Math.abs(a)<=Math.max(0,w)*1.25+margin&&Math.abs(b)<=Math.max(0,w)*1.25+margin;}
    function project(p,vp){let [x,y,z]=p,w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];if(w<=0)return null;let a=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w,b=(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w;if(Math.abs(a)>1.15||Math.abs(b)>1.15)return null;return [(a+1)*overlay.width/2,(1-b)*overlay.height/2];}
    function label(p,e,own){if(!p)return;let [x,y]=p;ctx.font='700 13px system-ui';ctx.textAlign='center';ctx.strokeStyle='#152422';ctx.lineWidth=3;const text=e.player?e.name+(e.admin?' ADMIN Lv.∞':' Lv.'+e.level+(e.job_name&&e.job!=='novice'?' '+e.job_name:'')):e.name;ctx.strokeText(text,x,y);ctx.fillStyle=own?'#9ef4d7':e.player?'#f6e2af':'#fff0d0';ctx.fillText(text,x,y);let w=['boss','abyss','oblivion','engine'].includes(e.kind)?70:42;ctx.fillStyle='#142323';ctx.fillRect(x-w/2,y+5,w,5);ctx.fillStyle=e.player?'#65d4a1':'#ed7970';ctx.fillRect(x-w/2,y+5,w*clamp(e.hp/e.maxhp,0,1),5);}
    let activeArenaVP=null,moving=false;
    function camera(ownX,ownZ,opt,arena=false){
      const yaw=opt?.yaw||0,pitch=opt?.pitch||0,fx=Math.sin(yaw),fz=-Math.cos(yaw),first=opt?.mode==='first',height=arena?3.25:1.98;
      if(first)return {eye:[ownX,height,ownZ],center:[ownX+fx*10,height+Math.tan(pitch)*10,ownZ+fz*10],first,angle:Math.atan2(fx,fz),pitch};
      const dist=arena?13:10.5,tilt=clamp(.39-pitch,.12,.95),back=dist*Math.cos(tilt);
      return {eye:[ownX-fx*back,height+dist*Math.sin(tilt),ownZ-fz*back],center:[ownX+fx*2.5,height-.45,ownZ+fz*2.5],first,angle:Math.atan2(fx,fz),pitch};
    }
    function drawHands(e,pose,cam,scale=1){
      // Foreground weapon, using the same articulated geometry; eye position is fixed to the player.
      const model=cached('hands:'+JSON.stringify([e.job,e.gear_family,e.gear_armor_color,e.gear_weapon_color,avatarKey(e),pose,scale]),m=>{m.low=true;weaponRig(m,e,pose,0,true);for(let i=0;i<m.a.length;i+=9){m.a[i]*=scale*.85;m.a[i+1]=(m.a[i+1]+.25)*scale;m.a[i+2]=(m.a[i+2]+.75)*scale;}});
      const n=appendModel(model,0,cam.eye[0],cam.eye[2],cam.angle);
      // Rotate the foreground rig with the eye pitch so the equipped weapon remains visible.
      const fx=Math.sin(cam.angle),fz=Math.cos(cam.angle),sp=Math.sin(cam.pitch||0),cp=Math.cos(cam.pitch||0),ey=cam.eye[1];
      for(let i=0;i<n;i+=9){let dx=frameBuffer[i]-cam.eye[0],dz=frameBuffer[i+2]-cam.eye[2],y=frameBuffer[i+1]-ey,forward=dx*fx+dz*fz,fy=y*cp+forward*sp,fwd=forward*cp-y*sp;frameBuffer[i]+=fx*(fwd-forward);frameBuffer[i+1]=ey+fy;frameBuffer[i+2]+=fz*(fwd-forward);let ny=frameBuffer[i+4],nf=frameBuffer[i+3]*fx+frameBuffer[i+5]*fz,next=nf*cp-ny*sp;frameBuffer[i+3]+=fx*(next-nf);frameBuffer[i+4]=ny*cp+nf*sp;frameBuffer[i+5]+=fz*(next-nf);}
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniform1f(ua,1);upload(handsBuffer,frameBuffer.subarray(0,n));gl.drawArrays(gl.TRIANGLES,0,n/9);
    }
    function draw(state,input,t,opt){if(!ok)return false;
      const dt=clamp((t-last)/1000,0,.06)||.016;last=t;let me=state.me;let mx=me.x/20,mz=me.y/20;
      if(!lastMe||lastMe!==me.name||lastRealm!==state.world.realm||Math.hypot(camX-mx,camZ-mz)>35){camX=mx;camZ=mz;sceneFog=null;sceneSky=null;smooth.clear();lastMe=me.name;lastRealm=state.world.realm;}
      const next=state!==lastState;lastState=state;
      const smoothFactor=1-Math.exp(-dt*12);
      let own=smooth.get('p:'+me.name);if(!own)own={x:mx,z:mz,v:0};
      // Predict movement locally and reconcile with authoritative server snapshots.
      if(next){const d=Math.hypot(mx-own.x,mz-own.z);if(d>6||blocked(own.x*20,own.z*20)){own.x=mx;own.z=mz;own.ex=own.ez=0;}else{own.ex=mx-own.x;own.ez=mz-own.z;}}
      if(own.ex!==undefined){const k=1-Math.exp(-dt*8),ex=own.ex*k,ez=own.ez*k;const [cx,cy]=walkPosition(own.x*20,own.z*20,ex*20,ez*20);own.x=cx/20;own.z=cy/20;own.ex-=ex;own.ez-=ez;}
      const dir=Math.max(1,Math.hypot(input.x,input.y));const prevX=own.x,prevZ=own.z;const [wx,wy]=walkPosition(own.x*20,own.z*20,input.x/dir*210*dt,input.y/dir*210*dt,state.world.width,state.world.height);own.x=wx/20;own.z=wy/20;
      if(!input.x&&!input.y){const [px,py]=walkPosition(own.x*20,own.z*20,(mx-own.x)*20*smoothFactor,(mz-own.z)*20*smoothFactor);own.x=px/20;own.z=py/20;}if(Math.hypot(own.x-mx,own.z-mz)>6){own.x=mx;own.z=mz;}
      own.v=Math.hypot(own.x-prevX,own.z-prevZ)/Math.max(dt,.001);moving=own.v>.25;own.frame=gaitFrame(own,Math.hypot(own.x-prevX,own.z-prevZ),dt);smooth.set('p:'+me.name,own);
      camX+=(own.x-camX)*(1-Math.exp(-dt*7));camZ+=(own.z-camZ)*(1-Math.exp(-dt*7));
      const cam=camera(opt?.mode==='first'?own.x:camX,opt?.mode==='first'?own.z:camZ,opt),{eye,center}=cam,r=q==='high'?Math.min(1.10,devicePixelRatio||1,1500/Math.max(1,canvas.clientWidth)):.65;
      const width=Math.max(480,Math.round(canvas.clientWidth*r)),height=Math.max(300,Math.round(canvas.clientHeight*r));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const vp=matrixMult(perspective(width/height),view(eye,center));
      const sector=sectorAt(own.x,own.z),th=theme(sector),localBiome=sector!==1&&BIOMES[biomeAt(state.world.regions,own.x*20,own.z*20)?.biome],targetFog=localBiome?color(localBiome.fog):th.fog,targetSky=localBiome?color(localBiome.sky):th.sky;sceneFog=sceneFog?mix(sceneFog,targetFog,Math.min(1,dt*4)):targetFog;sceneSky=sceneSky?mix(sceneSky,targetSky,Math.min(1,dt*4)):targetSky;gl.clearColor(...sceneSky,1);gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);if(q==='high')drawSky(sceneSky,sceneFog,opt?.yaw);identityModel();gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,eye);gl.uniform3fv(uf,sceneFog);gl.uniform3fv(ul,th.light);gl.uniform1f(ud,q==='high'?1:0);
      const cX=Math.floor(camX/20),cZ=Math.floor(camZ/20),visibleSectors=new Set();let newChunks=0;for(let z=Math.max(0,cZ-2);z<=Math.min(19,cZ+2);z++)for(let x=Math.max(0,cX-2);x<=Math.min(31,cX+2);x++){visibleSectors.add(sectorAt(x*20,z*20));if(!visibleModel(x*20+10,z*20+10,vp,42))continue;if(!chunks.has(x+':'+z)&&newChunks++>=(q==='low'?2:4)&&Math.abs(x-cX)+Math.abs(z-cZ)>1)continue;const ch=getChunk(x,z,state.world.regions);buffers(ch.buffer);gl.drawArrays(gl.TRIANGLES,0,ch.count);}for(const r of visibleSectors){const land=getLand(r);buffers(land.buffer);gl.drawArrays(gl.TRIANGLES,0,land.count);}
      let vertexOffset=0;
      for(const n of (state.npcs||[])){if(!n.unlocked||Math.hypot(n.x/20-camX,n.y/20-camZ)>31||!visibleModel(n.x/20,n.y/20,vp))continue;const model=cached('npc:'+n.job,m=>playerModel(m,0,0,{job:n.job,gear_family:'common',gear_weapon_color:'#dbba78',gear_armor_color:'#d4a65c'},false,0,0));drawModel(model,n.x/20,n.y/20,0,true);}
      const labels=[],seen=new Set();
      let ownPose=0,ownEntity=state.players.find(p=>p.name===me.name)||me;
      const entities=[...state.players.map(p=>({...p,player:true})),...state.mobs];for(let e of entities){let id=e.player?'p:'+e.name:'m:'+e.id;seen.add(id);let isOwn=e.player&&e.name===me.name,destX=e.x/20,destZ=e.y/20,p=smooth.get(id);if(!p){p={x:destX,z:destZ,v:0,angle:Math.PI};smooth.set(id,p);}if(!isOwn){const dx=destX-p.x,dz=destZ-p.z;p.v=Math.hypot(dx,dz);if(p.v>.08)p.angle=Math.atan2(dx,dz);const ox=p.x,oz=p.z;if(Math.hypot(dx,dz)>8||blocked(p.x*20,p.z*20)){p.x=destX;p.z=destZ;}else{const [px,py]=walkPosition(p.x*20,p.z*20,dx*smoothFactor*20,dz*smoothFactor*20);p.x=px/20;p.z=py/20;}p.frame=gaitFrame(p,Math.hypot(p.x-ox,p.z-oz),dt);}else if(own.v>.05&&(input.x||input.y)){p.angle=Math.atan2(input.x,input.y);}
        const strike=e.player?window.CrazyFX?.attackPose(e.name,t):null,pose=poseFrame(strike,t);if(strike&&pose)p.angle=strike.angle;else if(isOwn&&(cam.first||own.v<.05))p.angle=cam.angle;
        if(isOwn){ownPose=pose;ownEntity=e;if(cam.first)continue;}
        if(Math.hypot(p.x-camX,p.z-camZ)>43||(!isOwn&&!visibleModel(p.x,p.z,vp,8)))continue;
        const frame=!pose&&p.gait>.12?p.frame||0:0,lod=q==='low'||Math.hypot(p.x-camX,p.z-camZ)>18;
        let model=e.player?cached('p:'+JSON.stringify([e.job,e.gear_family,e.gear_weapon_color,e.gear_armor_color,avatarKey(e),lod,pose,frame,p.gait>.12]),m=>{m.low=lod;playerModel(m,0,0,{...e,pose},false,frame*WALK_MS/WALK_FRAMES,p.gait>.12?1:0);}):cached('m:'+e.kind+':'+lod+':'+Math.floor(t/120)%6,m=>{m.low=lod;monsterModel(m,0,0,{kind:e.kind,id:0},Math.floor(t/120)%6*220);});
        let blendModel=null,blend=0;
        if(isOwn&&!pose&&p.gait>.12&&!lod){const nf=(frame+1)%WALK_FRAMES;blend=p.phase*WALK_FRAMES-frame;blendModel=cached('p:'+JSON.stringify([e.job,e.gear_family,e.gear_weapon_color,e.gear_armor_color,avatarKey(e),lod,pose,nf,true]),m=>{m.low=false;playerModel(m,0,0,{...e,pose},false,nf*WALK_MS/WALK_FRAMES,1);});}
        if(blendModel)vertexOffset=appendModel(model,vertexOffset,p.x,p.z,p.angle||0,blendModel,blend);else drawModel(model,p.x,p.z,p.angle||0,!!e.player);if(e.warning){let ring=cached('boss-warning',m=>{m.ring(0,.11,0,7.75,.22,color('#ff4a35'));});drawModel(ring,p.x,p.z);}labels.push([project([p.x,e.player?2.55:['boss','abyss','oblivion','engine'].includes(e.kind)?3.9:1.65,p.z],vp),e,isOwn]);}
      for(let k of smooth.keys())if(!seen.has(k)&&k!=='p:'+me.name)smooth.delete(k);
      identityModel();if(vertexOffset){gl.uniform1f(ua,1);upload(dynamicBuffer,frameBuffer.subarray(0,vertexOffset));gl.drawArrays(gl.TRIANGLES,0,vertexOffset/9);}
      if(cam.first)drawHands(ownEntity,ownPose,cam);
      ctx.clearRect(0,0,overlay.width,overlay.height);
      for(let [pos,e,own] of labels)label(pos,e,own);
      window.CrazyFX?.draw(ctx,(x,y,h=0)=>project([x/20,h/20,y/20],vp),t,q==='low');
      // World names and actionable shop/guild labels.
      buildingHits=[];const nav=[...Object.values(offsets).map(([x,z])=>[155+x,95+z,'상점','shop']),...state.world.regions.map(r=>[r.x/20,r.y/20,r.name,null]),...(state.npcs||[]).filter(n=>n.unlocked).map(n=>[n.x/20,n.y/20,(n.progress!==null&&n.progress>=n.goal?'? ':'! ')+n.name,'npc:'+n.id])];for(let [x,z,name,hit] of nav){if(Math.hypot(x-camX,z-camZ)>40)continue;let p=project([x,4,z],vp);if(p){ctx.textAlign='center';ctx.font='700 14px system-ui';ctx.fillStyle='#e9d7a1';ctx.strokeStyle='#182622';ctx.lineWidth=3;ctx.strokeText(name,...p);ctx.fillText(name,...p);if(hit)buildingHits.push({x:p[0],y:p[1],hit});}}
      return true;
    }
    const arenaBuffers=new Map();
    function drawArena(match,me,positions,t,low,opt,poses){
      if(!ok)return false;
      const key=!!match.divine;if(!arenaBuffers.has(key)){const vertices=new Float32Array(arenaArchitecture(key).a),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);arenaBuffers.set(key,{buffer,count:vertices.length/9});}
      const scale=low?.72:Math.min(1.25,devicePixelRatio||1),width=Math.max(360,Math.round(canvas.clientWidth*scale)),height=Math.max(300,Math.round(canvas.clientHeight*scale));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const self=match.fighters.find(f=>f.name===me.name)||match.fighters[0],selfPos=positions.get(self.name)||self,[sx,,sz]=arenaPoint(selfPos.x,selfPos.y),cam=camera(sx,sz,opt,true),vp=matrixMult(perspective(width/height),view(cam.eye,cam.center));activeArenaVP=vp;moving=!!selfPos.moving;
      gl.viewport(0,0,width,height);gl.clearColor(...color(key?'#18152c':'#202b40'),1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);identityModel();gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,cam.eye);gl.uniform3fv(uf,color(key?'#302641':'#354359'));gl.uniform3fv(ul,[-.45,.88,.4]);gl.uniform1f(ud,low?0:1);
      const scene=arenaBuffers.get(key);buffers(scene.buffer);gl.drawArrays(gl.TRIANGLES,0,scene.count);
      let offset=0,ownPose=0;for(const f of match.fighters){const pos=positions.get(f.name)||f,[x,,z]=arenaPoint(pos.x,pos.y),own=f.name===me.name,frame0=pos.moving?Math.floor((pos.phase||0)*WALK_FRAMES)%WALK_FRAMES:0,boss=key&&f.npc,other=match.fighters.find(g=>g.name!==f.name),strike=poses?.get(f.name),pose=poseFrame(strike,t),frame=pose?0:frame0,angle=strike&&pose?strike.angle:own?cam.angle:Math.atan2(other.x-f.x,other.y-f.y);
        if(own){ownPose=pose;if(cam.first)continue;}
        const model=cached('arena:'+JSON.stringify([f.job,f.gear_family,f.gear_armor_color,f.gear_weapon_color,avatarKey(f),pose,!!pos.moving,frame,boss,low]),m=>{m.low=low;playerModel(m,0,0,{...f,pose,gear_family:f.gear_family||f.job},false,frame*WALK_MS/WALK_FRAMES,pos.moving?1:0);const scale=boss?2.3:1.65;for(let i=0;i<m.a.length;i+=9){m.a[i]*=scale;m.a[i+1]*=scale;m.a[i+2]*=scale;}});
        drawModel(model,x,z,angle,true);
      }
      identityModel();if(cam.first)drawHands({...self,gear_family:self.gear_family||self.job},ownPose,cam,1.65);buildingHits=[];return true;
    }
    function drawPreview(e,angle=0,closeup=false){
      if(!ok)return false;const width=canvas.width,height=canvas.height,eye=[Math.sin(angle)*4.8,closeup?2.04:1.85,Math.cos(angle)*4.8],half=closeup?.60:1.32,vp=matrixMult(new Float32Array([1/(half*width/height),0,0,0,0,1/half,0,0,0,0,-2/40,0,0,0,-1,1]),view(eye,[0,closeup?1.92:1.10,0]));
      gl.viewport(0,0,width,height);gl.clearColor(.11,.17,.24,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);drawSky([.21,.31,.43],[.08,.13,.22],angle);identityModel();gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,eye);gl.uniform3fv(uf,[.12,.18,.25]);gl.uniform3fv(ul,[-.48,.85,.42]);gl.uniform1f(ud,1);
      const model=cached('preview:'+JSON.stringify([avatarKey(e),e.job,e.gear_family,e.gear_armor_color,e.gear_weapon_color,e.pose||0]),m=>{playerModel(m,0,0,e,false,0,0);m.cyl(0,-.16,0,.86,.86,.13,color('#33435c'),24);m.ring(0,-.025,0,.83,.065,C.gold,32);});drawModel(model,0,0,0,true);return true;
    }
    return {draw,drawArena,drawPreview,isMoving:()=>moving,projectArena(x,y,h=0){return activeArenaVP?project(arenaPoint(x,y,h),activeArenaVP):arenaProject(x,y,h);},setQuality(v){q=v;},hitBuilding(e){if(!ok)return null;const r=overlay.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*overlay.width,y=(e.clientY-r.top)/r.height*overlay.height;return buildingHits.find(p=>Math.abs(x-p.x)<40&&Math.abs(y-p.y)<45)?.hit;}};
  }catch(e){console.warn('3D not available',e);return null;}}
  return {create,weaponKind,poseFrame,BIOMES,biomeAt,arenaProject,AVATAR_DEFAULT,AVATAR_COLORS,avatarKey,paintAvatar,sprite,walkPosition,nearbyColliders};
})();
