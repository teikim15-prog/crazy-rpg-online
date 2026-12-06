'use strict';
window.CrazyWorld3D = (() => {
  const TAU=Math.PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>mul(a,1/(Math.hypot(...a)||1));
  function matrixMult(a,b){const out=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];return out;}
  function perspective(aspect){let f=1/Math.tan(Math.PI/4.8),n=.1,z=180;return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0]);}
  function view(eye,center){let z=norm(sub(eye,center)),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);}
  function color(h){return [parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];}
  const C={grass:color('#476d39'),soil:color('#9b8664'),stone:color('#9a9e91'),wall:color('#b9b09a'),roof:color('#754738'),wood:color('#6d4b34'),leaf:color('#365f38'),leaf2:color('#507744'),metal:color('#9eacba'),gold:color('#c9a052'),dark:color('#313a40'),blue:color('#2a5f88'),red:color('#8b3635'),skin:color('#d5a481'),slime:color('#6cae4b'),monster:color('#ae824e'),chicken:color('#d4c7a1'),boss:color('#642b31')};
  const THEMES={
    1:{ground:color('#476d39'),road:color('#a38b65'),fog:color('#738c73'),sky:color('#9bb7a3'),light:[-.46,.83,.37],accent:color('#e6c37b'),stone:color('#9a9e91'),tint:.10},
    2:{ground:color('#262746'),road:color('#504b70'),fog:color('#46416e'),sky:color('#302947'),light:[.5,.75,-.4],accent:color('#bf8dff'),stone:color('#3c3859'),tint:.53},
    3:{ground:color('#8bafb0'),road:color('#e5dcb7'),fog:color('#a4cbdc'),sky:color('#b6dce9'),light:[-.65,.9,.2],accent:color('#fff1ae'),stone:color('#e0e4dc'),tint:.47}
  };
  const theme=realm=>THEMES[realm]||THEMES[1],mix=(a,b,k)=>a.map((v,i)=>v*(1-k)+b[i]*k);
  function crystal(m,x,y,z,r,h,co){m.cyl(x,y,z,r*.55,r,h*.24,mul(co,.72),5);m.cyl(x,y+h*.24,z,r,.83*r,h*.46,co,5);m.cyl(x,y+h*.7,z,.83*r,0,h*.30,mix(co,[1,1,1],.34),5);}
  let seed=174;const rng=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  class Mesh {
    constructor(){this.a=[];}
    tri(a,b,c,col,n){n=n||norm(cross(sub(b,a),sub(c,a)));for(let v of [a,b,c])this.a.push(...v,...n,...col);}
    quad(a,b,c,d,col,n){this.tri(a,b,c,col,n);this.tri(a,c,d,col,n);}
    box(x,y,z,w,h,d,col,angle=0){const t=(a,b,c)=>[x+a*Math.cos(angle)+c*Math.sin(angle),y+b,z-a*Math.sin(angle)+c*Math.cos(angle)];const p=[t(-w/2,0,-d/2),t(w/2,0,-d/2),t(w/2,0,d/2),t(-w/2,0,d/2),t(-w/2,h,-d/2),t(w/2,h,-d/2),t(w/2,h,d/2),t(-w/2,h,d/2)];for(const [a,b,c,d] of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])this.quad(p[a],p[b],p[c],p[d],col);}
    ell(x,y,z,rx,ry,rz,col,segments=8,rings=5){let point=(a,b)=>[x+rx*Math.sin(b)*Math.cos(a),y+ry*Math.cos(b),z+rz*Math.sin(b)*Math.sin(a)];for(let k=0;k<rings;k++){let b=k*Math.PI/rings,b2=(k+1)*Math.PI/rings;for(let j=0;j<segments;j++){let a=j*TAU/segments,a2=(j+1)*TAU/segments;this.quad(point(a,b),point(a2,b),point(a2,b2),point(a,b2),col);}}}
    cyl(x,y,z,r1,r2,h,col,n=9){let p=(a,r,dy)=>[x+Math.cos(a)*r,y+dy,z+Math.sin(a)*r];for(let j=0;j<n;j++){let a=j*TAU/n,b=(j+1)*TAU/n;this.quad(p(a,r1,0),p(b,r1,0),p(b,r2,h),p(a,r2,h),col);this.tri([x,y+h,z],p(b,r2,h),p(a,r2,h),col,[0,1,0]);}}
    roof(x,y,z,w,d,h,col){let a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2],f=[x,y+h,z-d/2],g=[x,y+h,z+d/2];this.quad(a,f,g,e,col);this.quad(f,b,c,g,col);this.tri(a,b,f,C.wall);this.tri(e,g,c,C.wall);}
    disc(x,y,z,rx,rz,col,segments=18){for(let j=0;j<segments;j++){let a=j*TAU/segments,b=(j+1)*TAU/segments;this.tri([x,y,z],[x+Math.cos(b)*rx,y,z+Math.sin(b)*rz],[x+Math.cos(a)*rx,y,z+Math.sin(a)*rz],col,[0,1,0]);}}
    ring(x,y,z,r,w,col,n=36){for(let i=0;i<n;i++){let a=i*TAU/n,b=(i+1)*TAU/n;let p=(a,r)=>[x+Math.cos(a)*r,y,z+Math.sin(a)*r];this.quad(p(a,r),p(b,r),p(b,r-w),p(a,r-w),col,[0,1,0]);}}
  }
  function terrainChunk(cx,cz,regions,realm=1){const th=theme(realm),m=new Mesh(),x0=cx*20,z0=cz*20;seed=((cx+1)*73856093^(cz+1)*19349663)>>>0;
    const region=(x,z)=>regions.find(r=>x*20>=r.bounds[0]&&x*20<=r.bounds[1]&&z*20>=r.bounds[2]&&z*20<=r.bounds[3]);
    const flat=(x,z,w,d,co,y=.015)=>m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],co,[0,1,0]);
    for(let z=z0;z<Math.min(z0+20,200);z+=4)for(let x=x0;x<Math.min(x0+20,320);x+=4){let r=region(x+2,z+2),co=mul(r?mix(color(r.color),th.ground,th.tint):th.ground,.86+rng()*.24);flat(x+2,z+2,4,4,co,0);}
    if(x0<=160&&x0+20>=160)flat(160,z0+10,2,20,th.road,.025);
    if(z0<=100&&z0+20>=100)flat(x0+10,100,20,2,th.road,.026);
    const tree=(x,z,h,co)=>{m.cyl(x,0,z,.27,.13,h*.65,C.wood,6);for(let k=0;k<3;k++)m.cyl(x,h*(.27+k*.19),z,1.3-k*.24,.06,h*.44,k%2?co:mul(co,.77),7);};
    for(let i=0;i<10;i++){let x=x0+1+rng()*18,z=z0+1+rng()*18,r=region(x,z),kind=r?.id||'wild';kind=({astral:'slime',ruin:'guardian',beast:'wolf',knight:'guardian',shadow:'wolf',titan:'golem',frost:'ice',inferno:'fire',wyrm:'dragon',abyss:'boss',nebula:'slime',crystal:'guardian',storm:'wolf',sanctum:'guardian',void:'wolf',meteor:'golem',eternal:'ice',eclipse:'fire',celestial:'dragon',oblivion:'boss'})[kind]||kind;if(Math.abs(x-160)<16&&Math.abs(z-100)<16||Math.abs(x-160)<2||Math.abs(z-100)<2||Math.hypot(x-295,z-32.5)<13||r&&Math.hypot(x-r.x/20,z-r.y/20)<4)continue;
      if(realm===2){const base=r?mix(color(r.color),th.accent,.65):th.accent, h=2.5+rng()*3.8;
        if(i%3===0){m.cyl(x,0,z,1.2,.92,.45,th.stone,6);m.cyl(x,.45,z,.8,.45,h*.63,th.stone,6);crystal(m,x,.45+h*.63,z,.5,h*.5,base);}
        else{m.disc(x,.035,z,1.7,1.5,mul(th.ground,.72),12);crystal(m,x,0,z,.65+rng()*.6,h,base);crystal(m,x+1.05,0,z-.5,.45,h*.49,mix(base,th.accent,.4));}
      }else if(realm===3){const base=r?mix(color(r.color),color('#d3f5f0'),.68):color('#d3f5f0'),h=2.7+rng()*3.5;
        if(i%3===0){m.box(x,0,z,1.7,.25,1.7,th.stone);m.cyl(x,.25,z,.58,.48,h*.73,th.stone,8);m.cyl(x,.25+h*.73,z,.72,.72,.22,C.gold,8);crystal(m,x,.65+h*.73,z,.58,h*.36,th.accent);}
        else{m.disc(x,.04,z,1.6,1.6,mul(th.ground,.83),12);m.ring(x,.05,z,1.5,.13,th.accent,18);crystal(m,x,.65,z,.64+rng()*.4,h,base);}
      }else if(['golem','fire','boss','guardian','dragon','wolf'].includes(kind)){let size=.4+rng()*1.6;m.ell(x,size*.25,z,size,size*.9,size*.8,mul(r?color(r.color):C.stone,.65),6,4);if(kind==='fire')m.cyl(x,0,z,.5,.08,2+rng()*2,color('#d97949'),5);}
      else if(kind==='potato'){m.ell(x,.3,z,.48,.36,.45,color('#b99d64'),7,4);m.cyl(x,.5,z,.2,.05,.55,C.leaf,5);}
      else tree(x,z,2.3+rng()*3.0,kind==='ice'?color('#bfdae3'):C.leaf2);
    }return m;
  }
  function landmarks(realm=1){const th=theme(realm),m=new Mesh(),flat=(x,z,w,d,co,y=.03)=>m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],co,[0,1,0]);
    seed=174+realm;
    if(realm!==1){
      const royal=realm===3,stone=th.stone,accent=th.accent;
      flat(160,100,30,30,mul(stone,.78));
      for(let z=85.5;z<115;z+=2.5)for(let x=145.5;x<175;x+=2.5)flat(x,z,2.3,2.3,mul(stone,.86+rng()*.25),.04);
      for(const r of [4,7,13.5])m.ring(160,.056,100,r,.16,accent,48);
      for(let i=0;i<8;i++){let a=i*TAU/8; m.box(160+11*Math.cos(a),.06,100+11*Math.sin(a),2.7,.035,.45,accent,-a);}
      const tower=(x,z)=>{
        m.box(x,0,z,5.1,.35,4.8,mul(stone,.73));m.box(x,.35,z,4,2.7,4,stone);m.box(x,.35,z+2.02,1.05,1.8,.12,mul(th.ground,.54));
        if(royal){for(const dx of [-1.65,1.65])for(const dz of [-1.65,1.65]){m.cyl(x+dx,.35,z+dz,.29,.26,3.25,color('#f8eedc'),8);m.cyl(x+dx,3.6,z+dz,.45,.45,.23,C.gold,8);}m.box(x,3.05,z,4.6,.38,4.6,C.gold);m.cyl(x,3.43,z,2.25,.4,1.15,color('#8fcad1'),12);crystal(m,x,4.7,z,.55,1.55,accent);}
        else{m.cyl(x,3.05,z,2.25,1.35,.9,mul(stone,.82),8);m.cyl(x,3.95,z,1.36,.15,2.5,mul(stone,.63),8);crystal(m,x,6.45,z,.39,1.15,accent);for(const dx of [-1.3,1.3])m.box(x+dx,1.2,z+2.05,.38,1.15,.10,accent);}
      };
      for(const [x,z] of [[155,95],[165.5,95],[150,108],[170,108]])tower(x,z);
      m.cyl(160,.055,100,2.5,2.5,.48,mul(stone,.78),16);m.cyl(160,.535,100,2.1,2.1,.22,accent,16);crystal(m,160,.76,100,1.1,royal?4.8:4.1,royal?color('#b8f4fb'):accent);m.ring(160,2.8,100,2.1,.15,accent,24);
      flat(295,32.5,19,16,mul(stone,.57));for(const r of [3,5,7.9])m.ring(295,.061,32.5,r,.24,accent,40);
      for(let i=0;i<8;i++){const a=i*TAU/8,x=295+Math.cos(a)*9,z=32.5+Math.sin(a)*7;
        m.cyl(x,0,z,.95,.81,.4,stone,8);m.cyl(x,.4,z,.58,.45,royal?5.5:3.7,stone,8);
        crystal(m,x,royal?6.2:4.1,z,.72,royal?2.1:3.6,royal?color('#c9f8ff'):accent);}
      return m;
    }
    flat(160,100,30,30,mul(C.stone,.8));for(let z=85;z<115;z+=1.6)for(let x=145;x<175;x+=2){flat(x,z,1.8,1.45,mul(C.stone,.8+rng()*.3),.04);}
    const house=(x,z,w,d,h)=>{m.box(x,0,z,w,h,d,C.wall);m.roof(x,h,z,w+.5,d+.6,1.8,C.roof);m.box(x,0,z+d/2+.03,.95,1.8,.12,C.wood);for(const side of [-1,1])m.box(x+side*w*.28,h*.42,z+d/2+.05,.65,.8,.1,C.gold);};
    house(155,95,4,4,3);house(165.5,95,4,4,3.2);house(150,108,4,4,3);house(170,108,4,4,3);m.cyl(160,.03,100,1.8,1.8,.3,C.stone,16);m.cyl(160,.33,100,1.63,1.55,.12,color('#367e91'),20);m.cyl(160,.45,100,.3,.25,1.1,C.stone);m.ell(160,1.6,100,.5,.2,.5,color('#72b5c1'),10,4);
    flat(295,32.5,19,16,color('#493744'));m.ring(295,.06,32.5,7,.4,color('#dc845e'));for(let a=0;a<TAU;a+=TAU/8){let x=295+Math.cos(a)*9,z=32.5+Math.sin(a)*7;m.box(x,0,z,1.3,4.5,1.3,C.dark);m.cyl(x,4.5,z,.85,.04,2,color('#8d4758'),7);}
    return m;
  }
  const advanced={berserker:'warrior',swordmaster:'swordsman',archmage:'mage',windranger:'archer',nightblade:'assassin',highpriest:'priest',dragonemperor:'dragonknight',abyssmonarch:'shadowlord',timeoverlord:'chronomancer',celestialguard:'paladin',chaossovereign:'chaos',fatebreaker:'chaos',concept:'chaos'};
  function playerModel(m,x,z,e,own,t,vel){let walk=Math.min(1,vel*4),swing=Math.sin(t*.013)*.21*walk;let co=e.job&&e.job!=='novice'?color(({warrior:'#9d6537',swordsman:'#507da8',mage:'#9369c0',archer:'#648b4c',assassin:'#594766',priest:'#c4b185',dragonknight:'#b85c42',shadowlord:'#755199',chronomancer:'#54a2ae',paladin:'#d5bc65',chaos:'#b652ad'})[advanced[e.job]||e.job]||'#2a5f88'):own?C.blue:C.red;
    m.disc(x,.06,z,.62,.43,color('#293c2d'),16);
    for(let side of [-1,1]){let q=side*swing;m.box(x+side*.17,.08,z+q,.24,.65,.31,C.dark);m.box(x+side*.17,.06,z+q+.08,.26,.16,.43,C.metal);m.ell(x+side*.17,.73,z+q,.15,.17,.16,C.metal,6,3);}
    m.box(x,.70,z,.66,.63,.39,co);m.box(x,.90,z,.54,.36,.44,e.gear_armor_color?color(e.gear_armor_color):C.metal);m.box(x,.73,z,.68,.11,.48,C.gold);m.box(x,.73,z+.26,.18,.16,.08,C.gold);
    m.ell(x,1.40,z,.25,.27,.22,C.skin,9,5);m.ell(x,1.57,z,.28,.22,.25,C.metal,9,5);m.box(x,1.38,z+.23,.4,.12,.06,C.dark);
    m.ell(x-.39,1.20,z,.22,.18,.23,C.metal,7,4);m.ell(x+.39,1.20,z,.22,.18,.23,C.metal,7,4);
    m.box(x-.44,.83,z,.21,.37,.23,C.dark);m.box(x+.44,.83,z,.21,.37,.23,C.dark);
    m.box(x-.46,.71,z+.14,.46,.65,.12,co);m.box(x-.46,.79,z+.23,.08,.42,.04,C.gold);
    const a=e.swing?Math.sin(t*.025)*1.5:.15;
    const wc=e.gear_weapon_color?color(e.gear_weapon_color):C.metal,family=advanced[e.gear_family]||e.gear_family||'common';
    if(['mage','priest','chronomancer'].includes(family)){m.box(x+.62,.25,z+.18,.09,1.40,.09,C.wood,a);m.ell(x+.62,1.72,z+.18,.23,.26,.22,wc,9,5);m.ring(x+.62,1.73,z+.18,.30,.08,C.gold);}
    else if(family==='archer'){for(let k=0;k<8;k++){const ang=-1.25+k*.36;m.ell(x+.60+.32*Math.cos(ang),1.0+.58*Math.sin(ang),z+.18,.07,.12,.08,wc,6,3);}m.box(x+.68,.42,z+.18,.025,1.12,.025,C.gold);}
    else if(family==='assassin'){for(let side of [-1,1]){m.box(x+side*.62,.64,z+.18,.12,.48,.10,wc,a);m.box(x+side*.62,.64,z+.18,.24,.08,.12,C.gold);}}
    else if(family==='dragonknight'){m.box(x+.62,.12,z+.18,.10,1.55,.10,C.wood);m.cyl(x+.62,1.67,z+.18,.23,.02,.60,wc,5);}
    else{const large=['warrior','chaos','admin','paladin','shadowlord'].includes(family);m.box(x+.62,.67,z+.18,large?.23:.12,large?1.12:.83,.12,wc,a);m.box(x+.62,.78,z+.18,large?.50:.40,.10,.12,C.gold,a);m.box(x+.62,.53,z+.18,.12,.25,.12,C.wood,a);}
    if(['#f5a5ff','#f7d9a4','#ff7979'].includes(e.gear_weapon_color)){m.ring(x,.09,z,.98,.08,wc);}
    if(advanced[e.job])m.ring(x,.10,z,1.10,.055,color('#f5d7ff'));
    if(e.swing){m.ring(x,.08,z,3.15,.16,color('#f6d68a'));m.ring(x,.085,z,2.88,.055,color('#f9f0c8'));}if(own)m.ring(x,.075,z,.86,.075,color('#6fe7be'));
  }
  function monsterModel(m,x,z,e,t){let bob=Math.sin(t*.004+(e.id||0))*0.09;let kind=({astral:'slime',ruin:'guardian',beast:'wolf',knight:'guardian',shadow:'wolf',titan:'golem',frost:'ice',inferno:'fire',wyrm:'dragon',abyss:'boss',nebula:'slime',crystal:'guardian',storm:'wolf',sanctum:'guardian',void:'wolf',meteor:'golem',eternal:'ice',eclipse:'fire',celestial:'dragon',oblivion:'boss'})[e.kind]||e.kind;
    const origin=e.kind,second=['astral','ruin','beast','knight','shadow','titan','frost','inferno','wyrm','abyss'].includes(origin),third=['nebula','crystal','storm','sanctum','void','meteor','eternal','eclipse','celestial','oblivion'].includes(origin);
    const firstVertex=m.a.length;
    if(kind==='boss'){m.disc(x,.06,z,1.8,1.25,color('#30312b'));m.ell(x,1.22+bob,z,1.10,1.14,.76,C.boss,12,8);m.ell(x,2.30+bob,z,.79,.65,.68,C.boss,12,7);for(let side of [-1,1]){m.cyl(x+side*.53,2.57,z,.24,.025,.88,C.gold,7);m.ell(x+side*1.12,1.25,z,.38,.80,.40,C.boss,8,5);m.box(x+side*.29,2.33,z+.63,.22,.12,.09,color('#ffb647'));m.box(x+side*.57,0,z,.45,.63,.60,C.dark);}m.ring(x,.08,z,2.05,.14,color('#c9644a'));}
    else if(kind==='guardian'||kind==='ice'||kind==='golem'){m.disc(x,.05,z,.9,.7,C.dark);m.box(x,1.1,z,.85,1.4,.65,color(kind==='ice'?'#86cce2':kind==='golem'?'#b39463':'#62547d'));m.ell(x,1.86,z,.48,.4,.42,color(kind==='ice'?'#c8f3ff':kind==='golem'?'#e0bd82':'#9086b4'),8,5);m.box(x,1.85,z+.4,.6,.12,.07,color('#f8565c'));for(let side of [-1,1]){m.box(x+side*.7,1.1,z,.38,.85,.45,C.metal);m.box(x+side*.27,.1,z,.35,.6,.48,C.dark);}m.box(x+.8,.8,z+.3,.15,1.6,.14,C.metal);}
    else if(kind==='wolf'||kind==='dragon'||kind==='fire'){const co=color(kind==='fire'?'#d85b36':kind==='dragon'?'#876ab9':'#9eafb4');m.ell(x,.8+bob,z,.78,.62,.95,co,9,5);m.ell(x,1.2,z+.65,.43,.45,.45,co,8,5);for(const side of [-1,1]){m.cyl(x+side*.3,1.47,z+.65,.16,.02,.52,C.dark,5);m.box(x+side*.45,0,z-.35,.25,.8,.28,co);m.box(x+side*.45,0,z+.35,.25,.8,.28,co);m.ell(x+side*.19,1.25,z+1,.09,.1,.07,C.gold,6,4);if(kind==='dragon')m.box(x+side*1.0,.9,z,.95,.13,1.2,co,side*.4);}if(kind==='fire')m.ring(x,.1,z,1.05,.18,color('#e49346'));}
    else if(kind==='slime'){m.disc(x,.04,z,.75,.57,color('#293b25'));m.ell(x,.51+bob,z,.70,.49,.63,C.slime,12,7);for(let side of [-1,1])m.ell(x+side*.21,.64+bob,z+.52,.10,.13,.07,C.dark,7,4);m.ell(x-.28,.79+bob,z+.28,.12,.09,.05,color('#a5d987'),6,3);}
    else if(kind==='chicken'){m.disc(x,.04,z,.65,.48,color('#34402b'));m.ell(x,.6+bob,z,.53,.48,.58,C.chicken,8,5);m.ell(x,.99+bob,z+.35,.32,.36,.31,C.chicken,8,5);m.ell(x,1.35+bob,z+.32,.25,.13,.17,C.red,6,3);m.ell(x,1.02+bob,z+.66,.20,.10,.15,C.gold,7,4);for(let side of [-1,1]){m.box(x+side*.15,.06,z,.08,.35,.08,C.gold);m.ell(x+side*.2,1.05+bob,z+.59,.055,.07,.05,C.dark,6,3);}}
    else {m.disc(x,.04,z,.73,.52,color('#303a28'));m.ell(x,.65+bob,z,.67,.73,.54,C.monster,10,6);for(let side of [-1,1]){m.ell(x+side*.25,.84+bob,z+.48,.10,.15,.08,C.dark,7,4);m.ell(x+side*.64,.52,z,.18,.26,.19,C.monster,7,4);}m.box(x,.47+bob,z+.51,.32,.11,.06,C.dark);}
    if(second||third){
      const palette={astral:'#7895df',ruin:'#8178ae',beast:'#68aaa9',knight:'#655b88',shadow:'#554078',titan:'#ae8a92',frost:'#b1dce9',inferno:'#b54a88',wyrm:'#a77ee9',abyss:'#7b408e',nebula:'#a5c7ef',crystal:'#bb90f0',storm:'#83dcea',sanctum:'#e6c868',void:'#796aa7',meteor:'#edaf81',eternal:'#b1e8ed',eclipse:'#e67c9f',celestial:'#c1c5ff',oblivion:'#af69e3'};
      const co=color(palette[origin]),accent=third?color('#fff0b0'):mix(co,color('#d8b4ff'),.6);
      for(let i=firstVertex+6;i<m.a.length;i+=9){const old=m.a.slice(i,i+3);if(Math.max(...old)-Math.min(...old)>.10&&!(old[0]>.85&&old[1]<.45))for(let k=0;k<3;k++)m.a[i+k]=old[k]*.36+co[k]*.64;}
      const big=kind==='boss',h=big?3.45:kind==='slime'?1.13:2.2;
      if(second){for(const side of [-1,1])crystal(m,x+side*(big?.92:.46),h*.62,z-.22,big?.32:.16,big?1.1:.65,accent);}
      else{m.ring(x,h+.15,z,big?1.25:.68,.10,accent,18);for(const side of [-1,1]){m.box(x+side*(big?1.32:.65),h*.55,z-.4,big?.65:.34,.1,big?1.3:.63,accent,side*.5);}}
    }
  }
  function create(canvas,overlay){try{
    const gl=canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});if(!gl)return null;
    const vert='attribute vec3 aPosition;attribute vec3 aNormal;attribute vec3 aColor;uniform mat4 uVP;uniform vec3 uEye;varying vec3 vC;varying vec3 vN;varying vec3 vP;varying float vD;void main(){gl_Position=uVP*vec4(aPosition,1.);vP=aPosition;vC=aColor;vN=aNormal;vD=length(aPosition-uEye);}';
    const frag='precision mediump float;varying vec3 vC;varying vec3 vN;varying vec3 vP;varying float vD;uniform vec3 uFog;uniform vec3 uLight;void main(){vec3 n=normalize(vN);float light=.58+.42*abs(dot(n,normalize(uLight)));float grit=fract(sin(dot(floor(vP.xz*17.),vec2(12.9898,78.233)))*43758.5453);float tex=1.+(grit-.5)*.13;vec3 c=vC*light*tex;float fog=smoothstep(31.,85.,vD);c=mix(c,uFog,fog*.65);gl_FragColor=vec4(c,1.);}';
    function compile(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
    const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vert));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    const attrs=['aPosition','aNormal','aColor'].map(n=>gl.getAttribLocation(program,n));const up=gl.getUniformLocation(program,'uVP'),ue=gl.getUniformLocation(program,'uEye'),uf=gl.getUniformLocation(program,'uFog'),ul=gl.getUniformLocation(program,'uLight');gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.clearColor(.28,.39,.37,1);
    const dynamicBuffer=gl.createBuffer(),lands=new Map();function getLand(realm){if(!lands.has(realm)){const mesh=new Float32Array(landmarks(realm).a),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);lands.set(realm,{buffer,count:mesh.length/9});}return lands.get(realm);}
    const chunks=new Map();function getChunk(cx,cz,regions,realm){const key=realm+':'+cx+':'+cz;if(chunks.has(key)){const item=chunks.get(key);chunks.delete(key);chunks.set(key,item);return item;}const mesh=new Float32Array(terrainChunk(cx,cz,regions,realm).a),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);const item={buffer,count:mesh.length/9};chunks.set(key,item);if(chunks.size>64){const oldest=chunks.keys().next().value;gl.deleteBuffer(chunks.get(oldest).buffer);chunks.delete(oldest);}return item;}
    // Prebuild animation poses once; frame rendering only translates cached vertices.
    const templates=new Map();
    function cached(key,build){if(!templates.has(key)){const mesh=new Mesh();build(mesh);templates.set(key,new Float32Array(mesh.a));if(templates.size>800)templates.delete(templates.keys().next().value);}return templates.get(key);}
    let frameBuffer=new Float32Array(262144);
    function appendModel(data,offset,x,z){if(offset+data.length>frameBuffer.length){let grown=new Float32Array(Math.max(frameBuffer.length*2,offset+data.length));grown.set(frameBuffer);frameBuffer=grown;}frameBuffer.set(data,offset);for(let i=offset;i<offset+data.length;i+=9){frameBuffer[i]+=x;frameBuffer[i+2]+=z;}return offset+data.length;}
    const ctx=overlay.getContext('2d'),smooth=new Map();let buildingHits=[],lastRealm=0,q='high',last=0,camX=160,camZ=100,lastMe=null,lastState=null,ok=true;
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ok=false;canvas.hidden=true;});canvas.addEventListener('webglcontextrestored',()=>{ok=false;canvas.hidden=true;});
    function buffers(buf){gl.bindBuffer(gl.ARRAY_BUFFER,buf);attrs.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,i*12);});}
    function project(p,vp){let [x,y,z]=p,w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];if(w<=0)return null;let a=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w,b=(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w;if(Math.abs(a)>1.15||Math.abs(b)>1.15)return null;return [(a+1)*overlay.width/2,(1-b)*overlay.height/2];}
    function label(p,e,own){if(!p)return;let [x,y]=p;ctx.font='700 13px system-ui';ctx.textAlign='center';ctx.strokeStyle='#152422';ctx.lineWidth=3;const text=e.player?e.name+(e.admin?' ADMIN Lv.∞':' Lv.'+e.level+(e.job_name&&e.job!=='novice'?' '+e.job_name:'')):e.name;ctx.strokeText(text,x,y);ctx.fillStyle=own?'#9ef4d7':e.player?'#f6e2af':'#fff0d0';ctx.fillText(text,x,y);let w=['boss','abyss','oblivion'].includes(e.kind)?70:42;ctx.fillStyle='#142323';ctx.fillRect(x-w/2,y+5,w,5);ctx.fillStyle=e.player?'#65d4a1':'#ed7970';ctx.fillRect(x-w/2,y+5,w*clamp(e.hp/e.maxhp,0,1),5);}
    function draw(state,input,t){if(!ok)return false;
      const dt=clamp((t-last)/1000,0,.06)||.016;last=t;let me=state.me;let mx=me.x/20,mz=me.y/20;
      if(!lastMe||lastMe!==me.name||lastRealm!==state.world.realm){camX=mx;camZ=mz;smooth.clear();lastMe=me.name;lastRealm=state.world.realm;}
      const next=state!==lastState;lastState=state;
      const smoothFactor=1-Math.exp(-dt*12);
      let own=smooth.get('p:'+me.name);if(!own)own={x:mx,z:mz,v:0};
      // Predict movement locally and reconcile with authoritative server snapshots.
      if(next){own.x+=(mx-own.x)*.32;own.z+=(mz-own.z)*.32;}
      const dir=Math.max(1,Math.hypot(input.x,input.y));own.x=clamp(own.x+input.x/dir*10.5*dt,1.25,state.world.width/20-1.25);own.z=clamp(own.z+input.y/dir*10.5*dt,1.25,state.world.height/20-1.25);
      if(!input.x&&!input.y){own.x+=(mx-own.x)*smoothFactor;own.z+=(mz-own.z)*smoothFactor;}if(Math.hypot(own.x-mx,own.z-mz)>6){own.x=mx;own.z=mz;}
      own.v=Math.hypot(input.x,input.y);smooth.set('p:'+me.name,own);
      camX+=(own.x-camX)*(1-Math.exp(-dt*7));camZ+=(own.z-camZ)*(1-Math.exp(-dt*7));
      const eye=[camX,18,camZ+19],center=[camX,0,camZ-1],r=q==='high'?Math.min(1.6,devicePixelRatio||1):.7;
      const width=Math.max(480,Math.round(canvas.clientWidth*r)),height=Math.max(300,Math.round(canvas.clientHeight*r));
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const vp=matrixMult(perspective(width/height),view(eye,center));
      const th=theme(state.world.realm);gl.clearColor(...th.sky,1);gl.viewport(0,0,width,height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.uniformMatrix4fv(up,false,vp);gl.uniform3fv(ue,eye);gl.uniform3fv(uf,th.fog);gl.uniform3fv(ul,th.light);
      const cX=Math.floor(camX/20),cZ=Math.floor(camZ/20);for(let z=Math.max(0,cZ-2);z<=Math.min(9,cZ+2);z++)for(let x=Math.max(0,cX-2);x<=Math.min(15,cX+2);x++){const ch=getChunk(x,z,state.world.regions,state.world.realm);buffers(ch.buffer);gl.drawArrays(gl.TRIANGLES,0,ch.count);}const land=getLand(state.world.realm);buffers(land.buffer);gl.drawArrays(gl.TRIANGLES,0,land.count);
      let vertexOffset=0;const portal=state.world.portal;if(portal&&Math.hypot(portal.x/20-camX,portal.y/20-camZ)<40){let model=cached('portal:'+state.world.realm+':'+portal.enabled,m=>{const col=portal.enabled?th.accent:color('#747984');m.disc(0,.035,0,2,1.7,C.dark);m.ring(0,.08,0,2,.24,col);m.ell(0,2.05,0,1.4,2.0,.25,col,14,8);m.ell(0,2.05,.16,1.05,1.65,.12,portal.enabled?mul(th.accent,.53):color('#313845'),12,8);for(let side of [-1,1])m.cyl(side*1.9,0,0,.35,.24,3.5,C.stone,7);});vertexOffset=appendModel(model,vertexOffset,portal.x/20,portal.y/20);}
      for(const n of (state.npcs||[])){if(!n.unlocked||Math.hypot(n.x/20-camX,n.y/20-camZ)>31)continue;const model=cached('npc:'+n.job,m=>playerModel(m,0,0,{job:n.job,gear_family:'common',gear_weapon_color:'#dbba78',gear_armor_color:'#d4a65c'},false,0,0));vertexOffset=appendModel(model,vertexOffset,n.x/20,n.y/20);}
      const labels=[],seen=new Set();
      const entities=[...state.players.map(p=>({...p,player:true})),...state.mobs];for(let e of entities){let id=e.player?'p:'+e.name:'m:'+e.id;seen.add(id);let isOwn=e.player&&e.name===me.name;let destX=e.x/20,destZ=e.y/20;let p=smooth.get(id);if(!p){p={x:destX,z:destZ,v:0};smooth.set(id,p);}if(!isOwn){p.v=Math.hypot(destX-p.x,destZ-p.z);p.x+=(destX-p.x)*smoothFactor;p.z+=(destZ-p.z)*smoothFactor;}if(Math.hypot(p.x-camX,p.z-camZ)>31)continue;let frame=Math.floor(t/95)%7;
        let model=e.player?cached('p:'+Number(isOwn)+':'+e.job+':'+e.gear_family+':'+e.gear_weapon_color+':'+e.gear_armor_color+':'+Number(!!e.swing)+':'+(p.v>.05?frame:0)+':'+Number(p.v>.05),m=>playerModel(m,0,0,{swing:e.swing,job:e.job,gear_family:e.gear_family,gear_weapon_color:e.gear_weapon_color,gear_armor_color:e.gear_armor_color},isOwn,frame*95,p.v>.05?1:0)):cached('m:'+e.kind+':'+frame,m=>monsterModel(m,0,0,{kind:e.kind,id:0},frame*220));
        vertexOffset=appendModel(model,vertexOffset,p.x,p.z);if(e.warning){let ring=cached('boss-warning',m=>{m.ring(0,.11,0,7.75,.22,color('#ff4a35'));m.ring(0,.12,0,7.4,.11,color('#ff9b72'));});vertexOffset=appendModel(ring,vertexOffset,p.x,p.z);}labels.push([project([p.x,e.player?2.12:['boss','abyss','oblivion'].includes(e.kind)?3.9:1.65,p.z],vp),e,isOwn]);}
      for(let k of smooth.keys())if(!seen.has(k)&&k!=='p:'+me.name)smooth.delete(k);
      buffers(dynamicBuffer);gl.bufferData(gl.ARRAY_BUFFER,frameBuffer.subarray(0,vertexOffset),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,vertexOffset/9);
      ctx.clearRect(0,0,overlay.width,overlay.height);
      for(let [pos,e,own] of labels)label(pos,e,own);
      window.CrazyFX?.draw(ctx,(x,y,h=0)=>project([x/20,h/20,y/20],vp),t,q==='low');
      // World names and actionable shop/guild labels.
      buildingHits=[];const nav=[[155,95,'상점','shop'],[165.5,95,'길드','guild'],[160,92.5,portal?.enabled?'월드 '+portal.destination+' 포탈':'잠긴 포탈','portal'],...state.world.regions.map(r=>[r.x/20,r.y/20,r.name,null]),...(state.npcs||[]).filter(n=>n.unlocked).map(n=>[n.x/20,n.y/20,(n.progress!==null&&n.progress>=n.goal?'? ':'! ')+n.name,'npc:'+n.id])];for(let [x,z,name,hit] of nav){if(Math.hypot(x-camX,z-camZ)>40)continue;let p=project([x,4,z],vp);if(p){ctx.textAlign='center';ctx.font='700 14px system-ui';ctx.fillStyle='#e9d7a1';ctx.strokeStyle='#182622';ctx.lineWidth=3;ctx.strokeText(name,...p);ctx.fillText(name,...p);if(hit)buildingHits.push({x:p[0],y:p[1],hit});}}
      return true;
    }
    return {draw,setQuality(v){q=v;},hitBuilding(e){if(!ok)return null;const r=overlay.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*overlay.width,y=(e.clientY-r.top)/r.height*overlay.height;return buildingHits.find(p=>Math.abs(x-p.x)<40&&Math.abs(y-p.y)<45)?.hit;}};
  }catch(e){console.warn('3D not available',e);return null;}}
  return {create};
})();
