#!/usr/bin/env python3
"""Crazy RPG: small, persistent multiplayer world. Python 3.10+, no packages."""
import os, json, sqlite3, secrets, hashlib, hmac, time, math, random, threading, re
from collections import defaultdict, deque
from contextlib import contextmanager
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from http.cookies import SimpleCookie
from urllib.parse import urlparse, urlencode, parse_qs
from urllib.request import Request, urlopen
import base64
ROOT=Path(__file__).resolve().parent; DB=ROOT/'world.sqlite3'; LOCK=threading.RLock()
W,H=1600,1000; WORLD={}; SESS={}; MOBS={}; CHAT=[]; NEXT=0

DATABASE_URL=os.getenv('DATABASE_URL')
if os.getenv('RENDER') and not DATABASE_URL:
    raise RuntimeError('DATABASE_URL required on Render to avoid losing user data')
if DATABASE_URL:
    import psycopg
    from psycopg.rows import dict_row
class Pg:
    def __init__(self,c): self.c=c
    def execute(self,q,args=()):
        q=q.replace('COLLATE NOCASE','').replace('WHERE name=?','WHERE lower(name)=lower(?)').replace('?','%s')
        return self.c.execute(q,args)
@contextmanager
def db():
    if DATABASE_URL:
        with psycopg.connect(DATABASE_URL,row_factory=dict_row,connect_timeout=5) as c: yield Pg(c)
    else:
        c=sqlite3.connect(DB,timeout=10); c.row_factory=sqlite3.Row
        try:
            with c: yield c
        finally: c.close()
with db() as c:
    c.execute('CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY COLLATE NOCASE, salt TEXT NOT NULL, hash TEXT NOT NULL, data TEXT NOT NULL)')
    if DATABASE_URL: c.execute('CREATE UNIQUE INDEX IF NOT EXISTS users_name_ci ON users (lower(name))')
    c.execute('CREATE TABLE IF NOT EXISTS google_accounts (subject TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE REFERENCES users(name))')
GOOGLE_CLIENT_ID=os.getenv('GOOGLE_CLIENT_ID','').strip()
GOOGLE_CLIENT_SECRET=os.getenv('GOOGLE_CLIENT_SECRET','').strip()
GOOGLE_REDIRECT_URI=os.getenv('GOOGLE_REDIRECT_URI','https://crazy-rpg-online-aexa.onrender.com/auth/google/callback').strip()
GOOGLE_ENABLED=bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI.startswith('https://'))
OAUTH_STATES={}
AUTH_ATTEMPTS={}

def google_identity(code, verifier, nonce):
    from google.oauth2 import id_token
    from google.auth.transport.requests import Request as GoogleRequest
    fields=dict(code=code,client_id=GOOGLE_CLIENT_ID,client_secret=GOOGLE_CLIENT_SECRET,redirect_uri=GOOGLE_REDIRECT_URI,grant_type='authorization_code',code_verifier=verifier)
    with urlopen(Request('https://oauth2.googleapis.com/token',data=urlencode(fields).encode(),headers={'Content-Type':'application/x-www-form-urlencoded'}),timeout=10) as response:
        tokens=json.load(response)
    claims=id_token.verify_oauth2_token(tokens['id_token'],GoogleRequest(),GOOGLE_CLIENT_ID)
    if not hmac.compare_digest(str(claims.get('nonce','')),nonce): raise ValueError('Nonce mismatch')
    subject=claims.get('sub')
    if not isinstance(subject,str) or not subject or len(subject)>255: raise ValueError('Invalid subject')
    return subject

def google_player(subject):
    # Do not link by email, or store a user's Google email, name, or tokens.
    with db() as c:
        row=c.execute('SELECT name FROM google_accounts WHERE subject=?',(subject,)).fetchone()
        if row: return row['name']
        while True:
            name='용사_'+secrets.token_hex(5)
            if not c.execute('SELECT name FROM users WHERE name=?',(name,)).fetchone(): break
        c.execute('INSERT INTO users VALUES(?,?,?,?)',(name,secrets.token_hex(16),'',json.dumps(default(name),ensure_ascii=False)))
        c.execute('INSERT INTO google_accounts VALUES(?,?)',(subject,name))
        return name

