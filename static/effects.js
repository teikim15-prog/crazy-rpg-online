'use strict';
// Original procedural effects, no external assets or downloads.
window.CrazyFX=(()=>{
  const colors={novice:'#f8ca78',warrior:'#ffad50',swordsman:'#7bdfff',mage:'#bb83ff',archer:'#91f596',assassin:'#e660b8',priest:'#ffe9a0',dragonknight:'#ff6746',shadowlord:'#a48fff',chronomancer:'#6ff3ed',paladin:'#ffe35e',chaos:'#ed72ff'};
  const advanced={berserker:'warrior',swordmaster:'swordsman',archmage:'mage',windranger:'archer',nightblade:'assassin',highpriest:'priest',dragonemperor:'dragonknight',abyssmonarch:'shadowlord',timeoverlord:'chronomancer',celestialguard:'paladin',chaossovereign:'chaos',fatebreaker:'chaos',concept:'chaos'};
  const active=[],seen=new Set(),order=[];let realm=0,lastStep=0,lastMusic=0,musicIndex=0,enabled=true,bgm=true,volume=.55,ac=null,master=null,musicGain=null,noise=null,lastSound={};
  const battleTracks={'divine-judgment':'/music/divine-judgment.mp3','end-of-existence':'/music/end-of-existence.mp3'};
  const battleBuffers=new Map();let battle=null,battleSource=null,battleGain=null;
  function updateMusicMix(){
    if(!ac||!musicGain||!battleGain)return;
    musicGain.gain.setTargetAtTime(bgm&&!battleSource?.buffer ? .09 : 0,ac.currentTime,.1);
    battleGain.gain.setTargetAtTime(bgm&&battleSource?.buffer ? .48 : 0,ac.currentTime,.08);
  }
  function stopBattle(){
    if(battleSource){try{battleSource.stop();}catch(e){}battleSource.disconnect();battleSource=null;}
    updateMusicMix();
  }
  function setBattle(match){
    const id=match?.id||null;
    if(id===(battle?.id||null))return;
    stopBattle();battle=id&&battleTracks[match.music]?{id,track:match.music,loading:false,failed:false}:null;
    startBattle();
  }
  function getBattleBuffer(track){
    if(!battleBuffers.has(track)){
      const req=fetch(battleTracks[track]).then(r=>{if(!r.ok)throw Error('OST unavailable');return r.arrayBuffer();}).then(bytes=>ac.decodeAudioData(bytes));
      battleBuffers.set(track,req);req.catch(()=>{if(battleBuffers.get(track)===req)battleBuffers.delete(track);});
    }
    return battleBuffers.get(track);
  }
  function startBattle(){
    if(!battle||battle.failed||battle.loading||battleSource||!bgm||!enabled||!ac||ac.state!=='running')return;
    const current=battle;current.loading=true;
    getBattleBuffer(current.track).then(buffer=>{
      if(battle!==current||!bgm||!enabled||ac.state!=='running')return;
      const source=ac.createBufferSource();source.buffer=buffer;source.loop=true;source.connect(battleGain);source.start();battleSource=source;updateMusicMix();
    }).catch(()=>{if(battle===current)current.failed=true;}).finally(()=>{current.loading=false;});
  }
  const now=()=>performance.now(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function unlock(){
    if(!enabled)return;
    try{if(!ac){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;ac=new Audio();master=ac.createGain();master.gain.value=volume*.65;master.connect(ac.destination);musicGain=ac.createGain();musicGain.gain.value=bgm?.09:0;musicGain.connect(master);battleGain=ac.createGain();battleGain.gain.value=0;battleGain.connect(master);noise=ac.createBuffer(1,Math.floor(ac.sampleRate*.45),ac.sampleRate);const data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;}if(ac.state==='suspended')ac.resume().then(startBattle).catch(()=>{});else startBattle();}catch(e){/* Audio unsupported: visual effects still work. */}
  }
  function toggle(on){enabled=on;if(master)master.gain.setTargetAtTime(on?volume*.65:0,ac.currentTime,.03);if(on)unlock();}
  function setVolume(v){volume=clamp(v,0,1);if(master)master.gain.setTargetAtTime(enabled?volume*.65:0,ac.currentTime,.03);}
  function setMusic(on){bgm=on;updateMusicMix();if(on)startBattle();}
  function tone(f,end,dur,amp=.1,type='sine',delay=0,bus=master){
    if(!ac||ac.state!=='running'||!enabled||!bus)return;
    const t=ac.currentTime+delay,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(Math.max(20,f),t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+dur);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,amp),t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(bus);o.start(t);o.stop(t+dur+.03);o.onended=()=>{o.disconnect();g.disconnect();};
  }
  function burst(dur,amp=.1,freq=1200,delay=0){
    if(!ac||ac.state!=='running'||!enabled||!noise)return;
    const t=ac.currentTime+delay,n=ac.createBufferSource(),g=ac.createGain(),filter=ac.createBiquadFilter();n.buffer=noise;filter.type='lowpass';filter.frequency.setValueAtTime(freq,t);filter.frequency.exponentialRampToValueAtTime(Math.max(100,freq*.28),t+dur);g.gain.setValueAtTime(Math.max(.0002,amp),t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);n.connect(filter);filter.connect(g);g.connect(master);n.start(t);n.stop(t+dur);n.onended=()=>{n.disconnect();filter.disconnect();g.disconnect();};
  }
  // Original, cached PCM weapon sounds. One source per swing instead of a graph of oscillators.
  const clips=new Map(),voices=new Set();
  const weaponKind=e=>window.CrazyWorld3D?.weaponKind({gear_family:e.weapon_family,job:e.job})||'sword';
  function weaponClip(kind,impact){
    const key=kind+':'+impact;if(clips.has(key))return clips.get(key);
    const rate=22050,duration=impact?.18:kind==='staff'?.48:kind==='bow'?.34:kind==='greatsword'?.36:kind==='dagger'?.19:.27;
    const buffer=ac.createBuffer(1,Math.ceil(rate*duration),rate),data=buffer.getChannelData(0);
    let seed=98765,lp=0,phase=0;
    for(let i=0;i<data.length;i++){
      const t=i/rate,u=t/duration,env=Math.sin(Math.PI*u)**.75*(1-u*.62);seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const n=seed/2147483648-1;lp+=((kind==='greatsword'?.065:.21)*(n-lp));const hiss=n-lp;
      let v=0;
      if(impact){const decay=Math.exp(-t*24);v=(.32*lp+.20*hiss)*decay+.28*Math.sin(2*Math.PI*({staff:430,bow:220,sword:124,greatsword:75,dagger:250,spear:170}[kind]||95)*t)*Math.exp(-t*35);if(kind==='sword'||kind==='dagger'||kind==='spear'||kind==='greatsword')v+=.16*Math.sin(2*Math.PI*({sword:1830,greatsword:920,dagger:2480,spear:1450}[kind]||1830)*t)*Math.exp(-t*38);}
      else if(kind==='bow'){phase+=2*Math.PI*(1450-1050*u)/rate;v=.32*Math.sin(phase)*env+.32*hiss*Math.exp(-t*65)+.28*Math.sin(2*Math.PI*180*t)*Math.exp(-t*46);}
      else if(kind==='staff'){phase+=2*Math.PI*(220+1200*Math.sin(Math.PI*u))/rate;v=env*(.28*Math.sin(phase)+.16*Math.sin(phase*1.51)+.09*Math.sin(phase*2.04)+.08*hiss);}
      else {const heavy=kind==='greatsword',quick=kind==='dagger',thrust=kind==='spear';phase+=2*Math.PI*((heavy?190:thrust?510:quick?960:630)*(1-.72*u))/rate;const sweep=quick?.55+.45*Math.cos(u*14):env;v=(heavy?lp*.72:hiss*.47)*env*sweep+.20*Math.sin(phase)*env+.10*Math.sin(phase*3.2)*env*(1-u);}
      data[i]=Math.max(-1,Math.min(1,v*Math.min(1,i/100,(data.length-i)/130)));
    }
    clips.set(key,buffer);return buffer;
  }
  function playWeapon(e,a,impact=false){
    const kind=weaponKind(e);if(voices.size>=10){const oldest=voices.values().next().value;try{oldest.stop();}catch{}voices.delete(oldest);}
    const source=ac.createBufferSource(),gain=ac.createGain();source.buffer=weaponClip(kind,impact);gain.gain.value=a*(impact?.64:.88);source.connect(gain);gain.connect(master);voices.add(source);source.onended=()=>{voices.delete(source);source.disconnect();gain.disconnect();};source.start();
  }
  function sound(e,atten=1){
    if(!enabled||!ac||ac.state!=='running')return;const t=now(),k=e.kind;
    const min=k==='hit'?70:k==='hurt'?100:k==='attack'?65:k==='defeat'?120:40;
    const soundKey=k+':'+(atten>=.95?'self':'near');if(t-(lastSound[soundKey]||-10000)<min)return;lastSound[soundKey]=t;
    const a=clamp(atten,.05,1);
    switch(k){
      case 'attack':playWeapon(e,a);break;
      case 'skill':{playWeapon(e,a*.7);if(e.ranker){burst(.45,.24*a,700);tone(55,28,.55,.23*a,'triangle');tone(880,110,.6,.13*a,'sawtooth',.12);break;}const j=advanced[e.job]||e.job;if(j==='mage'||j==='chronomancer'||j==='chaos'){tone(210,880,.28,.12*a,'triangle');tone(660,120,.36,.1*a,'triangle',.09);burst(.28,.18*a,1800,.12);}else if(j==='archer'){for(let i=0;i<(e.arrow?Math.min(e.hits,4):2);i++)tone(1100,220,.15,.09*a,'triangle',i*.055);burst(.22,.07*a,2500);}else if(j==='priest'||j==='paladin'){[523,659,784].forEach((f,i)=>tone(f,f*1.1,.48,.1*a,'sine',i*.07));}else{burst(.3,.21*a,2000);tone(120,38,.34,.18*a,'triangle');tone(430,110,.24,.09*a,'sawtooth',.05);}break;}
      case 'hit':playWeapon(e,a,true);break;
      case 'hurt':tone(160,48,.24,.12*a,'sawtooth');burst(.15,.08*a,850);break;
      case 'defeat':tone(330,660,.23,.09*a,'triangle');tone(620,220,.3,.07*a,'sine',.09);break;
      case 'heal':[440,554,659].forEach((f,i)=>tone(f,f,.32,.08*a,'sine',i*.045));break;
      case 'level':case 'quest':[392,523,659,784,1047].forEach((f,i)=>tone(f,f,.4,.11*a,'triangle',i*.09));break;
      case 'portal':tone(110,620,.65,.11*a,'sine');tone(510,130,.7,.1*a,'triangle',.13);break;
      case 'warning':tone(180,220,.43,.12*a,'triangle');tone(180,240,.32,.11*a,'triangle',.48);break;
      case 'bossblast':burst(.38,.24*a,900);tone(85,25,.55,.23*a,'triangle');break;
      case 'purchase':tone(660,880,.19,.1*a,'sine');tone(880,1047,.22,.08*a,'sine',.08);break;
      case 'step':burst(.075,.034*a,550);break;
      case 'ui':tone(490,600,.07,.045*a,'sine');break;
    }
  }
  let localAttack=null,lite=false;
  function previewAttack(me,yaw){localAttack={actor:me.name,start:now(),angle:Math.PI-yaw,x:me.x,y:me.y,aim:yaw,field:true,job:me.job,weapon_family:me.gear_family||me.job};sound({kind:'attack',job:me.job,weapon_family:me.gear_family||me.job},.85);}
  function reset(){localAttack=null;setBattle(null);active.length=0;seen.clear();order.length=0;realm=0;lastSound={};}
  function ingest(events,me,world){
    if(!world||!me||!Array.isArray(events))return;
    if(realm!==world.realm){active.length=0;realm=world.realm;}
    for(const e of events){if(seen.has(e.id))continue;seen.add(e.id);order.push(e.id);if(order.length>700)seen.delete(order.shift());if(e.realm!==realm||e.age>1.5)continue;
      const dist=Math.hypot(e.x-me.x,e.y-me.y);if(dist>850)continue;
      const dur={attack:350,skill:850,hit:680,hurt:700,defeat:900,heal:850,level:1300,quest:1250,portal:1100,warning:1400,bossblast:800,purchase:550,mob_strike:220}[e.kind]||600;
      const previewed=e.kind==='attack'&&localAttack?.actor===e.actor&&now()-localAttack.start<700;
      active.push({...e,previewed,start:now()-Math.min((e.age||0)*1000,e.kind==='hit'?55:130),dur,seed:e.id*2.399963});
      if(active.length>48)active.shift();if(!(e.kind==='attack'&&localAttack?.actor===e.actor&&now()-localAttack.start<700))sound(e,e.actor===me.name?1:clamp(1-dist/850,.08,.7));
    }
  }
  function tick(me,movement,t){
    if(!me||document.hidden)return;
    if((movement.x||movement.y)&&t-lastStep>380){lastStep=t;sound({kind:'step'},.65);}
    if(!battleSource&&bgm&&enabled&&ac&&ac.state==='running'&&t-lastMusic>2800){lastMusic=t;const sequence=[[130.81,196,261.63],[110,164.81,220],[146.83,220,293.66],[98,146.83,196]],chord=sequence[musicIndex++%sequence.length];for(let i=0;i<chord.length;i++)tone(chord[i],chord[i],2.75,.13,'sine',i*.16,musicGain);}
  }
  function line(ctx,points,color,width,alpha){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.globalAlpha=alpha;ctx.beginPath();let started=false;for(const p of points){if(!p){started=false;continue;}if(!started){ctx.moveTo(...p);started=true;}else ctx.lineTo(...p);}ctx.stroke();
  }
  function ring(ctx,project,e,r,color,width,alpha,h=0,from=0,span=Math.PI*2){
    const points=[];for(let i=0;i<=30;i++){let a=from+span*i/30;points.push(project(e.x+Math.cos(a)*r,e.y+Math.sin(a)*r,h));}line(ctx,points,color,width,alpha);
  }
  function text(ctx,p,txt,col,size,alpha){if(!p)return;ctx.globalAlpha=alpha;ctx.font='900 '+size+'px system-ui';ctx.textAlign='center';ctx.strokeStyle='#0d1220';ctx.lineWidth=4;ctx.strokeText(txt,p[0],p[1]);ctx.fillStyle=col;ctx.fillText(txt,p[0],p[1]);}
  function particles(ctx,project,e,r,col,age,alpha,count=20){ctx.fillStyle=col;ctx.globalAlpha=alpha;for(let i=0;i<count;i++){let a=e.seed+i*2.399963,rr=r*(.27+(i%7)/8)*age,p=project(e.x+Math.cos(a)*rr,e.y+Math.sin(a)*rr,12+Math.sin(Math.PI*age)*(25+i%5*8));if(!p)continue;let size=(1-age)*3+1;ctx.beginPath();ctx.arc(p[0],p[1],size,0,Math.PI*2);ctx.fill();}}
  function attackPose(actor,t){
    if(localAttack?.actor===actor&&t-localAttack.start<320)return localAttack;
    for(let i=active.length-1;i>=0;i--){const e=active[i];if(e.actor===actor&&((e.kind==='attack'&&!e.previewed)||e.kind==='skill')&&t-e.start<320)return {start:e.start,angle:Math.atan2((e.tx??e.x)-e.x,(e.ty??e.y)-e.y)};}
    return null;
  }
  // Original ink-edged, tapered action ribbons. Visuals only: no range/damage changes.
  function polygon(ctx,points,fill,alpha){if(points.length<3||points.some(p=>!p))return;ctx.globalAlpha=clamp(alpha,0,1);ctx.fillStyle=fill;ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.closePath();ctx.fill();}
  const slashPalettes={sword:['#122a4a','#46d4ff','#e9fcff'],greatsword:['#51253a','#ff9b41','#fff0bd'],dagger:['#34203d','#d77bff','#fff2ff'],spear:['#164140','#6debd8','#d9fff5'],bow:['#345338','#a5ed78','#f5ffdb'],staff:['#312a60','#aa94ff','#e9f5ff']};
  function weaponEffect(ctx,project,e,age,fade,low=false){
    low=low||lite;
    const kind=weaponKind(e),dx=(e.tx??e.x)-e.x,dy=(e.ty??e.y)-e.y,d=Math.hypot(dx,dy)||1,angle=e.field&&Number.isFinite(e.aim)?e.aim-Math.PI/2:Math.atan2(dy,dx),[ink,co,light]=slashPalettes[kind]||slashPalettes.sword;
    if(kind==='bow'||kind==='staff'){
      const count=e.arrow?Math.min(e.hits||1,low?3:7):1;
      for(let i=0;i<count;i++){const u=clamp(age*2.2-i*.085,0,1),o=(i-(count-1)/2)*11,x=e.x+dx*u-dy/d*o,y=e.y+dy*u+dx/d*o,tail=kind==='bow'?44:32,head=project(x,y,28),end=project(x-dx/d*tail,y-dy/d*tail,28);
        if(head&&end){if(!low){glow(ctx,head,co,kind==='staff'?27:14,fade*.7);luminousLine(ctx,[head,end],co,2,fade*.72,false);}const vx=head[0]-end[0],vy=head[1]-end[1],n=Math.hypot(vx,vy)||1,wx=-vy/n*(kind==='bow'?3:7),wy=vx/n*(kind==='bow'?3:7);polygon(ctx,[end,[head[0]+wx,head[1]+wy],head,[head[0]-wx,head[1]-wy]],co,fade*.74);line(ctx,[end,head],light,kind==='bow'?1.8:3,fade);if(!low)polygon(ctx,[[head[0]+wx,head[1]+wy],[head[0]+vx/n*9,head[1]+vy/n*9],[head[0]-wx,head[1]-wy],head],light,fade);}
      }
      return;
    }
    if(age>=.82)return;
    const u=clamp((age-.06)*1.9,0,1),strength=(.42+.58*Math.sin(Math.PI*clamp(age/.88,0,1)))*fade,r=e.field?({greatsword:56,dagger:33,spear:64,sword:44}[kind]||44):kind==='greatsword'?51:kind==='dagger'?23:kind==='spear'?43:36,segments=low?5:12,span=e.field?({greatsword:108,dagger:76,spear:58,sword:94}[kind]||94)*Math.PI/180:kind==='spear'?.42:kind==='dagger'?1.05:1.65;
    // Keep ribbon within the existing attack arc, with a sharply tapered tip and stepped ink edge.
    const outer=[],inner=[],edge=[];for(let i=0;i<=segments;i++){const q=i/segments,t=angle+(q-.5)*span+span*(u-.5)*(e.field?.08:.35),w=Math.sin(Math.PI*q),rr=r*(.76+.24*w),h=24+q*13+(kind==='greatsword'?8:0)*Math.sin(q*Math.PI);outer.push(project(e.x+Math.cos(t)*rr,e.y+Math.sin(t)*rr,h));inner.push(project(e.x+Math.cos(t)*(rr-w*(kind==='greatsword'?15:kind==='spear'?6:9)),e.y+Math.sin(t)*(rr-w*(kind==='greatsword'?15:kind==='spear'?6:9)),h-w*10));edge.push(project(e.x+Math.cos(t)*rr*.985,e.y+Math.sin(t)*rr*.985,h-1));}
    if(!low){
      ctx.save();ctx.globalCompositeOperation='lighter';
      luminousLine(ctx,outer,co,4,strength*.62,false);
      glow(ctx,edge[Math.floor(u*segments)],co,20,strength*.8);ctx.restore();
    }
    polygon(ctx,[...outer,...inner.slice().reverse()],ink,strength*.94);
    polygon(ctx,[...edge,...inner.slice().reverse()],co,strength*.86);
    line(ctx,edge,light,kind==='greatsword'?3.1:2.2,strength);
    if(!low){
      for(let j=0;j<2;j++){const trail=[];for(let i=0;i<=8;i++){const q=i/8,a=angle+(q-.5)*span*.88+span*(u-.5)*(e.field?.08:.35)-j*.12,rr=r*(.68-.12*j)*(.83+.17*Math.sin(q*Math.PI));trail.push(project(e.x+Math.cos(a)*rr,e.y+Math.sin(a)*rr,18+q*14-j*6));}line(ctx,trail,j?co:light,1.3,strength*(j?.40:.58));}
      for(let i=0;i<5;i++){const q=(i+1)/6,a=angle+(q-.5)*span,r0=r*(.67+.24*Math.sin(q*Math.PI)),r1=r0+2+age*7,h=22+q*13;line(ctx,[project(e.x+Math.cos(a)*r0,e.y+Math.sin(a)*r0,h),project(e.x+Math.cos(a)*r1,e.y+Math.sin(a)*r1,h+3)],i%2?co:light,1.4,strength*.72);}
    }
  }
  function impactEffect(ctx,project,e,age,fade,low=false){
    low=low||lite;
    const count=low?4:8,dx=(e.x-(e.sx??e.x)),dy=(e.y-(e.sy??e.y)),base=Math.atan2(dy,dx),seed=e.seed||e.id||0,[ink,col,light]=slashPalettes[weaponKind(e)]||slashPalettes.sword;
    const center=project(e.x,e.y,28);
    if(!low&&center&&age<.58){
      const [x,y]=center,k=age/.58,v=1-k,r=(e.critical?64:43)*(1-v*v),theta=(seed%7)*.41;
      ctx.save();ctx.globalCompositeOperation='lighter';glow(ctx,center,col,44*v,Math.min(.83,v));
      for(let i=0;i<(e.critical?13:8);i++){
        const a=theta+i*2.399963,dx=Math.cos(a),dy=Math.sin(a),len=r*(.68+.14*(i%5)),wide=(i%3===0?3:1.6)*v;
        const point=(f,w)=>[x+dx*len*f-dy*w,y+dy*len*f+dx*w+11*k*k];
        polygon(ctx,[point(.12,0),point(.73,wide),point(1.31,0),point(.73,-wide)],i%3?col:light,v);
      }
      ctx.restore();
    }
    for(let i=0;i<count;i++){const a=base+(i-count/2)*.45+(seed%4)*.16,r=(10+i*4)*age,h=22+Math.sin(Math.PI*age)*(8+i%4*10);line(ctx,[project(e.x+Math.cos(a)*r*.35,e.y+Math.sin(a)*r*.35,h-5),project(e.x+Math.cos(a)*r,e.y+Math.sin(a)*r,h)],i%3===0?light:col,low?1.5:2.5,fade);}
    if(age<.24){ctx.save();ctx.globalCompositeOperation='lighter';glow(ctx,project(e.x,e.y,29),col,low?14:29,fade*(1-age/.24)*.6);ctx.restore();}if(!low&&age<.32){const pt=project(e.x,e.y,30),s=13*(1-age/.32);if(pt){const [x,y]=pt;polygon(ctx,[[x-s*1.8,y+s*.23],[x-s*.22,y-s*.22],[x+s*.30,y-s*1.55],[x+s*.22,y-s*.20],[x+s*1.7,y-s*.38],[x+s*.18,y+s*.20],[x+s*.04,y+s*1.3],[x-s*.20,y+s*.18]],ink,fade*.65);polygon(ctx,[[x-s,y],[x,y-s],[x+s,y],[x,y+s]],light,fade*.8);}}
  }
  // Cached, soft emissive sprites. Light and ribbons are world-projected, not flat HUD icons.
  const glowCache=new Map();
  function glowSprite(col){if(glowCache.has(col))return glowCache.get(col);const cv=document.createElement('canvas');cv.width=cv.height=96;const c=cv.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48);g.addColorStop(0,'#ffffff');g.addColorStop(.15,col);g.addColorStop(.44,col+'65');g.addColorStop(1,col+'00');c.fillStyle=g;c.fillRect(0,0,96,96);glowCache.set(col,cv);return cv;}
  function glow(ctx,p,col,size,alpha){if(!p||!Number.isFinite(size)||size<1)return;ctx.globalAlpha=clamp(alpha,0,1);ctx.drawImage(glowSprite(col),p[0]-size,p[1]-size,size*2,size*2);}
  function luminousLine(ctx,pts,col,w,alpha,low){if(!low)line(ctx,pts,col,w*3.2,alpha*.15);line(ctx,pts,col,w*1.55,alpha*.65);line(ctx,pts,'#fff9e9',Math.max(.8,w*.45),alpha*.88);}
  function skillEffect(ctx,project,e,age,fade,low=false){
    low=low||lite;
    const job=advanced[e.job]||e.job,kind=weaponKind(e),palette=slashPalettes[kind]||slashPalettes.sword,
      col=e.kind==='bossblast'||e.kind==='blast'?'#ff795b':e.ranker?'#dcc4ff':colors[job]||palette[1],
      seed=e.seed||((e.id||1)*2.399963),rad=clamp(e.radius||85,35,205),u=clamp(age,0,1),
      flash=Math.sin(Math.PI*Math.min(u*1.7,1)),alpha=Math.min(1,fade*1.4),n=low?14:30;
    const color=col.length===7?col:palette[1],aim=Math.atan2((e.ty??e.y)-e.y,(e.tx??e.x)-e.x);
    ctx.save();ctx.globalCompositeOperation='lighter';
    const root=project(e.x,e.y,28),edge=project(e.x+rad*.54,e.y,28),size=root&&edge?clamp(Math.hypot(edge[0]-root[0],edge[1]-root[1]),18,142):45;
    glow(ctx,root,color,size*(.7+flash*.55),alpha*.40);
    // Two flowing, rising ribbons: their plane, radius and height vary with the cast.
    const caster=kind==='staff'||e.ranker||['mage','chronomancer','chaos','priest','paladin'].includes(job)||e.kind==='blast'||e.kind==='bossblast';
    const ranged=kind==='bow'||job==='archer';
    const bands=low?1:3;
    for(let b=0;b<bands;b++){const pts=[],outer=[],inner=[],rr=rad*(.34+.58*u)*(1-b*.17);
      for(let i=0;i<=n;i++){const q=i/n,ang=(caster?seed+u*3.7+b*2.1:aim-1.28+u*.8)+q*(caster?Math.PI*1.82:2.24),w=Math.sin(q*Math.PI),r=rr*(.78+.22*w),h=caster?9+(20+b*15)*w+u*25:18+q*22+b*10;
        const p=(r,dh=0)=>project(e.x+Math.cos(ang)*r,e.y+Math.sin(ang)*r,h+dh);
        pts.push(p(r));outer.push(p(r+w*8,4*w));inner.push(p(r-w*(12+b*2),-5*w));
      }
      if(!low)glow(ctx,pts[Math.floor(u*n)],color,24,alpha*.67);
    polygon(ctx,[...outer,...inner.reverse()],color,alpha*.13);luminousLine(ctx,pts,color,low?2.2:3.7,alpha*(.76-b*.12),low);
    }
    if(caster){
      const beams=low?3:7;for(let j=0;j<beams;j++){const a=seed+j*Math.PI*2/beams+u*.9,rr=rad*(.22+.40*u),x=e.x+Math.cos(a)*rr,y=e.y+Math.sin(a)*rr,h=32+Math.sin(Math.PI*u)*(50+(j%3)*18);
        const bottom=project(x,y,4),top=project(x+Math.cos(a)*13,y+Math.sin(a)*13,h);
        luminousLine(ctx,[bottom,top],color,low?1.4:2.3,alpha*.52,low);glow(ctx,top,color,low?9:15,alpha*.43);
      }
    }else if(ranged){const num=low?3:7;for(let i=0;i<num;i++){const a=aim+(i-(num-1)/2)*.13,r=rad*clamp(u*1.8-i*.035,0,1),x=e.x+Math.cos(a)*r,y=e.y+Math.sin(a)*r,h=27+Math.sin(u*Math.PI)*24;const head=project(x,y,h),tail=project(x-Math.cos(a)*34,y-Math.sin(a)*34,h-6);luminousLine(ctx,[tail,head],color,3,alpha,low);glow(ctx,head,color,13,alpha*.72);}}
    // Sparks follow world space; capped by low/high settings.
    const count=low?7:21;for(let i=0;i<count;i++){const a=seed+i*2.399963,r=rad*(.15+(i%7)*.11)*(u*.83+.17),h=12+Math.sin(Math.PI*u)*(18+(i%5)*19),p=project(e.x+Math.cos(a)*r,e.y+Math.sin(a)*r,h),tail=project(e.x+Math.cos(a)*(r-12),e.y+Math.sin(a)*(r-12),h-7);luminousLine(ctx,[tail,p],color,1.2+((i%3)*.5),alpha*.65,true);if(!low&&i%4===0)glow(ctx,p,color,9+4*flash,alpha*.42);}
    ctx.restore();
  }
  function skillPulse(actor,t){for(let i=active.length-1;i>=0;i--){const e=active[i],d=t-e.start;if(e.actor===actor&&e.kind==='skill'&&d>=0&&d<700)return Math.sin(Math.PI*d/700);}return 0;}
  function mobSector(ctx,project,x,y,s,alpha=.7){
    const base=project(x,y,2);if(!base)return;const pts=[base],h=(s.half||40)*Math.PI/180;for(let i=0;i<=12;i++){const a=s.aim-h+2*h*i/12,p=project(x+Math.sin(a)*s.reach,y-Math.cos(a)*s.reach,2);if(!p)return;pts.push(p);}ctx.save();ctx.beginPath();ctx.moveTo(...pts[0]);for(const p of pts.slice(1))ctx.lineTo(...p);ctx.closePath();ctx.globalAlpha=alpha*.28;ctx.fillStyle='#ff3426';ctx.fill();ctx.globalAlpha=alpha;ctx.strokeStyle='#ff8065';ctx.lineWidth=2;ctx.stroke();ctx.restore();
  }
  function draw(ctx,project,t,low=false){
    low=low||lite;
    for(let i=active.length-1;i>=0;i--)if(t-active[i].start>active[i].dur)active.splice(i,1);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    if(localAttack&&t>=localAttack.start&&t-localAttack.start<320&&!['staff','bow'].includes(weaponKind(localAttack))){
      const u=(t-localAttack.start)/320;weaponEffect(ctx,project,localAttack,u,1-u,low);
    }
    for(const e of active){const age=clamp((t-e.start)/e.dur,0,1),fade=1-age,p=project(e.x,e.y,0);if(!p)continue;const job=advanced[e.job]||e.job;let c=e.ranker?'#cf8cff':colors[job]||'#f9dc91',r=e.radius||100;
      if(e.kind==='mob_strike'){mobSector(ctx,project,e.x,e.y,{aim:e.aim,reach:e.radius,half:e.half},fade);}
      else if(e.kind==='attack'){if(e.previewed&&!['staff','bow'].includes(weaponKind(e)))continue;weaponEffect(ctx,project,e,age,fade,low);}
      else if(e.kind==='skill'||e.kind==='bossblast'){skillEffect(ctx,project,e,age,fade,low);if(e.kind==='bossblast')c='#ff624c';const rr=r*(.23+.77*age),kind=window.CrazyWorld3D?.weaponKind({gear_family:e.weapon_family,job:e.job});if(e.kind==='bossblast'||e.ranker||kind==='staff'){ring(ctx,project,e,rr,c,7*fade+2,fade,6);particles(ctx,project,e,r,c,age,fade,low?8:20);}else weaponEffect(ctx,project,e,age,fade,low);
        if(!low&&['mage','chronomancer','chaos','dragonknight','archer'].includes(job)){for(let j=0;j<8;j++){let a=e.seed+j*Math.PI/4,xx=e.x+Math.cos(a)*rr*.7,yy=e.y+Math.sin(a)*rr*.7;line(ctx,[project(xx,yy,100*(1-age)),project(xx,yy,0)],j%2?'#fff':c,3,fade*.8);}}
        if(!low&&e.kind==='skill'){
          if(['priest','paladin'].includes(job)){ring(ctx,project,e,rr*.55,'#fcffcb',4,fade,70);for(let j=0;j<4;j++){const a=j*Math.PI/2;line(ctx,[project(e.x+Math.cos(a)*rr*.7,e.y+Math.sin(a)*rr*.7,0),project(e.x+Math.cos(a)*rr*.7,e.y+Math.sin(a)*rr*.7,80*(1-age))],'#f8ffbf',4,fade);}}
          if(job==='archer'){for(let j=0;j<12;j++){const a=e.seed+j*2.4,x=e.x+Math.cos(a)*rr*.8,y=e.y+Math.sin(a)*rr*.8;line(ctx,[project(x-20,y-20,130*(1-age)+20),project(x,y,0)],'#e0ffd2',2,fade);}}
        }
        if(e.label)text(ctx,project(e.x,e.y,75+age*40),e.label,c,18,fade);}
      else if(e.kind==='hit'||e.kind==='hurt'||e.kind==='heal'){const col=e.kind==='hurt'?'#ff766b':e.kind==='heal'?'#87ffb4':e.critical?'#ffdc66':'#fff5d5';const prefix=e.kind==='heal'?'+':e.kind==='hurt'?'-':'';if(e.kind==='hit')impactEffect(ctx,project,e,age,fade,low);else particles(ctx,project,e,65,col,age,fade,low?4:9);text(ctx,project(e.x,e.y,55+age*58),prefix+e.amount,col,e.critical?23:17,Math.min(1,fade*2));if(e.kind==='heal')ring(ctx,project,e,35+age*70,col,4,fade,5);}
      else if(e.kind==='level'||e.kind==='quest'||e.kind==='portal'||e.kind==='defeat'){c=e.kind==='portal'?'#b894ff':e.kind==='level'||e.kind==='quest'?'#ffe56d':'#ffc890';ring(ctx,project,e,30+age*120,c,5,fade,6);ring(ctx,project,e,40+age*55,c,3,fade,age*100);particles(ctx,project,e,100,c,age,fade,low?8:24);if(e.kind==='level'||e.kind==='quest')text(ctx,project(e.x,e.y,100+age*40),e.label|| (e.kind==='level'?'LEVEL UP!':'QUEST CLEAR!'),c,19,fade);}
      else if(e.kind==='warning'){ring(ctx,project,e,r,'#ff6655',4+Math.sin(age*18)*2,.8,3);}
      else if(e.kind==='purchase'){particles(ctx,project,e,40,'#ffdb8a',age,fade,8);}
    }ctx.restore();
  }
  return {setLite:v=>{lite=!!v},previewAttack,mobSector,unlock,toggle,setVolume,setMusic,setBattle,reset,ingest,tick,draw,attackPose,weaponEffect,impactEffect,skillEffect,skillPulse,arenaSound:e=>{sound(e.kind==='blast'?{...e,kind:'bossblast'}:e,1);if(['attack','skill'].includes(e.kind)&&e.amount>0)sound({...e,kind:'hit'},.9);},ui:()=>sound({kind:'ui'},.8),status:()=>ac?.state||'off'};
})();
