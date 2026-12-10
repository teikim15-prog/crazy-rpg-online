const fs=require('fs'),vm=require('vm'),regions=JSON.parse(require('child_process').execFileSync('python',['-c','import server,json;print(json.dumps(server.OPEN_REGIONS))'],{encoding:'utf8',env:{...process.env, DATABASE_URL:'',RENDER:''}}));
let code=fs.readFileSync('static/world3d.js','utf8');
code=code.replace('return {create,weaponKind,poseFrame,BIOMES,biomeAt,arenaProject,AVATAR_DEFAULT,AVATAR_COLORS,avatarKey,paintAvatar,sprite,walkPosition,nearbyColliders};',`
return {generate(regions){
  let out=[],offset=[0,0];
  function add(x,z,rx,rz,y,h){if(y>1.85||y+h<.24||rx<.22||rz<.22)return;out.push([Math.round((x+offset[0]-rx)*20),Math.round((z+offset[1]-rz)*20),Math.round((x+offset[0]+rx)*20),Math.round((z+offset[1]+rz)*20)]);}
  Mesh.prototype.box=function(x,y,z,w,h,d,c,a=0){add(x,z,(Math.abs(w*Math.cos(a))+Math.abs(d*Math.sin(a)))/2,(Math.abs(w*Math.sin(a))+Math.abs(d*Math.cos(a)))/2,y,h);};
  Mesh.prototype.ell=function(x,y,z,rx,ry,rz){add(x,z,rx,rz,y-ry,ry*2);};
  Mesh.prototype.cyl=function(x,y,z,r1,r2,h){let radius=Math.max(r1,r2);if(y+h>1.85&&r2>r1)radius=r1+(r2-r1)*Math.max(0,1.85-y)/h;add(x,z,radius,radius,y,h);};
  Mesh.prototype.tri=Mesh.prototype.quad=Mesh.prototype.roof=Mesh.prototype.disc=Mesh.prototype.ring=function(){};
  const offsets={1:[0,0],2:[320,0],3:[320,200],4:[0,200]};
  for(let s=1;s<=4;s++){offset=offsets[s];const local=regions.filter(r=>r.sector===s).map(r=>({...r,id:r.biome,x:r.x-offset[0]*20,y:r.y-offset[1]*20,bounds:r.bounds.map((v,i)=>v-offset[i<2?0:1]*20)}));for(let z=0;z<10;z++)for(let x=0;x<16;x++)terrainChunk(x,z,local,s);landmarks(s);}
  // Remove duplicates and boxes entirely enclosed in other boxes within the same local cell.
  const unique=[...new Set(out.map(r=>r.join(',')))].map(s=>s.split(',').map(Number)),cells=new Map();for(const b of unique)for(let x=Math.floor(b[0]/100);x<=Math.floor(b[2]/100);x++)for(let y=Math.floor(b[1]/100);y<=Math.floor(b[3]/100);y++){const k=x+':'+y;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(b);}return unique.filter(r=>!(cells.get(Math.floor(r[0]/100)+':'+Math.floor(r[1]/100))||[]).some(q=>q!==r&&q[0]<=r[0]&&q[1]<=r[1]&&q[2]>=r[2]&&q[3]>=r[3]));
}};
`);
const ctx={window:{}};vm.runInNewContext(code,ctx);const out=ctx.window.CrazyWorld3D.generate(regions);fs.writeFileSync('static/collision.json',JSON.stringify(out));console.log(out.length,fs.statSync('static/collision.json').size);