def auth_allowed(ip):
    t=time.monotonic()
    if len(AUTH_ATTEMPTS)>5000:
        for k,v in list(AUTH_ATTEMPTS.items()):
            if not v or t-v[-1]>600: AUTH_ATTEMPTS.pop(k,None)
    if ip not in AUTH_ATTEMPTS and len(AUTH_ATTEMPTS)>=5000: return False
    q=AUTH_ATTEMPTS.setdefault(ip,deque())
    while q and t-q[0]>600:q.popleft()
    if len(q)>=12:return False
    q.append(t);return True

def password(p,s): return hashlib.scrypt(p.encode(),salt=bytes.fromhex(s),n=16384,r=8,p=1).hex()
def default(name): return dict(name=name,x=800.,y=500.,hp=100,maxhp=100,level=1,xp=0,gold=0,atk=22,potions=3,kills=0,weapon=0,armor=0)
def load(name):
    with db() as c: r=c.execute('SELECT data FROM users WHERE name=?',(name,)).fetchone()
    p=json.loads(r['data']); p.update(last=time.monotonic(),dx=0,dy=0,move=0,attack=0,magic=0,hit=0,chat=0,msg='난리 월드에 오신 것을 환영합니다!',notice=0); return p

def save(p):
    data={k:p[k] for k in default(p['name'])}
    with db() as c: c.execute('UPDATE users SET data=? WHERE name=?',(json.dumps(data,ensure_ascii=False),p['name']))

def say(p,msg): p['msg']=msg; p['notice']+=1

def addchat(name,body):
    global NEXT
    NEXT+=1; CHAT.append(dict(id=NEXT,name=name,body=body)); del CHAT[:-50]

def distance(a,b): return math.hypot(a['x']-b['x'],a['y']-b['y'])
def clamp(x,a,b): return max(a,min(b,x))
def spawn(i):
    kinds=[('미친 슬라임',45,8,8,55,'slime'),('성난 감자',85,12,14,44,'potato'),('폭주 치킨',110,15,22,80,'chicken'),('난리 대마왕',700,25,180,43,'boss')]
    k=kinds[3 if i==24 else i%3]; x=random.choice([random.uniform(75,590),random.uniform(1010,1525)]); y=random.uniform(75,925)
    if i==24: x,y=1400,180
    return dict(id=i,name=k[0],x=x,y=y,hp=k[1],maxhp=k[1],dmg=k[2],gold=k[3],speed=k[4],kind=k[5],cd=0,respawn=0)
for i in range(25): MOBS[i]=spawn(i)

def active(t): return [p for p in WORLD.values() if t-p['last']<12]
def fight(p,magic=False):
    t=time.monotonic(); key='magic' if magic else 'attack'
    if t<p[key]:return
    p[key]=t+(6 if magic else .45); p['hit']=t+.25
    targets=[m for m in MOBS.values() if m['hp']>0 and distance(p,m)<(190 if magic else 82)+(20 if m['kind']=='boss' else 0)]
    for m in targets:
        m['hp']=max(0,m['hp']-p['atk']*(3 if magic else 1))
        if not m['hp']:
            p['gold']+=m['gold']; p['xp']+=70 if m['kind']=='boss' else 16; p['kills']+=1; m['respawn']=t+(25 if m['kind']=='boss' else 6)
            say(p,f"{m['name']} 처치! +{m['gold']} G")
            if m['kind']=='boss':addchat('SYSTEM',p['name']+' 님이 난리 대마왕을 처치했습니다!')
            while p['xp']>=p['level']*45:
                p['xp']-=p['level']*45; p['level']+=1;p['maxhp']+=15;p['hp']=p['maxhp'];p['atk']+=5;say(p,f"LEVEL UP! Lv.{p['level']}")
            save(p)

