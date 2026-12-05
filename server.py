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
W,H=6400,4000; WORLD={}; SESS={}; MOBS={}; CHAT=[]; NEXT=0
ADMIN_NAME=os.getenv('CRAZY_ADMIN_NAME','').strip()
GUILDS={}; MEMBERS={}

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
    c.execute('CREATE TABLE IF NOT EXISTS guilds (name TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(name))')
    c.execute('CREATE TABLE IF NOT EXISTS guild_members (player TEXT PRIMARY KEY REFERENCES users(name), guild TEXT NOT NULL REFERENCES guilds(name))')
    for r in c.execute('SELECT name,owner FROM guilds').fetchall(): GUILDS[r['name']]=r['owner']
    for r in c.execute('SELECT player,guild FROM guild_members').fetchall(): MEMBERS[r['player']]=r['guild']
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
def default(name): return dict(name=name,x=3200.,y=2000.,hp=100,maxhp=100,level=1,xp=0,gold=80,atk=22,potions=3,kills=0,weapon=0,armor=0,quest=0,quest_kills=0,map_version=2)
def load(name):
    with db() as c: r=c.execute('SELECT data FROM users WHERE name=?',(name,)).fetchone()
    raw=json.loads(r['data']);p={**default(name),**raw,'name':name}
    if raw.get('map_version',1)<2:
        p['x']=3200.;p['y']=2000.;p['gold']+=80
        if p['quest']>=5:p['quest']=10;p['quest_kills']=0
        p['map_version']=2;save(p)
    p.update(return_cd=0,travel_cd=0,last=time.monotonic(),dx=0,dy=0,move=0,attack=0,magic=0,hit=0,chat=0,msg='난리 월드에 오신 것을 환영합니다!',notice=0); return p

def save(p):
    data={k:p[k] for k in default(p['name'])}
    with db() as c: c.execute('UPDATE users SET data=? WHERE name=?',(json.dumps(data,ensure_ascii=False),p['name']))

def say(p,msg): p['msg']=msg; p['notice']+=1

def addchat(name,body):
    global NEXT
    NEXT+=1; CHAT.append(dict(id=NEXT,name=name,body=body)); del CHAT[:-50]

def distance(a,b): return math.hypot(a['x']-b['x'],a['y']-b['y'])
def clamp(x,a,b): return max(a,min(b,x))
# Each region has an entry waypoint, bounding box, story chapter and enemy data.
REGIONS=[
    ('town','평화의 수도',3200,2000,2900,3500,1700,2300,'#819a73'),
    ('slime','에메랄드 숲',2200,1800,1200,2700,1050,2450,'#46764f'),
    ('potato','황금빛 농장',1900,2900,800,2600,2500,3700,'#a18b49'),
    ('chicken','바람의 평원',4100,2600,3700,5200,2400,3700,'#788e4a'),
    ('guardian','잊혀진 성채',3200,1150,2700,3650,500,1500,'#817780'),
    ('wolf','달빛 협곡',850,1550,100,1100,600,2400,'#536673'),
    ('golem','붉은 사막',3900,1000,3700,5000,100,1500,'#b68b60'),
    ('ice','서리 왕국',1800,650,1250,2650,100,950,'#94bcca'),
    ('fire','화염의 산맥',5550,2100,5250,6300,1400,2900,'#965444'),
    ('dragon','폭풍의 고원',5600,3350,5250,6300,3000,3900,'#77638d'),
    ('boss','난리 대마왕 성',5650,750,5100,6300,100,1300,'#653f52')
]
QUESTS=[
    ('1장 · 마을을 구하라','미친 슬라임','slime',5,120,80,'에메랄드 숲'),
    ('2장 · 감자의 반란','성난 감자','potato',6,240,140,'황금빛 농장'),
    ('3장 · 폭주 치킨 군단','폭주 치킨','chicken',8,420,220,'바람의 평원'),
    ('4장 · 어둠의 성문','어둠의 수호자','guardian',5,650,320,'잊혀진 성채'),
    ('5장 · 달빛의 습격','달빛 늑대','wolf',8,850,450,'달빛 협곡'),
    ('6장 · 사막의 심장','모래 골렘','golem',8,1050,550,'붉은 사막'),
    ('7장 · 얼어붙은 왕좌','서리 기사','ice',9,1300,700,'서리 왕국'),
    ('8장 · 불꽃의 시련','용암 정령','fire',10,1700,850,'화염의 산맥'),
    ('9장 · 폭풍의 문','폭풍 드레이크','dragon',10,2200,1050,'폭풍의 고원'),
    ('최종장 · 난리 대마왕','난리 대마왕','boss',1,4000,2500,'난리 대마왕 성')
]
STORY_TEXT=[
    '숲에 나타난 슬라임 떼로부터 수도를 구하자.',
    '저주에 걸린 감자 농장을 되찾자.',
    '폭주 치킨 군단이 동쪽 평원을 점령했다.',
    '고대 성채에서 마왕의 지도 조각을 찾아라.',
    '달빛 늑대가 협곡의 길을 막고 있다.',
    '사막 골렘이 지키는 태양의 수정을 회수하자.',
    '서리 기사들을 물리치고 얼음 왕좌의 봉인을 풀자.',
    '용암 정령을 쓰러뜨려 화염의 인장을 얻자.',
    '드레이크 군단을 격파하고 대마왕 성의 문을 열자.',
    '모든 인장을 모았다. 광역 공격을 피하며 최후의 전투에서 승리하자.'
]
KINDS=[
    ('미친 슬라임',45,7,10,45,'slime',16),('성난 감자',95,12,18,43,'potato',24),
    ('폭주 치킨',170,18,30,65,'chicken',38),('어둠의 수호자',350,27,65,48,'guardian',70),
    ('달빛 늑대',480,35,85,90,'wolf',95),('모래 골렘',700,42,110,38,'golem',130),
    ('서리 기사',950,52,145,55,'ice',155),('용암 정령',1300,64,185,58,'fire',190),
    ('폭풍 드레이크',1800,78,240,75,'dragon',250),('난리 대마왕',12500,110,2400,48,'boss',1600)
]
def admin(p): return bool(ADMIN_NAME and p['name']==ADMIN_NAME)
def in_town(p): return 2900<p['x']<3500 and 1700<p['y']<2300
def region_at(p):
    for r in REGIONS:
        if r[4]<=p['x']<=r[5] and r[6]<=p['y']<=r[7]:return r[1]
    return '모험의 대륙'
