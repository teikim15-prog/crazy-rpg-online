const fs=require('fs'),vm=require('vm'),regions=JSON.parse(require('child_process').execFileSync('python',['-c','import server,json;print(json.dumps(server.OPEN_REGIONS))'],{encoding:'utf8',env:{...process.env, DATABASE_URL:'',RENDER:''}}));
let code=fs.readFileSync('static/world3d.js','utf8');
code=code.replace('return {create,weaponKind,poseFrame,BIOMES,biomeAt,arenaProject,AVATAR_DEFAULT,AVATAR_COLORS,avatarKey,paintAvatar,sprite,walkPosition,nearbyColliders,shapeBlocked,collisionPolygon};',`
return {generate(regions){
  let out=[],offset=[0,0];
  const LOW=.22,HIGH=1.25,round=x=>Math.round(x*10)/10;
  function bounds(points){return [Math.floor(Math.min(...points.map(p=>p[0]))),Math.floor(Math.min(...points.map(p=>p[1]))),Math.ceil(Math.max(...points.map(p=>p[0]))),Math.ceil(Math.max(...points.map(p=>p[1])))];}
  function add(x,z,rx,rz,y,h,kind=0,extras=[]){if(y>=HIGH||y+h<=.30||rx<.12||rz<.12)return;const a=[Math.floor((x+offset[0]-rx)*20),Math.floor((z+offset[1]-rz)*20),Math.ceil((x+offset[0]+rx)*20),Math.ceil((z+offset[1]+rz)*20)];if(kind)a.push(kind,...extras);out.push(a);}
  function regular(x,z,rx,rz,n,y,h){if(rx<.12||rz<.12||y>=HIGH||y+h<=.30)return;const cx=round((x+offset[0])*20),cy=round((z+offset[1])*20),a=round(rx*20),b=round(rz*20),points=Array.from({length:n},(_,i)=>[cx+a*Math.cos(i*TAU/n),cy+b*Math.sin(i*TAU/n)]);out.push([...bounds(points),3,cx,cy,a,b,n]);}
  const originalEll=Mesh.prototype.ell;
  Mesh.prototype.box=function(x,y,z,w,h,d,c,a=0){if(this.decorative)return;const rx=(Math.abs(w*Math.cos(a))+Math.abs(d*Math.sin(a)))/2,rz=(Math.abs(w*Math.sin(a))+Math.abs(d*Math.cos(a)))/2;if(Math.abs(a)>.001)add(x,z,rx,rz,y,h,2,[(x+offset[0])*20,(z+offset[1])*20,w*10,d*10,Math.round(a*10000)/10000].map(v=>Math.round(v*10000)/10000));else add(x,z,rx,rz,y,h);};
  function bandRadius(rows){let max=0;for(let i=1;i<rows.length;i++){const [y1,r1]=rows[i-1],[y2,r2]=rows[i];const lo=Math.max(LOW,y1),hi=Math.min(HIGH,y2);if(lo>hi||y2<=y1)continue;for(const y of [lo,hi])max=Math.max(max,r1+(r2-r1)*(y-y1)/(y2-y1));}return max;}
  Mesh.prototype.ell=function(x,y,z,rx,ry,rz,col,n=8,rings=5){if(this.decorative)return;if(this.collisionScale){originalEll.call(this,x,y,z,rx,ry,rz,col,n,rings);return;}const rows=Array.from({length:rings+1},(_,i)=>[y-ry*Math.cos(i*Math.PI/rings),Math.sin(i*Math.PI/rings)]);const r=bandRadius(rows);regular(x,z,rx*r,rz*r,n,y-ry,2*ry);};
  Mesh.prototype.cyl=function(x,y,z,r1,r2,h,col,n=9){if(this.decorative)return;const r=bandRadius([[y,r1],[y+h,r2]]);regular(x,z,r,r,n,y,h);};
  // Measure deformed rocks exactly from mesh triangles clipped to the foot/body height band.
  function hull(points){
    const p=[...new Map(points.map(v=>[v.join(','),v])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    if(p.length<3)return p;
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),half=arr=>{const r=[];for(const v of arr){while(r.length>=2&&cross(r[r.length-2],r[r.length-1],v)<=0)r.pop();r.push(v);}return r.slice(0,-1);};
    return [...half(p),...half(p.slice().reverse())];
  }
  Mesh.prototype.collisionCapture=function(start){const points=[],emit=p=>points.push([round((p[0]+offset[0])*20),round((p[2]+offset[1])*20)]);
    for(let i=start;i<this.a.length;i+=27){const tri=[this.a.slice(i,i+3),this.a.slice(i+9,i+12),this.a.slice(i+18,i+21)];for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3];if(a[1]>=LOW&&a[1]<=HIGH)emit(a);for(const h of [LOW,HIGH]){if((a[1]-h)*(b[1]-h)<0){const t=(h-a[1])/(b[1]-a[1]);emit(a.map((v,k)=>v+(b[k]-v)*t));}}}}
    this.a.length=start;const poly=hull(points);if(poly.length>=3)out.push([...bounds(poly),4,...poly.flat()]);};
  Mesh.prototype.collisionLoft=function(x,z,rings,n){if(this.decorative)return;const h=rings[rings.length-1][0]-rings[0][0],rx=bandRadius(rings.map(r=>[r[0],r[1]])),rz=bandRadius(rings.map(r=>[r[0],r[2]]));regular(x,z,rx,rz,n,rings[0][0],h);};
  Mesh.prototype.tri=Mesh.prototype.quad=Mesh.prototype.roof=Mesh.prototype.disc=Mesh.prototype.ring=function(){};
  const offsets={1:[0,0],2:[320,0],3:[320,200],4:[0,200]};
  for(let s=1;s<=4;s++){offset=offsets[s];const local=regions.filter(r=>r.sector===s).map(r=>({...r,id:r.biome,x:r.x-offset[0]*20,y:r.y-offset[1]*20,bounds:r.bounds.map((v,i)=>v-offset[i<2?0:1]*20)}));for(let z=0;z<10;z++)for(let x=0;x<16;x++)terrainChunk(x,z,local,s);landmarks(s);}
  // Preserve each true shape; only remove identical shapes.
  return [...new Set(out.map(r=>JSON.stringify(r)))].map(JSON.parse);

}};
`);
const ctx={window:{}};vm.runInNewContext(code,ctx);const out=ctx.window.CrazyWorld3D.generate(regions);fs.writeFileSync('static/collision.json',JSON.stringify(out));console.log(out.length,fs.statSync('static/collision.json').size);