def tick():
    last=time.monotonic(); lastsave=last
    while True:
        time.sleep(.05); t=time.monotonic(); dt=min(.15,t-last);last=t
        with LOCK:
            players=active(t)
            for p in players:
                if t-p['move']<.7:
                    p['x']=clamp(p['x']+p['dx']*210*dt,25,W-25);p['y']=clamp(p['y']+p['dy']*210*dt,25,H-25)
            for i,m in list(MOBS.items()):
                if not m['hp']:
                    if t>=m['respawn']:MOBS[i]=spawn(i)
                    continue
                possible=[p for p in players if not (650<p['x']<950 and 350<p['y']<650)]
                if not possible:continue
                p=min(possible,key=lambda p:distance(p,m));d=distance(p,m)
                if d>360:continue
                if d>30:
                    m['x']+= (p['x']-m['x'])/d*m['speed']*dt;m['y']+=(p['y']-m['y'])/d*m['speed']*dt
                if d<40 and t>=m['cd']:
                    m['cd']=t+1.2;p['hp']=max(0,p['hp']-m['dmg'])
                    if p['hp']==0:
                        p['x'],p['y'],p['hp']=800,500,p['maxhp'];p['gold']=int(p['gold']*.9);say(p,'기절! 마을에서 부활했습니다. 골드 10% 감소.');save(p)
            if t-lastsave>8:
                # Keep the tick responsive: reuse one connection for batched saves,
                # and do not rewrite inactive profiles whose state has not changed.
                updates=[]
                for p in list(WORLD.values()):
                    data=json.dumps({k:p[k] for k in default(p['name'])},ensure_ascii=False)
                    if p.get('saved_data')!=data:updates.append((p,data))
                    if t-p['last']>60:WORLD.pop(p['name'],None)
                if updates:
                    try:
                        with db() as c:
                            for p,data in updates:c.execute('UPDATE users SET data=? WHERE name=?',(data,p['name']))
                        for p,data in updates:p['saved_data']=data
                    except Exception:
                        # A temporary database error should not kill the world loop.
                        for p,data in updates:WORLD.setdefault(p['name'],p)
                for token,(name,expiry) in list(SESS.items()):
                    if time.time()>expiry:SESS.pop(token,None)
                lastsave=t

def snapshot(p):
    t=time.monotonic()
    return dict(me={**{k:p[k] for k in default(p['name'])},'msg':p['msg'],'notice':p['notice'],'magic':max(0,p['magic']-t)},players=[{k:a[k] for k in ('name','x','y','hp','maxhp','level')}|{'swing':a['hit']>t} for a in active(t)],mobs=[{k:m[k] for k in ('id','name','x','y','hp','maxhp','kind')} for m in MOBS.values() if m['hp']>0],chat=CHAT,online=len(active(t)))