def spawn(i):
    idx=min(i//15,9);k=KINDS[idx];r=REGIONS[idx+1]
    if idx==9:x,y=5900,650
    else:
        x,y=random.uniform(r[4]+80,r[5]-80),random.uniform(r[6]+80,r[7]-80)
        while math.hypot(x-r[2],y-r[3])<230:
            x,y=random.uniform(r[4]+80,r[5]-80),random.uniform(r[6]+80,r[7]-80)
    return dict(id=i,name=k[0],x=x,y=y,home_x=x,home_y=y,hp=k[1],maxhp=k[1],dmg=k[2],gold=k[3],speed=k[4],kind=k[5],xp=k[6],cd=0,respawn=0,warning=0,pulse=0,hitters=set())
for i in range(136): MOBS[i]=spawn(i)
def active(t): return [p for p in WORLD.values() if t-p['last']<12]
def level_up(p):
    while p['xp']>=p['level']*45:
        p['xp']-=p['level']*45;p['level']+=1;p['maxhp']+=20;p['hp']=p['maxhp'];p['atk']+=8
def quest_progress(p,m):
    j=p['quest']
    if j>=len(QUESTS) or m['kind']!=QUESTS[j][2]:return False
    q=QUESTS[j];p['quest_kills']+=1
    if p['quest_kills']>=q[3]:
        p['quest']+=1;p['quest_kills']=0;p['xp']+=q[4];p['gold']+=q[5];level_up(p)
        say(p, ('스토리 완결! 난리 대륙의 영웅이 되었습니다!' if p['quest']==len(QUESTS) else q[0]+' 완료! 다음 장: '+QUESTS[p['quest']][0])+f" (+{q[5]} G)")
        return True
    return False
def damage(p,amount):
    if admin(p):p['hp']=p['maxhp'];return
    p['hp']=max(0,p['hp']-max(1,amount-2*p['armor']))
    if p['hp']==0:
        p['x'],p['y'],p['hp']=3200,2000,p['maxhp'];p['gold']=int(p['gold']*.9);say(p,'기절! 마을에서 부활했습니다. 골드 10% 감소.');save(p)
def fight(p,magic=False):
    t=time.monotonic(); key='magic' if magic else 'attack'
    if t<p[key]:return
    p[key]=t+(6 if magic and not admin(p) else .45); p['hit']=t+.25
    targets=[m for m in MOBS.values() if m['hp']>0 and distance(p,m)<(190 if magic else 82)+(20 if m['kind']=='boss' else 0)]
    for m in targets:
        if m['kind']=='boss' and p['quest']<9 and not admin(p):
            say(p,'대마왕은 1~9장 완료 후 도전할 수 있습니다!');continue
        m['hitters'].add(p['name']);m['hp']=max(0,m['hp']-(m['hp'] if admin(p) else p['atk']*(3 if magic else 1)))
        if not m['hp']:
            p['gold']+=m['gold'];p['xp']+=m['xp'];p['kills']+=1;m['respawn']=t+(40 if m['kind']=='boss' else 7)
            say(p,f"{m['name']} 처치! +{m['gold']} G");level_up(p);quest_progress(p,m);save(p)
            if m['kind']=='boss':
                addchat('SYSTEM',p['name']+' 님이 난리 대마왕을 처치했습니다!')
                for name in m['hitters']-{p['name']}:
                    a=WORLD.get(name)
                    if a and t-a['last']<12 and a['quest']==9:quest_progress(a,m);save(a)
def guild_action(p,act,name=''):
    player=p['name']; current=MEMBERS.get(player)
    if act=='guild_leave':
        if not current:return say(p,'가입한 길드가 없습니다.')
        others=[a for a,g in MEMBERS.items() if g==current and a!=player]
        with db() as c:
            c.execute('DELETE FROM guild_members WHERE player=?',(player,))
            if GUILDS[current]==player:
                if others:c.execute('UPDATE guilds SET owner=? WHERE name=?',(others[0],current))
                else:c.execute('DELETE FROM guilds WHERE name=?',(current,))
        MEMBERS.pop(player)
        if GUILDS[current]==player:
            if others:GUILDS[current]=others[0]
            else:GUILDS.pop(current)
        return say(p,'길드에서 탈퇴했습니다.')
    if current:return say(p,'먼저 현재 길드에서 탈퇴해 주세요.')
    if not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9가-힣_]{2,16}',name):return say(p,'길드 이름은 한글/영문/숫자/밑줄 2~16자로 입력하세요.')
    found=next((g for g in GUILDS if g.casefold()==name.casefold()),None)
    if act=='guild_create':
        if found:return say(p,'이미 존재하는 길드 이름입니다.')
        with db() as c:
            c.execute('INSERT INTO guilds VALUES (?,?)',(name,player))
            c.execute('INSERT INTO guild_members VALUES (?,?)',(player,name))
        GUILDS[name]=player;MEMBERS[player]=name;return say(p,name+' 길드 창설 완료!')
    if not found:return say(p,'해당 길드를 찾을 수 없습니다.')
    if sum(g==found for g in MEMBERS.values())>=20:return say(p,'길드 인원이 가득 찼습니다.')
    with db() as c:c.execute('INSERT INTO guild_members VALUES (?,?)',(player,found))
    MEMBERS[player]=found;say(p,found+' 길드 가입 완료!')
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
                possible=[p for p in players if not in_town(p) and (m['kind']!='boss' or p['quest']>=9 or admin(p))]
                if m['warning'] and t>=m['warning']:
                    m['warning']=0
                    for q in possible:
                        if distance(q,m)<155:damage(q,150)
                if not possible:continue
                p=min(possible,key=lambda p:distance(p,m));d=distance(p,m)
                if d>360 or math.hypot(m['x']-m['home_x'],m['y']-m['home_y'])>400:
                    dx=m['home_x']-m['x'];dy=m['home_y']-m['y'];dist=math.hypot(dx,dy)
                    if dist>5:m['x']+=dx/dist*m['speed']*dt;m['y']+=dy/dist*m['speed']*dt
                    continue
                if m['kind']=='boss' and d<190 and t>=m['pulse']:
                    m['pulse']=t+5;m['warning']=t+1.4
                if d>30 and not m['warning']:
                    m['x']+= (p['x']-m['x'])/d*m['speed']*dt;m['y']+=(p['y']-m['y'])/d*m['speed']*dt
                if d<40 and t>=m['cd']:
                    m['cd']=t+1.2;damage(p,m['dmg'])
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
    q=QUESTS[p['quest']] if p['quest']<len(QUESTS) else None
    story=dict(description=STORY_TEXT[p['quest']] if q else '마왕의 저주가 풀렸습니다. 난리 대륙에 평화가 돌아왔어요!',stage=p['quest']+1,title=q[0] if q else '스토리 완결 · 난리 대륙의 영웅',target=q[1] if q else '',goal=q[3] if q else 0,count=p['quest_kills'],zone=q[6] if q else '',target_region=q[2] if q else '',total=len(QUESTS),gold=q[5] if q else 0,completed=q is None)
    guild=MEMBERS.get(p['name'])
    counts=defaultdict(int)
    for g in MEMBERS.values():counts[g]+=1
    return dict(me={**{k:p[k] for k in default(p['name'])},'admin':admin(p),'town':in_town(p),'zone':region_at(p),'return_cd':max(0,p['return_cd']-t),'msg':p['msg'],'notice':p['notice'],'magic':max(0,p['magic']-t)},world={'width':W,'height':H,'regions':[{'id':r[0],'name':r[1],'x':r[2],'y':r[3],'bounds':list(r[4:8]),'color':r[8],'unlocked':i==0 or admin(p) or p['quest']>=i-1} for i,r in enumerate(REGIONS)]},story=story,guild={'name':guild,'owner':GUILDS.get(guild),'members':[n for n,g in MEMBERS.items() if guild and g==guild],'list':[{'name':g,'count':counts[g]} for g in sorted(GUILDS)[:50]]},players=[{k:a[k] for k in ('name','x','y','hp','maxhp','level')}|{'swing':a['hit']>t,'admin':admin(a)} for a in active(t)],mobs=[{k:m[k] for k in ('id','name','x','y','hp','maxhp','kind')}|{'warning':m['warning']>t} for m in MOBS.values() if m['hp']>0 and abs(m['x']-p['x'])<1150 and abs(m['y']-p['y'])<900],chat=CHAT,online=len(active(t)))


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
                        if name.lower() in ('system','admin','moderator') or (ADMIN_NAME and name.casefold()==ADMIN_NAME.casefold()):return self.errorj(400,'사용할 수 없는 닉네임입니다.')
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
            elif act=='return_town':
                t=time.monotonic()
                if t<p['return_cd']:say(p,'귀환 재사용 대기 중입니다.')
                else:
                    p['x'],p['y']=3200,2000;p['dx']=p['dy']=0;p['move']=0;p['return_cd']=t+30;say(p,'평화의 마을로 귀환했습니다.');save(p)
            elif act=='travel':
                r=next((r for r in REGIONS if r[0]==d.get('region')),None);t=time.monotonic()
                if not r:return self.errorj(400,'존재하지 않는 지역입니다.')
                if not admin(p) and p['quest']<REGIONS.index(r)-1:return self.errorj(403,'스토리를 진행하면 열리는 지역입니다.')
                if t<p['travel_cd']:return self.errorj(429,'이동 대기 중입니다. 잠시 후 다시 시도하세요.')
                p['x'],p['y']=r[2],r[3];p['dx']=p['dy']=0;p['move']=0;p['travel_cd']=t+5;say(p,r[1]+'에 도착했습니다!');save(p)
            elif act in ('guild_create','guild_join','guild_leave'):guild_action(p,act,d.get('name',''))
            elif act in ('sword','armor','potion'):
                cost=15 if act=='potion' else (30+20*p['weapon'] if act=='sword' else 35+20*p['armor'])
                if admin(p):cost=0
                if p['gold']<cost:return self.errorj(400,f'골드 부족! {cost} G 필요 (보유 {p["gold"]} G).')
                p['gold']-=cost
                if act=='sword':p['weapon']+=1;p['atk']+=12
                elif act=='armor':p['armor']+=1;p['maxhp']+=25;p['hp']+=25
                else:p['potions']+=1
                say(p,'구매 완료! '+{'sword':'공격력 +12','armor':'최대 체력 +25','potion':'물약 +1'}[act]);save(p)
            elif act=='chat':
                body=d.get('body','');t=time.monotonic()
                if isinstance(body,str) and body.strip() and t-p['chat']>=1:
                    p['chat']=t;addchat(p['name'],body.strip()[:160])
            else:return self.errorj(400,'알 수 없는 행동')
            self.send(200,{'ok':True,'msg':p['msg'],'state':snapshot(p)} if act in ('sword','armor','potion','guild_create','guild_join','guild_leave','return_town','travel') else {'ok':True,'msg':p['msg']})
    def log_message(self,fmt,*args):
        if not self.path.startswith(('/api/','/auth/google')):super().log_message(fmt,*args)

if __name__=='__main__':
    threading.Thread(target=tick,daemon=True).start()
    host=os.getenv('CRAZY_HOST','127.0.0.1');port=int(os.getenv('PORT','8000'))
    print(f'Crazy RPG: http://{host}:{port}',flush=True)
    ThreadingHTTPServer((host,port),Handler).serve_forever()
