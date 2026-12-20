const fs=require('fs'),vm=require('vm'),regions=JSON.parse(require('child_process').execFileSync('python',['-c','import server,json;print(json.dumps(server.OPEN_REGIONS))'],{encoding:'utf8',env:{...process.env, DATABASE_URL:'',RENDER:''}}));
let code=fs.readFileSync('static/world3d.js','utf8');
code=code.replace('return {create,weaponKind,poseFrame,BIOMES,biomeAt,arenaProject,AVATAR_DEFAULT,AVATAR_COLORS,avatarKey,paintAvatar,sprite,walkPosition,nearbyColliders,shapeBlocked};',`
return {generate(regions){
  let out=[],offset=[0,0];
  function add(x,z,rx,rz,y,h,kind=0,extras=[]){if(y>1.75||y+h<.23||rx<.15||rz<.15)return;const a=[Math.floor((x+offset[0]-rx)*20),Math.floor((z+offset[1]-rz)*20),Math.ceil((x+offset[0]+rx)*20),Math.ceil((z+offset[1]+rz)*20)];if(kind)a.push(kind,...extras);out.push(a);}
  Mesh.prototype.box=function(x,y,z,w,h,d,c,a=0){const rx=(Math.abs(w*Math.cos(a))+Math.abs(d*Math.sin(a)))/2,rz=(Math.abs(w*Math.sin(a))+Math.abs(d*Math.cos(a)))/2;if(Math.abs(a)>.001)add(x,z,rx,rz,y,h,2,[(x+offset[0])*20,(z+offset[1])*20,w*10,d*10,Math.round(a*10000)/10000].map(v=>Math.round(v*10000)/10000));else add(x,z,rx,rz,y,h);};
  Mesh.prototype.ell=function(x,y,z,rx,ry,rz){const v=(Math.min(1.75,Math.max(.23,y))-y)/ry,f=Math.sqrt(Math.max(0,1-v*v))*(this.collisionScale||1);add(x,z,rx*f,rz*f,y-ry,ry*2,1);};
  Mesh.prototype.cyl=function(x,y,z,r1,r2,h){let radius=Math.max(r1,r2);if(y+h>1.75&&r2>r1)radius=r1+(r2-r1)*Math.max(0,1.75-y)/h;add(x,z,radius,radius*(this.collisionRatioZ||1),y,h,1);};
  Mesh.prototype.tri=Mesh.prototype.quad=Mesh.prototype.roof=Mesh.prototype.disc=Mesh.prototype.ring=function(){};
  const offsets={1:[0,0],2:[320,0],3:[320,200],4:[0,200]};
  for(let s=1;s<=4;s++){offset=offsets[s];const local=regions.filter(r=>r.sector===s).map(r=>({...r,id:r.biome,x:r.x-offset[0]*20,y:r.y-offset[1]*20,bounds:r.bounds.map((v,i)=>v-offset[i<2?0:1]*20)}));for(let z=0;z<10;z++)for(let x=0;x<16;x++)terrainChunk(x,z,local,s);landmarks(s);}
  // Preserve each true shape; only remove identical shapes.
  return [...new Set(out.map(r=>JSON.stringify(r)))].map(JSON.parse);

}};
`);
const ctx={window:{}};vm.runInNewContext(code,ctx);const out=ctx.window.CrazyWorld3D.generate(regions);fs.writeFileSync('static/collision.json',JSON.stringify(out));console.log(out.length,fs.statSync('static/collision.json').size);
