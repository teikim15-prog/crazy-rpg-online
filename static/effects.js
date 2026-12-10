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
    const t=ac.currentTime+delay,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(Math.max(20,f),t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+dur);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,amp),t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(bus);o.start(t);o.stop(t+dur+.03);
  }
  function burst(dur,amp=.1,freq=1200,delay=0){
    if(!ac||ac.state!=='running'||!enabled||!noise)return;
    const t=ac.currentTime+delay,n=ac.createBufferSource(),g=ac.createGain(),filter=ac.createBiquadFilter();n.buffer=noise;filter.type='lowpass';filter.frequency.setValueAtTime(freq,t);filter.frequency.exponentialRampToValueAtTime(Math.max(100,freq*.28),t+dur);g.gain.setValueAtTime(Math.max(.0002,amp),t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);n.connect(filter);filter.connect(g);g.connect(master);n.start(t);n.stop(t+dur);
  }
  function sound(e,atten=1){
    if(!enabled||!ac||ac.state!=='running')return;const t=now(),k=e.kind;
    const min=k==='hit'?70:k==='hurt'?100:k==='attack'?65:k==='defeat'?120:40;
    if(t-(lastSound[k]||-10000)<min)return;lastSound[k]=t;
    const a=clamp(atten,.05,1);
    switch(k){
      case 'attack':burst(.16,.16*a,2300);tone(270,90,.15,.08*a,'triangle');break;
      case 'skill':{if(e.ranker){burst(.45,.24*a,700);tone(55,28,.55,.23*a,'triangle');tone(880,110,.6,.13*a,'sawtooth',.12);break;}const j=advanced[e.job]||e.job;if(j==='mage'||j==='chronomancer'||j==='chaos'){tone(210,880,.28,.12*a,'triangle');tone(660,120,.36,.1*a,'triangle',.09);burst(.28,.18*a,1800,.12);}else if(j==='archer'){for(let i=0;i<(e.arrow?Math.min(e.hits,12):3);i++)tone(1100,220,.15,.09*a,'triangle',i*.055);burst(.22,.07*a,2500);}else if(j==='priest'||j==='paladin'){[523,659,784].forEach((f,i)=>tone(f,f*1.1,.48,.1*a,'sine',i*.07));}else{burst(.3,.21*a,2000);tone(120,38,.34,.18*a,'triangle');tone(430,110,.24,.09*a,'sawtooth',.05);}break;}
      case 'hit':burst(.09,.11*a,1250);tone(e.critical?150:100,43,.14,.12*a,'triangle');break;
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
  function reset(){setBattle(null);active.length=0;seen.clear();order.length=0;realm=0;lastSound={};}
  function ingest(events,me,world){
    if(!world||!me||!Array.isArray(events))return;
    if(realm!==world.realm){active.length=0;realm=world.realm;}
    for(const e of events){if(seen.has(e.id))continue;seen.add(e.id);order.push(e.id);if(order.length>700)seen.delete(order.shift());if(e.realm!==realm||e.age>1.5)continue;
      const dist=Math.hypot(e.x-me.x,e.y-me.y);if(dist>850)continue;
      const dur={attack:350,skill:850,hit:680,hurt:700,defeat:900,heal:850,level:1300,quest:1250,portal:1100,warning:1400,bossblast:800,purchase:550}[e.kind]||600;
      active.push({...e,start:now()-Math.min((e.age||0)*1000,180),dur,seed:e.id*2.399963});
      if(active.length>100)active.shift();sound(e,e.actor===me.name?1:clamp(1-dist/850,.08,.7));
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
    for(let i=active.length-1;i>=0;i--){const e=active[i];if(e.actor===actor&&(e.kind==='attack'||e.kind==='skill')&&t-e.start<320)return {start:e.start,angle:Math.atan2((e.tx??e.x)-e.x,(e.ty??e.y)-e.y)};}
    return null;
  }
  // Straight projectile and small impact streaks; no circular basic-attack marker.
  function weaponEffect(ctx,project,e,age,fade){
    const kind=window.CrazyWorld3D?.weaponKind({gear_family:e.weapon_family,job:e.job})||'sword',dx=(e.tx??e.x)-e.x,dy=(e.ty??e.y)-e.y,d=Math.hypot(dx,dy)||1;
    if(kind==='bow'||kind==='staff'){const u=clamp(age*1.7,0,1),x=e.x+dx*u,y=e.y+dy*u,tail=kind==='bow'?30:18;line(ctx,[project(x-dx/d*tail,y-dy/d*tail,27),project(x,y,27)],kind==='bow'?'#ffebbc':'#a8e9ff',kind==='bow'?3:6,fade);}
    else if(age>.16&&age<.65){const u=clamp((age-.16)/.49,0,1),dist=Math.min(30,d*.35),x=e.x+dx/d*dist,y=e.y+dy/d*dist,half=16*(1-u);line(ctx,[project(x-dy/d*half,y+dx/d*half,32+u*12),project(x+dy/d*half,y-dx/d*half,22)],'#ffedaf',2,fade*.6);}
  }
  function draw(ctx,project,t,low=false){
    for(let i=active.length-1;i>=0;i--)if(t-active[i].start>active[i].dur)active.splice(i,1);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    for(const e of active){const age=clamp((t-e.start)/e.dur,0,1),fade=1-age,p=project(e.x,e.y,0);if(!p)continue;const job=advanced[e.job]||e.job;let c=e.ranker?'#cf8cff':colors[job]||'#f9dc91',r=e.radius||100;
      if(e.kind==='attack'){weaponEffect(ctx,project,e,age,fade);}
      else if(e.kind==='skill'||e.kind==='bossblast'){if(e.kind==='bossblast')c='#ff624c';const rr=r*(.23+.77*age),kind=window.CrazyWorld3D?.weaponKind({gear_family:e.weapon_family,job:e.job});if(e.kind==='bossblast'||e.ranker||kind==='staff'){ring(ctx,project,e,rr,c,7*fade+2,fade,6);particles(ctx,project,e,r,c,age,fade,low?8:20);}else weaponEffect(ctx,project,e,age,fade);
        if(!low&&['mage','chronomancer','chaos','dragonknight','archer'].includes(job)){for(let j=0;j<8;j++){let a=e.seed+j*Math.PI/4,xx=e.x+Math.cos(a)*rr*.7,yy=e.y+Math.sin(a)*rr*.7;line(ctx,[project(xx,yy,100*(1-age)),project(xx,yy,0)],j%2?'#fff':c,3,fade*.8);}}
        if(!low&&e.kind==='skill'){
          if(['priest','paladin'].includes(job)){ring(ctx,project,e,rr*.55,'#fcffcb',4,fade,70);for(let j=0;j<4;j++){const a=j*Math.PI/2;line(ctx,[project(e.x+Math.cos(a)*rr*.7,e.y+Math.sin(a)*rr*.7,0),project(e.x+Math.cos(a)*rr*.7,e.y+Math.sin(a)*rr*.7,80*(1-age))],'#f8ffbf',4,fade);}}
          if(job==='archer'){for(let j=0;j<12;j++){const a=e.seed+j*2.4,x=e.x+Math.cos(a)*rr*.8,y=e.y+Math.sin(a)*rr*.8;line(ctx,[project(x-20,y-20,130*(1-age)+20),project(x,y,0)],'#e0ffd2',2,fade);}}
        }
        if(e.arrow){const dx=e.tx-e.x,dy=e.ty-e.y,d=Math.hypot(dx,dy)||1;for(let i=0;i<Math.min(e.hits,12);i++){const u=clamp(age*2.3-i*.12,0,1),offset=(i-(e.hits-1)/2)*12,x=e.x+dx*u-dy/d*offset,y=e.y+dy*u+dx/d*offset;line(ctx,[project(x-dx/d*45,y-dy/d*45,25),project(x,y,25)],'#efffb1',4,fade);}}
        if(e.label)text(ctx,project(e.x,e.y,75+age*40),e.label,c,18,fade);}
      else if(e.kind==='hit'||e.kind==='hurt'||e.kind==='heal'){const col=e.kind==='hurt'?'#ff766b':e.kind==='heal'?'#87ffb4':e.critical?'#ffdc66':'#fff5d5';const prefix=e.kind==='heal'?'+':e.kind==='hurt'?'-':'';particles(ctx,project,e,65,col,age,fade,low?5:13);text(ctx,project(e.x,e.y,55+age*58),prefix+e.amount,col,e.critical?23:17,Math.min(1,fade*2));if(e.kind==='heal')ring(ctx,project,e,35+age*70,col,4,fade,5);}
      else if(e.kind==='level'||e.kind==='quest'||e.kind==='portal'||e.kind==='defeat'){c=e.kind==='portal'?'#b894ff':e.kind==='level'||e.kind==='quest'?'#ffe56d':'#ffc890';ring(ctx,project,e,30+age*120,c,5,fade,6);ring(ctx,project,e,40+age*55,c,3,fade,age*100);particles(ctx,project,e,100,c,age,fade,low?8:24);if(e.kind==='level'||e.kind==='quest')text(ctx,project(e.x,e.y,100+age*40),e.label|| (e.kind==='level'?'LEVEL UP!':'QUEST CLEAR!'),c,19,fade);}
      else if(e.kind==='warning'){ring(ctx,project,e,r,'#ff6655',4+Math.sin(age*18)*2,.8,3);}
      else if(e.kind==='purchase'){particles(ctx,project,e,40,'#ffdb8a',age,fade,8);}
    }ctx.restore();
  }
  return {unlock,toggle,setVolume,setMusic,setBattle,reset,ingest,tick,draw,attackPose,arenaSound:e=>sound(e.kind==='blast'?{...e,kind:'bossblast'}:e,1),ui:()=>sound({kind:'ui'},.8),status:()=>ac?.state||'off'};
})();