class Handler(BaseHTTPRequestHandler):
    def send(self,status,data,ctype='application/json; charset=utf-8',cookie=None):
        if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer');self.send_header('X-Frame-Options','DENY');self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'")
        if cookie:self.send_header('Set-Cookie',cookie)
        self.end_headers();self.wfile.write(data)
    def errorj(self,code,msg): self.send(code,{'error':msg})
    def token(self):
        try:return SimpleCookie(self.headers.get('Cookie',''))['crazy_session'].value
        except (KeyError,ValueError):return ''
    def cookie_value(self,key):
        try: return SimpleCookie(self.headers.get('Cookie',''))[key].value
        except (KeyError,ValueError): return ''
    def session_cookie(self,name):
        token=secrets.token_urlsafe(32);SESS[token]=(name,time.time()+86400*7)
        return 'crazy_session='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800'+('; Secure' if os.getenv('CRAZY_HTTPS')=='1' else '')
    def redirect(self,location,cookies=()):
        self.send_response(303);self.send_header('Location',location)
        self.send_header('Cache-Control','no-store');self.send_header('Referrer-Policy','no-referrer')
        for cookie in cookies: self.send_header('Set-Cookie',cookie)
        self.send_header('Content-Length','0');self.end_headers()
    def google_start(self):
        if not GOOGLE_ENABLED:return self.redirect('/?google_error=unavailable')
        with LOCK:
            ip=self.client_address[0]
            if os.getenv('RENDER'):ip=self.headers.get('X-Forwarded-For',ip).split(',')[-1].strip()
            if not auth_allowed(ip):return self.redirect('/?google_error=rate')
            now=time.monotonic()
            for key,item in list(OAUTH_STATES.items()):
                if item[3]<now:OAUTH_STATES.pop(key,None)
            if len(OAUTH_STATES)>=1000:return self.redirect('/?google_error=rate')
            state=secrets.token_urlsafe(32);nonce=secrets.token_urlsafe(32);verifier=secrets.token_urlsafe(64)
            OAUTH_STATES[state]=(nonce,verifier,secrets.token_urlsafe(32),now+600)
            browser_token=OAUTH_STATES[state][2]
        challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        qs=urlencode(dict(client_id=GOOGLE_CLIENT_ID,redirect_uri=GOOGLE_REDIRECT_URI,response_type='code',scope='openid',state=state,nonce=nonce,code_challenge=challenge,code_challenge_method='S256',prompt='select_account'))
        self.redirect('https://accounts.google.com/o/oauth2/v2/auth?'+qs,('crazy_oauth='+browser_token+'; Path=/auth/google/callback; Secure; HttpOnly; SameSite=Lax; Max-Age=600',))
    def google_callback(self):
        clear='crazy_oauth=; Path=/auth/google/callback; Secure; HttpOnly; SameSite=Lax; Max-Age=0'
        if not GOOGLE_ENABLED:return self.redirect('/?google_error=unavailable',(clear,))
        q=parse_qs(urlparse(self.path).query)
        state=q.get('state',[''])[0];code=q.get('code',[''])[0]
        with LOCK:
            item=OAUTH_STATES.get(state)
            if not item or item[3]<time.monotonic() or not hmac.compare_digest(self.cookie_value('crazy_oauth'),item[2]):
                return self.redirect('/?google_error=expired',(clear,))
            OAUTH_STATES.pop(state,None)
        if not code or 'error' in q:return self.redirect('/?google_error=cancelled',(clear,))
        try:
            subject=google_identity(code,item[1],item[0])
            with LOCK:
                name=google_player(subject)
                cookie=self.session_cookie(name)
            return self.redirect('/',(clear,cookie))
        except Exception:
            # Never log authorization codes, tokens, or credentials.
            return self.redirect('/?google_error=failed',(clear,))
    def player(self):
        s=SESS.get(self.token());
        if not s or s[1]<time.time():return None
        name=s[0]
        if name not in WORLD:WORLD[name]=load(name)
        p=WORLD[name];p['last']=time.monotonic();return p
    def do_GET(self):
        path=urlparse(self.path).path
        if path=='/api/auth-config':return self.send(200,{'google':GOOGLE_ENABLED})
        if path=='/auth/google':return self.google_start()
        if path=='/auth/google/callback':return self.google_callback()
        if path=='/health':return self.send(200,{'ok':True})
        if path=='/api/state':
            with LOCK:
                p=self.player()
                if p:self.send(200,snapshot(p))
                else:self.errorj(401,'로그인해 주세요.')
            return
        files={'/':('index.html','text/html; charset=utf-8'),'/app.js':('app.js','text/javascript; charset=utf-8'),'/style.css':('style.css','text/css; charset=utf-8'),'/world3d.js':('world3d.js','text/javascript; charset=utf-8')}
        if path in files:
            name,typ=files[path];self.send(200,(ROOT/'static'/name).read_bytes(),typ)
        else:self.errorj(404,'페이지 없음')
    def do_POST(self):
        path=urlparse(self.path).path
        if self.headers.get('Content-Type','').split(';')[0]!='application/json':return self.errorj(415,'JSON required')
        origin=self.headers.get('Origin');host=self.headers.get('Host','')
        if origin and urlparse(origin).netloc!=host:return self.errorj(403,'Origin denied')
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=8192:raise ValueError()
            d=json.loads(self.rfile.read(n));assert isinstance(d,dict)
        except (ValueError,AssertionError,TypeError):return self.errorj(400,'잘못된 요청')
        with LOCK:
            if path in ('/api/signup','/api/login'):
                ip=self.client_address[0]
                if os.getenv('RENDER'): ip=self.headers.get('X-Forwarded-For',ip).split(',')[-1].strip()
                if not auth_allowed(ip):return self.errorj(429,'로그인 시도가 너무 많습니다. 나중에 다시 시도하세요.')
                name=d.get('name','');pw=d.get('password','')
                if not isinstance(name,str) or not isinstance(pw,str) or not re.fullmatch(r'[A-Za-z0-9가-힣_]{2,16}',name) or not 8<=len(pw)<=128:return self.errorj(400,'닉네임 2~16자(한글/영문/숫자/_)와 비밀번호 8~128자를 입력하세요.')
                with db() as c:
                    row=c.execute('SELECT * FROM users WHERE name=?',(name,)).fetchone()
                    if path=='/api/signup':
                        if name.lower() in ('system','admin','moderator'):return self.errorj(400,'사용할 수 없는 닉네임입니다.')
                        if row:return self.errorj(409,'이미 사용 중인 닉네임입니다.')
                        salt=secrets.token_hex(16);c.execute('INSERT INTO users VALUES(?,?,?,?)',(name,salt,password(pw,salt),json.dumps(default(name),ensure_ascii=False)))
                    else:
                        if not row or not row['hash'] or not hmac.compare_digest(row['hash'],password(pw,row['salt'])):return self.errorj(401,'닉네임 또는 비밀번호가 올바르지 않습니다.')
                        name=row['name']
                token=secrets.token_urlsafe(32);SESS[token]=(name,time.time()+86400*7)
                if name not in WORLD:WORLD[name]=load(name)
                p=WORLD[name];p['last']=time.monotonic();addchat('SYSTEM',name+' 님이 월드에 접속했습니다.')
                return self.send(200,snapshot(p),cookie='crazy_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+('; Secure' if os.getenv('CRAZY_HTTPS')=='1' else ''))
            p=self.player()
            if not p:return self.errorj(401,'로그인해 주세요.')
            if path=='/api/logout':
                save(p);SESS.pop(self.token(),None);p['last']=0;p['move']=0
                return self.send(200,{'ok':True},cookie='crazy_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
            if path=='/api/sync':
                try:
                    x=float(d.get('x',0));y=float(d.get('y',0))
                    if not math.isfinite(x) or not math.isfinite(y):raise ValueError()
                    l=max(1,math.hypot(x,y));p['dx']=x/l;p['dy']=y/l;p['move']=time.monotonic()
                except (ValueError,TypeError,OverflowError):return self.errorj(400,'잘못된 이동')
                return self.send(200,snapshot(p))
            if path!='/api/action':return self.errorj(404,'페이지 없음')
            act=d.get('action')
            if act=='move':
                try:
                    x=float(d.get('x',0));y=float(d.get('y',0));assert math.isfinite(x) and math.isfinite(y)
                    l=max(1,math.hypot(x,y));p['dx']=x/l;p['dy']=y/l;p['move']=time.monotonic()
                except (ValueError,TypeError,AssertionError):return self.errorj(400,'잘못된 이동')
            elif act=='attack':fight(p)
            elif act=='magic':fight(p,True)
            elif act=='heal':
                if p['potions'] and p['hp']<p['maxhp']:p['potions']-=1;p['hp']=min(p['maxhp'],p['hp']+60);say(p,'체력 회복!');save(p)
            elif act in ('sword','armor','potion'):
                if not (650<p['x']<950 and 350<p['y']<650):say(p,'마을(초록 광장)에서만 상점 이용 가능!')
                else:
                    cost=15 if act=='potion' else (30+20*p['weapon'] if act=='sword' else 35+20*p['armor'])
                    if p['gold']<cost:say(p,'골드가 부족합니다.')
                    else:
                        p['gold']-=cost
                        if act=='sword':p['weapon']+=1;p['atk']+=12
                        elif act=='armor':p['armor']+=1;p['maxhp']+=25;p['hp']+=25
                        else:p['potions']+=1
                        say(p,'구매 완료!');save(p)
            elif act=='chat':
                body=d.get('body','');t=time.monotonic()
                if isinstance(body,str) and body.strip() and t-p['chat']>=1:
                    p['chat']=t;addchat(p['name'],body.strip()[:160])
            else:return self.errorj(400,'알 수 없는 행동')
            self.send(200,{'ok':True})
    def log_message(self,fmt,*args):
        if not self.path.startswith(('/api/','/auth/google')):super().log_message(fmt,*args)

if __name__=='__main__':
    threading.Thread(target=tick,daemon=True).start()
    host=os.getenv('CRAZY_HOST','127.0.0.1');port=int(os.getenv('PORT','8000'))
    print(f'Crazy RPG: http://{host}:{port}',flush=True)
    ThreadingHTTPServer((host,port),Handler).serve_forever()
