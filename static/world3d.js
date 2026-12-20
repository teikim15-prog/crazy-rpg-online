'use strict';
window.CrazyWorld3D = (() => {
  const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>mul(a,1/(Math.hypot(...a)||1));
  const collisionGrid=new Map();let collisionReady=false;
  if(typeof fetch==='function')fetch('/collision.json?v=040').then(r=>{if(!r.ok)throw Error('colliders');return r.json();}).then(boxes=>{
    for(const b of boxes)for(let x=Math.floor((b[0]-10)/100);x<=Math.floor((b[2]+10)/100);x++)for(let y=Math.floor((b[1]-10)/100);y<=Math.floor((b[3]+10)/100);y++){const k=x+':'+y;if(!collisionGrid.has(k))collisionGrid.set(k,[]);collisionGrid.get(k).push(b);}
    collisionReady=true;
  }).catch(()=>{});
  const WALK_RADIUS=3.5;
  function collisionPolygon(b){
    if(b.poly)return b.poly;
    if(b[4]===3){const [cx,cy,rx,ry,n]=b.slice(5);return b.poly=Array.from({length:n},(_,i)=>[cx+rx*Math.cos(i*TAU/n),cy+ry*Math.sin(i*TAU/n)]);}
    if(b[4]===4){const p=[];for(let i=5;i<b.length;i+=2)p.push([b[i],b[i+1]]);return b.poly=p;}
    return null;
  }
  function polygonBlocked(x,y,points,r){
    let inside=true;const r2=r*r;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const [ax,ay]=points[j],[bx,by]=points[i],dx=bx-ax,dy=by-ay,px=x-ax,py=y-ay;
      if(dx*py-dy*px<0)inside=false;
      const t=clamp((px*dx+py*dy)/Math.max(1e-9,dx*dx+dy*dy),0,1),ex=px-dx*t,ey=py-dy*t;
      if(ex*ex+ey*ey<r2)return true;
    }return inside;
  }
  function shapeBlocked(x,y,b,r=WALK_RADIUS){const [x1,y1,x2,y2,k]=b;if(!(x1-r<x&&x<x2+r&&y1-r<y&&y<y2+r))return false;if(k===3||k===4)return polygonBlocked(x,y,collisionPolygon(b),r);
    if(k===1)return ((x-(x1+x2)/2)/((x2-x1)/2+r))**2+((y-(y1+y2)/2)/((y2-y1)/2+r))**2<1;
    let dx,dy;if(k===2){const [cx,cy,hw,hd,a]=b.slice(5),xx=x-cx,yy=y-cy;dx=Math.max(0,Math.abs(xx*Math.cos(a)-yy*Math.sin(a))-hw);dy=Math.max(0,Math.abs(xx*Math.sin(a)+yy*Math.cos(a))-hd);}else{dx=Math.max(x1-x,0,x-x2);dy=Math.max(y1-y,0,y-y2);}return dx*dx+dy*dy<r*r||(dx===0&&dy===0);}
  function blocked(x,y,r=WALK_RADIUS){return (collisionGrid.get(Math.floor(x/100)+':'+Math.floor(y/100))||[]).some(b=>shapeBlocked(x,y,b,r));}
  function walkPosition(x,y,dx,dy,w=12800,h=8000){
    if(!collisionReady)return [x,y];
    if(blocked(x,y)){const ox=x,oy=y;outer:for(let r=12;r<=300;r+=12)for(let i=0;i<16;i++){const a=i*TAU/16,xx=clamp(ox+Math.cos(a)*r,25,w-25),yy=clamp(oy+Math.sin(a)*r,25,h-25);if(!blocked(xx,yy)){x=xx;y=yy;break outer;}}}
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/2.5));
    for(let i=0;i<steps;i++){const xx=clamp(x+dx/steps,25,w-25),yy=clamp(y+dy/steps,25,h-25);if(!blocked(xx,yy)){x=xx;y=yy;}else if(Math.abs(dx)>=Math.abs(dy)){if(!blocked(xx,y))x=xx;if(!blocked(x,yy))y=yy;}else{if(!blocked(x,yy))y=yy;if(!blocked(xx,y))x=xx;}}return [x,y];
  }
  function nearbyColliders(x,y,w,h){const result=new Set();for(let a=Math.floor(x/100);a<=Math.floor((x+w)/100);a++)for(let b=Math.floor(y/100);b<=Math.floor((y+h)/100);b++)for(const r of collisionGrid.get(a+':'+b)||[])result.add(r);return result;}
  const WALK_FRAMES=12, WALK_MS=800;
  function gaitFrame(p,dist,dt){p.phase=((p.phase||0)+dist/8.4)%1;p.gait=Math.min(1,Math.max(0,(p.gait||0)+(dist>.008?dt*10:-dt*14)));return p.gait>.12?Math.floor(p.phase*WALK_FRAMES):0;}
  function matrixMult(a,b){const out=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];return out;}
  function perspective(aspect){let f=1/Math.tan(Math.PI/4.8),n=.1,z=180;return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0]);}
  function view(eye,center){let z=norm(sub(eye,center)),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
  function color(h){return [parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];}
  const C={grass:color('#75b963'),soil:color('#dcc59c'),stone:color('#cacfc3'),wall:color('#f1e4c6'),roof:color('#4d8795'),wood:color('#8c6853'),leaf:color('#518e57'),leaf2:color('#79b86c'),metal:color('#9eacba'),gold:color('#c9a052'),dark:color('#313a40'),blue:color('#2a5f88'),red:color('#8b3635'),skin:color('#d5a481'),slime:color('#6cae4b'),monster:color('#ae824e'),chicken:color('#d4c7a1'),boss:color('#642b31')};
  const THEMES={
    1:{ground:color('#71ae58'),road:color('#dfcfb0'),fog:color('#adcce1'),sky:color('#71acf0'),light:[-.57,.78,.24],accent:color('#f6dca0'),stone:color('#d7d1b8'),tint:.67},
    2:{ground:color('#48527e'),road:color('#948cb8'),fog:color('#9e9bc9'),sky:color('#655c9f'),light:[.5,.75,-.4],accent:color('#bf8dff'),stone:color('#3c3859'),tint:.53},
    3:{ground:color('#8bafb0'),road:color('#e5dcb7'),fog:color('#a4cbdc'),sky:color('#b6dce9'),light:[-.65,.9,.2],accent:color('#fff1ae'),stone:color('#e0e4dc'),tint:.47},
    4:{ground:color('#586e70'),road:color('#a2a7a4'),fog:color('#9fb6bd'),sky:color('#7f9daf'),light:[.65,.8,-.25],accent:color('#f5a65a'),stone:color('#46545c'),tint:.48}
  };
  const theme=realm=>THEMES[realm]||THEMES[1],mix=(a,b,k)=>a.map((v,i)=>v*(1-k)+b[i]*k);
  // Independent visual identities for every named adventuring region.
  // Hex palettes are shared with the Canvas fallback. All terrain remains walkable.
  const BIOMES={
    astral:   {ground:'#143a40',light:'#39656b',accent:'#9cebe7',obj:'#325e69',sky:'#29475e',fog:'#345c72',form:'starwood'},
    ruin:     {ground:'#82705a',light:'#a79477',accent:'#e8d39b',obj:'#b7aa91',sky:'#c3ae91',fog:'#a6927a',form:'ruins'},
    beast:    {ground:'#587e58',light:'#82a47b',accent:'#f1e1a6',obj:'#50724f',sky:'#8fbcd1',fog:'#a1c1b8',form:'meadow'},
    knight:   {ground:'#333943',light:'#505763',accent:'#bc4c50',obj:'#292e38',sky:'#49505f',fog:'#555d6b',form:'fortress'},
    shadow:   {ground:'#343d4b',light:'#516177',accent:'#b8afd8',obj:'#535b6e',sky:'#526c87',fog:'#77869e',form:'ravine'},
    titan:    {ground:'#9a7d55',light:'#bb9e75',accent:'#f2cd98',obj:'#876344',sky:'#94b4c8',fog:'#c0b599',form:'dunes'},
    frost:    {ground:'#a4d4e6',light:'#e5f6fd',accent:'#73c6f4',obj:'#d2e9fa',sky:'#bedff3',fog:'#c5e2f1',form:'ice'},
    inferno:  {ground:'#483e3d',light:'#75534a',accent:'#ee9862',obj:'#5b4840',sky:'#826c70',fog:'#997c7a',form:'lava'},
    wyrm:     {ground:'#72777b',light:'#9ca6a8',accent:'#dce3c3',obj:'#626c6d',sky:'#a4a8c2',fog:'#8d99b4',form:'dragon'},
    abyss:    {ground:'#3c374e',light:'#65536b',accent:'#cba0e4',obj:'#4c495f',sky:'#486178',fog:'#67778c',form:'chaos'},
    nebula:   {ground:'#333e62',light:'#5b6184',accent:'#d1c5e8',obj:'#536686',sky:'#4b6289',fog:'#7f8ead',form:'nebula'},
    crystal:  {ground:'#65627f',light:'#8a87a4',accent:'#dfc3f5',obj:'#a3a6cb',sky:'#9caecb',fog:'#a6a7c7',form:'geode'},
    storm:    {ground:'#405966',light:'#617f86',accent:'#9bf6ff',obj:'#45545e',sky:'#45677a',fog:'#57778d',form:'storm'},
    sanctum:  {ground:'#b39b6b',light:'#f0dfae',accent:'#ffe38b',obj:'#f4ead0',sky:'#e9dbb3',fog:'#d9c89a',form:'temple'},
    void:     {ground:'#303445',light:'#4d4c66',accent:'#a99de5',obj:'#454459',sky:'#414966',fog:'#646d88',form:'void'},
    meteor:   {ground:'#725049',light:'#ae7762',accent:'#ffbc79',obj:'#6e4039',sky:'#bf806a',fog:'#a86d58',form:'meteor'},
    eternal:  {ground:'#527f85',light:'#8ebdbc',accent:'#f7da87',obj:'#d7ece3',sky:'#9dd2cf',fog:'#8cbab6',form:'clock'},
    eclipse:  {ground:'#24303a',light:'#423746',accent:'#ef545d',obj:'#33333f',sky:'#502f46',fog:'#673748',form:'eclipse'},
    celestial:{ground:'#8ea6bf',light:'#d0e5f1',accent:'#fff4b5',obj:'#e3e8eb',sky:'#c4e4fa',fog:'#ace0f0',form:'sky'},
    oblivion: {ground:'#333448',light:'#504962',accent:'#b0a0e1',obj:'#424457',sky:'#435773',fog:'#77839e',form:'oblivion'},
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
    const rock=(xx,zz,rx,ry,rz,co=c)=>{const start=m.a.length;m.collisionScale=.88;m.ell(xx,ry*.35,zz,rx,ry,rz,co,12,6);delete m.collisionScale;
      const phase=xx*.29+zz*.21;
      for(let j=start;j<m.a.length;j+=9){const X=m.a[j],Y=m.a[j+1],Z=m.a[j+2],ang=Math.atan2((Z-zz)/rz,(X-xx)/rx),layer=Math.max(0,Y/ry),rough=.85+.10*Math.sin(ang*3+phase)+.04*Math.cos(ang*5-layer*2+phase),stratum=Math.sin(layer*13+Math.sin(ang*2+phase)*.45),edge=Math.min(.97,rough+.06*stratum);
        m.a[j]=xx+(X-xx)*edge;m.a[j+2]=zz+(Z-zz)*edge;
        m.a[j+1]=Math.max(-.08,Y*(.81+.13*Math.sin(ang*2+phase)+.08*Math.cos(ang*5))+ry*.09*Math.cos(ang*4+phase));
        const stone=.94+.07*Math.sin(X*2+Z*3+Y*2)+.075*stratum;for(let k=6;k<9;k++)m.a[j+k]*=stone;}
      if(m.collisionCapture)m.collisionCapture(start);
    };
    const pillar=(xx,zz,hh,co=c)=>{m.box(xx,0,zz,1.5,.25,1.5,mul(co,.83));m.cyl(xx,.25,zz,.55,.46,hh,co,6);m.box(xx,hh+.25,zz,1.32,.24,1.32,co);};
    const rune=(xx,zz,rr)=>m.ring(xx,.09,zz,rr,.12,a,18);
    switch(b.form){
      case 'pipes': m.cyl(x,0,z,.45,.45,h*.7,c,8);m.cyl(x,h*.7,z,.74,.74,.22,a,8);m.box(x+.9,h*.7,z,1.9,.35,.45,c);m.cyl(x+1.7,h*.23,z,.3,.3,h*.47,c,7);break;
      case 'archive': m.box(x,0,z,2.1,h*.78,1.2,c);for(let k=0;k<3;k++){m.box(x,.45+k*h*.24,z+.62,1.65,.13,.06,a);m.box(x-.63,.62+k*h*.24,z+.64,.15,.15,.07,l);}break;
      case 'rail': m.box(x-1,.05,z,.15,.1,4.7,c);m.box(x+1,.05,z,.15,.1,4.7,c);for(let k=0;k<5;k++)m.box(x,.02,z-2+k,2.6,.08,.23,l);if(i%2===0)m.box(x,0,z,1.6,h*.65,2.3,c,.25);break;
      case 'reactor': m.cyl(x,0,z,1.25,1.25,.45,c,10);m.cyl(x,.45,z,.78,.78,h*.6,l,10);for(let k=0;k<3;k++)m.ring(x,.7+k*h*.2,z,1.05,.13,a,20);m.cyl(x,.45+h*.6,z,1.1,.65,.5,c,10);break;
      case 'signal': m.cyl(x,0,z,.35,.25,h,c,7);for(let k=0;k<3;k++){m.ring(x,h*.55+k*.5,z,1.25-k*.2,.09,a,16);}m.ell(x,h,z,.34,.34,.34,a,6,3);break;
      case 'starwood': m.cyl(x,0,z,.36,.17,h*.8,c,7);m.decorative=true;m.ell(x,h*.8,z,1.65,h*.44,1.5,l,7,4);for(let k=0;k<3;k++)m.ell(x+Math.cos(k*2.1)*1.25,h*.8+k*.3,z+Math.sin(k*2.1)*1.25,.21,.21,.21,a,5,3);delete m.decorative;break;
      case 'ruins': if(i%2){pillar(x,z,h*.65);m.box(x+1.2,0,z+1,1.4,.5,2.2,c,.6);}else{m.box(x,0,z,3.5,1.5,1.0,c,.2);m.box(x-1.15,1.5,z,1.1,1.1,1,c,.2);m.box(x+1.15,1.5,z,1.1,.6,1,c,.2);}break;
      case 'meadow': for(let k=0;k<6;k++){let dx=Math.cos(k*1.7)*1.2,dz=Math.sin(k*1.7)*1.2;m.cyl(x+dx,0,z+dz,.11,0,.7+h*.13,k%3?a:c,4);}if(i%4===0)rock(x,z,1.55,.45,1.4,l);break;
      case 'fortress': m.box(x,0,z,2.5,h*.75,2.5,c);for(let dx of [-.9,.9])for(let dz of [-.9,.9])m.box(x+dx,h*.75,z+dz,.55,.75,.55,l);m.box(x,.8,z+1.27,.6,1.8,.07,a);break;
      case 'ravine': rock(x,z,r*1.45,h*.7,r*.65,c);rock(x+.8,z+.4,r*.6,h*.43,r*.8,mul(c,.75));break;
      case 'dunes': {
        rock(x,z,r*2.45,.65+h*.16,r*1.65,mix(c,l,.56));
        if(i%3===0){const j=m.a.length;m.decorative=true;m.cyl(x,0,z,1.53,0,h+1,c,4);m.cyl(x,h+.7,z,.24,0,.35,a,4);delete m.decorative;m.a.length=j;
          const height=h+1,shape=[[0,1.53,.92],[height*.13,1.39,.87],[height*.37,1.20,.72],[height*.45,1.12,.68],[height*.64,.81,.62],[height*.72,.88,.54],[height*.89,.56,.42],[height*.96,.37,.24],[height,.06,.06]];
          loft(m,x,z,shape,mix(c,l,.26),7);
          for(let k=0;k<4;k++){const yy=height*(.15+k*.17),rr=1.48*(1-yy/height);for(let v=0;v<7;v++){const p=(aa,R,Y)=>[x+Math.cos(aa)*R,Y,z+Math.sin(aa)*R*.60];let q=v*TAU/7,t=(v+1)*TAU/7;m.quad(p(q,rr,yy),p(t,rr,yy),p(t,rr*.96,yy+.055),p(q,rr*.96,yy+.055),mul(c,.77));}}
        }break;}
      case 'ice': m.disc(x,.04,z,2.4,1.9,a,10);crystal(m,x,0,z,1.2,h+1,c);crystal(m,x+1.3,0,z-.4,.65,h*.68,a);break;
      case 'lava': m.disc(x,.04,z,2.7,1.9,a,10);m.disc(x,.052,z,1.6,1.2,color('#ffd15f'),9);m.cyl(x,0,z,1.6,.73,h*.8,c,7);m.cyl(x,h*.8,z,.73,.46,.12,a,7);break;
      case 'dragon': rock(x,z,r*1.6,h*.42,r*1.1,c);for(let k=0;k<3;k++)m.cyl(x+(k-1)*1.1,.6,z+.15,.38,0,h*(.55+.10*k),a,5);break;
      case 'chaos': rune(x,z,2.25);m.cyl(x,0,z,1.15,.48,h*.8,c,6);crystal(m,x,h*.8,z,.65,h*.5,a);break;
      case 'nebula': m.cyl(x,0,z,.25,.16,h*.48,c,6);m.decorative=true;m.ell(x,h*.52,z,1.75,.62,1.75,l,9,4);m.ell(x,h*.68,z,1.25,.6,1.25,a,8,4);for(let k=0;k<3;k++)m.ell(x+Math.cos(k*2.1)*1.5,h*.9,z+Math.sin(k*2.1)*1.5,.16,.16,.16,a,5,3);delete m.decorative;break;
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
      if(this.low||this.mid){const factor=this.mid?.78:.60;segments=Math.max(5,Math.ceil(segments*factor));rings=Math.max(3,Math.ceil(rings*factor));}
      const rows=[];for(let k=0;k<=rings;k++){const b=k*Math.PI/rings,row=[];for(let j=0;j<segments;j++){const a=j*TAU/segments,ux=Math.sin(b)*Math.cos(a),uy=Math.cos(b),uz=Math.sin(b)*Math.sin(a);row.push([[x+rx*ux,y+ry*uy,z+rz*uz],norm([ux/rx,uy/ry,uz/rz])]);}rows.push(row);}
      for(let k=0;k<rings;k++)for(let j=0;j<segments;j++){const a=rows[k][j],b=rows[k][(j+1)%segments],c=rows[k+1][(j+1)%segments],d=rows[k+1][j];if(k>0)this.smoothTri(a[0],b[0],c[0],col,a[1],b[1],c[1]);if(k<rings-1)this.smoothTri(a[0],c[0],d[0],col,a[1],c[1],d[1]);}
    }
    cyl(x,y,z,r1,r2,h,col,n=9){if(this.low)n=Math.max(5,Math.ceil(n*.68));const p=(a,r,dy)=>[x+Math.cos(a)*r,y+dy,z+Math.sin(a)*r],normal=a=>norm([Math.cos(a),(r1-r2)/Math.max(.001,h),Math.sin(a)]);for(let j=0;j<n;j++){const a=j*TAU/n,b=(j+1)*TAU/n,A=p(a,r1,0),B=p(b,r1,0),C=p(b,r2,h),D=p(a,r2,h),na=normal(a),nb=normal(b);this.smoothTri(A,D,C,col,na,na,nb);if(r1>0)this.smoothTri(A,C,B,col,na,nb,nb);if(r2>0)this.tri([x,y+h,z],C,D,col,[0,1,0]);}}
    roof(x,y,z,w,d,h,col){let a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2],f=[x,y+h,z-d/2],g=[x,y+h,z+d/2];this.quad(e,g,f,a,col);this.quad(g,c,b,f,col);this.tri(f,b,a,C.wall);this.tri(c,g,e,C.wall);}
    disc(x,y,z,rx,rz,col,segments=18){for(let j=0;j<segments;j++){let a=j*TAU/segments,b=(j+1)*TAU/segments;this.tri([x,y,z],[x+Math.cos(b)*rx,y,z+Math.sin(b)*rz],[x+Math.cos(a)*rx,y,z+Math.sin(a)*rz],col,[0,1,0]);}}
    ring(x,y,z,r,w,col,n=36){for(let i=0;i<n;i++){let a=i*TAU/n,b=(i+1)*TAU/n;let p=(a,r)=>[x+Math.cos(a)*r,y,z+Math.sin(a)*r];this.quad(p(a,r),p(b,r),p(b,r-w),p(a,r-w),col,[0,1,0]);}}
  }
  // Rendering-only topography. Four-meter grid matches the terrain triangles.
  // Cached corner elevations avoid regenerating expensive surfaces per frame.
  const elevationCorners=new Map();
  function elevationCorner(x,z){
    const key=(x+8)*1024+z+8;if(elevationCorners.has(key))return elevationCorners.get(key);
    const localX=((x%320)+320)%320,localZ=((z%200)+200)%200;
    const town=Math.hypot(localX-160,localZ-100),sanctum=Math.hypot(localX-295,localZ-32.5);
    const level=smooth01((town-18)/13)*smooth01((sanctum-14)/9);
    const h=level*(.95*Math.sin(x*.048+z*.035)+.68*Math.cos(z*.075-x*.039)+.34*Math.sin(x*.12+z*.07));
    elevationCorners.set(key,h);return h;
  }
  function smooth01(t){t=clamp(t,0,1);return t*t*(3-2*t);}
  function terrainHeight(x,z){const xx=Math.floor(x/4)*4,zz=Math.floor(z/4)*4,u=(x-xx)*.25,v=(z-zz)*.25,A=elevationCorner(xx,zz),D=elevationCorner(xx+4,zz+4);return u<=v?A*(1-v)+elevationCorner(xx,zz+4)*(v-u)+D*u:A*(1-u)+D*v+elevationCorner(xx+4,zz)*(u-v);}
  function raiseTerrain(mesh){
    for(let i=0;i<mesh.length;i+=9){const x=mesh[i],z=mesh[i+2],y=mesh[i+1];mesh[i+1]=y+terrainHeight(x,z);
      if(Math.abs(y)<.08&&mesh[i+4]>.7){const dx=terrainHeight(x+.4,z)-terrainHeight(x-.4,z),dz=terrainHeight(x,z+.4)-terrainHeight(x,z-.4),n=norm([-dx,.8,-dz]);mesh[i+3]=n[0];mesh[i+4]=n[1];mesh[i+5]=n[2];}
    }return mesh;
  }
  function terrainChunk(cx,cz,regions,realm=1){const th=theme(realm),m=new Mesh(),x0=cx*20,z0=cz*20;seed=((cx+1)*73856093^(cz+1)*19349663)>>>0;
    const region=(x,z)=>biomeAt(regions,x*20,z*20);
    const flat=(x,z,w,d,co,y=.015)=>m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],co,[0,1,0]);
    const terrainColor=(px,pz)=>{
      // Smoothly blend visual biome boundaries without moving any authoritative obstacles.
      let col=[0,0,0],sum=0;for(let dz of [-3,0,3])for(let dx of [-3,0,3]){
        const rr=region(clamp(px+dx,0,319.99),clamp(pz+dz,0,199.99)),b=realm!==1&&BIOMES[rr?.id],k=(dx===0?2:1)*(dz===0?2:1),c=b?mix(color(b.ground),color(b.light),.28):rr?mix(color(rr.color),th.ground,.70):th.ground;
        for(let j=0;j<3;j++)col[j]+=c[j]*k;sum+=k;
      }
      return mul(col,(.93+.10*(.5+.5*Math.sin(px*.13+pz*.08)*Math.cos(pz*.19)))/sum);
    };
    function groundTri(A,B,D){for(const p of [A,B,D])m.a.push(...p,0,1,0,...terrainColor(p[0],p[2]));}
    for(let z=z0;z<Math.min(z0+20,200);z+=4)for(let x=x0;x<Math.min(x0+20,320);x+=4){
      const r=region(x+2,z+2),b=realm!==1&&BIOMES[r?.id],noise=rng();
      const wave=.5+.5*Math.sin((x+z*.67)*.18)*Math.cos(z*.21-x*.06),co=b?mix(color(b.ground),color(b.light),.30+wave*.18+noise*.05):mul(r?mix(color(r.color),th.ground,th.tint):th.ground,.98+wave*.08+noise*.025);
      const A=[x,0,z],B=[x,0,z+4],D=[x+4,0,z+4],E=[x+4,0,z];groundTri(A,B,D);groundTri(A,D,E);
      // Small visual-only meadow blades and wildflowers, no physical obstacles.
      if(realm===1&&noise>.48&&Math.abs(x+2-160)>3&&Math.abs(z+2-100)>3&&!(Math.abs(x+2-160)<17&&Math.abs(z+2-100)<17)){
        for(let i=0;i<4;i++){const xx=x+.38+((noise*17+i*.618)%1)*3.24,zz=z+.38+((noise*31+i*.414)%1)*3.24,h=.16+((noise*7+i*.31)%1)*.24;const co2=mix(co,color('#95b85a'),.42);
          m.tri([xx-.09,.01,zz],[xx+.07,.01,zz],[xx+.06,h,zz+.04],co2,[0,.65,.75]);m.tri([xx,.01,zz-.08],[xx,.01,zz+.08],[xx+.04,h,zz+.04],mul(co2,.85),[.75,.65,0]);
          if(noise>.66&&i%2===1){const petals=color(noise>.85?'#fff4c9':'#cfbfff');for(let j=0;j<4;j++){const a=j*TAU/4,b=a+TAU/8;m.tri([xx,h,zz],[xx+Math.cos(a)*.11,h+.045,zz+Math.sin(a)*.11],[xx+Math.cos(b)*.11,h+.035,zz+Math.sin(b)*.11],petals,[0,.9,.3]);}m.tri([xx-.035,h+.05,zz],[xx+.035,h+.05,zz],[xx,h+.05,zz+.065],color('#edba58'),[0,1,0]);}
        }
      }
      if(noise>.79&&Math.abs(x+2-160)>18&&Math.abs(z+2-100)>18){const rim=mul(co,.67);m.disc(x+1.5,.017,z+1.5,.83,.57,rim,7);for(let i=0;i<3;i++){const xx=x+1.1+i*.52,zz=z+1.3+(i%2)*.46;if(realm===1)m.cyl(xx,.02,zz,.08,.015,.32+i*.12,mix(co,C.leaf2,.5),4);else m.cyl(xx,.02,zz,.13,.025,.25+i*.13,th.accent,4);}}
      if(b){
        const a=color(b.accent),f=b.form;
        if(noise>.34){for(let k=0;k<3;k++){let dx=x+.4+((noise*19+k*.419)%1)*3.2,dz=z+.4+((noise*27+k*.687)%1)*3.2,hh=.13+((noise*7+k*.31)%1)*.18,cl=mix(co,color(b.light),.5);
          if(['dunes','meadow','ruins','ravine','starwood','dragon','temple','sky'].includes(f)){m.tri([dx-.09,.01,dz],[dx+.08,.01,dz],[dx-.04,hh,dz+.03],cl,[0,.65,.75]);m.tri([dx,.01,dz-.09],[dx,.01,dz+.09],[dx+.08,hh*.9,dz+.02],mul(cl,.85),[.75,.65,0]);}
          else {m.tri([dx-.11,.02,dz],[dx+.12,.02,dz+.05],[dx,.10,dz+.10],mix(co,a,.25),[0,.9,.3]);}
        }}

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
    const tree=(x,z,h,co)=>{
      m.cyl(x,0,z,.27,.13,h*.65,C.wood,6);m.decorative=true;
      const phase=x*.37+z*.21;
      // Smoothly taper the trunk visually; branching silhouette, layered leafy crowns.
      const crownY=h*.72;
      for(let k=0;k<4;k++){const ang=phase+k*TAU/4,xx=x+Math.cos(ang)*.69,zz=z+Math.sin(ang)*.69;
        bone(m,[x,h*.33,z],[xx,crownY+.13,zz],.13,.057,mul(C.wood,.96));
        const a=.97+.14*Math.sin(phase+k*2.3);m.ell(xx,crownY+.30+(k%2)*.18,zz,a,h*.26,a*.88,mix(co,color('#92cc69'),.10+(k%3)*.13),9,5);
      }
      m.ell(x,h*.95,z,.86,h*.27,.83,mix(co,color('#b7dc75'),.35),10,5);
      for(let k=0;k<3;k++){const a=phase+k*TAU/3;m.ell(x+Math.cos(a)*.75,crownY+.73,z+Math.sin(a)*.75,.48,h*.15,.43,mix(co,color('#c8e57b'),.42),7,4);}
      delete m.decorative;
    };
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
    const royal=realm===3,arcane=realm===2,stone=realm===4?th.stone:royal?color('#d2cbb6'):arcane?color('#4b456a'):color('#dadbcb'),trim=th.accent;
    // Grand ceremonial entrance at the edge of the capital, beyond the shop and portal.
    for(const side of [-1,1]){let x=160+side*6.8,z=86.2;
      m.box(x,0,z,3.5,.55,3.5,mul(stone,.72));m.cyl(x,.55,z,1.09,.78,6.1,stone,10);m.cyl(x,6.65,z,1.25,1.25,.4,trim,10);m.cyl(x,7.05,z,1.1,0,2.1,arcane?color('#a484db'):royal?color('#c7ab69'):color('#538a99'),9);
      m.box(x,2.5,z+1.02,.8,2.4,.07,royal?color('#648aa2'):arcane?color('#7751a7'):color('#467b85'));m.box(x,2.5,z+1.10,.84,.075,.10,trim);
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
        m.decorative=true;
        const frame=royal?color('#d9bc78'):realm===4?color('#a6bcc2'):color('#a296d9'),pane=royal?color('#80c5ce'):realm===4?color('#6c9ca7'):color('#6874bd');
        for(const side of [-1,1]){
          m.box(x+side*1.73,.36,z+2.025,.17,2.54,.17,frame);
          m.box(x+side*1.03,1.22,z+2.02,.52,1.37,.045,pane);
          m.box(x+side*1.03,1.20,z+2.07,.70,.095,.11,frame);
          m.box(x+side*1.03,2.59,z+2.07,.70,.095,.11,frame);
          m.box(x+side*1.03,1.28,z+2.07,.07,1.3,.07,frame);
          m.tri([x+side*1.03-.35,2.61,z+2.075],[x+side*1.03+.35,2.61,z+2.075],[x+side*1.03,2.91,z+2.075],frame);
        }
        m.box(x,2.94,z,4.16,.12,4.16,frame);m.ring(x,3.12,z,1.93,.09,accent,24);
        if(realm===4){m.ring(x,5.65,z,1.04,.12,accent,24);}
        delete m.decorative;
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
    // Staggered sandstone paving with a continuous subdivided substrate: no bright green grid bleeding through.
    m.decorative=true;
    const grout=color('#83949c'),sand=color('#c7c9bf');
    for(let z=85;z<115;z+=2)for(let x=145;x<175;x+=2)flat(x+1,z+1,2,2,grout,.10);
    for(let row=0;row<20;row++){const z=85+row*1.5+.75,shift=row%2?.85:0;
      for(let x=145-1.7+shift;x<175;x+=1.7){const l=Math.max(x,145),r=Math.min(x+1.7,175);if(r-l<.09)continue;
        flat((l+r)/2,z,r-l-.026,1.47,mul(sand,.91+rng()*.14),.133);
      }
    }
    delete m.decorative;
    // Floating garden keeps above the four approaches. Solid terrain is unchanged.
    m.decorative=true;
    const slate=color('#285277'),ivory=color('#fff1d6'),brass=color('#d6a157'),sea=color('#67dfda'),petal=color('#ee98b6');
    for(let j=0;j<5;j++){
      const a=-1.3+j*1.45,x=160+Math.cos(a)*34,z=100+Math.sin(a)*34,y=9+j%3*2.1,r=3+j%2;
      m.cyl(x,y-4,z,.28,r,4,color('#52667a'),8);m.cyl(x,y,z,r,r*.94,.53,color('#7bae77'),9);
      for(let k=-1;k<=1;k++){
        const xx=x+k*r*.54,zz=z+Math.abs(k)*.7,h=k?2.7:5.5;
        m.cyl(xx,y+.45,zz,.91,.76,h,ivory,8);m.cyl(xx,y+h+.45,zz,1,.83,.24,brass,8);
        m.cyl(xx,y+h+.69,zz,1.09,.03,h*.85,slate,8);crystal(m,xx,y+h*1.85+.67,zz,.13,1,brass);
      }
      for(let k=0;k<4;k++)m.ell(x+Math.sin(k*2)*r*.78,y+.72,z+Math.cos(k*2)*r*.78,1.2,.82,1.1,k%2?petal:C.leaf2,7,4);
      for(let k=0;k<3;k++)crystal(m,x+k*.56-.6,y-5.8-k*.45,z+.6,.21,1.4,sea);
    }
    // Suspended blue and gold pennants, inset courtyard compass and gilded spire.
    for(const side of [-1,1]){
      const x=160+side*6.8,z=86.2;
      m.cyl(x,8.4,z,.6,.035,3.8,slate,10);crystal(m,x,12.1,z,.17,1.02,brass);
      for(let k=0;k<3;k++)m.cyl(x,5.3+k*.45,z,1.02+k*.1,1.06+k*.1,.11,brass,12);
      for(let k=0;k<7;k++){
        const xx=160+side*(.55+k*.83),yy=6.1-.55*Math.sin(k*.52),zz=z+1.12;
        if(k)bone(m,[xx-side*.83,6.1-.55*Math.sin((k-1)*.52),zz],[xx,yy,zz],.024,.024,brass);
        m.tri([xx-.31,yy,zz],[xx+.31,yy,zz],[xx,yy-.85,zz+.08],k%2?sea:brass,[0,0,1]);
      }
    }
    for(const r of [2.15,2.33,4.68,4.82,8.2])m.ring(160,.15,100,r,.068,r>4?brass:slate,72);
    for(let i=0;i<16;i++){
      const a=i*TAU/16,pt=(r,t)=>[160+Math.cos(t)*r,.152,100+Math.sin(t)*r];
      const tip=pt(i%2?3.61:4.56,a),root=pt(2.38,a);
      m.tri(root,pt(3,a-.089),tip,slate,[0,1,0]);m.tri(root,pt(3,a+.089),tip,brass,[0,1,0]);
    }
    for(let i=0;i<10;i++){
      const a=i*TAU/10,pt=q=>[160+Math.cos(a)*(.29+1.16*q),1.72+.32*Math.sin(q*Math.PI)-1.25*q*q,100+Math.sin(a)*(.29+1.16*q)];
      for(let j=0;j<7;j++)bone(m,pt(j/7),pt((j+1)/7),.027,.032,i%2?sea:color('#baf5ff'));
    }
    m.cyl(160,1.58,100,.55,.38,.22,brass,12);crystal(m,160,1.92,100,.40,1.76,sea);
    m.ring(160,.464,100,1.53,.05,color('#b6fdff'),36);
    delete m.decorative;
    const house=(x,z,w,d,h)=>{
      m.box(x,0,z,w,h,d,C.wall);m.roof(x,h,z,w+.5,d+.6,1.8,C.roof);m.box(x,0,z+d/2+.03,.95,1.8,.12,C.wood);for(const side of [-1,1])m.box(x+side*w*.28,h*.42,z+d/2+.05,.65,.8,.1,C.gold);
      m.decorative=true;
      const plaster=mix(C.wall,color('#e8d3af'),.28),trim=color('#896c53'),roof=color('#356975'),glass=color('#4b8192');
      m.box(x,.03,z,w+.12,.24,d+.12,mix(C.stone,trim,.30));
      for(const side of [-1,1]){
        m.box(x+side*(w*.5-.10),.20,z+d*.5+.05,.16,h-.2,.13,trim);
        m.box(x+side*(w*.5-.10),.20,z-d*.5-.05,.16,h-.2,.13,trim);
        const wx=x+side*w*.28,wz=z+d/2+.12;
        m.box(wx,h*.42+.04,wz,.62,.73,.065,glass);
        m.box(wx,h*.42+.04,wz+.05,.06,.73,.06,plaster);m.box(wx,h*.42+.39,wz+.05,.62,.055,.06,plaster);
        m.box(wx,h*.41-.06,wz+.06,.83,.11,.19,trim);m.box(wx,h*.42+.78,wz+.04,.78,.10,.12,trim);
        for(let k=0;k<5;k++){const q=(k+1)/6,xx=x+side*(w+.5)*.5*q,yy=h+1.8*(1-q)+.025;
          m.box(xx,yy,z,.032,.035,d+.62,roof);}
      }
      m.box(x,h-.15,z,w+.24,.16,d+.22,trim);m.box(x,h+1.81,z,.13,.10,d+.73,color('#9abcac'));
      m.box(x+.74,h+1.0,z-.70,.43,.95,.48,trim);m.box(x+.74,h+1.92,z-.70,.57,.15,.59,C.stone);
      m.box(x,1.74,z+d/2+.12,1.13,.14,.21,trim);m.box(x+.28,.84,z+d/2+.12,.068,.07,.09,C.gold);
      const front=z+d/2+.325;
      for(const side of [-1,1]){
        bone(m,[x,h+1.84,front],[x+side*(w/2+.32),h-.02,front],.085,.096,brass);
        bone(m,[x+side*1.88,h-.2,front-.21],[x+side*1.13,h-.91,front-.21],.064,.064,trim);
        for(let j=0;j<6;j++){
          const xx=x+side*w*.28+(j-2.5)*.14;
          m.ell(xx,h*.41+.07,front,.126,.126,.12,j%2?C.leaf:petal,5,3);
        }
        for(const dir of [-1,1]){
          const xx=x+side*(w*.5+.036),zz=z+dir*.91;
          m.box(xx,1.14,zz,.082,1.01,.8,glass);m.box(xx,1.08,zz,.13,.09,1,trim);
          m.box(xx,1.14,zz,.12,.99,.052,ivory);m.box(xx,1.62,zz,.12,.054,.8,ivory);
        }
      }
      m.box(x,h-.025,front,4.55,.105,.14,trim);
      for(let j=0;j<9;j++){
        const xx=x+(j-4)*.217,co=j%2?ivory:(x>160?color('#a94d60'):slate);
        m.quad([xx-.11,2.51,front-.14],[xx+.11,2.51,front-.14],[xx+.11,2.19,front+.48],[xx-.11,2.19,front+.48],co,[0,.9,.43]);
        m.tri([xx-.11,2.19,front+.48],[xx+.11,2.19,front+.48],[xx,2.02,front+.49],co,[0,0,1]);
      }
      m.ell(x,h+.66,front,.48,.48,.065,brass,12,6);m.ell(x,h+.66,front+.05,.38,.38,.065,glass,12,6);
      for(const side of [-1,1])bone(m,[x-side*.25,h+.4,front+.12],[x+side*.25,h+.92,front+.12],.024,.024,ivory);
      m.cyl(x-.97,h+1.02,z-.55,.64,.53,1.65,ivory,8);m.cyl(x-.97,h+2.67,z-.55,.77,.72,.14,brass,8);m.cyl(x-.97,h+2.81,z-.55,.81,.025,1.8,slate,8);
      crystal(m,x-.97,h+4.58,z-.55,.093,.68,brass);
      delete m.decorative;
    };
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
      const shoulder=[side*.324*body,first?1.45:1.60,first?-.16:0],elbow=add(mul(add(shoulder,hand),.5),[side*.057,-.095,.035]),coat=mix(avatarColor('cloak',av.cloak),armor,.35);
      if(!first)m.ell(...shoulder,.122,.126,.131,mix(coat,color('#e7dfcc'),.18),12,6);
      tubeLimb(m,shoulder,elbow,.112,coat);m.ell(...elbow,.084,.084,.086,coat,10,5);tubeLimb(m,elbow,hand,.086,mix(coat,color('#eee0cd'),.64));
      const cuff=add(hand,mul(sub(elbow,hand),.19));m.ell(...cuff,.073,.066,.073,mix(armor,color('#d3bb80'),.37),10,5);m.ell(...hand,.061,.078,.061,skin,10,6);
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
  // Smooth ring-based surfaces, decorative ribbons and face graphics.
  // Every geometry detail is original and generated locally; gameplay uses the existing server coordinates.
  function loft(m,x,z,rings,col,n=14){
    if(m.collisionLoft){m.collisionLoft(x,z,rings,n);return;}
    n=m.low?Math.max(7,Math.floor(n*.58)):m.mid?Math.max(8,Math.floor(n*.78)):n;
    const rows=rings.map(([y,rx,rz,zc=0],i)=>{
      const prev=rings[Math.max(0,i-1)],next=rings[Math.min(rings.length-1,i+1)],dy=Math.max(.001,next[0]-prev[0]);
      return Array.from({length:n},(_,j)=>{const a=j*TAU/n,ca=Math.cos(a),sa=Math.sin(a);
        const nx=ca/Math.max(.005,rx),nz=sa/Math.max(.005,rz),ny=-(nx*ca*(next[1]-prev[1])+nz*(sa*(next[2]-prev[2])+(next[3]||0)-(prev[3]||0)))/dy;
        return [[x+rx*ca,y,z+zc+rz*sa],norm([nx,ny,nz])];});
    });
    for(let i=1;i<rows.length;i++)for(let j=0;j<n;j++){const a=rows[i-1][j],b=rows[i-1][(j+1)%n],c=rows[i][(j+1)%n],d=rows[i][j];m.smoothTri(a[0],d[0],c[0],col,a[1],d[1],c[1]);m.smoothTri(a[0],c[0],b[0],col,a[1],c[1],b[1]);}
  }
  function tubeLimb(m,start,end,r,col,n=12){
    const i=m.a.length,d=sub(end,start),len=Math.hypot(...d);
    loft(m,0,0,[[0,r*.72,r*.72],[len*.12,r,r],[len*.48,r*.86,r*.86],[len*.86,r*.73,r*.73],[len,r*.74,r*.74]],col,n);
    orient(m,i,start,d);
  }
  // A sculpted hair ribbon with a softly curved surface, tapered end, subtle highlight.
  function lock(m,points,width,col){
    // A curved three-dimensional ribbon with rounded highlights and tapered tip.
    const steps=m.low?2:4,curve=[];
    for(let i=0;i<points.length-1;i++)for(let k=0;k<steps;k++){const t=k/steps,p0=points[Math.max(0,i-1)],p1=points[i],p2=points[i+1],p3=points[Math.min(points.length-1,i+2)];
      curve.push(p1.map((v,j)=>.5*((2*v)+(-p0[j]+p2[j])*t+(2*p0[j]-5*v+4*p2[j]-p3[j])*t*t+(-p0[j]+3*v-3*p2[j]+p3[j])*t*t*t)));
    }curve.push(points[points.length-1]);
    const rows=curve.map((p,i)=>{const prev=curve[Math.max(0,i-1)],next=curve[Math.min(curve.length-1,i+1)],t=i/(curve.length-1),axis=norm(sub(next,prev)),normal=norm(cross(axis,[0,0,1])),w=width*Math.max(.015,Math.pow(Math.sin(Math.PI*(.23+.77*t)),.85));return [-1,-.5,0,.5,1].map(k=>[add(add(p,mul(normal,w*k)),[0,0,w*.43*Math.sqrt(Math.max(0,1-k*k))]),norm([normal[0]*k*.8,normal[1]*k*.8,Math.sqrt(Math.max(.12,1-k*k))])]);});
    for(let i=1;i<rows.length;i++)for(let j=1;j<5;j++){const a=rows[i-1][j-1],b=rows[i-1][j],c=rows[i][j],d=rows[i][j-1];m.smoothTri(a[0],b[0],c[0],col,a[1],b[1],c[1]);m.smoothTri(a[0],c[0],d[0],col,a[1],c[1],d[1]);}
  }
  function face37(m,x,z,a,skin,hair,iris,trim){
    const sharp=animeSharp(a),fw=(a.face==='soft'?1.035:a.face==='sharp'?.95:1)*(1-.012*sharp),cy=2.17;
    const rings=[[1.874,.018,.025,.042],[1.91,.082,.102,.032],[1.975,.164,.158,.017],[2.055,.225,.192,.009],[2.15,.239,.204,0],[2.252,.233,.196,-.009],[2.35,.184,.164,-.018],[2.43,.101,.104,-.023],[2.456,.007,.009,-.025]].map(r=>[r[0],r[1]*fw,r[2],r[3]]);
    function surface(xx,y,extra=0){let i=1;while(i<rings.length-1&&y>rings[i][0])i++;const A=rings[i-1],B=rings[i],u=clamp((y-A[0])/(B[0]-A[0]),0,1),rx=A[1]+(B[1]-A[1])*u,rz=A[2]+(B[2]-A[2])*u,zc=A[3]+(B[3]-A[3])*u;return [x+xx,y,z+zc+rz*Math.sqrt(Math.max(.015,1-(xx/rx)**2))+extra];}
    const skinLight=mix(skin,color('#ffd9bb'),.12);
    loft(m,x,z,rings,skinLight,28);
    const faceInk=mix(hair,color('#291f32'),.76),white=color('#fffdf5'),pupil=color('#171f37'),pink=mix(skin,color('#d67c79'),.45);
    function fan(cx,y,rx,ry,co,offset=.011,n=20,tilt=0){if(m.low)n=Math.max(8,Math.round(n*.6));const c=surface(cx,y,offset);for(let i=0;i<n;i++){const at=j=>{const t=TAU*j/n,xx=rx*Math.cos(t);return surface(cx+xx,y+ry*Math.sin(t)+xx*tilt,offset);};m.tri(c,at(i),at(i+1),co,[0,0,1]);}}
    function line(points,c,w=.006,depth=.018){for(let i=1;i<points.length;i++){const [ax,ay]=points[i-1],[bx,by]=points[i],d=Math.hypot(bx-ax,by-ay)||1,nx=-(by-ay)/d*w,ny=(bx-ax)/d*w;m.quad(surface(ax+nx,ay+ny,depth),surface(bx+nx,by+ny,depth),surface(bx-nx,by-ny,depth),surface(ax-nx,ay-ny,depth),c,[0,0,1]);}}
    for(const side of [-1,1]){
      const ex=side*.108*fw,ey=2.149,ew=.086*fw,eh=.059-sharp*.003,tilt=side*.052*sharp;
      m.ell(x+side*.236*fw,2.095,z-.005,.038,.067,.039,skinLight,12,6);
      m.ell(x+side*.249*fw,2.095,z+.027,.015,.035,.010,mix(skin,pink,.5),8,4);
      // The white and the iris are projected onto the actual curved face, not floating spheres.
      fan(ex,ey,ew,eh,faceInk,.011,22,tilt);
      fan(ex,ey-.003,ew*.92,eh*.84,white,.017,22,tilt);
      fan(ex,ey+.001,ew*.52,eh*.96,mul(iris,.35),.023,22);
      fan(ex,ey-.009,ew*.43,eh*.79,iris,.029,22);
      fan(ex,ey-.019,ew*.35,eh*.31,mix(iris,color('#c1e9f8'),.37),.034,16);
      fan(ex,ey+.005,ew*.26,eh*.58,pupil,.038,18);
      fan(ex-.017,ey+.018,.014,.017,white,.043,12);
      fan(ex+.018,ey-.017,.006,.008,white,.043,10);
      const upper=[];for(let i=0;i<=8;i++){const u=i/8,xx=-ew+2*ew*u;upper.push([ex+xx,ey+Math.sin(Math.PI*u)*eh+xx*tilt]);}
      line(upper,faceInk,.0055,.040);
      line([[ex+side*ew*.85,ey+eh*.34],[ex+side*ew*1.06,ey+eh*.54]],faceInk,.006,.04);
      line([[ex-ew*.8,2.244],[ex,2.251+side*.004],[ex+ew*.8,2.241+side*.007]],mix(hair,faceInk,.2),.005,.014);
      fan(side*.147*fw,2.055,.034,.009,mix(skin,pink,.38),.013,14);
      if(a.accessory==='earrings'){m.ell(x+side*.251*fw,2.038,z+.022,.017,.023,.017,trim,8,4);m.ell(x+side*.254*fw,2.006,z+.024,.014,.032,.015,iris,8,5);}
    }
    // Tiny nose, relaxed mouth and glossy cheek highlights.
    line([[-.010,2.060],[-.019,2.045],[-.005,2.039]],mix(skin,pink,.65),.004,.021);
    line([[-.040,1.985],[-.018,1.977],[.009,1.976],[.036,1.985]],mix(pink,color('#6c3e46'),.48),.0045,.023);
    fan(.011,1.967,.018,.004,mix(skin,white,.30),.019,10);
    if(a.accessory==='scar')line([[.146,2.112],[.125,2.069],[.138,2.048]],mix(skin,color('#924953'),.50),.003,.047);
    if(a.hair!=='shaved'){
      // Sculpted crown and back, with an open front for the large expressive eyes.
      const long=['long','braid','wolfcut','bob','ponytail'].includes(a.hair);
      const hairRows=[ [2.075,.247,.195,-.048],[2.18,.259,.227,-.025],[2.30,.252,.226,-.009],[2.40,.207,.182,-.019],[2.47,.125,.112,-.027],[2.49,.008,.009,-.023] ];
      const n=m.low?13:24;
      for(let k=1;k<hairRows.length;k++)for(let j=0;j<n;j++){
        const a0=TAU*j/n,a1=TAU*(j+1)/n;
        if(k<=2&&Math.sin((a0+a1)*.5)>.18)continue;
        const pt=(r,ang)=>[x+Math.cos(ang)*r[1],r[0],z+r[3]+Math.sin(ang)*r[2]];
        const N=(ang)=>norm([Math.cos(ang),.22,Math.sin(ang)]);
        const A=pt(hairRows[k-1],a0),B=pt(hairRows[k-1],a1),C=pt(hairRows[k],a1),D=pt(hairRows[k],a0);
        const c=mix(hair,color('#fff3de'),.045);
        m.smoothTri(A,D,C,c,N(a0),N(a0),N(a1));m.smoothTri(A,C,B,c,N(a0),N(a1),N(a1));
      }
      const swept=a.hair==='swept',asym=a.hair==='asym',spike=a.hair==='spiky';
      for(let i=0;i<6;i++){
        const xx=(i-2.5)*.073,tip=xx+(asym?.08:swept?.055:.045+xx*.12),endY=swept?2.289:2.245+.032*Math.abs(i-2.8)+(i%2)*.013;
        lock(m,[[x+xx*.65,2.455,z+.071],[x+xx,2.383,z+.177],[x+tip*.96,2.306,z+.225],[x+tip,endY,z+.223]],.052,mix(hair,color('#fff5ec'),.012*(i%3)));
      }
      for(const side of [-1,1]){
        const len=long?(a.hair==='long'?1.55:a.hair==='wolfcut'?1.74:a.hair==='bob'?1.88:1.98):2.035;
        lock(m,[[x+side*.17,2.376,z+.111],[x+side*.239,2.26,z+.118],[x+side*.252,2.10,z+.087],[x+side*(long?.26:.231),len,z+.062]],.065,hair);
        if(long)lock(m,[[x+side*.175,2.30,z-.13],[x+side*.27,2.09,z-.13],[x+side*.22,1.87,z-.17],[x+side*.27,len-.075,z-.14]],.086,mul(hair,.92));
      }
      if(a.hair==='long'||a.hair==='wolfcut')m.ell(x,1.91,z-.182,.213,.31,.081,mul(hair,.78),12,7);
      if(a.hair==='braid'){for(let i=0;i<6;i++)m.ell(x+.095+Math.sin(i*2)*.025,2.04-i*.075,z-.218,.061-i*.004,.067,.058,hair,8,5);m.ell(x+.095,1.56,z-.22,.031,.044,.027,trim,7,4);}
      if(a.hair==='ponytail'){m.ell(x,2.28,z-.22,.081,.087,.085,trim,10,5);for(let i=0;i<3;i++)m.ell(x+.04*i,2.19-i*.12,z-.30-i*.044,.101-i*.017,.13,.081,hair,10,6);}
      if(spike)for(let i=0;i<5;i++){const xx=(i-2)*.08;lock(m,[[x+xx,2.43,z-.04],[x+xx*1.12,2.50,z-.03],[x+xx*1.24,2.54+(i%2)*.035,z-.07]],.06,hair);}
    }
    if(a.accessory==='circlet'){for(let i=0;i<10;i++){const ang=Math.PI/6+i*Math.PI*2/30,next=ang+Math.PI*2/30;bone(m,[x+Math.cos(ang)*.257,2.31,z+Math.sin(ang)*.222],[x+Math.cos(next)*.257,2.31,z+Math.sin(next)*.222],.009,.009,trim);}m.ell(x,2.31,z+.254,.033,.044,.017,iris,9,6);}
  }
  function playerModel(m,x,z,e,own,t,vel){
    const a=avatar(e),phase=e.pose||0,u=attackU(phase),strike=phase?Math.sin(Math.PI*u):0,walk=phase?0:Math.min(1,vel*4),stride=Math.sin(t/WALK_MS*TAU)*.31*walk,body=(a.body==='strong'?1.11:a.body==='slender'?.90:1),
      skin=avatarColor('skin',a.skin),hair=avatarColor('hair_color',a.hair_color),iris=avatarColor('eyes',a.eyes),trim=avatarColor('accent',a.accent),
      gear=e.gear_armor_color?color(e.gear_armor_color):color('#8bafaa'),fabric=a.cloak==='none'?color('#476c73'):avatarColor('cloak',a.cloak),cloth=mix(fabric,color('#739eb2'),.19),ivory=color('#f0e4d1'),leather=color('#343c4a'),
      primary=a.outfit==='armored'?mix(gear,cloth,.47):cloth,lining=a.outfit==='robe'?mix(fabric,ivory,.22):ivory;
    if(!e.field)m.disc(x,.035,z,.53,.37,color('#45564e'),16);
    // Continuous leg silhouette and tapered boots rather than separated metal cylinders.
    for(const side of [-1,1]){
      const q=side*(stride+strike*.24),xx=x+side*(.15+strike*.055)*body,lift=Math.max(0,side*Math.cos(t/WALK_MS*TAU))*.115*walk;
      const ankle=[xx,.15+lift,z+q],knee=[xx,.58+lift*.35-strike*.03,z+q*.45+strike*.10],hip=[x+side*.14*body,1.08-strike*.07,z+strike*.06];
      tubeLimb(m,knee,hip,.139,mix(primary,leather,.48));m.ell(...knee,.112,.116,.114,mix(primary,leather,.50),10,6);tubeLimb(m,ankle,knee,.101,mix(primary,leather,.70));
      m.ell(xx,.139+lift,z+q+.055,.114,.111,.215,leather,12,6);m.ell(xx,.292+lift,z+q+.073,.102,.18,.105,mul(leather,1.13),12,6);
      const shin=[xx,.395+lift,z+q+.135];m.ell(...shin,.057,.10,.018,trim,8,4);
    }
    const upper=m.a.length;
    loft(m,x,z,[[.96,.21*body,.15],[1.08,.245*body,.175],[1.19,.20*body,.147],[1.33,.235*body,.175],[1.47,.295*body,.190],[1.59,.306*body,.167],[1.68,.235*body,.132],[1.74,.12,.09]],primary,18);
    // Tailored contrasting chest panel, seams, lapels and collar.
    const front=(xx,y,zz)=>[x+xx*body,y,z+zz];
    for(const side of [-1,1]){
      m.quad(front(side*.05,1.71,.096),front(side*.22,1.64,.130),front(side*.15,1.40,.177),front(0,1.47,.203),lining,[0,0,1]);
      m.quad(front(side*.22,1.64,.14),front(side*.27,1.58,.14),front(side*.067,1.35,.203),front(side*.067,1.45,.209),trim,[0,0,1]);
      if(a.outfit==='armored')m.ell(x+side*.272*body,1.55,z+.035,.10,.099,.158,mix(gear,ivory,.34),12,6);
      // asymmetric coat hems animate with the character's feet and attacks.
      const length=a.outfit==='robe'?.49:a.outfit==='scout'?.78:.80,flap=strike*.25+Math.abs(stride)*.36;
      const A=front(side*.035,1.135,.181),B=front(side*.207,1.135,.132),D=front(side*.39,length+flap*.16,.10+flap),F=front(side*.09,length-.015,.22+side*stride*.32);
      m.quad(A,B,D,F,primary,[0,.06,1]);m.quad(F,D,[D[0],D[1]+.044,D[2]],[F[0],F[1]+.044,F[2]],trim,[0,.06,1]);
      const inner=front(side*.055,1.11,.191);m.quad(inner,F,[F[0]*1+x*0-side*.040,F[1]+.015,F[2]+.012],front(side*.015,1.11,.20),lining,[0,0,1]);
    }
    if(a.cloak!=='none'){
      const rows=[];for(let j=0;j<4;j++){const q=j/3,y=1.65-q*(a.outfit==='robe'?1.23:1.12),w=(.24+.18*q)*body;rows.push(Array.from({length:7},(_,i)=>{const k=(i-3)/3;return [x+k*w,y+.14*Math.abs(k)*q,z-.15-q*(.20+strike*.29)-.065*(1-k*k)+Math.sin(k*5+stride*3)*q*.047];}));}
      for(let j=1;j<rows.length;j++)for(let i=1;i<7;i++)m.quad(rows[j-1][i-1],rows[j][i-1],rows[j][i],rows[j-1][i],i%2?fabric:mul(fabric,.91));
      for(let i=1;i<7;i++){const A=rows[3][i-1],B=rows[3][i];m.quad(A,B,[B[0],B[1]+.035,B[2]-.006],[A[0],A[1]+.035,A[2]-.006],trim);}
      for(const side of [0,6])for(let j=1;j<4;j++){const A=rows[j-1][side],B=rows[j][side],sg=side===0?1:-1;m.quad([A[0],A[1],A[2]-.012],[B[0],B[1],B[2]-.012],[B[0]+sg*.027,B[1],B[2]-.017],[A[0]+sg*.027,A[1],A[2]-.017],trim,[0,.1,-1]);}
      if(!m.low)for(const side of [-1,1]){
        // Split silk streamers follow the gait and fan out during the strike.
        const silk=(q,d)=>[x+side*(.175+.39*q+Math.sin(q*6+stride*4)*q*.081+d*(1-.65*q)),1.61-q*(side===1?.88:1.08)+q*q*(.17+strike*.24+side*stride*.26),z-.225-q*(.42+strike*.47+Math.abs(stride)*.8)+q*.10*Math.sin(q*5+stride*6)];
        for(let j=0;j<7;j++){
          const q=j/7,u=(j+1)/7;
          m.quad(silk(q,-.06),silk(u,-.06),silk(u,.044),silk(q,.044),j===5?trim:mix(lining,cloth,.22),[side*.38,.3,-.87]);
          m.quad(silk(q,.044),silk(u,.044),silk(u,.063),silk(q,.063),trim,[side*.38,.3,-.87]);
        }
        m.ell(x+side*.227,1.62,z-.206,.061,.064,.042,trim,7,4);
      }
      // Original leaf-star motif stitched onto the trailing coat.
      const mid=rows[1][3],backZ=mid[2]-.018,yy=mid[1];m.tri([x,yy+.11,backZ],[x-.065,yy,backZ-.012],[x,yy-.12,backZ-.025],trim,[0,0,-1]);m.tri([x,yy+.11,backZ],[x,yy-.12,backZ-.025],[x+.065,yy,backZ-.012],mix(trim,color('#fff6cb'),.28),[0,0,-1]);

    }
    loft(m,x,z,[[1.075,.245*body,.182],[1.135,.219*body,.169],[1.172,.211*body,.165]],leather,14);
    m.ell(x,1.125,z+.189,.054,.055,.024,trim,10,6);m.ell(x,1.125,z+.213,.025,.028,.010,iris,8,5);
    m.ell(x,1.52,z+.211,.042,.050,.019,trim,10,6);m.ell(x,1.52,z+.232,.026,.032,.011,iris,9,5);
    loft(m,x,z,[[1.67,.098,.091],[1.76,.093,.083],[1.885,.084,.075]],skin,14);
    const headStart=m.a.length;face37(m,x,z,a,skin,hair,iris,trim);for(let i=headStart;i<m.a.length;i+=9){m.a[i]=x+(m.a[i]-x)*.84;m.a[i+2]=z+(m.a[i+2]-z)*.88;m.a[i+1]=1.81+(m.a[i+1]-1.874)*.85;}
    if(a.accessory==='pendant'){bone(m,[x-.09,1.73,z+.105],[x,1.57,z+.21],.008,.008,trim);bone(m,[x+.09,1.73,z+.105],[x,1.57,z+.21],.008,.008,trim);m.ell(x,1.55,z+.222,.025,.038,.015,iris,9,5);}
    const start=m.a.length;weaponRig(m,e,phase,stride,false);for(let i=start;i<m.a.length;i+=9){m.a[i]+=x;m.a[i+2]+=z;}
    const twist=phase?.42*Math.sin(TAU*u):.045*walk*Math.sin(t/WALK_MS*TAU),co=Math.cos(twist),si=Math.sin(twist),lean=strike*.18+walk*.075;
    for(let i=upper;i<m.a.length;i+=9){const ax=m.a[i]-x,az=m.a[i+2]-z,yy=m.a[i+1],nx=m.a[i+3],nz=m.a[i+5];m.a[i]=x+ax*co+az*si;m.a[i+2]=z-ax*si+az*co+Math.max(0,yy-.97)*lean+strike*.065;m.a[i+1]=yy-strike*.075;m.a[i+3]=nx*co+nz*si;m.a[i+5]=-nx*si+nz*co;}
  }
  function monsterModel(m,x,z,e,t){let bob=Math.sin(t*.004+(e.id||0))*0.09;let kind=({astral:'slime',ruin:'guardian',beast:'wolf',knight:'guardian',shadow:'wolf',titan:'golem',frost:'ice',inferno:'fire',wyrm:'dragon',abyss:'boss',nebula:'slime',crystal:'guardian',storm:'wolf',sanctum:'guardian',void:'wolf',meteor:'golem',eternal:'ice',eclipse:'fire',celestial:'dragon',oblivion:'boss',rustwood:'wolf',foundry:'fire',archive:'guardian',rail:'wolf',reactor:'golem',glass:'golem',frozenlab:'ice',signal:'guardian',airship:'dragon',engine:'boss'})[e.kind]||e.kind;
    const origin=e.kind,second=['astral','ruin','beast','knight','shadow','titan','frost','inferno','wyrm','abyss'].includes(origin),third=['nebula','crystal','storm','sanctum','void','meteor','eternal','eclipse','celestial','oblivion'].includes(origin);
    const fourth=['rustwood','foundry','archive','rail','reactor','glass','frozenlab','signal','airship','engine'].includes(origin);
    const firstVertex=m.a.length;
    if(kind==='boss'){
      const armor=color('#463b51'),trim=color('#c9a97d'),dark=color('#242b3a'),glow=color('#93dce7');
      m.disc(x,.045,z,1.25,.83,color('#293445'),20);
      loft(m,x,z,[[.65,.47,.37],[.95,.58,.42],[1.24,.53,.36],[1.65,.81,.48],[1.98,.93,.46],[2.16,.57,.38],[2.26,.31,.28]],armor,18);
      for(const side of [-1,1]){
        tubeLimb(m,[x+side*.41,.55,z],[x+side*.34,1.10,z],.28,armor);
        m.ell(x+side*.43,.25,z+.12,.31,.25,.40,dark,12,6);
        m.ell(x+side*.42,.79,z+.27,.22,.32,.11,trim,10,6);
        m.ell(x+side*.84,1.91,z,.42,.36,.48,armor,12,7);
        m.ell(x+side*.99,1.93,z+.19,.37,.18,.31,trim,12,6);
        tubeLimb(m,[x+side*.99,1.77,z],[x+side*1.22,1.15,z+.15],.28,dark);
        m.ell(x+side*1.22,1.04,z+.16,.26,.22,.25,armor,12,6);
        const A=[x+side*.70,2.10,z-.28],B=[x+side*1.39,2.66,z-.55],C=[x+side*1.18,1.52,z-.30],D=[x+side*.42,1.73,z-.18];
        m.tri(A,B,C,armor);m.tri(A,C,D,mul(armor,.76));m.tri(A,B,[x+side*1.14,2.18,z-.52],trim);
        lock(m,[[x+side*.36,2.73,z+.03],[x+side*.57,2.94,z-.01],[x+side*.47,3.22,z-.17]],.13,trim);
      }
      loft(m,x,z,[[2.15,.26,.24],[2.28,.44,.34],[2.53,.49,.39],[2.77,.37,.31],[2.92,.07,.08]],armor,20);
      m.ell(x,2.50,z+.34,.36,.13,.10,dark,12,6);for(const side of [-1,1])m.ell(x+side*.16,2.51,z+.428,.095,.037,.028,glow,10,5);
      m.ell(x,1.75,z+.45,.23,.29,.10,trim,12,6);m.ell(x,1.75,z+.54,.13,.21,.055,glow,12,6);
      const st=[x+1.22,.99,z+.25],tip=[x+1.84,2.66,z+.48],axis=norm(sub(tip,st));bone(m,st,tip,.09,.04,trim);
      m.tri([x+1.48,1.71,z+.22],[x+2.03,2.97,z+.48],[x+1.79,1.80,z+.50],glow);
    }
    else if(kind==='guardian'||kind==='ice'||kind==='golem'){m.disc(x,.05,z,.9,.7,C.dark);loft(m,x,z,[[.78,.28,.24],[1.05,.4,.31],[1.4,.47,.35],[1.66,.52,.33],[1.86,.30,.25]],color(kind==='ice'?'#86cce2':kind==='golem'?'#b39463':'#62547d'),12);m.ell(x,1.48,z+.315,.19,.24,.092,color('#caf5ed'),10,6);m.ell(x,1.86,z,.48,.4,.42,color(kind==='ice'?'#c8f3ff':kind==='golem'?'#e0bd82':'#9086b4'),8,5);m.box(x,1.85,z+.4,.6,.12,.07,color('#f8565c'));for(let side of [-1,1]){m.ell(x+side*.61,1.68,z,.36,.29,.36,C.metal,10,6);m.ell(x+side*.68,1.21,z,.25,.46,.28,C.metal,10,6);m.ell(x+side*.29,.48,z,.23,.49,.29,C.dark,10,6);}m.box(x+.8,.8,z+.3,.15,1.6,.14,C.metal);}
    else if(kind==='wolf'||kind==='dragon'||kind==='fire'){const co=color(kind==='fire'?'#d85b36':kind==='dragon'?'#876ab9':'#9eafb4');m.ell(x,.8+bob,z,.78,.62,.95,co,9,5);m.ell(x,1.2,z+.65,.43,.45,.45,co,8,5);for(const side of [-1,1]){m.cyl(x+side*.3,1.47,z+.65,.16,.02,.52,C.dark,5);m.box(x+side*.45,0,z-.35,.25,.8,.28,co);m.box(x+side*.45,0,z+.35,.25,.8,.28,co);m.ell(x+side*.19,1.25,z+1,.09,.1,.07,C.gold,6,4);if(kind==='dragon')m.box(x+side*1.0,.9,z,.95,.13,1.2,co,side*.4);}if(kind==='fire')m.ring(x,.1,z,1.05,.18,color('#e49346'));}
    else if(kind==='slime'){m.disc(x,.04,z,.75,.57,color('#293b25'));m.ell(x,.51+bob,z,.70,.49,.63,color('#83cfc3'),16,10);for(let side of [-1,1]){m.ell(x+side*.21,.64+bob,z+.52,.13,.16,.09,color('#e9fff4'),10,6);m.ell(x+side*.21,.64+bob,z+.594,.078,.115,.035,color('#30575c'),10,6);m.ell(x+side*.21-.027,.69+bob,z+.628,.024,.035,.012,color('#fffdf1'),8,5);}m.ell(x-.25,.80+bob,z+.31,.14,.07,.045,color('#d7fff0'),10,5);m.ell(x,.49+bob,z+.624,.066,.026,.014,color('#477e7f'),8,5);m.ell(x-.08,1.02+bob,z,.19,.075,.13,color('#4f9a75'),10,5);}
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
    const cos=Math.cos(angle),sin=Math.sin(angle),scale=Math.min(w/(closeup?.86:2.85),h/(closeup?.86:2.85))*.93,project=(x,y,z)=>[(x*cos-z*sin)*scale+w/2,(closeup?h*.5+2.04*scale:h*.91)-y*scale+(z*cos+x*sin)*scale*.13,z*cos+x*sin+y*.13];
    c.clearRect(0,0,w,h);const faces=[];
    for(let i=0;i<m.a.length;i+=27){const pts=[0,9,18].map(k=>project(m.a[i+k],m.a[i+k+1],m.a[i+k+2]));const depth=(pts[0][2]+pts[1][2]+pts[2][2])/3;
      const nx=m.a[i+3],ny=m.a[i+4],nz=m.a[i+5];const ndl=nx*-.44+ny*.83+nz*.34,lum=ndl>.42?1.03:ndl>-.10?.90:.77;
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
    const vert='attribute vec3 aPosition;attribute vec3 aNormal;attribute vec3 aColor;uniform mat4 uVP;uniform mediump vec3 uEye;uniform vec4 uModel;uniform float uLift;varying vec3 vC;varying vec3 vN;varying vec3 vP;varying float vD;void main(){float c=uModel.z,s=uModel.w;vec3 p=vec3(aPosition.x*c+aPosition.z*s+uModel.x,aPosition.y+uLift,-aPosition.x*s+aPosition.z*c+uModel.y);gl_Position=uVP*vec4(p,1.);vP=p;vC=aColor;vN=vec3(aNormal.x*c+aNormal.z*s,aNormal.y,-aNormal.x*s+aNormal.z*c);vD=length(p-uEye);}';
    const frag='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec3 vC;varying vec3 vN;varying vec3 vP;varying float vD;uniform vec3 uFog;uniform vec3 uLight;uniform mediump vec3 uEye;uniform float uDetail;uniform float uAnime;\nfloat hash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}\nfloat noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}\nvoid main(){\n vec3 n=normalize(vN),l=normalize(uLight),v=normalize(uEye-vP);float ndl=dot(n,l),hemi=.5+.5*n.y;\n float light=smoothstep(-.16,.72,ndl);vec3 cold=vec3(.75,.84,1.08),warm=vec3(1.08,1.035,.965);\n vec3 c;\n if(uAnime>.5){\n   float band=smoothstep(-.10,.07,ndl),bright=smoothstep(.52,.70,ndl);\n   c=vC*(.72+.17*band+.15*bright)*mix(vec3(.83,.88,1.06),vec3(1.095,1.045,.98),band);\n   float facing=abs(dot(n,v)),rim=1.-smoothstep(.03,.26,facing);c=mix(c,c*.74,rim*.72);\n   float edge=smoothstep(.42,.92,1.-facing)*smoothstep(.03,.55,ndl);\n   c+=vec3(.20,.23,.23)*edge*.32;float spec=pow(max(0.,dot(n,normalize(l+v))),26.);\n   c+=vec3(.095,.090,.080)*spec;\n }else{\n   float grass=smoothstep(.035,.18,vC.g-vC.r)*smoothstep(.02,.14,vC.g-vC.b),up=smoothstep(.55,.94,n.y);\n   float broad=.5+.24*sin(vP.x*.5+vP.z*.39)*cos(vP.z*.32);\n   float detail=.5;\n   if(uDetail>.5){broad=noise(vP.xz*.24);detail=noise(vP.xz*vec2(3.1,4.6)+vec2(vP.y*.72,broad*2.));}\n   float near=1.-smoothstep(12.,38.,vD);\n   vec3 paint=mix(vec3(.88,.96,.88),vec3(1.15,1.07,.90),broad);\n   vec3 meadow=mix(vec3(.75,.93,1.01),vec3(1.12,1.04,.82),broad);\n   c=vC*(.60+.13*hemi+.33*light)*mix(cold,warm,light);\n   c*=mix(vec3(1.),mix(paint,meadow,grass)*(.96+.08*detail),up*.76);if(uDetail>.5&&up>.45){float cloud=noise(vP.xz*.095+vec2(2.4,8.));c*=mix(vec3(.73,.82,.94),vec3(1.03,1.02,.99),smoothstep(.27,.54,cloud));}\n   if(uDetail>.5){float blade=smoothstep(.65,.82,detail)*(.35+.65*grass);c+=vec3(.062,.081,.035)*blade*up*near;float stone=sin(vP.y*12.+broad*6.+detail*3.);c*=1.+stone*.027*(1.-up)*near;}\n   float spec=pow(max(0.,dot(n,normalize(l+v))),24.);c+=vec3(.105,.095,.071)*spec;float rim=pow(1.-abs(dot(n,v)),2.);c+=uFog*rim*.045;\n }\n float fog=smoothstep(19.,72.,vD);c=mix(c,uFog,fog*.94);\n gl_FragColor=vec4(clamp(c,0.,1.),1.);\n}';
    function compile(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
    const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vert));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    const attrs=['aPosition','aNormal','aColor'].map(n=>gl.getAttribLocation(program,n));const up=gl.getUniformLocation(program,'uVP'),ue=gl.getUniformLocation(program,'uEye'),uf=gl.getUniformLocation(program,'uFog'),ul=gl.getUniformLocation(program,'uLight'),ud=gl.getUniformLocation(program,'uDetail'),um=gl.getUniformLocation(program,'uModel'),ua=gl.getUniformLocation(program,'uAnime'),uy=gl.getUniformLocation(program,'uLift');gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.clearColor(.28,.39,.37,1);
    const skyProgram=gl.createProgram();gl.attachShader(skyProgram,compile(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.999,1.);}'));gl.attachShader(skyProgram,compile(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform vec3 sky;uniform vec3 fog;uniform float yaw;uniform float horizon;uniform float aspect;uniform float pitch;uniform float ready;uniform float style;uniform sampler2D pano;void main(){float h=uv.y;vec3 c=mix(fog,mix(sky,vec3(.18,.37,.68),.14),smoothstep(horizon-.14,1.,h));if(ready>.5){vec3 r=normalize(vec3((uv.x*2.-1.)*aspect*.7673,(uv.y*2.-1.)*.7673,1.));float yy=r.y*cos(pitch)-r.z*sin(pitch),zz=r.z*cos(pitch)+r.y*sin(pitch);float a=atan(r.x,zz)+yaw;float el=atan(yy,length(vec2(r.x,zz)));vec2 st=vec2(fract(.5+a/6.2831853),clamp(.5+el/3.1415926,.01,.99));vec3 tex=texture2D(pano,st).rgb;float l=dot(tex,vec3(.299,.587,.114));vec3 tinted=mix(tex,vec3(l)*mix(vec3(.75),sky*1.35,.77)+fog*.18,style*.84);float haze=1.-smoothstep(.44,.62,st.y);c=mix(tinted,mix(fog,tinted,.40),haze*.55); }else{float x=uv.x*10.+yaw*1.6;float b=horizon+.19+.05*sin(x*.74);float cl=smoothstep(-.3,.7,sin(x*1.2)+.4*sin(x*3.1)-abs(h-b)*8.);c=mix(c,vec3(.96,.92,.85),cl*.46);}gl_FragColor=vec4(clamp(c,0.,1.),1.);}'));gl.linkProgram(skyProgram);const skyOK=gl.getProgramParameter(skyProgram,gl.LINK_STATUS),skyPos=gl.getAttribLocation(skyProgram,'p'),skyC=gl.getUniformLocation(skyProgram,'sky'),skyF=gl.getUniformLocation(skyProgram,'fog'),skyY=gl.getUniformLocation(skyProgram,'yaw'),skyH=gl.getUniformLocation(skyProgram,'horizon'),skyA=gl.getUniformLocation(skyProgram,'aspect'),skyP=gl.getUniformLocation(skyProgram,'pitch'),skyR=gl.getUniformLocation(skyProgram,'ready'),skyS=gl.getUniformLocation(skyProgram,'style'),skySampler=gl.getUniformLocation(skyProgram,'pano'),skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const skyTexture=gl.createTexture();let skyLoaded=false;gl.bindTexture(gl.TEXTURE_2D,skyTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([118,170,220,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    if(typeof Image==='function'){const panorama=new Image();panorama.onload=()=>{try{gl.bindTexture(gl.TEXTURE_2D,skyTexture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,panorama);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);skyLoaded=true;}catch{}};panorama.src='/dawn-panorama.webp?v=041';}
    function drawSky(sky,fog,yaw,eye,center,style=0){if(!skyOK)return;gl.disable(gl.DEPTH_TEST);gl.useProgram(skyProgram);gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.enableVertexAttribArray(skyPos);gl.vertexAttribPointer(skyPos,2,gl.FLOAT,false,0,0);gl.uniform3fv(skyC,sky);gl.uniform3fv(skyF,fog);gl.uniform1f(skyY,yaw||0);const horizontal=Math.max(.02,Math.hypot(eye[0]-center[0],eye[2]-center[2])),pitch=Math.atan2(eye[1]-center[1],horizontal),hor=.5+Math.tan(pitch)/Math.tan(Math.PI/4.8)*.5;gl.uniform1f(skyH,clamp(hor,.07,.93));gl.uniform1f(skyP,pitch);gl.uniform1f(skyA,canvas.width/Math.max(1,canvas.height));gl.uniform1f(skyR,skyLoaded?1:0);gl.uniform1f(skyS,style);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,skyTexture);gl.uniform1i(skySampler,0);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.useProgram(program);}
    function identityModel(){gl.uniform4f(um,0,0,1,0);gl.uniform1f(uy,0);gl.uniform1f(ua,0);}
    const sectorAt=(x,z)=>z>=200?(x>=320?3:4):(x>=320?2:1);
    const offsets={1:[0,0],2:[320,0],3:[320,200],4:[0,200]};
    function translateMesh(mesh,sector){const [x,z]=offsets[sector];for(let i=0;i<mesh.length;i+=9){mesh[i]+=x;mesh[i+2]+=z;}return raiseTerrain(mesh);}
    const localRegions=new Map();
    function regionsFor(regions,sector){if(!localRegions.has(sector)){const [x,z]=offsets[sector];localRegions.set(sector,regions.filter(r=>r.sector===sector).map(r=>({...r,id:r.biome,x:r.x-x*20,y:r.y-z*20,bounds:r.bounds.map((v,i)=>v-(i<2?x:z)*20)})));}return localRegions.get(sector);}
    const dynamicBuffer=gl.createBuffer(),handsBuffer=gl.createBuffer(),capacity=new Map(),lands=new Map();function getLand(realm){if(!lands.has(realm)){const mesh=translateMesh(new Float32Array(landmarks(realm).a),realm),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);lands.set(realm,{buffer,count:mesh.length/9});}return lands.get(realm);}
    const chunks=new Map();function getChunk(cx,cz,regions){const key=cx+':'+cz;if(chunks.has(key)){const item=chunks.get(key);chunks.delete(key);chunks.set(key,item);return item;}const realm=sectorAt(cx*20,cz*20),[x,z]=offsets[realm],mesh=translateMesh(new Float32Array(terrainChunk(cx-x/20,cz-z/20,regionsFor(regions,realm),realm).a),realm),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);const item={buffer,count:mesh.length/9};chunks.set(key,item);if(chunks.size>64){const oldest=chunks.keys().next().value;gl.deleteBuffer(chunks.get(oldest).buffer);chunks.delete(oldest);}return item;}
    // Prebuild animation poses once; frame rendering only translates cached vertices.
    const templates=new Map();let templateBytes=0;
    function cached(key,build){if(templates.has(key)){const v=templates.get(key);templates.delete(key);templates.set(key,v);return v;}const mesh=new Mesh();build(mesh);const v=new Float32Array(mesh.a);templates.set(key,v);templateBytes+=v.byteLength;while(templateBytes>32*1024*1024&&templates.size>1){const k=templates.keys().next().value;templateBytes-=templates.get(k).byteLength;templates.delete(k);}return v;}
    const gpuModels=new Map();let gpuBytes=0;
    function drawModel(data,x,z,angle=0,anime=false,lift=0){let item=gpuModels.get(data);if(!item){const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);item={buffer,n:data.length/9};gpuBytes+=data.byteLength;}else gpuModels.delete(data);gpuModels.set(data,item);
      while(gpuBytes>32*1024*1024&&gpuModels.size>1){const [d,v]=gpuModels.entries().next().value;gpuModels.delete(d);gpuBytes-=d.byteLength;gl.deleteBuffer(v.buffer);}
      gl.uniform4f(um,x,z,Math.cos(angle),Math.sin(angle));gl.uniform1f(uy,lift);gl.uniform1f(ua,anime?1:0);buffers(item.buffer);gl.drawArrays(gl.TRIANGLES,0,item.n);
    }
    let frameBuffer=new Float32Array(262144);
    function appendModel(data,offset,x,z,angle=0,nextData=null,blend=0,lift=0){if(offset+data.length>frameBuffer.length){let grown=new Float32Array(Math.max(frameBuffer.length*2,offset+data.length));grown.set(frameBuffer);frameBuffer=grown;}frameBuffer.set(data,offset);if(nextData&&nextData.length===data.length&&blend>0)for(let i=0;i<data.length;i+=9)for(let j=0;j<6;j++)frameBuffer[offset+i+j]+= (nextData[i+j]-data[i+j])*blend;const co=Math.cos(angle),si=Math.sin(angle);for(let i=offset;i<offset+data.length;i+=9){const a=frameBuffer[i],b=frameBuffer[i+2],nx=frameBuffer[i+3],nz=frameBuffer[i+5];frameBuffer[i]=x+a*co+b*si;frameBuffer[i+1]+=lift;frameBuffer[i+2]=z-a*si+b*co;frameBuffer[i+3]=nx*co+nz*si;frameBuffer[i+5]=-nx*si+nz*co;}return offset+data.length;}
    const ctx=overlay.getContext('2d'),smooth=new Map();let buildingHits=[],lastRealm=0,q='high',last=0,camX=160,camZ=100,lastMe=null,lastState=null,ok=true,sceneFog=null,sceneSky=null;
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ok=false;canvas.hidden=true;});canvas.addEventListener('webglcontextrestored',()=>{ok=false;canvas.hidden=true;});
    function buffers(buf){gl.bindBuffer(gl.ARRAY_BUFFER,buf);attrs.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,i*12);});}
    function upload(buf,data){buffers(buf);if((capacity.get(buf)||0)<data.byteLength){const bytes=Math.max(65536,2**Math.ceil(Math.log2(data.byteLength)));gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.DYNAMIC_DRAW);capacity.set(buf,bytes);}if(data.length)gl.bufferSubData(gl.ARRAY_BUFFER,0,data);}
    // Conservative camera-space culling; keep nearby and edge-crossing meshes.
    function visibleModel(x,z,vp,margin=5){const w=vp[3]*x+vp[7]*1.5+vp[11]*z+vp[15];if(w< -margin)return false;const a=vp[0]*x+vp[4]*1.5+vp[8]*z+vp[12],b=vp[1]*x+vp[5]*1.5+vp[9]*z+vp[13];return Math.abs(a)<=Math.max(0,w)*1.25+margin&&Math.abs(b)<=Math.max(0,w)*1.25+margin;}
    function project(p,vp){let [x,y,z]=p,w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];if(w<=0)return null;let a=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w,b=(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w;if(Math.abs(a)>1.15||Math.abs(b)>1.15)return null;return [(a+1)*overlay.width/2,(1-b)*overlay.height/2];}
    function label(p,e,own){if(!p)return;let [x,y]=p;if(own)return;ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.strokeStyle='#152422';ctx.lineWidth=2.5;const text=e.player?e.name+(e.admin?' ADMIN Lv.∞':' Lv.'+e.level+(e.job_name&&e.job!=='novice'?' '+e.job_name:'')):e.name;ctx.strokeText(text,x,y);ctx.fillStyle=own?'#9ef4d7':e.player?'#f6e2af':'#fff0d0';ctx.fillText(text,x,y);let w=['boss','abyss','oblivion','engine'].includes(e.kind)?70:42;ctx.fillStyle='#142323';ctx.fillRect(x-w/2,y+5,w,5);ctx.fillStyle=e.player?'#65d4a1':'#ed7970';ctx.fillRect(x-w/2,y+5,w*clamp(e.hp/e.maxhp,0,1),5);}
    const shadowProgram=gl.createProgram();gl.attachShader(shadowProgram,compile(gl.VERTEX_SHADER,'attribute vec3 pos;attribute vec2 coord;uniform mat4 VP;varying vec2 vUV;void main(){vUV=coord;gl_Position=VP*vec4(pos,1.);}'));gl.attachShader(shadowProgram,compile(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 vUV;void main(){float a=(1.-smoothstep(.12,1.,dot(vUV,vUV)))*.34;gl_FragColor=vec4(.105,.145,.17,a);}'));gl.linkProgram(shadowProgram);const shadowOK=gl.getProgramParameter(shadowProgram,gl.LINK_STATUS),shadowPos=gl.getAttribLocation(shadowProgram,'pos'),shadowUV=gl.getAttribLocation(shadowProgram,'coord'),shadowVP=gl.getUniformLocation(shadowProgram,'VP'),shadowBuffer=gl.createBuffer(),shadowData=new Float32Array(64*6*5);
    function drawShadows(state,own,vp,first,low){
      if(!shadowOK||low)return;let k=0;
      const emit=(x,z,rx,rz)=>{if(k+30>shadowData.length||!visibleModel(x,z,vp,3))return;for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){const xx=x+a*rx,zz=z+b*rz;shadowData[k++]=xx;shadowData[k++]=terrainHeight(xx,zz)+(Math.abs(xx-160)<15&&Math.abs(zz-100)<15?.17:.065);shadowData[k++]=zz;shadowData[k++]=a;shadowData[k++]=b;}};
      if(!first)emit(own.x,own.z,.84,.68);if(Math.hypot(own.x-160,own.z-100)<34){for(const [x,z] of [[155,95],[165.5,95],[150,108],[170,108]])emit(x+1,z-.45,4.2,3.4);emit(160.5,100,2.35,2.1);}
      for(const e of [...state.players,...state.mobs,...(state.npcs||[]),...(state.tutorial?.npcs||[])]){if(e.name===state.me.name||e.unlocked===false)continue;const pos=smooth.get(e.kind?'m:'+e.id:'p:'+e.name),x=pos?.x??e.x/20,z=pos?.z??e.y/20;if(Math.hypot(x-own.x,z-own.z)>26)continue;const r=e.kind?(['boss','abyss','oblivion','engine'].includes(e.kind)?1.7:.95):.72;emit(x,z,r,r*.82);}
      if(!k)return;gl.useProgram(shadowProgram);gl.uniformMatrix4fv(shadowVP,false,vp);gl.bindBuffer(gl.ARRAY_BUFFER,shadowBuffer);gl.bufferData(gl.ARRAY_BUFFER,shadowData.subarray(0,k),gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(shadowPos);gl.vertexAttribPointer(shadowPos,3,gl.FLOAT,false,20,0);gl.enableVertexAttribArray(shadowUV);gl.vertexAttribPointer(shadowUV,2,gl.FLOAT,false,20,12);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,k/5);gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(program);
    }
    let activeArenaVP=null,moving=false;
    function camera(ownX,ownZ,opt,arena=false){
      const yaw=opt?.yaw||0,pitch=opt?.pitch||0,fx=Math.sin(yaw),fz=-Math.cos(yaw),first=opt?.mode==='first',ground=arena?0:terrainHeight(ownX,ownZ),height=(arena?3.25:2.10)+ground;
      if(first)return {eye:[ownX,height,ownZ],center:[ownX+fx*10,height+Math.tan(pitch)*10,ownZ+fz*10],first,angle:Math.atan2(fx,fz),pitch,ground};
      const dist=(arena?8.9:5.25)*(1-(opt?.lite?0:.075)*clamp(opt?.pulse||0,0,1)),tilt=clamp(.20-pitch,.035,.70);let back=dist*Math.cos(tilt);
      // Shorten the camera boom rather than crossing a nearby blocking prop.
      if(!arena&&collisionReady&&!blocked(ownX*20,ownZ*20)){for(let d=1.8;d<back;d+=.35){if(blocked((ownX-fx*d)*20,(ownZ-fz*d)*20)){back=Math.max(1.65,d-.45);break;}}}
      const eyeY=Math.max(height+back*Math.tan(tilt)+(back<2.6?.35:0),arena?0:terrainHeight(ownX-fx*back,ownZ-fz*back)+1.65),aimH=(arena?2.35:1.54)+ground;
      return {eye:[ownX-fx*back,eyeY,ownZ-fz*back],center:[ownX+fx*2.25,aimH+pitch*1.1,ownZ+fz*2.25],first,angle:Math.atan2(fx,fz),pitch,ground};
    }
    function drawHands(e,pose,cam,scale=1){
      // Foreground weapon, using the same articulated geometry; eye position is fixed to the player.
      const model=cached('hands:'+JSON.stringify([e.job,e.gear_family,e.gear_armor_color,e.gear_weapon_color,avatarKey(e),pose,scale]),m=>{m.low=true;weaponRig(m,e,pose,0,true);for(let i=0;i<m.a.length;i+=9){m.a[i]*=scale*.85;m.a[i+1]=(m.a[i+1]+.25)*scale;m.a[i+2]=(m.a[i+2]+.75)*scale;}});
      const n=appendModel(model,0,cam.eye[0],cam.eye[2],cam.angle,null,0,cam.ground||0);
      // Rotate the foreground rig with the eye pitch so the equipped weapon remains visible.
      const fx=Math.sin(cam.angle),fz=Math.cos(cam.angle),sp=Math.sin(cam.pitch||0),cp=Math.cos(cam.pitch||0),ey=cam.eye[1];
      for(let i=0;i<n;i+=9){let dx=frameBuffer[i]-cam.eye[0],dz=frameBuffer[i+2]-cam.eye[2],y=frameBuffer[i+1]-ey,forward=dx*fx+dz*fz,fy=y*cp+forward*sp,fwd=forward*cp-y*sp;frameBuffer[i]+=fx*(fwd-forward);frameBuffer[i+1]=ey+fy;frameBuffer[i+2]+=fz*(fwd-forward);let ny=frameBuffer[i+4],nf=frameBuffer[i+3]*fx+frameBuffer[i+5]*fz,next=nf*cp-ny*sp;frameBuffer[i+3]+=fx*(next-nf);frameBuffer[i+4]=ny*cp+nf*sp;frameBuffer[i+5]+=fz*(next-nf);}
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniform1f(ua,1);upload(handsBuffer,frameBuffer.subarray(0,n));gl.drawArrays(gl.TRIANGLES,0,n/9);
    }
    function renderScale(low,opt){
      const budget=low?480000:opt?.hd?2160000:1220000;
      return Math.min(low?.78:opt?.hd?1.65:1.25,devicePixelRatio||1,Math.sqrt(budget/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
    }
    function draw(state,input,t,opt){if(!ok)return false;
      const dt=clamp((t-last)/1000,0,.06)||.016;last=t;let me=state.me;let mx=me.x/20,mz=me.y/20;
      if(!lastMe||lastMe!==me.name||lastRealm!==state.world.realm||Math.hypot(camX-mx,camZ-mz)>35){camX=mx;camZ=mz;sceneFog=null;sceneSky=null;smooth.clear();lastMe=me.name;lastRealm=state.world.realm;}
      const next=state!==lastState;lastState=state;
      const smoothFactor=1-Math.exp(-dt*12);
      let own=smooth.get('p:'+me.name);if(!own)own={x:mx,z:mz,v:0};
      // Predict movement locally and reconcile with authoritative server snapshots.
      if(next){
        const lag=Math.min(.22,Math.max(0,(state.netDelay||0)/2000)),mv=state.motion||{x:0,y:0};
        const [sx,sy]=walkPosition(me.x,me.y,mv.x*210*lag,mv.y*210*lag,state.world.width,state.world.height);
        const ax=sx/20,az=sy/20,d=Math.hypot(ax-own.x,az-own.z);
        if(d>9||blocked(own.x*20,own.z*20)){own.x=ax;own.z=az;own.ex=own.ez=0;}
        else{own.ex=ax-own.x;own.ez=az-own.z;}
      }
      const dir=Math.max(1,Math.hypot(input.x,input.y)),walking=Math.hypot(input.x,input.y)>.03,prevX=own.x,prevZ=own.z;
      if(own.ex!==undefined){const k=1-Math.exp(-dt*(walking?3.5:10)),ex=own.ex*k,ez=own.ez*k;const [cx,cy]=walkPosition(own.x*20,own.z*20,ex*20,ez*20);own.x=cx/20;own.z=cy/20;own.ex-=ex;own.ez-=ez;}
      const [wx,wy]=walkPosition(own.x*20,own.z*20,input.x/dir*210*dt,input.y/dir*210*dt,state.world.width,state.world.height);own.x=wx/20;own.z=wy/20;
      own.v=Math.hypot(own.x-prevX,own.z-prevZ)/Math.max(dt,.001);moving=own.v>.25;own.frame=gaitFrame(own,Math.hypot(own.x-prevX,own.z-prevZ),dt);smooth.set('p:'+me.name,own);
      camX+=(own.x-camX)*(1-Math.exp(-dt*12));camZ+=(own.z-camZ)*(1-Math.exp(-dt*12));
      const cam=camera(opt?.mode==='first'?own.x:camX,opt?.mode==='first'?own.z:camZ,{...opt,pulse:window.CrazyFX?.skillPulse(me.name,t)||0}),{eye,center}=cam,r=renderScale(q==='low',opt);
      const width=Math.max(1,Math.round(canvas.clientWidth*r)),height=Math.max(1,Math.round(canvas.clientHeight*r));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const vp=matrixMult(perspective(width/height),view(eye,center));
      const sector=sectorAt(own.x,own.z),th=theme(sector),localBiome=sector!==1&&BIOMES[biomeAt(state.world.regions,own.x*20,own.z*20)?.biome],targetFog=localBiome?color(localBiome.fog):th.fog,targetSky=localBiome?color(localBiome.sky):th.sky;sceneFog=sceneFog?mix(sceneFog,targetFog,Math.min(1,dt*4)):targetFog;sceneSky=sceneSky?mix(sceneSky,targetSky,Math.min(1,dt*4)):targetSky;gl.clearColor(...sceneSky,1);gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);drawSky(sceneSky,sceneFog,opt?.yaw,eye,center,sector===1?0:sector===2?.72:sector===3?.36:.57);identityModel();gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,eye);gl.uniform3fv(uf,sceneFog);gl.uniform3fv(ul,th.light);gl.uniform1f(ud,q==='high'?1:0);
      const cX=Math.floor(camX/20),cZ=Math.floor(camZ/20),visibleSectors=new Set(),tiles=[];let newChunks=0;
      for(let z=Math.max(0,cZ-2);z<=Math.min(19,cZ+2);z++)for(let x=Math.max(0,cX-2);x<=Math.min(31,cX+2);x++){visibleSectors.add(sectorAt(x*20,z*20));if(visibleModel(x*20+10,z*20+10,vp,24))tiles.push([x,z]);}
      tiles.sort((a,b)=>Math.hypot(a[0]-cX,a[1]-cZ)-Math.hypot(b[0]-cX,b[1]-cZ));
      for(const [x,z] of tiles){if(!chunks.has(x+':'+z)&&newChunks++>=2)continue;const ch=getChunk(x,z,state.world.regions);buffers(ch.buffer);gl.drawArrays(gl.TRIANGLES,0,ch.count);}
      for(const r of visibleSectors){const land=getLand(r);buffers(land.buffer);gl.drawArrays(gl.TRIANGLES,0,land.count);}
      drawShadows(state,own,vp,cam.first,q==='low');
      let vertexOffset=0;
      for(const n of [...(state.npcs||[]),...(state.tutorial?.npcs||[])]){if(!n.unlocked||Math.hypot(n.x/20-camX,n.y/20-camZ)>31||!visibleModel(n.x/20,n.y/20,vp))continue;const model=cached('npc:'+n.job,m=>playerModel(m,0,0,{job:n.job,gear_family:'common',gear_weapon_color:'#dbba78',gear_armor_color:'#d4a65c'},false,0,0));drawModel(model,n.x/20,n.y/20,0,true,terrainHeight(n.x/20,n.y/20));}
      const labels=[],seen=new Set();
      let ownPose=0,ownEntity=state.players.find(p=>p.name===me.name)||me;
      const entities=[...state.players.map(p=>({...p,player:true})),...state.mobs];for(let e of entities){let id=e.player?'p:'+e.name:'m:'+e.id;seen.add(id);let isOwn=e.player&&e.name===me.name,destX=e.x/20,destZ=e.y/20,p=smooth.get(id);if(!p){p={x:destX,z:destZ,v:0,angle:Math.PI};smooth.set(id,p);}if(!isOwn){const dx=destX-p.x,dz=destZ-p.z;p.v=Math.hypot(dx,dz);if(p.v>.08)p.angle=Math.atan2(dx,dz);const ox=p.x,oz=p.z;if(Math.hypot(dx,dz)>8||blocked(p.x*20,p.z*20)){p.x=destX;p.z=destZ;}else{const [px,py]=walkPosition(p.x*20,p.z*20,dx*smoothFactor*20,dz*smoothFactor*20);p.x=px/20;p.z=py/20;}p.frame=gaitFrame(p,Math.hypot(p.x-ox,p.z-oz),dt);}else if(own.v>.05&&(input.x||input.y)){p.angle=Math.atan2(input.x,input.y);}
        const strike=e.player?window.CrazyFX?.attackPose(e.name,t):null,pose=poseFrame(strike,t);if(e.strike)p.angle=Math.PI-e.strike.aim;else if(strike&&pose)p.angle=strike.angle;else if(isOwn&&(cam.first||own.v<.05))p.angle=cam.angle;
        if(isOwn){ownPose=pose;ownEntity=e;if(cam.first)continue;}
        if(Math.hypot(p.x-camX,p.z-camZ)>43||(!isOwn&&!visibleModel(p.x,p.z,vp,8)))continue;
        const frame=!pose&&p.gait>.12?p.frame||0:0,lod=q==='low'||(!isOwn&&Math.hypot(p.x-camX,p.z-camZ)>8),mid=!lod&&(!!pose||p.gait>.12||!isOwn);
        let model=e.player?cached('p:'+JSON.stringify([e.job,e.gear_family,e.gear_weapon_color,e.gear_armor_color,avatarKey(e),lod,mid,pose,frame,p.gait>.12]),m=>{m.low=lod;m.mid=mid;playerModel(m,0,0,{...e,pose,field:!lod},false,frame*WALK_MS/WALK_FRAMES,p.gait>.12?1:0);}):cached('m:'+e.kind+':'+lod+':'+Math.floor(t/120)%6,m=>{m.low=lod||Math.hypot(p.x-camX,p.z-camZ)>13;monsterModel(m,0,0,{kind:e.kind,id:0},Math.floor(t/120)%6*220);});
        const lift=terrainHeight(p.x,p.z);drawModel(model,p.x,p.z,p.angle||0,true,lift);if(isOwn||Math.hypot(p.x-own.x,p.z-own.z)<19)labels.push([project([p.x,lift+(e.player?2.64:['boss','abyss','oblivion','engine'].includes(e.kind)?3.9:1.65),p.z],vp),e,isOwn]);}
      for(let k of smooth.keys())if(!seen.has(k)&&k!=='p:'+me.name)smooth.delete(k);
      identityModel();if(vertexOffset){gl.uniform1f(ua,1);upload(dynamicBuffer,frameBuffer.subarray(0,vertexOffset));gl.drawArrays(gl.TRIANGLES,0,vertexOffset/9);}
      if(cam.first)drawHands(ownEntity,ownPose,cam);
      ctx.clearRect(0,0,overlay.width,overlay.height);
      if(q!=='low'&&!opt?.lite&&Math.hypot(own.x-160,own.z-100)<23){
        ctx.save();
        for(let i=0;i<66;i++){
          const u=(t*.000105+i*.618034)%1,phase=i*2.4+t*.0013;
          const x=144+(i*17.85)%30+3*u+Math.sin(phase)*.8,z=85+(i*13.71)%30+Math.cos(phase)*.57;
          const pos=project([x,6.7*(1-u)+.24,z],vp);if(!pos)continue;
          const r=clamp(19/Math.max(2,Math.hypot(eye[0]-x,eye[2]-z)),.6,4.4);
          ctx.globalAlpha=.86*Math.sin(u*Math.PI);ctx.fillStyle=i%3?'#fff3cc':'#ffb8c9';
          ctx.beginPath();ctx.ellipse(pos[0],pos[1],r,r*(.16+.4*Math.abs(Math.sin(phase))),phase,0,TAU);ctx.fill();
        }
        ctx.restore();
      }
      for(let [pos,e,own] of labels)label(pos,e,own);
      for(const e of state.mobs)if(e.warning&&Math.hypot(e.x/20-own.x,e.y/20-own.z)<30){ctx.beginPath();let started=false;for(let k=0;k<=32;k++){const a=k*TAU/32,x=e.x/20+Math.cos(a)*7.75,z=e.y/20+Math.sin(a)*7.75,p=project([x,terrainHeight(x,z)+.09,z],vp);if(!p){started=false;continue;}if(started)ctx.lineTo(...p);else{ctx.moveTo(...p);started=true;}}ctx.strokeStyle='#ff745e';ctx.lineWidth=3;ctx.stroke();}

      for(const e of state.mobs)if(e.strike&&Math.hypot(e.x/20-own.x,e.y/20-own.z)<28)window.CrazyFX?.mobSector(ctx,(x,y,h=0)=>project([x/20,h/20+terrainHeight(x/20,y/20),y/20],vp),e.x,e.y,e.strike,.66);
      window.CrazyFX?.draw(ctx,(x,y,h=0)=>project([x/20,h/20+terrainHeight(x/20,y/20),y/20],vp),t,q==='low');
      // World names and actionable shop/guild labels.
      buildingHits=[];const nav=[...Object.values(offsets).map(([x,z])=>[155+x,95+z,'상점','shop']),...state.world.regions.map(r=>[r.x/20,r.y/20,r.name,null]),...[...(state.npcs||[]),...(state.tutorial?.npcs||[])].filter(n=>n.unlocked).map(n=>[n.x/20,n.y/20,(state.tutorial?.target?.id===n.id?'◆ ':n.progress!==null&&n.progress>=n.goal?'? ':'! ')+n.name,'npc:'+n.id])];for(let [x,z,name,hit] of nav){if(Math.hypot(x-camX,z-camZ)>40)continue;let p=project([x,4+terrainHeight(x,z),z],vp);if(p){ctx.textAlign='center';ctx.font='700 14px system-ui';ctx.fillStyle='#e9d7a1';ctx.strokeStyle='#182622';ctx.lineWidth=3;ctx.strokeText(name,...p);ctx.fillText(name,...p);if(hit)buildingHits.push({x:p[0],y:p[1],hit});}}
      return true;
    }
    const arenaBuffers=new Map();
    function drawArena(match,me,positions,t,low,opt,poses){
      if(!ok)return false;
      const key=!!match.divine;if(!arenaBuffers.has(key)){const vertices=new Float32Array(arenaArchitecture(key).a),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);arenaBuffers.set(key,{buffer,count:vertices.length/9});}
      const scale=renderScale(low,opt),width=Math.max(1,Math.round(canvas.clientWidth*scale)),height=Math.max(1,Math.round(canvas.clientHeight*scale));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const self=match.fighters.find(f=>f.name===me.name)||match.fighters[0],selfPos=positions.get(self.name)||self,[sx,,sz]=arenaPoint(selfPos.x,selfPos.y),cam=camera(sx,sz,opt,true),vp=matrixMult(perspective(width/height),view(cam.eye,cam.center));activeArenaVP=vp;moving=!!selfPos.moving;
      gl.viewport(0,0,width,height);gl.clearColor(...color(key?'#18152c':'#202b40'),1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);if(!low)drawSky(color(key?'#4b4168':'#56778c'),color(key?'#302641':'#354359'),opt?.yaw,cam.eye,cam.center,key?.98:.80);identityModel();gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,cam.eye);gl.uniform3fv(uf,color(key?'#302641':'#354359'));gl.uniform3fv(ul,[-.45,.88,.4]);gl.uniform1f(ud,low?0:1);
      const scene=arenaBuffers.get(key);buffers(scene.buffer);gl.drawArrays(gl.TRIANGLES,0,scene.count);
      let offset=0,ownPose=0;for(const f of match.fighters){const pos=positions.get(f.name)||f,[x,,z]=arenaPoint(pos.x,pos.y),own=f.name===me.name,frame0=pos.moving?Math.floor((pos.phase||0)*WALK_FRAMES)%WALK_FRAMES:0,boss=key&&f.npc,other=match.fighters.find(g=>g.name!==f.name),strike=poses?.get(f.name),pose=poseFrame(strike,t),frame=pose?0:frame0,angle=strike&&pose?strike.angle:own?cam.angle:Math.atan2(other.x-f.x,other.y-f.y);
        if(own){ownPose=pose;if(cam.first)continue;}
        const model=cached('arena:'+JSON.stringify([f.job,f.gear_family,f.gear_armor_color,f.gear_weapon_color,avatarKey(f),pose,!!pos.moving,frame,boss,low]),m=>{m.low=low;playerModel(m,0,0,{...f,pose,gear_family:f.gear_family||f.job},false,frame*WALK_MS/WALK_FRAMES,pos.moving?1:0);const scale=boss?2.3:1.65;for(let i=0;i<m.a.length;i+=9){m.a[i]*=scale;m.a[i+1]*=scale;m.a[i+2]*=scale;}});
        drawModel(model,x,z,angle,true);
      }
      identityModel();if(cam.first)drawHands({...self,gear_family:self.gear_family||self.job},ownPose,cam,1.65);buildingHits=[];return true;
    }
    function drawPreview(e,angle=0,closeup=false){
      if(!ok)return false;const width=canvas.width,height=canvas.height,eye=[Math.sin(angle)*4.8,closeup?2.24:1.85,Math.cos(angle)*4.8],half=closeup?.43:1.43,vp=matrixMult(new Float32Array([1/(half*width/height),0,0,0,0,1/half,0,0,0,0,-2/40,0,0,0,-1,1]),view(eye,[0,closeup?2.04:1.24,0]));
      gl.viewport(0,0,width,height);gl.clearColor(.11,.17,.24,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);drawSky([.21,.31,.43],[.08,.13,.22],angle,eye,[0,closeup?2.04:1.24,0],.85);identityModel();gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,eye);gl.uniform3fv(uf,[.12,.18,.25]);gl.uniform3fv(ul,[-.48,.85,.42]);gl.uniform1f(ud,1);
      const model=cached('preview:'+JSON.stringify([avatarKey(e),e.job,e.gear_family,e.gear_armor_color,e.gear_weapon_color,e.pose||0]),m=>{playerModel(m,0,0,e,false,0,0);m.cyl(0,-.16,0,.86,.86,.13,color('#33435c'),24);m.ring(0,-.025,0,.83,.065,C.gold,32);});drawModel(model,0,0,0,true);return true;
    }
    return {draw,drawArena,drawPreview,isMoving:()=>moving,projectArena(x,y,h=0){return activeArenaVP?project(arenaPoint(x,y,h),activeArenaVP):arenaProject(x,y,h);},setQuality(v){q=v;},hitBuilding(e){if(!ok)return null;const r=overlay.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*overlay.width,y=(e.clientY-r.top)/r.height*overlay.height;return buildingHits.find(p=>Math.abs(x-p.x)<40&&Math.abs(y-p.y)<45)?.hit;}};
  }catch(e){console.warn('3D not available',e);return null;}}
  return {create,weaponKind,poseFrame,BIOMES,biomeAt,arenaProject,AVATAR_DEFAULT,AVATAR_COLORS,avatarKey,paintAvatar,sprite,walkPosition,nearbyColliders,shapeBlocked,collisionPolygon};
})();
