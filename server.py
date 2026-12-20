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
import gzip
import base64
ROOT=Path(__file__).resolve().parent; DB=ROOT/'world.sqlite3'; LOCK=threading.RLock()
W,H=12800,8000; WORLD={}; SESS={}; MOBS={}; CHAT=[]; NEXT=0; EFFECTS=deque(maxlen=320); EFFECT_NEXT=0
ADMIN_NAME=os.getenv('CRAZY_ADMIN_NAME','').strip()
FREE_SHOP_NAME=os.getenv('CRAZY_FREE_SHOP_NAME','').strip()
FRIENDS={}; DUEL_REQUESTS={}; ARENAS={}; ARENA_BY_PLAYER={}; ANNOUNCEMENTS=[]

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
    c.execute('CREATE TABLE IF NOT EXISTS friendships (sender TEXT NOT NULL REFERENCES users(name), receiver TEXT NOT NULL REFERENCES users(name), status TEXT NOT NULL, PRIMARY KEY(sender,receiver))')
    c.execute('CREATE TABLE IF NOT EXISTS friend_messages (id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES users(name), receiver TEXT NOT NULL REFERENCES users(name), body TEXT NOT NULL, sent_at REAL NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS game_announcements (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL, published_at REAL NOT NULL)')
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v015','log','v0.15 · 월드 3 오픈','월드 3 천상의 경계가 열렸습니다! 월드 2 메인 스토리 완결 후 포탈로 진입하세요. 신규 NPC 11명, 스토리 10장, 업데이트 알림 및 예고/패치노트 게시판 추가. 기존 직업과 데이터는 모두 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v016','log','v0.16 · 월드 순간이동','대륙 지도 바로 아래에서 월드 1·2·3으로 순간이동하세요! 해금한 월드는 어디서나 무료로 이동할 수 있습니다. 기존 스토리 해금 조건과 모든 캐릭터 데이터는 유지됩니다. 결투 중 이동은 제한됩니다. 친구 초대 및 게임 공유 기능도 추가되었습니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v017','log','v0.17 · 결투 OST','신의 심판과 존재의 종말, 두 오리지널 OST가 모든 PvP 및 NPC 결투에서 랜덤으로 재생됩니다. 결투가 끝나면 기존 필드 배경음으로 돌아갑니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v018','log','v0.18 · 스킬 각성','50개의 직업별 습득 스킬과 최상위 히든 랭커 스킬 권능 말소! 1~3번에 장착하고 Q 필살기와 함께 사용하세요.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v019','log','v0.19 · 게임 설명서','로그인 화면과 게임 메뉴에서 설명서를 열어 조작법, 전직, 월드 이동, 스킬, 장비, NPC, PvP 및 문제 해결 방법을 검색하고 현재 전직 조건을 점검할 수 있습니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v020','log','v0.20 · 월드 그래픽 리뉴얼','월드 1 난리 대륙은 자연과 중세 마을, 월드 2 각성의 이계는 보랏빛 수정과 마법 첨탑, 월드 3 천상의 경계는 황금 신전과 하늘빛 수정으로 새롭게 단장했습니다. 2D 호환 모드도 월드별로 달라집니다. 기존 스토리, 이동 조건, 능력치와 캐릭터 데이터는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v021','log','v0.21 · 지역별 테마 리뉴얼','월드 2·3의 사냥 지역 20곳마다 고유한 지형 색, 장식 모델, 지면 패턴, 하늘과 안개 색이 적용됩니다. 빙궁, 화산, 사막, 숲, 유적, 성전, 공허, 시간의 궁전 등 각 지역을 탐험해 보세요. 2D 호환 모드도 반영되며 기존 진행과 캐릭터 데이터는 그대로 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v022','log','v0.22 · 3D 콜로세움 & PvP 최적화','PvP 및 NPC 결투 아레나를 웅장한 3D 콜로세움으로 리뉴얼했습니다. 석조 기둥, 아치형 관중석, 황금 문양, 입체 캐릭터·장비·스킬 이펙트와 신·존재 전용 초월의 전당이 추가되었습니다. 전투 중 이동 보간, 자동 그래픽 최적화, 동기화 데이터 경량화(로컬 테스트 기준 약 92% 감소)를 적용하고 결투 종료 시 화면 무한 반복 오류를 수정했습니다. 기존 능력치, 장비, 결투 기록, OST와 결투 규칙은 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v023','log','v0.23 · 캐릭터 외형 커스터마이징 & 월드 리뉴얼','무료 외형 변경을 추가했습니다. 체형·피부색·헤어스타일·머리색·눈동자·망토를 선택하고 미리보기 후 저장하세요. 모든 월드 및 결투에서 외형이 공유되며 스탯과 장비는 변하지 않습니다. 비례를 개선한 3D 인체, 얼굴·갑옷 디테일, 월드별 웅장한 건축물과 원경, 자동 그래픽 최적화가 적용됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v024','log','v0.24 · 스탯 포인트 & 초월 직업 강화','레벨당 3 스탯 포인트 지급! 기존 레벨 소급 지급. 힘(+5 기본 공격력), 지능(+8 스킬 공격력, 지정 직업 계열), 건강(+25 최대 HP), 방어력(+4 방어력)을 배분하세요. 운명을 거스르는 자와 개념은 개념 스탯 하나로 힘·지능 효과를 동시에 받으며 모든 일반 직업 계열 스킬·장비를 활용할 수 있습니다(관리자 장비와 권능 말소 해금 조건 유지). PvE/PvP/NPC 결투·전투력 랭킹에 모두 연동됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v025','log','v0.25 · 정해진 운명과 그 너머','신과 존재는 일반 보스가 아닌 초월 NPC입니다. 깨라고 만든 게 아니다. 현재 월드의 정상 성장으로 넘을 수 있도록 설계된 상대가 아니며 필수 공략 대상도 아닙니다. 신을 쓰러뜨린 자에게는 정해진 운명을 거스른 대가로 운명을 거스르는 자가, 존재마저 쓰러뜨린 자에게는 운명을 바꾸는 것을 넘어 직접 정하고 만드는 자라는 의미의 개념이 해금됩니다. 히든 루트는 공개하되 공략을 요구하지 않습니다. 기존 전투 규칙과 능력치는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v026','log','v0.26 · 월드 4: 잿빛 기계왕국','종언의 지배자를 넘어 잿빛 기계왕국으로! 월드 3 메인 스토리 완료 후 포탈 또는 지도에서 입장할 수 있습니다. 새로운 수도와 10개 사냥터, 몬스터 10종, 스토리 10장, NPC 11명과 의뢰·결투, 기계왕국 전용 3D/2D 테마를 추가했습니다. 신규 직업은 없으며 기존 장비·스탯·스킬·친구·길드를 유지합니다. 신과 존재는 필수 공략 대상이 아닙니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v027','log','v0.27 · 불멸 무기 등급','最強5를 넘어서는 일반 유저 최고 무기 등급 불멸1~5가 추가되었습니다. 어드민급은 여전히 관리자 전용 최상위입니다. 불멸 무기는 기존 원격 장비 상점에서 구매하거나 월드 4 메인 퀘스트 2·4·6·8·10장 최초 완료 시 해당 단계의 무기를 획득하고, 해금한 지역 몬스터 사냥 및 NPC 의뢰 보상에서도 드랍됩니다. 방어구 등급과 기존 데이터는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v028','log','v0.28 · 불멸 방어구','불멸1~5 방어구가 추가되었습니다. 원격 장비 상점 및 월드 4 메인 퀘스트 2·4·6·8·10장 최초 완료 보상으로 획득할 수 있고, 해금 지역 사냥과 NPC 의뢰에서 무기와 방어구가 각각 독립 확률로 드랍됩니다. 기존 무기와 방어구, 강화 및 계정 데이터는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v029','log','v0.29 · 무한 스탯 성장','스탯 1P의 효과가 현재 레벨에 정비례하며 상한이 없습니다. 힘 +5×Lv 공격력, 지능 +8×Lv 스킬 기반 공격력, 건강 +25×Lv 최대 HP, 방어력 +4×Lv입니다. 운명을 거스르는 자와 개념은 네 스탯을 모두 개념 하나로 통합하여 1P당 모든 효과를 얻습니다. 기존 배분 포인트와 레벨은 유지되고 초월 직업의 기존 포인트는 합산됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v030','log','v0.30 · 대륙 통합 오픈월드','네 개의 지도가 하나의 12,800 × 8,000 대륙으로 연결되었습니다. 44개 지역을 자유롭게 걷거나 지도에서 순간이동하고, 40개 사냥터는 권장 전투력 순으로 확인하세요. 전직은 어디서나 가능하며 기존 직업 해금 조건은 유지됩니다. 길드 기능은 영구 종료되었습니다. 계정, 장비, 스탯, 친구, 결투 및 퀘스트 기록은 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v031','log','v0.31 · 무기 액션 & 1인칭·3인칭','기본 공격의 원형 효과를 제거하고 무기 실제 휘두르기, 활 당기기·발사, 지팡이 시전 모션을 추가했습니다. V 또는 시점 버튼으로 내 캐릭터 중심 1인칭/3인칭 카메라 전환, 화면 드래그로 시선 회전, 모바일 전용 조이스틱과 공격·권능·스킬·회복 버튼을 이용하세요. 일반 사냥과 결투에 적용되며 광역기 위험 경고 및 기존 전투 판정과 능력치는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v032','log','v0.32 · 무기 사운드 & 그래픽 최적화','검·대검·단검·창·활·지팡이의 고유 공격음과 적중음, 방향성 검기와 발사체·마법 이펙트를 적용했습니다. 광원과 재질을 개선하고 화면 밖 모델, 반복 데이터 전송 및 음원 연산을 줄였습니다. 오픈월드와 PvP 모두 적용됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v033','log','v0.33 · 걷기 애니메이션 & 정밀 충돌','부드러운 보행과 카메라 이동, 실제 지형 기반 충돌 및 벽 미끄러짐, 무기별 전방 근접 판정과 사거리 축소를 적용했습니다. 광역 스킬과 원거리 무기의 기존 판정은 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v034','log','v0.34 · 판타지 그래픽 & 캐릭터 스튜디오','부드러운 표면 조명, 하늘의 그라데이션과 원거리 안개, 섬세한 얼굴·의상·장신구를 추가했습니다. 체형, 얼굴형, 피부, 헤어, 머리색, 눈동자, 망토, 의상 스타일, 장식 색, 액세서리 10종 외형 항목과 무작위 외형, 얼굴 확대 및 드래그 회전을 지원합니다. GPU 모델 캐싱과 원거리 디테일 감소로 반복 연산과 전송을 줄였습니다. 지형 충돌 및 전투 판정, 기존 장비와 스탯, 저장된 외형을 유지합니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v035','log','v0.35 · 애니 액션 & 날렵한 캐릭터','셀 셰이딩, 선명한 눈매와 각진 턱선, 뾰족한 머리카락, 날렵함 3단계, 비대칭/울프컷 헤어, 애니메이션 미리보기를 추가했습니다. 전신 자세와 템포가 개선된 무기 공격, 전방 검기 리본 및 타격 스파크가 필드와 결투에서 적용됩니다. 기존 능력치·이동 속도·공격 사거리·충돌 및 계정은 그대로 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v036','log','v0.36 · 자연스러운 애니 캐릭터','날렵함의 강도를 완화하고 기본 외형을 균형 잡힌 애니 스타일로 조정했습니다. 눈매·턱선·체형과 셀 셰이딩을 부드럽게 다듬었습니다. 기존 외형 선택, 전투 모션, 검기 효과, 스탯 및 전투 판정은 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v037','log','v0.37 · 별빛의 대륙: 비주얼 리뉴얼','오리지널 애니메이션풍 시작 화면과 새로운 게임 UI, 캐릭터 얼굴·헤어·의상 및 장비 표현을 도입했습니다. 밝은 하늘, 초목, 꽃, 건축물과 일부 몬스터를 새 색채와 형태로 리뉴얼했습니다. 기존 캐릭터 외형 선택과 계정/성장/장비/전직/PvP 데이터, 공격 판정 및 지형 충돌은 유지됩니다. 원거리 모델에는 저해상도 메시와 캐시를 사용합니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v038','log','v0.38 · 가까워진 모험, 빛나는 전투','실제 플레이 화면을 중심으로 가까운 추적 3인칭 카메라, 지형의 시각적 높낮이와 색상 경계 혼합, 자연스러운 바닥 소재와 보스 외형, 필살기 발광/리본/입자 및 충격 효과를 개선했습니다. 모바일 전체 모험 화면과 메뉴 전환, 주변 레이더 미니맵을 추가했습니다. 1인칭, 기존 데이터·전투 판정·지형 충돌·성장 규칙을 유지합니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v039','log','v0.39 · 모험의 첫걸음 & 정밀 전투','첫 로그인 대화형 튜토리얼: 훈련교관 루크, 보급관 세라, 길잡이 아린과 대화하세요. 원형·회전 지형 충돌과 전방 무기 판정, 지형에 막히는 기본 공격, 몬스터 공격 예고 및 회피를 적용했습니다. 이동 보정 및 그래픽 렌더링 부하를 개선했습니다. 기존 계정과 성장 데이터는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v040','log','v0.40 · 길과 검기의 정밀 조정','나무 잎과 낮은 장식의 불필요한 충돌을 제거하고, 바위의 실제 메시 및 수정의 다각형 모서리에 맞춰 좁은 길 이동을 개선했습니다. 필드 근접 공격 범위와 적 몸체 접촉 판정을 조정하고 실제 검기 범위도 반영했습니다. 몬스터 공격 범위, PvP, 계정과 성장 데이터는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v041','log','v0.41 · 여명의 궤적: 비주얼 개편','오리지널 파노라마 하늘과 카메라 회전, 새로운 셀 셰이딩과 자연광, 나뭇가지·잎·지붕과 건축 디테일, 캐릭터 주변 부드러운 접촉 그림자, 모험 화면 중심의 메뉴 디자인으로 리뉴얼했습니다. 기존 지형 충돌, 공격 판정, 계정과 플레이어 성장 데이터는 유지됩니다.','SYSTEM',time.time()))
    c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',('release-v042','log','v0.42 · 하늘 정원','마을에 하늘 정원과 별빛 분수가 등장합니다. 이동 입력 전송과 동기화 방식을 개선하고 타격 연출을 바꿨습니다. 모험 중 설정 버튼을 누르거나 O 키로 화질, 카메라와 소리를 조절하세요.','SYSTEM',time.time()))

    # One-time owner-authorized retirement: never delete a newly registered account on restart.
    c.execute('CREATE TABLE IF NOT EXISTS maintenance_migrations (id TEXT PRIMARY KEY, applied_at REAL NOT NULL)')
    migration='retire-qualitytest-1205-20261206'
    claimed=c.execute('INSERT INTO maintenance_migrations(id,applied_at) VALUES(?,?) ON CONFLICT(id) DO NOTHING',(migration,time.time())).rowcount
    if claimed:
        target='QualityTest_1205'
        # The account was verified to have no dependencies. Fail safely if that changes.
        dependencies=c.execute('SELECT (SELECT COUNT(*) FROM google_accounts WHERE name=?) + (SELECT COUNT(*) FROM guilds WHERE owner=?) + (SELECT COUNT(*) FROM guild_members WHERE player=?) + (SELECT COUNT(*) FROM friendships WHERE sender=? OR receiver=?) + (SELECT COUNT(*) FROM friend_messages WHERE sender=? OR receiver=?) AS total',(target,)*7).fetchone()['total']
        if dependencies==0:
            c.execute('DELETE FROM users WHERE name=?',(target,))
        else:
            print('Test account retirement skipped: linked records exist.',flush=True)
    ANNOUNCEMENTS.extend(dict(row) for row in c.execute('SELECT * FROM game_announcements ORDER BY published_at DESC,id DESC LIMIT 50').fetchall())
    c.execute('CREATE INDEX IF NOT EXISTS friend_messages_pair ON friend_messages(sender,receiver,sent_at)')
    for r in c.execute('SELECT sender,receiver,status FROM friendships').fetchall(): FRIENDS[(r['sender'],r['receiver'])]=r['status']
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
# Cosmetic choices are intentionally independent of combat stats and gear.
APPEARANCE_OPTIONS={
    'body':('balanced','slender','strong'),
    'skin':('fair','warm','tan','deep','porcelain','olive'),
    'hair':('short','swept','long','braid','shaved','bob','ponytail','spiky','asym','wolfcut'),
    'hair_color':('black','brown','blond','silver','auburn','rose','midnight','white'),
    'eyes':('brown','blue','green','gray','violet','amber','ice'),
    'cloak':('none','navy','crimson','forest','ivory','obsidian','azure','plum'),
    'face':('classic','soft','sharp'),
    'outfit':('armored','robe','scout'),
    'accent':('gold','silver','jade','ruby','azure'),
    'accessory':('none','earrings','circlet','scar','pendant'),
    'style':('soft','sharp','razor')
}
APPEARANCE_DEFAULT={'body':'balanced','skin':'warm','hair':'short','hair_color':'brown','eyes':'brown','cloak':'navy','face':'classic','outfit':'armored','accent':'gold','accessory':'none','style':'sharp'}
def appearance_of(p):
    a=p.get('appearance')
    if not isinstance(a,dict):a={}
    return {k:a[k] if isinstance(a.get(k),str) and a[k] in options else APPEARANCE_DEFAULT[k] for k,options in APPEARANCE_OPTIONS.items()}
def appearance_action(p,value):
    if not isinstance(value,dict) or not {'body','skin','hair','hair_color','eyes','cloak'}<=set(value) or any(k not in APPEARANCE_OPTIONS or not isinstance(v,str) or v not in APPEARANCE_OPTIONS[k] for k,v in value.items()):
        return 400,'외형 선택값이 올바르지 않습니다.'
    p['appearance']={**appearance_of(p),**value};save(p);say(p,'외형 저장 완료! 다른 모험가에게도 적용됩니다.')
    return 200,p['msg']

def default(name): return dict(name=name,stat_hp_bonus=0,stat_alloc={'strength':0,'intelligence':0,'concept':0,'health':0,'defense':0},appearance=dict(APPEARANCE_DEFAULT),tutorial_step=0,x=3200.,y=2000.,hp=100,maxhp=100,level=1,xp=0,gold=80,atk=22,potions=3,kills=0,weapon=0,armor=0,enhancement_version=2,quest=0,quest_kills=0,map_version=3,realm=0,quest2=0,quest2_kills=0,quest3=0,quest3_kills=0,realm3_unlocked=False,quest4=0,quest4_kills=0,realm4_unlocked=False,update_alerts=True,announcement_seen=0,job='novice',realm2_unlocked=False,admin_gear_granted=False,pvp_wins=0,pvp_losses=0,pvp_draws=0,npc_quests={},npc_cooldowns={},npc_duels={},learned_skills=[],skill_slots=[None,None,None],inventory=['weapon:common:1','armor:common:1'],equipped={'weapon':'weapon:common:1','armor':'armor:common:1'})
def migrate_enhancement(p,old_version):
    if old_version>=2:return False
    # Old accounts already include the original flat gains; add only the difference.
    w,a=p['weapon'],p['armor']
    p['atk']+=2*w*(w-1)
    extra_hp=4*a*(a-1)
    p['maxhp']+=extra_hp;p['hp']=min(p['maxhp'],p['hp']+extra_hp)
    p['enhancement_version']=2
    return True

def shop_quote(p,act):
    if act=='sword':level=p['weapon'];cost=30+20*level;gain=12+4*level
    elif act=='armor':level=p['armor'];cost=35+20*level;gain=25+8*level
    else:level=0;cost=15;gain=1
    return dict(cost=0 if free_shop(p) else cost,gain=gain,next_level=level+1)

def shop_purchase(p,act):
    quote=shop_quote(p,act);cost,gain=quote['cost'],quote['gain']
    if p['gold']<cost:return 400,f'골드 부족! {cost:,} G 필요 (보유 {p["gold"]:,} G).'
    p['gold']-=cost
    if act=='sword':
        p['weapon']+=1;p['atk']+=gain;label=f'무기 +{p["weapon"]} · 기본 공격력 +{gain:,}'
    elif act=='armor':
        p['armor']+=1;p['maxhp']+=gain;p['hp']+=gain;label=f'갑옷 +{p["armor"]} · 최대 체력 +{gain:,}'
    else:p['potions']+=1;label='물약 +1'
    effect('purchase',p,actor=p['name']);say(p,'구매 완료! '+label);save(p)
    return 200,p['msg']

def load(name):
    with db() as c: r=c.execute('SELECT data FROM users WHERE name=?',(name,)).fetchone()
    raw=json.loads(r['data']);p={**default(name),**raw,'name':name};p['appearance']=appearance_of(p)
    migrated=migrate_enhancement(p,raw.get('enhancement_version',1))
    stats_migrated=migrate_stats(p,raw)
    if raw.get('map_version',1)<2:
        p['x']=3200.;p['y']=2000.;p['gold']+=80
        if p['quest']>=5:p['quest']=10;p['quest_kills']=0
        p['map_version']=2
    map_migrated=raw.get('map_version',1)<3
    if map_migrated:
        ox,oy=SECTOR_OFFSETS.get(raw.get('realm',1),(0,0));p['x']+=ox;p['y']+=oy
        p['map_version']=3;p['realm']=0
    p['x'],p['y']=safe_position(p['x'],p['y'])
    if normalize_gear(p) or migrated or stats_migrated or map_migrated:save(p)
    p.update(return_cd=0,travel_cd=0,last=time.monotonic(),dx=0,dy=0,move=0,attack=0,magic=0,skill_cds={},hit=0,chat=0,msg='난리 대륙에 오신 것을 환영합니다!',notice=0); return p

def save(p):
    data={k:p[k] for k in default(p['name'])}
    with db() as c: c.execute('UPDATE users SET data=? WHERE name=?',(json.dumps(data,ensure_ascii=False),p['name']))

def effect(kind,entity,**extra):
    global EFFECT_NEXT
    EFFECT_NEXT+=1
    EFFECTS.append(dict(id=EFFECT_NEXT,t=time.monotonic(),realm=0,x=entity['x'],y=entity['y'],kind=kind,**extra))
def visible_effects(p):
    t=time.monotonic()
    return [{k:v for k,v in e.items() if k!='t'}|{'age':round(t-e['t'],3)} for e in EFFECTS if t-e['t']<=2.2 and (e.get('actor')==p['name'] or math.hypot(e['x']-p['x'],e['y']-p['y'])<1000)][-80:]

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
REGIONS2=[
 ('town','각성의 왕도',3200,2000,2900,3500,1700,2300,'#657a9b'),
 ('astral','별빛 수림',2200,1800,1200,2700,1050,2450,'#507d8d'),
 ('ruin','망각의 유적',1900,2900,800,2600,2500,3700,'#9a7d68'),
 ('beast','천둥 초원',4100,2600,3700,5200,2400,3700,'#678c71'),
 ('knight','검은 왕국',3200,1150,2700,3650,500,1500,'#64657f'),
 ('shadow','그림자 협곡',850,1550,100,1100,600,2400,'#4a486c'),
 ('titan','태고의 사막',3900,1000,3700,5000,100,1500,'#ad8d77'),
 ('frost','영원의 빙궁',1800,650,1250,2650,100,950,'#a2cdd4'),
 ('inferno','심연의 화산',5550,2100,5250,6300,1400,2900,'#a05b59'),
 ('wyrm','용왕의 고원',5600,3350,5250,6300,3000,3900,'#8265ac'),
 ('abyss','혼돈의 성역',5650,750,5100,6300,100,1300,'#59395e')]
# name, HP, damage, gold, speed, kind, XP. World 2 is a separate multiplayer instance.
KINDS2=[
 ('별빛 망령',2800,95,300,55,'astral',340),('고대 파수꾼',3700,115,400,50,'ruin',450),
 ('천둥 야수',4600,135,500,80,'beast',560),('검은 기사',6000,155,600,62,'knight',700),
 ('그림자 암살자',7800,175,720,95,'shadow',850),('태고의 거인',9800,195,850,45,'titan',1000),
 ('빙결 군주',12500,220,1050,65,'frost',1200),('심연의 악령',15500,250,1300,70,'inferno',1500),
 ('고대 용왕',19000,280,1600,85,'wyrm',1900),('태초의 혼돈왕',90000,390,12000,55,'abyss',10000)]
QUESTS2=[(f'{i+1}장 · {r[1]}의 시련' if i<9 else '각성의 이계 최종장 · 태초의 혼돈왕',k[0],k[5],(8+i if i<9 else 1),1200+i*700 if i<9 else 16000,700+i*400 if i<9 else 10000,r[1]) for i,(r,k) in enumerate(zip(REGIONS2[1:],KINDS2))]
STORY2=['별빛 숲에서 각성의 힘을 시험하라.','잊힌 왕국의 비밀을 밝혀라.','천둥 야수를 이겨 새로운 힘을 얻자.','검은 왕국의 기사단을 돌파하자.','그림자 속 숨은 직업의 단서를 찾아라.','거인에게서 태고의 문장을 되찾자.','얼어붙은 궁전의 봉인을 풀자.','심연의 불꽃을 제압하라.','용왕의 시험을 통과하라.','혼돈왕을 쓰러뜨리고 세계를 구원하라.']
REGIONS3=[
 ('town','천상의 수도',3200,2000,2900,3500,1700,2300,'#786ca3'),
 ('nebula','성운의 숲',2200,1800,1200,2700,1050,2450,'#536ba2'),
 ('crystal','수정의 폐허',1900,2900,800,2600,2500,3700,'#7268a5'),
 ('storm','폭풍의 대지',4100,2600,3700,5200,2400,3700,'#547d90'),
 ('sanctum','황금 성전',3200,1150,2700,3650,500,1500,'#a68a51'),
 ('void','공허의 협곡',850,1550,100,1100,600,2400,'#51436d'),
 ('meteor','운석 사막',3900,1000,3700,5000,100,1500,'#a76c5d'),
 ('eternal','시간의 궁전',1800,650,1250,2650,100,950,'#8ab9bf'),
 ('eclipse','일식의 화산',5550,2100,5250,6300,1400,2900,'#8f4659'),
 ('celestial','천룡의 고원',5600,3350,5250,6300,3000,3900,'#8676bd'),
 ('oblivion','종언의 성역',5650,750,5100,6300,100,1300,'#362b58')]
KINDS3=[
 ('성운의 망령',180000,650,5500,65,'nebula',5500),
 ('수정 파수꾼',260000,850,7800,55,'crystal',8000),
 ('폭풍 포식자',380000,1150,11000,85,'storm',11000),
 ('황금 성기사',520000,1550,15000,65,'sanctum',15000),
 ('공허 암살자',750000,2050,22000,100,'void',22000),
 ('운석 거신',1100000,2800,32000,45,'meteor',32000),
 ('시간의 수호자',1650000,3800,46000,65,'eternal',45000),
 ('일식의 군주',2400000,5200,66000,70,'eclipse',65000),
 ('천상의 용제',3800000,7600,100000,85,'celestial',100000),
 ('종언의 지배자',25000000,15000,500000,60,'oblivion',350000)]
QUESTS3=[(f'{i+1}장 · {r[1]}의 균열' if i<9 else '천상의 경계 최종장 · 종언의 지배자',k[0],k[5],8+i if i<9 else 1,k[6]*3,k[3]*3,r[1]) for i,(r,k) in enumerate(zip(REGIONS3[1:],KINDS3))]
STORY3=['성운의 이상 현상을 조사하고 경계의 첫 인장을 되찾아라.','수정 폐허에 갇힌 기억을 해방하라.','폭풍을 잠재워 하늘길을 열어라.','황금 성전의 타락한 기사들을 제압하라.','공허의 균열에서 세계를 먹는 그림자를 막아라.','운석 거신을 쓰러뜨려 천상의 핵을 회수하라.','시간의 궁전을 뒤틀림에서 구하라.','일식의 어둠을 몰아내라.','천룡의 시험을 통과하라.','모든 인장을 모았다. 종언의 지배자를 쓰러뜨려 세계를 지켜라.']
# World 4: the machine kingdom. A rearranged geography and a distinct visual identity.
REGIONS4=[
 ('town','철의 수도',3200,2000,2900,3500,1700,2300,'#526576'),
 ('rustwood','녹슨 숲',4100,2600,3700,5200,2400,3700,'#52796b'),
 ('foundry','용광로 도시',5550,2100,5250,6300,1400,2900,'#a45b3f'),
 ('archive','기억의 기록소',1900,2900,800,2600,2500,3700,'#6b7297'),
 ('rail','폐철도 협곡',850,1550,100,1100,600,2400,'#877363'),
 ('reactor','푸른 동력로',2200,1800,1200,2700,1050,2450,'#3b8990'),
 ('glass','유리 사막',3900,1000,3700,5000,100,1500,'#b3a38b'),
 ('frozenlab','동결 연구소',1800,650,1250,2650,100,950,'#9bc0cf'),
 ('signal','침묵의 송신탑',3200,1150,2700,3650,500,1500,'#6d638b'),
 ('airship','추락한 공중함대',5600,3350,5250,6300,3000,3900,'#7b8790'),
 ('engine','영겁의 기관실',5650,750,5100,6300,100,1300,'#87473d')]
KINDS4=[
 ('녹슨 추적기',900000,2800,45000,75,'rustwood',42000),
 ('용광로 집행기',1500000,3900,70000,55,'foundry',65000),
 ('기억 포식자',2300000,5100,100000,80,'archive',95000),
 ('철갑 맹수',3400000,6500,140000,90,'rail',130000),
 ('과부하 파수기',4900000,8200,190000,65,'reactor',180000),
 ('유리 거신',6800000,10400,260000,45,'glass',240000),
 ('동결 실험체',9200000,13000,350000,65,'frozenlab',320000),
 ('신호 교란자',12500000,16500,470000,85,'signal',420000),
 ('기계 비룡',18000000,21000,650000,85,'airship',600000),
 ('영겁의 기계왕',120000000,40000,2500000,60,'engine',1800000)]
QUESTS4=[(f'{i+1}장 · {r[1]}의 비밀' if i<9 else '잿빛 기계왕국 최종장 · 영겁의 기계왕',k[0],k[5],10+i if i<9 else 1,k[6]*3,k[3]*3,r[1]) for i,(r,k) in enumerate(zip(REGIONS4[1:],KINDS4))]
STORY4=['철의 수도에 비상 신호가 도착했다. 녹슨 추적기들을 막고 실종된 정찰대를 찾아라.','폭주하는 용광로의 집행기를 멈춰 도시를 구하라.','기억을 먹어 치우는 기계에게서 왕국의 기록을 되찾아라.','폐철도의 철갑 맹수를 제압하고 끊긴 수송로를 복구하라.','과부하된 동력로를 안정시켜 수도에 전력을 되돌려라.','유리 사막의 거신이 지키는 핵심 부품을 회수하라.','동결 연구소의 실험체를 막고 기계왕의 기원을 밝혀라.','침묵의 송신탑에서 조종 신호를 끊어라.','추락한 함대의 비룡을 격파하고 기관실의 열쇠를 확보하라.','모든 단서를 모았다. 폭주한 영겁의 기계왕을 쓰러뜨려 왕국을 해방하라.']
REALMS={1:(REGIONS,QUESTS,STORY_TEXT,'quest','quest_kills'),2:(REGIONS2,QUESTS2,STORY2,'quest2','quest2_kills'),3:(REGIONS3,QUESTS3,STORY3,'quest3','quest3_kills'),4:(REGIONS4,QUESTS4,STORY4,'quest4','quest4_kills')}
REALM_KINDS={1:KINDS,2:KINDS2,3:KINDS3,4:KINDS4}
REALM_NAMES={1:'난리 대륙',2:'각성의 이계',3:'천상의 경계',4:'잿빛 기계왕국'}
# Four contiguous geographic sectors, never separate instances or access gates.
SECTOR_OFFSETS={1:(0,0),2:(6400,0),3:(6400,4000),4:(0,4000)}
OPEN_REGIONS=[]
for sector,(regions,_,_,_,_) in REALMS.items():
    ox,oy=SECTOR_OFFSETS[sector]
    for i,r in enumerate(regions):
        k=REALM_KINDS[sector][i-1] if i else None
        OPEN_REGIONS.append(dict(id=f'{sector}:{r[0]}',biome=r[0],sector=sector,name=r[1],x=r[2]+ox,y=r[3]+oy,bounds=[r[4]+ox,r[5]+ox,r[6]+oy,r[7]+oy],color=r[8],unlocked=True,town=i==0,recommended=k[1]//5+k[2]*40 if k else 0,monster=k[0] if k else ''))
OPEN_REGIONS.sort(key=lambda r:r['recommended'])
OPEN_REGION_BY_ID={r['id']:r for r in OPEN_REGIONS}
TOWNS=[r for r in OPEN_REGIONS if r['town']]
def sector_at(p):
    return (3 if p['x']>=6400 else 4) if p['y']>=4000 else (2 if p['x']>=6400 else 1)
def nearest_town(p):
    r=min(TOWNS,key=lambda r:math.hypot(p['x']-r['x'],p['y']-r['y']))
    return r['x'],r['y']

BOSS_KINDS=('boss','abyss','oblivion','engine')
# job: name, description, normal multiplier, skill multiplier, attack range, skill range, cooldown, received damage multiplier, heal percent.
JOBS={
 'novice':('초보 모험가','전직 전',1,3,82,190,6,1,0),
 'warrior':('전사','튼튼한 방어 · 대지 강타',1.28,3.8,95,205,6,.70,0),
 'swordsman':('검사','빠르고 강력한 연속 베기',1.65,4.1,105,170,4.5,.90,0),
 'mage':('마법사','광역 마법 · 긴 사거리',.9,6.4,135,340,5.5,1.05,0),
 'archer':('궁수','원거리 공격 · 화살 폭우',1.35,3.4,240,320,5,.95,0),
 'assassin':('암살자','빠른 기습 · 치명적인 일격',1.8,5.2,95,150,4,.96,0),
 'priest':('성직자','빛의 일격 · 자신과 주변 아군 회복',1.1,2.8,120,250,5,.82,.22),
 'dragonknight':('용기사','용의 방패 · 용염 폭발',1.85,6.3,125,280,4.8,.62,0),
 'shadowlord':('그림자 군주','그림자 일섬 · 초고속 공격',2.3,7.2,135,235,3.8,.80,0),
 'chronomancer':('시간술사','시간 폭풍 · 짧은 필살기 재사용',1.4,8.0,190,380,3.3,.86,0),
 'paladin':('성검의 수호자','성역 · 강한 방어와 아군 회복',1.7,5.2,145,300,4.5,.48,.3),
 'chaos':('혼돈의 계승자','태초의 힘 · 혼돈 폭발',2.8,9.0,210,430,3.5,.55,.12)
}
JOB_SKILLS={'novice':'필살기','warrior':'대지 강타','swordsman':'연속 베기','mage':'광역 마법','archer':'화살 폭우','assassin':'치명적 일격','priest':'빛의 축복','dragonknight':'용염 폭발','shadowlord':'그림자 일섬','chronomancer':'시간 폭풍','paladin':'성역','chaos':'혼돈 폭발'}
BASIC_JOBS=('warrior','swordsman','mage','archer','assassin','priest')
HIDDEN_JOBS={
 'dragonknight':('각성의 이계 3장 완료 + 무기 +5',lambda p:p['quest2']>=3 and p['weapon']>=5),
 'shadowlord':('각성의 이계 4장 완료 + 누적 처치 100',lambda p:p['quest2']>=4 and p['kills']>=100),
 'chronomancer':('각성의 이계 5장 완료 + 레벨 35',lambda p:p['quest2']>=5 and p['level']>=35),
 'paladin':('각성의 이계 6장 완료 + 갑옷 +5',lambda p:p['quest2']>=6 and p['armor']>=5),
 'chaos':('각성의 이계 최종장 완료',lambda p:p['quest2']>=len(QUESTS2))
}

# Second awakening: parent, required level, completed World 2 chapters.
SECOND_JOBS={
 'berserker':('warrior',40,3),
 'swordmaster':('swordsman',40,3),
 'archmage':('mage',40,3),
 'windranger':('archer',40,3),
 'nightblade':('assassin',40,3),
 'highpriest':('priest',40,3),
 'dragonemperor':('dragonknight',60,6),
 'abyssmonarch':('shadowlord',60,6),
 'timeoverlord':('chronomancer',60,6),
 'celestialguard':('paladin',60,6),
 'chaossovereign':('chaos',80,10),
 'concept':('fatebreaker',0,0),
}
JOBS.update({
 'berserker':('광전사', '강력한 근접 공격과 강철 방어 · 대지 분쇄', 1.95, 5.8, 115, 245, 5, 0.58, 0),
 'swordmaster':('검성', '빠른 공격과 연속 검기 · 천공검무', 2.45, 6.5, 135, 235, 3.7, 0.78, 0),
 'archmage':('대마법사', '장거리 광역 마법 · 별빛 대폭발', 1.5, 9.5, 160, 395, 4.4, 0.92, 0),
 'windranger':('폭풍궁수', '긴 사거리와 화살 폭풍 · 폭풍의 화살', 2.05, 5.6, 285, 380, 4.2, 0.82, 0),
 'nightblade':('밤의 심판자', '빠른 기습과 강한 필살기 · 월영 난무', 2.65, 7.8, 125, 205, 3.3, 0.85, 0),
 'highpriest':('대성직자', '자신과 아군 회복 및 빛 공격 · 천상의 축복', 1.65, 4.5, 150, 300, 4, 0.68, 0.32),
 'dragonemperor':('용제', '용염의 파괴력과 용린 방어 · 용왕의 격노', 2.65, 9.0, 160, 340, 4, 0.5, 0),
 'abyssmonarch':('심연의 군주', '초고속 암흑검기 · 심연 멸절', 3.25, 10.2, 170, 300, 3.1, 0.66, 0),
 'timeoverlord':('시간의 지배자', '강한 광역 공격과 짧은 재사용 · 시간 붕괴', 2.2, 11.2, 235, 440, 2.8, 0.72, 0),
 'celestialguard':('천상의 수호자', '최상급 방어와 회복 · 천상의 성역', 2.35, 7.5, 175, 355, 3.9, 0.38, 0.4),
 'chaossovereign':('혼돈의 지배자', '혼돈의 광역 파괴와 회복 · 태초의 종말', 3.65, 12.5, 245, 490, 2.9, 0.44, 0.2),
})
JOBS.update({'fatebreaker':('운명을 거스르는 자','창조자가 정한 운명을 거스른 대가 · 모든 직업의 장점 계승 · 운명 절단',4.5,16,320,560,2.1,.30,.40),'concept':('개념','운명을 바꾸는 자가 아닌 운명을 정하고 만드는 자 · 모든 직업의 장점 초월 · 개념 붕괴',7.0,26,380,640,1.7,.20,.50)})
JOB_SKILLS.update({'fatebreaker':'운명 절단','concept':'개념 붕괴'})
HIDDEN_JOBS['fatebreaker']=('초월 NPC 신을 실제로 쓰러뜨린 경우에만 해금 (관리자도 예외 없음) · 깨라고 만든 게 아니다.',lambda p: p['npc_duels'].get('2:god',0)>0)
JOB_SKILLS.update({'berserker':'대지 분쇄','swordmaster':'천공검무','archmage':'별빛 대폭발','windranger':'폭풍의 화살','nightblade':'월영 난무','highpriest':'천상의 축복','dragonemperor':'용왕의 격노','abyssmonarch':'심연 멸절','timeoverlord':'시간 붕괴','celestialguard':'천상의 성역','chaossovereign':'태초의 종말'})
def base_job(j):return SECOND_JOBS[j][0] if j in SECOND_JOBS else j
def admin(p): return bool(ADMIN_NAME and p['name']==ADMIN_NAME)
TRANSCENDENT_JOBS=frozenset(('fatebreaker','concept'))
INTELLIGENCE_JOBS=frozenset(('mage','archer','priest','chronomancer','chaos'))
STAT_GAINS={'strength':5,'intelligence':8,'concept':0,'health':25,'defense':4}
STAT_LABELS={'strength':'힘','intelligence':'지능','concept':'개념','health':'건강','defense':'방어력'}
def stat_keys(job):
    if job in TRANSCENDENT_JOBS:return ('concept',)
    return ('strength','intelligence','health','defense') if base_job(job) in INTELLIGENCE_JOBS else ('strength','health','defense')
def stat_alloc(p):
    return p.get('stat_alloc',{})
def stat_value(p,k):
    return stat_alloc(p).get(k,0)
def stat_total(p):
    return max(0,(p['level']-1)*3)
def stat_remaining(p):
    return max(0,stat_total(p)-sum(stat_alloc(p).values()))
def stat_gains(p):
    # All existing and future points scale with current level, with no gameplay cap.
    return {k:v*p['level'] for k,v in STAT_GAINS.items() if k!='concept'}
def normal_attack_base(p):
    return p['atk']+gear_bonus(p,'weapon')+stat_gains(p)['strength']*(stat_value(p,'strength')+stat_value(p,'concept'))
def skill_attack_base(p):
    return normal_attack_base(p)+stat_gains(p)['intelligence']*(stat_value(p,'intelligence')+stat_value(p,'concept'))
def total_defense(p):
    return 2*p['armor']+gear_bonus(p,'armor')+stat_gains(p)['defense']*(stat_value(p,'defense')+stat_value(p,'concept'))
def sync_stat_hp(p):
    # Track only the stat-derived portion of stored max HP. Preserve level-up
    # and armor-enhancement HP, and never count the same stat bonus twice.
    bonus=stat_gains(p)['health']*(stat_value(p,'health')+stat_value(p,'concept'))
    delta=bonus-p['stat_hp_bonus']
    p['stat_hp_bonus']=bonus
    p['maxhp']+=delta
    if delta:p['hp']=max(1,min(p['maxhp'],p['hp']+delta))
    return bool(delta)
def stat_status(p):
    return dict(total=None if admin(p) else stat_total(p),remaining=None if admin(p) else stat_remaining(p),allocated=dict(stat_alloc(p)),allowed=list(stat_keys(p['job'])),admin=admin(p),transcendent=p['job'] in TRANSCENDENT_JOBS,level=p['level'],gains=stat_gains(p),normal=int(normal_attack_base(p)*job_config(p)[2]),skill=int(skill_attack_base(p)*job_config(p)[3]),defense=total_defense(p),maxhp=p['maxhp'])
def stat_reconcile_job(p,old_job):
    a=p['stat_alloc'];job=p['job']
    if job in TRANSCENDENT_JOBS:
        for k in ('strength','intelligence','health','defense'):
            a['concept']+=a[k];a[k]=0
    else:
        # Refund unified points rather than multiplying their spent budget.
        a['concept']=0
        if 'intelligence' not in stat_keys(job):a['intelligence']=0
    sync_stat_hp(p)
def migrate_stats(p,raw):
    before=(dict(stat_alloc(p)),p['maxhp'],p['hp'])
    legacy='stat_hp_bonus' not in raw
    if legacy:
        # Before v0.29 only health points granted baked-in HP, at +25 each.
        p['stat_hp_bonus']=25*stat_value(p,'health')
    stat_reconcile_job(p,p['job'])
    return legacy or before!=(stat_alloc(p),p['maxhp'],p['hp'])
def stat_allocate(p,values):
    if admin(p):return 403,'관리자 무한 능력치에는 스탯 배분이 필요하지 않습니다.'
    if not isinstance(values,dict) or not values or any(k not in stat_keys(p['job']) or type(v) is not int or v<=0 for k,v in values.items()):
        return 400,'현재 직업에서 사용할 수 있는 양의 정수 스탯만 배분하세요.'
    spent=sum(values.values())
    if spent>stat_remaining(p):return 400,'남은 스탯 포인트가 부족합니다.'
    for k,v in values.items():p['stat_alloc'][k]+=v
    sync_stat_hp(p)
    say(p,f'스탯 {spent:,}포인트 배분 완료! 남은 포인트 {stat_remaining(p):,}');save(p)
    return 200,p['msg']

# Learnable combat skills. Q remains the original signature move.
SKILL_PATTERNS={
 'double':(2,0.72,1.0,4,0,False,'2연속 공격'),
 'triple':(3,0.55,1.05,6,0,False,'3연속 공격'),
 'arrow2':(2,0.78,1.2,4,0,True,'화살 2발 연속 발사'),
 'arrow3':(3,0.64,1.25,6,0,True,'화살 3발 연속 발사'),
 'burst':(1,1.45,1.05,8,0,False,'강력한 집중 공격'),
 'wave':(1,1.10,1.35,7,0,False,'넓은 범위 광역 공격'),
 'heal':(1,0.75,1.0,10,.28,False,'공격과 최대 체력 28% 회복'),
}
SKILL_NAMES={
 'novice':(('연속 타격','double'),('충격파','wave')),
 'warrior':(('방패 강타','burst'),('대지 연격','double')),
 'swordsman':(('쌍검 베기','double'),('삼연 검무','triple')),
 'mage':(('불꽃 창','burst'),('빙결 폭풍','wave')),
 'archer':(('더블 샷','arrow2'),('삼중 관통 화살','arrow3')),
 'assassin':(('그림자 연타','triple'),('급소 관통','burst')),
 'priest':(('치유의 빛','heal'),('성광 파동','wave')),
 'dragonknight':(('용아 연격','double'),('용염 심판','wave')),
 'shadowlord':(('그림자 분신','triple'),('암흑 단죄','burst')),
 'chronomancer':(('시간 연타','triple'),('시간의 균열','wave')),
 'paladin':(('성스러운 치유','heal'),('빛의 심판','burst')),
 'chaos':(('혼돈 연쇄','triple'),('혼돈의 파멸','wave')),
 'berserker':(('광폭 연격','triple'),('산맥 분쇄','burst')),
 'swordmaster':(('삼천 검영','triple'),('천공 절단','wave')),
 'archmage':(('별의 창','burst'),('은하 폭발','wave')),
 'windranger':(('폭풍 더블 샷','arrow2'),('질풍 삼연발','arrow3')),
 'nightblade':(('월영 삼섬','triple'),('밤의 처형','burst')),
 'highpriest':(('천상 회복','heal'),('신성 폭풍','wave')),
 'dragonemperor':(('용제의 삼격','triple'),('용왕의 심판','burst')),
 'abyssmonarch':(('심연의 잔상','triple'),('심연 붕괴','wave')),
 'timeoverlord':(('시간 역행','heal'),('시공 붕괴','wave')),
 'celestialguard':(('천상의 은총','heal'),('성역 폭발','wave')),
 'chaossovereign':(('혼돈 삼연격','triple'),('태초 소멸','burst')),
 'fatebreaker':(('운명 역류','heal'),('운명의 단절','burst')),
 'concept':(('법칙 재작성','heal'),('개념의 종언','wave')),
}
SKILLS={}
for family,moves in SKILL_NAMES.items():
    hidden=base_job(family) in HIDDEN_JOBS
    advanced=family in SECOND_JOBS
    start=5 if family=='novice' else 60 if family in ('fatebreaker','concept') else 60 if advanced and hidden else 40 if advanced else 25 if hidden else 10
    for i,(name,kind) in enumerate(moves):
        count,mult,reach,cd,heal,arrow,desc=SKILL_PATTERNS[kind]
        SKILLS[family+str(i+1)]=dict(id=family+str(i+1),name=name,job=family,rank='초월' if family in ('fatebreaker','concept') else '히든' if hidden else '고급' if advanced else '일반',kind=kind,hits=count,mult=mult,reach=reach,cd=cd,heal=heal,arrow=arrow,description=desc,level=start+10*i,cost=(start+10*i)*20,wins=0)
SKILLS['authority_null']=dict(id='authority_null',name='권능 말소',job=None,rank='최상위 히든 · 랭커',kind='authority',hits=1,mult=3,reach=1.5,cd=30,heal=0,arrow=False,description='적 권능 8초 봉인 · 일반 결투 상대 최대 HP 35% 이상 피해 · 관리자 면역 · 동급 권능 및 초월 시련 광역기 예외',level=0,cost=0,wins=100)
def compatible_skill(p,s):
    return s['job'] is None or s['job']=='novice' or s['job'] in (p['job'],base_job(p['job'])) or (p['job'] in TRANSCENDENT_JOBS and s['job'] not in TRANSCENDENT_JOBS)
def skill_available(p,s):
    return compatible_skill(p,s) and (admin(p) or p['level']>=s['level']) and p['pvp_wins']>=s['wins']
def equipped_skills(p):
    return [sid if isinstance(sid,str) and sid in SKILLS and sid in p['learned_skills'] and skill_available(p,SKILLS[sid]) else None for sid in p['skill_slots']]
def skill_status(p,compact=False):
    t=time.monotonic();a=ARENAS.get(ARENA_BY_PLAYER.get(p['name']));f=a['fighters'][p['name']] if a else None
    slots=f['skill_slots'] if f else equipped_skills(p);cds=f['extra_cds'] if f else p.get('skill_cds',{})
    result=dict(slots=[dict(id=sid,name=SKILLS[sid]['name'],cd=max(0,cds.get(sid,0)-t)) if sid else None for sid in slots],suppressed=max(0,f.get('silenced_until',0)-t) if f else 0)
    if compact:return result
    result['catalog']=[dict(id=s['id'],name=s['name'],rank=s['rank'],description=s['description'],level=s['level'],wins=s['wins'],cost=0 if free_shop(p) else s['cost'],cooldown=s['cd'],learned=s['id'] in p['learned_skills'],available=skill_available(p,s),job=JOBS[s['job']][0] if s['job'] else '모든 직업') for s in SKILLS.values() if compatible_skill(p,s)]
    return result
def skill_action(p,act,d):
    sid=d.get('id')
    if act=='skill_learn':
        if not isinstance(sid,str) or sid not in SKILLS:return 400,'알 수 없는 스킬입니다.'
        s=SKILLS[sid]
        if not skill_available(p,s):return 403,'스킬의 직업·레벨·결투 승수 조건을 충족하세요.'
        if sid in p['learned_skills']:return 400,'이미 배운 스킬입니다.'
        cost=0 if free_shop(p) else s['cost']
        if p['gold']<cost:return 400,'골드가 부족합니다.'
        p['gold']-=cost;p['learned_skills'].append(sid);say(p,s['name']+' 습득 완료!')
    else:
        slot=d.get('slot')
        if type(slot) is not int or not 1<=slot<=3:return 400,'스킬 슬롯을 선택하세요.'
        if sid is not None:
            if not isinstance(sid,str) or sid not in SKILLS or sid not in p['learned_skills'] or not skill_available(p,SKILLS[sid]):return 403,'사용 가능한 배운 스킬만 장착할 수 있습니다.'
            p['skill_slots']=[None if x==sid else x for x in p['skill_slots']]
        p['skill_slots'][slot-1]=sid;say(p,'스킬 슬롯 변경 완료!')
    save(p);return 200,p['msg']
def use_skill(p,slot):
    if type(slot) is not int or not 1<=slot<=3:return 400,'잘못된 스킬 슬롯'
    a=ARENAS.get(ARENA_BY_PLAYER.get(p['name']))
    sid=(a['fighters'][p['name']]['skill_slots'] if a else equipped_skills(p))[slot-1]
    if not sid:return 400,'스킬을 먼저 배우고 장착하세요.'
    return arena_attack(p,True,sid) if a else fight(p,True,sid)
# Equipment grade and enhancement are independent; the original weapon/armor counters stay intact.
GRADE_NAMES=['노말','레어','유니크','에인션트','레전더리','신화','최강']
GRADE_COLORS=['#bac5ce','#65b6ff','#ba7ef4','#54e0bd','#ffd36a','#ff7979','#f5a5ff','#f7d9a4']
FAMILIES={
 'common':('공용','모험가의 검','모험가의 갑옷',100),
 'warrior':('전사','전사의 대검','전사의 중갑',115),
 'swordsman':('검사','검사의 장검','검사의 경갑',115),
 'mage':('마법사','마법사의 지팡이','마법사의 로브',115),
 'archer':('궁수','궁수의 활','궁수의 가죽갑옷',115),
 'assassin':('암살자','암살자의 쌍단검','암살자의 은신복',115),
 'priest':('성직자','성직자의 성봉','성직자의 성의',115),
 'dragonknight':('용기사','용기사의 용창','용기사의 용린갑',135),
 'shadowlord':('그림자 군주','그림자 군주의 암흑검','그림자 군주의 흑의',135),
 'chronomancer':('시간술사','시간술사의 시계봉','시간술사의 초월복',135),
 'paladin':('성검의 수호자','수호자의 성검','수호자의 성광갑',135),
 'chaos':('혼돈의 계승자','계승자의 혼돈검','계승자의 혼돈갑',140),
 'admin':('어드민','관리자의 무한검','관리자의 무한갑',100)
}
FAMILIES.update({
 'berserker':('광전사', '광전사의 파쇄검', '광전사의 강철갑', 130),
 'swordmaster':('검성', '검성의 천공검', '검성의 경갑', 130),
 'archmage':('대마법사', '대마법사의 별빛 지팡이', '대마법사의 로브', 130),
 'windranger':('폭풍궁수', '폭풍궁수의 바람활', '폭풍궁수의 가죽갑옷', 130),
 'nightblade':('밤의 심판자', '심판자의 쌍월검', '심판자의 암영복', 130),
 'highpriest':('대성직자', '대성직자의 천상봉', '대성직자의 성의', 130),
 'dragonemperor':('용제', '용제의 용왕창', '용제의 황금용린갑', 155),
 'abyssmonarch':('심연의 군주', '심연의 멸절검', '심연의 흑갑', 155),
 'timeoverlord':('시간의 지배자', '시간의 지배자 시계봉', '시간의 초월복', 155),
 'celestialguard':('천상의 수호자', '천상의 성검', '천상의 성광갑', 155),
 'chaossovereign':('혼돈의 지배자', '혼돈 지배자의 종말검', '혼돈 지배자의 종말갑', 165),
 'fatebreaker':('운명을 거스르는 자','운명 절단검','운명의 초월갑',190),
 'concept':('개념','개념의 종언','존재의 법칙갑',230),
})
def free_shop(p):return admin(p) or bool(FREE_SHOP_NAME and p['name']==FREE_SHOP_NAME)
# Preserve existing admin item IDs (:66). Immortal equipment IDs 67–71
# sort below admin through a separate display rank.
IMMORTAL_RANKS=tuple(range(67,72))
IMMORTAL_ATK=(3000,4500,6500,9500,15000)
IMMORTAL_DEF=(450,650,950,1400,2200)
IMMORTAL_PRICE=(3000000,8000000,20000000,50000000,120000000)
def rank_info(rank):
    if rank in IMMORTAL_RANKS:
        i=rank-67
        return {'rank':rank,'sort_rank':rank,'grade':'불멸'+str(i+1),'color':('#70f3ff','#5bdcfb','#a7d9ff','#c2e9ff','#f0ffff')[i],'atk':IMMORTAL_ATK[i],'defense':IMMORTAL_DEF[i],'price':IMMORTAL_PRICE[i]}
    if rank==66:return {'rank':66,'sort_rank':72,'grade':'어드민급','color':GRADE_COLORS[7],'atk':1000000,'defense':1000000,'price':0}
    if not 1<=rank<=65:return None
    grade=(rank-1)//10;number=(rank-1)%10+1
    return {'rank':rank,'sort_rank':rank,'grade':('最強'+str(number) if grade==6 else GRADE_NAMES[grade]+str(number)),'color':GRADE_COLORS[grade],'atk':8+4*rank+rank*rank//5,'defense':3+rank*2+rank*rank//20,'price':30+10*rank+4*rank*rank+rank**3//3}
def item_info(item):
    if not isinstance(item,str) or len(item)>60:return None
    parts=item.split(':')
    if len(parts)!=3:return None
    slot,family,rank=parts
    if slot not in ('weapon','armor') or family not in FAMILIES or not rank.isascii() or not rank.isdigit():return None
    rank=int(rank);r=rank_info(rank)
    if not r or item!=f'{slot}:{family}:{rank}' or (family=='admin')!=(rank==66):return None
    f=FAMILIES[family];bonus=(r['atk'] if slot=='weapon' else r['defense'])*f[3]//100
    return dict(id=item,slot=slot,family=family,rank=rank,sort_rank=r['sort_rank'],grade=r['grade'],color=r['color'],name=f[1 if slot=='weapon' else 2],bonus=bonus,price=r['price']*f[3]//100)
def equip_families(p):
    families={'common',p['job'],base_job(p['job'])}&FAMILIES.keys()
    if p['job'] in TRANSCENDENT_JOBS:families.update(k for k in FAMILIES if k not in ('admin','concept','fatebreaker'))
    if admin(p):families.add('admin')
    return families
def can_equip(p,item):
    info=item_info(item)
    return bool(info and info['family'] in equip_families(p))
def normalize_gear(p):
    before=(list(p.get('inventory',[])),dict(p.get('equipped',{})))
    inv=[]
    for item in p.get('inventory',[]):
        i=item_info(item)
        if i and (i['family']!='admin' or admin(p)) and item not in inv:inv.append(item)
    for slot in ('weapon','armor'):
        start=f'{slot}:common:1'
        if start not in inv:inv.append(start)
    p['inventory']=inv
    slots={}
    for slot in ('weapon','armor'):
        chosen=p.get('equipped',{}).get(slot)
        if admin(p):
            gift=f'{slot}:admin:66'
            if gift not in inv:inv.append(gift)
            # Admin gift is the default on upgrade, but subsequent choices are respected.
            if not p.get('admin_gear_granted'):chosen=gift
        selected=item_info(chosen)
        if chosen not in inv or not selected or selected['slot']!=slot or not can_equip(p,chosen):
            chosen=max((x for x in inv if item_info(x)['slot']==slot and can_equip(p,x)),key=lambda x:item_info(x)['bonus'])
        slots[slot]=chosen
    p['equipped']=slots
    if admin(p):p['admin_gear_granted']=True
    return before!=(inv,slots)
def gear_bonus(p,slot):
    info=item_info(p.get('equipped',{}).get(slot))
    return info['bonus'] if info and can_equip(p,info['id']) else 0
def gear_appearance(p):
    w=item_info(p['equipped']['weapon']);a=item_info(p['equipped']['armor'])
    return {'gear_family':w['family'],'gear_weapon_color':w['color'],'gear_armor_color':a['color'],'appearance':appearance_of(p)}
def gear_catalog(p):
    return {'ranks':[rank_info(i) for i in (*range(1,66),*IMMORTAL_RANKS,*((66,) if admin(p) else ()))],'families':{k:{'label':v[0],'weapon':v[1],'armor':v[2],'multiplier':v[3]} for k,v in FAMILIES.items() if k in equip_families(p) or any(x.split(':')[1]==k for x in p['inventory'])}}
def gear_action(p,act,item):
    info=item_info(item)
    if not info or not can_equip(p,item):return (403,'이 직업이나 권한으로는 해당 장비를 사용할 수 없습니다.')
    if act=='gear_buy':
        if item in p['inventory']:return (409,'이미 보유한 장비입니다. 인벤토리에서 장착하세요.')
        price=0 if free_shop(p) else info['price']
        if p['gold']<price:return (400,f'골드 부족! {price} G 필요 (보유 {p["gold"]} G).')
        p['gold']-=price;p['inventory'].append(item)
        # Purchased gear goes to inventory. Equip is an explicit action.
        msg=f'{info["grade"]} {info["name"]} 구매 완료!'
    else:
        if item not in p['inventory']:return (403,'보유한 장비만 장착할 수 있습니다.')
        p['equipped'][info['slot']]=item;msg=f'{info["grade"]} {info["name"]} 장착 완료!'
    effect('purchase',p,actor=p['name']);say(p,msg);save(p);return (200,msg)
def in_town(p):
    return any(r['bounds'][0]<p['x']<r['bounds'][1] and r['bounds'][2]<p['y']<r['bounds'][3] for r in TOWNS)
def region_at(p):
    for r in OPEN_REGIONS:
        x1,x2,y1,y2=r['bounds']
        if x1<=p['x']<=x2 and y1<=p['y']<=y2:return r['name']
    return '대륙의 길'
# Geometry-derived static colliders, bucketed for O(local obstacles) queries.
COLLISION_BOXES=json.loads((ROOT/'static'/'collision.json').read_text())
COLLISION_GRID=defaultdict(list)
def collision_polygon(b):
    k=b[4] if len(b)>4 else 0
    if k==3:
        cx,cy,rx,ry,n=b[5:]
        return [(cx+rx*math.cos(i*math.tau/n),cy+ry*math.sin(i*math.tau/n)) for i in range(n)]
    if k==4:return list(zip(b[5::2],b[6::2]))
    return None
COLLISION_POLYGONS={}
for box in COLLISION_BOXES:
    x1,y1,x2,y2=box[:4]
    poly=collision_polygon(box)
    if poly is not None:COLLISION_POLYGONS[id(box)]=poly
    for gx in range((x1-10)//100,(x2+10)//100+1):
        for gy in range((y1-10)//100,(y2+10)//100+1):COLLISION_GRID[gx,gy].append(box)
WALK_RADIUS=3.5
PLAYER_RADIUS=6 # Combat body stays independent of walking clearance.
def polygon_blocked(x,y,points,r):
    inside=True;r2=r*r
    for i,(bx,by) in enumerate(points):
        ax,ay=points[i-1];dx=bx-ax;dy=by-ay;px=x-ax;py=y-ay
        if dx*py-dy*px<0:inside=False
        t=clamp((px*dx+py*dy)/max(1e-9,dx*dx+dy*dy),0,1)
        if (px-dx*t)**2+(py-dy*t)**2<r2:return True
    return inside
def shape_blocked(x,y,b,r=WALK_RADIUS):
    x1,y1,x2,y2=b[:4]
    if not (x1-r<x<x2+r and y1-r<y<y2+r):return False
    if len(b)>4 and b[4] in (3,4):
        return polygon_blocked(x,y,COLLISION_POLYGONS.get(id(b)) or collision_polygon(b),r)
    if len(b)>4 and b[4]==1:
        return ((x-(x1+x2)/2)/((x2-x1)/2+r))**2+((y-(y1+y2)/2)/((y2-y1)/2+r))**2<1
    if len(b)>4 and b[4]==2:
        cx,cy,hw,hd,a=b[5:];dx=x-cx;dy=y-cy
        x=dx*math.cos(a)-dy*math.sin(a);y=dx*math.sin(a)+dy*math.cos(a)
        dx=max(0,abs(x)-hw);dy=max(0,abs(y)-hd)
    else:
        dx=max(x1-x,0,x-x2);dy=max(y1-y,0,y-y2)
    return dx*dx+dy*dy<r*r or dx==dy==0
def blocked(x,y,r=WALK_RADIUS):
    return any(shape_blocked(x,y,b,r) for b in COLLISION_GRID.get((math.floor(x/100),math.floor(y/100)),()))
def clear_path(a,b):
    dx=b['x']-a['x'];dy=b['y']-a['y'];n=max(1,math.ceil(math.hypot(dx,dy)/2.5))
    return not any(blocked(a['x']+dx*i/n,a['y']+dy*i/n,1) for i in range(1,n+1))
def safe_position(x,y):
    x,y=clamp(x,25,W-25),clamp(y,25,H-25)
    if not blocked(x,y):return x,y
    for radius in range(12,301,12):
        for i in range(16):
            a=i*math.tau/16;xx=clamp(x+math.cos(a)*radius,25,W-25);yy=clamp(y+math.sin(a)*radius,25,H-25)
            if not blocked(xx,yy):return xx,yy
    return x,y
def walk_position(x,y,dx,dy):
    if blocked(x,y):x,y=safe_position(x,y)
    steps=max(1,math.ceil(max(abs(dx),abs(dy))/2.5))
    for _ in range(steps):
        xx=clamp(x+dx/steps,25,W-25);yy=clamp(y+dy/steps,25,H-25)
        if not blocked(xx,yy):x,y=xx,yy
        elif abs(dx)>=abs(dy):
            if not blocked(xx,y):x=xx
            if not blocked(x,yy):y=yy
        else:
            if not blocked(x,yy):y=yy
            if not blocked(xx,y):x=xx
    return x,y
def weapon_kind(family,job):
    f=base_job(family or job)
    if f in ('fatebreaker','concept'):f='chaos'
    if f in ('mage','priest','chronomancer'):return 'staff'
    if f=='archer':return 'bow'
    if f=='assassin':return 'dagger'
    if f=='dragonknight':return 'spear'
    if f in ('warrior','chaos','admin','paladin','shadowlord'):return 'greatsword'
    return 'sword'
MELEE={'sword':(44,47),'greatsword':(56,54),'dagger':(33,38),'spear':(64,29)}
def basic_reach(family,job,old):
    return MELEE.get(weapon_kind(family,job),(old,180))[0]
def basic_contact(f,g,family,job,aim,old,radius=0):
    # Find the closest point of the actual attack sector/shot corridor to the target's body.
    # Extend collision only by the target's physical radius, never a full circle around the player.
    kind=weapon_kind(family,job);dx=g['x']-f['x'];dy=g['y']-f['y'];d=math.hypot(dx,dy)
    reach,half=MELEE.get(kind,(old,180));forward=dx*math.sin(aim)-dy*math.cos(aim)
    if d>reach+radius or forward < -1e-6:return None
    if d<1e-6:return dict(x=f['x'],y=f['y'])
    if kind not in MELEE:
        lateral=dx*math.cos(aim)+dy*math.sin(aim)
        if abs(lateral)>13+radius:return None
        ux,uy=math.sin(aim),-math.cos(aim)
        # The projectile corridor includes its visible thickness.
        tolerance=radius+13;along=forward
    else:
        theta=math.atan2(dx,-dy);delta=math.remainder(theta-aim,math.tau);limit=math.radians(half)
        a=aim+clamp(delta,-limit,limit);ux,uy=math.sin(a),-math.cos(a)
        along=dx*ux+dy*uy;tolerance=radius
    perpendicular2=max(0,d*d-along*along)
    if perpendicular2>tolerance*tolerance:return None
    contact=max(0,along-math.sqrt(max(0,tolerance*tolerance-perpendicular2)))
    if contact>reach:return None
    return dict(x=f['x']+ux*contact,y=f['y']+uy*contact)
def basic_hit(f,g,family,job,aim,old,radius=0):
    return basic_contact(f,g,family,job,aim,old,radius) is not None
def field_basic_hit(p,m,family,job,aim,old):
    contact=basic_contact(p,m,family,job,aim,old,mob_radius(m))
    return contact is not None and clear_path(p,contact)
def arena_basic_hit(f,g,family,job,aim,old,radius=0):
    kind=weapon_kind(family,job);dx=g['x']-f['x'];dy=g['y']-f['y'];d=math.hypot(dx,dy)
    reach,angle={'sword':(49,55),'greatsword':(63,65),'dagger':(36,42),'spear':(75,24)}.get(kind,(old,180))
    return d<=reach+radius and (kind not in MELEE or d<=8 or (dx*math.sin(aim)-dy*math.cos(aim))/d>=math.cos(math.radians(angle)))
def mob_radius(m):
    k=m['kind']
    if k in BOSS_KINDS:return 28
    if k in ('dragon','wyrm','celestial','airship','golem','titan','meteor','reactor','glass'):return 22
    if k in ('slime','astral','nebula','chicken','potato'):return 14
    return 18
def mob_attack_reach(m):
    # Don't make monster attacks stronger when expanding the player's target-body hitbox.
    k=m['kind'];return (24 if k in BOSS_KINDS else 19 if k in ('dragon','wyrm','celestial','airship','golem','titan','meteor','reactor','glass') else 12 if k in ('slime','astral','nebula','chicken','potato') else 15)+18
def mob_attack_hits(m,p,a):
    dx=p['x']-m['x'];dy=p['y']-m['y'];d=math.hypot(dx,dy)
    return d<=a['reach']+PLAYER_RADIUS and (d<=PLAYER_RADIUS or (dx*math.sin(a['aim'])-dy*math.cos(a['aim']))/d>=math.cos(math.radians(a['half']))) and clear_path(m,p)
def spawn(i):
    realm,index=divmod(i,136);realm+=1
    idx=min(index//15,9);k=REALM_KINDS[realm][idx];r=REALMS[realm][0][idx+1]
    if idx==9:x,y=5900,650
    else:
        x,y=random.uniform(r[4]+80,r[5]-80),random.uniform(r[6]+80,r[7]-80)
        while math.hypot(x-r[2],y-r[3])<230:
            x,y=random.uniform(r[4]+80,r[5]-80),random.uniform(r[6]+80,r[7]-80)
    ox,oy=SECTOR_OFFSETS[realm];x,y=safe_position(x+ox,y+oy)
    return dict(id=i,realm=realm,name=k[0],x=x,y=y,home_x=x,home_y=y,hp=k[1],maxhp=k[1],dmg=k[2],gold=k[3],speed=k[4],kind=k[5],xp=k[6],cd=0,respawn=0,warning=0,pulse=0,hitters=set())
for i in range(136*len(REALMS)): MOBS[i]=spawn(i)
def job_config(p):return JOBS.get(p['job'],JOBS['novice'])
def job_unlocked(p,j):
    # No admin bypass for these two earned unlocks. Both remain unlocked permanently.
    if j=='fatebreaker':return p['npc_duels'].get('2:god',0)>0
    if j=='concept':return job_unlocked(p,'fatebreaker') and p['npc_duels'].get('2:existence',0)>0
    if j in SECOND_JOBS:
        parent,level,chapter=SECOND_JOBS[j]
        return admin(p) or (base_job(p['job'])==parent and p['level']>=level and p['quest2']>=chapter and job_unlocked(p,parent))
    return j in BASIC_JOBS or j in HIDDEN_JOBS and (admin(p) or HIDDEN_JOBS[j][1](p))
def change_job(p,j):
    if not isinstance(j,str) or not job_unlocked(p,j):return 403,'아직 해금하지 못한 직업입니다.'
    if p['job']==j:return 400,'이미 해당 직업입니다.'
    old_job=p['job'];p['job']=j;stat_reconcile_job(p,old_job)
    p['skill_slots']=equipped_skills(p)
    normalize_gear(p)
    # Retain existing skill cooldown rather than using job changes to reset it.
    second=j in SECOND_JOBS
    effect('level',p,actor=p['name'],label='2차 전직' if second else '전직')
    say(p,JOBS[j][0]+(' 2차 전직 완료!' if second else ' 전직 완료!'))
    save(p)
    return 200,p['msg']

def active(t): return [p for p in WORLD.values() if t-p['last']<12]
def level_up(p):
    old=p['level']
    while p['xp']>=p['level']*45:
        p['xp']-=p['level']*45;p['level']+=1;p['maxhp']+=20;p['hp']=p['maxhp'];p['atk']+=8
    if p['level']>old:
        sync_stat_hp(p);p['hp']=p['maxhp'];effect('level',p,actor=p['name'],amount=p['level'])
def quest_progress(p,m):
    _,quests,_,key,kills=REALMS[m['realm']];j=p[key]
    if j>=len(quests) or m['kind']!=quests[j][2]:return False
    q=quests[j];p[kills]+=1
    if p[kills]>=q[3]:
        p[key]+=1;p[kills]=0;p['xp']+=q[4];p['gold']+=q[5];level_up(p)
        if p[key]==len(quests):
            msg=REALM_NAMES[m['realm']]+' 스토리 완결!' + (' 혼돈의 계승자 해금!' if m['realm']==2 else '')
        else:msg=q[0]+' 완료! 다음 장: '+quests[p[key]][0]
        if m['realm']==4 and p[key]%2==0:
            for slot in ('weapon','armor'):
                gear=immortal_loot(p,p[key]//2,slot)
                if gear:msg+=' · ['+gear['grade']+'] '+gear['name']+' 획득!'
        say(p,msg+f" (+{q[5]} G)");effect('quest',p,actor=p['name']);return True
    return False
def damage(p,amount):
    if admin(p):p['hp']=p['maxhp'];return
    before=p['hp'];p['hp']=max(0,p['hp']-max(1,int(amount*job_config(p)[7])-total_defense(p)));effect('hurt',p,actor=p['name'],amount=before-p['hp'])
    if p['hp']==0:
        p['x'],p['y']=safe_position(*nearest_town(p));p['hp']=p['maxhp'];p['dx']=p['dy']=p['move']=0;p['gold']=int(p['gold']*.9);effect('portal',p,actor=p['name']);say(p,'기절! 마을에서 부활했습니다. 골드 10% 감소.');save(p)
def fight(p,magic=False,sid=None):
    if p['name'] in ARENA_BY_PLAYER:return arena_attack(p,magic,sid)
    t=time.monotonic();key='magic' if magic else 'attack';job=job_config(p)
    spec=SKILLS.get(sid);cds=p.setdefault('skill_cds',{})
    if t<(cds.get(sid,0) if spec else p[key]):return 400,'재사용 대기 중입니다.'
    reach=job[5]*spec['reach'] if spec else job[5] if magic else job[4]
    cooldown=spec['cd'] if spec and not admin(p) else job[6] if magic and not spec and not admin(p) else .27 if p['job'] in TRANSCENDENT_JOBS else .32 if base_job(p['job']) in ('swordsman','assassin','shadowlord') else .45
    if spec:cds[sid]=t+cooldown
    else:p[key]=t+cooldown
    p['hit']=t+.25
    healing=spec['heal'] if spec else job[8] if magic else 0
    if healing:
        for a in active(t):
            if a['name'] not in ARENA_BY_PLAYER and distance(p,a)<260:
                before=a['hp'];a['hp']=min(a['maxhp'],a['hp']+max(1,int(a['maxhp']*healing)))
                if a['hp']>before:effect('heal',a,actor=a['name'],amount=a['hp']-before)
    aim=p.get('aim',0.);family=item_info(p['equipped']['weapon'])['family']
    if not magic and not spec:reach=basic_reach(family,p['job'],reach)
    targets=[m for m in MOBS.values() if m['hp']>0 and (distance(p,m)<reach+(20 if m['kind'] in BOSS_KINDS else 0) if magic or spec else field_basic_hit(p,m,family,p['job'],aim,job[4]))]
    if not magic and not spec:targets=sorted(targets,key=lambda m:distance(p,m))[:2 if weapon_kind(family,p['job'])=='greatsword' else 1]
    target=min(targets,key=lambda m:distance(p,m)) if targets else None
    aim=p.get('aim',0.);family=item_info(p['equipped']['weapon'])['family']
    effect('skill' if magic else 'attack',p,actor=p['name'],job=p['job'],radius=reach,label=spec['name'] if spec else JOB_SKILLS.get(p['job'],'필살기') if magic else '',hits=spec['hits'] if spec else 1,ranker=sid=='authority_null',arrow=bool(spec and spec['arrow']),tx=target['x'] if target else p['x']+math.sin(aim)*reach,ty=target['y'] if target else p['y']-math.cos(aim)*reach,weapon_family=family,aim=aim,field=not magic and not spec)
    for m in targets:
        m['hitters'].add(p['name'])
        for _ in range(spec['hits'] if spec else 1):
            if not m['hp']:break
            before=m['hp'];raw=max(1,int((skill_attack_base(p) if magic or spec else normal_attack_base(p))*(job[3]*spec['mult'] if spec else job[3] if magic else job[2])))
            m['hp']=max(0,m['hp']-(m['hp'] if admin(p) else raw))
            effect('hit',m,actor=p['name'],job=p['job'],amount=before-m['hp'],critical=magic or admin(p),weapon_family=family,sx=p['x'],sy=p['y'])
        if not m['hp']:
            effect('defeat',m,actor=p['name'],amount=m['gold']);p['gold']+=m['gold'];p['xp']+=m['xp'];p['kills']+=1;m['respawn']=t+(40 if m['kind'] in BOSS_KINDS else 7)
            say(p,f"{m['name']} 처치! +{m['gold']} G");level_up(p);quest_progress(p,m);npc_progress(p,m);save(p)
            if m['kind'] in BOSS_KINDS:
                addchat('SYSTEM',p['name']+' 님이 '+m['name']+'을 처치했습니다!')
                for name in m['hitters']-{p['name']}:
                    a=WORLD.get(name)
                    if a and t-a['last']<12 and distance(a,m)<1200:quest_progress(a,m);save(a)
    return 200,p['msg']
# Friends are persistent; duels are isolated, consent-based and live in memory.
def friend_status(p):
    name=p['name']; online={a['name'] for a in active(time.monotonic())}
    rows=[(b if a==name else a,s,a==name) for (a,b),s in FRIENDS.items() if name in (a,b)]
    return {'friends':[{'name':n,'online':n in online,'busy':n in ARENA_BY_PLAYER} for n,s,_ in rows if s=='accepted'],
            'incoming':[n for n,s,out in rows if s=='pending' and not out],
            'outgoing':[n for n,s,out in rows if s=='pending' and out]}
def friend_action(p,act,target):
    name=p['name']
    if not isinstance(target,str) or not re.fullmatch(r'[A-Za-z0-9가-힣_]{2,16}',target):return 400,'닉네임을 확인하세요.'
    with db() as c:
        row=c.execute('SELECT name FROM users WHERE name=?',(target,)).fetchone()
        if not row:return 404,'해당 모험가가 없습니다.'
        target=row['name']
        if target==name:return 400,'자기 자신을 친구로 등록할 수 없습니다.'
        pair=next((k for k in ((name,target),(target,name)) if k in FRIENDS),None)
        if act=='friend_request':
            if pair:return 409,'이미 친구이거나 요청이 있습니다.'
            if sum(name in k for k in FRIENDS)>=100 or sum(target in k for k in FRIENDS)>=100:return 409,'친구/요청 목록이 가득 찼습니다.'
            c.execute('INSERT INTO friendships VALUES (?,?,?)',(name,target,'pending'));FRIENDS[(name,target)]='pending'
            msg=target+' 님에게 친구 요청을 보냈습니다.'
        elif act=='friend_accept':
            if pair!=(target,name) or FRIENDS.get(pair)!='pending':return 400,'받은 친구 요청이 없습니다.'
            c.execute('UPDATE friendships SET status=? WHERE sender=? AND receiver=?',('accepted',*pair));FRIENDS[pair]='accepted';msg=target+' 님과 친구가 되었습니다!'
        else:
            if not pair:return 400,'친구 또는 요청이 없습니다.'
            if act=='friend_decline' and (pair!=(target,name) or FRIENDS[pair]!='pending'):return 400,'받은 요청이 없습니다.'
            if act=='friend_cancel' and (pair!=(name,target) or FRIENDS[pair]!='pending'):return 400,'보낸 요청이 없습니다.'
            if act=='friend_remove' and FRIENDS[pair]!='accepted':return 400,'친구가 아닙니다.'
            c.execute('DELETE FROM friendships WHERE sender=? AND receiver=?',pair);FRIENDS.pop(pair);msg=target+' 님과의 요청/친구 관계를 삭제했습니다.'
    say(p,msg);return 200,msg

def are_friends(a,b):
    return FRIENDS.get((a,b))=='accepted' or FRIENDS.get((b,a))=='accepted'

def direct_messages(p,target):
    n=p['name']
    if not isinstance(target,str) or not are_friends(n,target):return None
    with db() as c:
        rows=c.execute('SELECT id,sender,receiver,body,sent_at FROM friend_messages WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?) ORDER BY sent_at DESC,id DESC LIMIT 80',(n,target,target,n)).fetchall()
    return [dict(r) for r in reversed(rows)]

def direct_send(p,target,body):
    n=p['name'];t=time.monotonic()
    if not isinstance(target,str) or not are_friends(n,target):return 403,'수락된 친구에게만 개인 메시지를 보낼 수 있습니다.'
    if not isinstance(body,str) or not body.strip() or len(body.strip())>160:return 400,'메시지는 1~160자로 입력하세요.'
    if t-p.get('dm_cd',0)<1:return 429,'잠시 후 다시 보내세요.'
    body=body.strip()
    with db() as c:c.execute('INSERT INTO friend_messages VALUES (?,?,?,?,?)',(secrets.token_hex(16),n,target,body,time.time()))
    p['dm_cd']=t
    return 200,'개인 메시지를 보냈습니다.'

# Each region contains a named quest NPC with a unique challenge. Rewards are
# server-generated, repeatable, and use the original equipment inventory.
NPCS={}
NPC_NAMES=[
 ['훈련교관 루크','숲지기 리나','농부 토마','정찰병 리오','성채 수호자 카일','달빛 사냥꾼 루나','사막 상인 자히르','서리 기사 엘사르','화염 대장장이 이그니스','용 사냥꾼 바론','왕국 사령관 레온'],
 ['각성 교관 아스트라','별빛 예언자 셀레네','유적 탐험가 오르딘','천둥 무사 라칸','흑기사 카르온','그림자 길잡이 녹스','태고의 현자 라움','빙궁 수호자 프리즘','심연 대장군 불카','용왕의 제자 드라코','혼돈의 파수꾼 에레보스'],
 ['천상의 안내자 오리온','성운 관측자 노바','수정 연금술사 크리스','폭풍 지휘관 제피르','황금 기사 아우렐','공허 감시자 벡스','운석 대장장이 메테오','시간의 기록관 에온','일식의 사제 솔라','천룡 수호자 아즈라','종언의 파수꾼 네메시스'],
 ['수도 기술자 아르곤','정찰대장 페린','용광로 감독관 브라스','기록관 메모르','철도 수리공 레일라','동력 연구원 볼트','유리 세공사 실리카','실험실 경비대장 노르','신호 분석가 에코','함대 제독 스틸','기관실 관리인 크로노스']
]
for realm,regions,kinds in [(1,REGIONS,KINDS),(2,REGIONS2,KINDS2),(3,REGIONS3,KINDS3),(4,REGIONS4,KINDS4)]:
    for i,r in enumerate(regions):
        k=kinds[max(0,i-1)];nid=f'{realm}:{r[0]}'
        # Safe arrival area; town NPC is close to the spawn.
        x,y=(r[2]+95,r[3]+85) if i==0 else (r[2]+65,r[3]+55)
        rank=63 if realm==2 and i==10 else min(63,1+max(0,i-1)*3+(30 if realm==2 else 0))
        lv=1 if realm==1 and i==0 else 3+i*5+(40 if realm==2 else 0)
        if realm==3:rank=min(65,58+i);lv=110+i*12
        if realm==4:rank=min(65,62+i);lv=230+i*22
        NPCS[nid]=dict(id=nid,name=NPC_NAMES[realm-1][i],realm=realm,region=r[0],region_name=r[1],index=i,x=x,y=y,
          title=('모험의 첫걸음' if i==0 else r[1]+' 토벌 의뢰'),target=k[5],target_name=k[0],goal=1 if i==10 else 3+i//3,
          xp=120+lv*35,gold=90+lv*20,rank=rank,level=lv,job=('warrior','swordsman','mage','archer')[i%4],
          maxhp=95 if realm==1 and i==0 else 100+lv*24,atk=12 if realm==1 and i==0 else 24+lv*9,defense=2 if realm==1 and i==0 else 5+lv*2)
        if realm==3:
            NPCS[nid].update(maxhp=200000+i*240000,atk=900+i*750,defense=150+i*80,xp=12000+i*5000,gold=15000+i*6000)
        if realm==4:
            NPCS[nid].update(maxhp=1200000+i*1450000,atk=3500+i*1800,defense=400+i*190,xp=65000+i*30000,gold=80000+i*40000)
DIVINE_NPCS={'2:god':('신',99999999999,3100,2120,'운명을 거스르는 자',.02,.45),'2:existence':('존재',999999999999,3330,2120,'개념',.01,.65)}
for nid,(name,hp,x,y,unlock,weak,blast) in DIVINE_NPCS.items():
    NPCS[nid]=dict(id=nid,name=name,realm=2,region='town',region_name='각성의 왕도',index=0,x=x,y=y,title='정해진 운명' if nid=='2:god' else '운명의 경계',lore=('창조자가 넘지 못하도록 정한 운명 그 자체. 그 운명을 거스른 대가가 운명을 거스르는 자다. 깨라고 만든 게 아니다.' if nid=='2:god' else '운명마저 초월한 경계. 이 존재를 넘어선 자는 운명을 바꾸는 것이 아닌 운명을 정하고 만드는 자, 개념이다. 깨라고 만든 게 아니다.'),target='',target_name='',goal=0,xp=0,gold=0,rank=65,level=999 if nid=='2:god' else 9999,job='swordsman',maxhp=hp,atk=0,defense=0,divine=True,unlock_job=unlock,weak_fraction=weak,blast_fraction=blast)
for n in NPCS.values():
    ox,oy=SECTOR_OFFSETS[n['realm']];n['x']+=ox;n['y']+=oy;n['region']=f"{n['realm']}:{n['region']}"
# The optional first-login tutorial is independent of story and quest progression.
TUTORIAL_NPCS=[dict(id='1:town',name='훈련교관 루크',job='warrior',x=NPCS['1:town']['x'],y=NPCS['1:town']['y']),
    dict(id='tutorial:supply',name='보급관 세라',job='priest',x=3065,y=1965),
    dict(id='tutorial:scout',name='길잡이 아린',job='archer',x=3230,y=2130)]
for n in TUTORIAL_NPCS:n['x'],n['y']=safe_position(n['x'],n['y'])
TUTORIAL_DIALOG=[
    (0,'어서 와, 모험가! 여기는 시작의 대륙이야. 내가 모험의 첫걸음을 도와줄게. 어떻게 움직일까?', ['WASD / 방향키 또는 모바일 조이스틱','회복 버튼만 누른다'],0),
    (0,'좋아! 근접 무기는 적을 바라보고 가까이서 휘둘러야 해. 몬스터가 붉은 공격 범위를 표시하면?', ['그 자리에 서 있는다','범위 밖으로 이동해 피한다'],1),
    (1,'반가워! 나는 보급관 세라야. 체력이 낮을 때 어떻게 회복할까?', ['E 키 또는 회복 버튼으로 물약 사용','그냥 계속 공격한다'],0),
    (2,'환영해! 나는 길잡이 아린이야. 새로운 모험을 시작하고 싶다면?', ['대륙 지도에서 사냥터를 찾고 NPC 의뢰를 받는다','길도 보지 않고 아무 곳이나 달린다'],0)]
def tutorial_status(p):
    step=max(0,min(4,p.get('tutorial_step',0)))
    if step>=4:return dict(step=4,done=True,npcs=[])
    idx,dialog,choices,_=TUTORIAL_DIALOG[step]
    return dict(step=step,done=False,target=TUTORIAL_NPCS[idx],dialog=dialog,choices=choices,npcs=[dict(n,unlocked=True,progress=None,goal=0,tutorial=True) for n in TUTORIAL_NPCS[1:]])
def tutorial_action(p,act,d):
    if p['name'] in ARENA_BY_PLAYER:return 409,'결투가 끝난 뒤 튜토리얼을 진행하세요.'
    st=tutorial_status(p)
    if st['done']:return 200,'이미 튜토리얼을 마쳤어요.'
    if act=='tutorial_skip':p['tutorial_step']=4
    elif act=='tutorial_travel':
        t=time.monotonic()
        if t<p['travel_cd']:return 429,'이동 대기 중입니다.'
        p['travel_cd']=t+5
        p['x'],p['y']=safe_position(3200.,2000.);p['dx']=p['dy']=p['move']=0
        effect('portal',p,actor=p['name']);save(p);return 200,'시작의 대륙에 도착했어요.'
    else:
        if d.get('step')!=st['step']:return 409,'현재 대화 단계가 변경되었어요.'
        if st['step']>=2 and distance(p,st['target'])>105:return 400,'NPC 가까이 가서 대화하세요.'
        if type(d.get('choice')) is not int or d['choice']!=TUTORIAL_DIALOG[st['step']][3]:return 400,'괜찮아! 다시 생각해 보고 답을 골라 봐.'
        p['tutorial_step']=st['step']+1
    save(p)
    return 200,'튜토리얼 완료! 자유롭게 모험을 시작해요.' if p['tutorial_step']>=4 else '좋아! 다음 안내를 따라가세요.'
def npc_unlocked(p,n):
    if n.get('divine'):
        return (n['id']=='2:god' or (job_unlocked(p,'fatebreaker') and (base_job(p['job'])=='fatebreaker' or job_unlocked(p,'concept'))))
    return True
def npc_near(p,n):return distance(p,n)<=200
def immortal_loot(p,tier,slot='weapon'):
    # One legal item for the requested slot; never admin equipment.
    # Prefer current class, then common and other usable families.
    rank=66+max(1,min(5,tier))
    families=sorted(equip_families(p)-{'admin'})
    preferred=p['job'] if p['job'] in families else 'common'
    for family in dict.fromkeys([preferred,'common',*families]):
        item=f'{slot}:{family}:{rank}'
        if item not in p['inventory']:
            p['inventory'].append(item);return item_info(item)
    return None
def immortal_tier(index):
    return min(5,1+max(0,index)//2)
def npc_status(p):
    now=time.time()
    return [n|{'unlocked':npc_unlocked(p,n),'near':npc_near(p,n),'progress':p['npc_quests'].get(n['id']),'cooldown':max(0,int(p['npc_cooldowns'].get(n['id'],0)-now+.999)),'duel_wins':p['npc_duels'].get(n['id'],0),'reward_grade':rank_info(n['rank'])['grade']+'~'+rank_info(min(65,n['rank']+2))['grade']+(' · 확률: 불멸'+str(immortal_tier(n['index']-1))+' 무기·방어구' if n['realm']==4 else '')} for n in NPCS.values() if n['realm']==sector_at(p) or distance(p,n)<1200 or n['id'] in p['npc_quests']]
def loot_item(p,rank,span=2):
    # 65 legal player ranks only; never grant admin gear.
    family=p['job'] if p['job'] in FAMILIES and p['job']!='admin' and random.random()<.45 else 'common'
    options=[f'{slot}:{fam}:{r}' for r in range(rank,min(65,rank+span)+1) for slot in ('weapon','armor') for fam in set((family,'common')) if f'{slot}:{fam}:{r}' not in p['inventory']]
    if not options:return None
    item=random.choice(options);p['inventory'].append(item);return item_info(item)
def npc_reward(p,n,duel=False):
    gold=n['gold']//2 if duel else n['gold'];xp=n['xp']//2 if duel else n['xp']
    p['gold']+=gold;p['xp']+=xp;level_up(p)
    drops=[]
    if n['realm']==4 and not duel:
        for slot in ('weapon','armor'):
            if random.random()<.15+.025*n['index']:
                gear=immortal_loot(p,immortal_tier(n['index']-1),slot)
                if gear:drops.append(gear)
    # Preserve the original fallback ordinary loot when no immortal weapon drops.
    if not any(gear['slot']=='weapon' for gear in drops):
        gear=loot_item(p,n['rank'],2)
        if gear:drops.append(gear)
    msg=f'+{gold} G · +{xp} XP'
    if drops:
        for gear in drops:msg+=' · ['+gear['grade']+'] '+gear['name']
    else:p['gold']+=gold//2;msg+=f' · 중복 장비 대신 +{gold//2} G'
    effect('quest',p,actor=p['name']);return msg
def npc_progress(p,m):
    immortal_drops=[]
    for nid,count in list(p['npc_quests'].items()):
        n=NPCS.get(nid)
        if n and n['realm']==m['realm'] and n['target']==m['kind'] and count<n['goal']:
            p['npc_quests'][nid]=count+1
            if count+1==n['goal']:say(p,n['name']+'의 의뢰 완료! NPC에게 돌아가 보상을 받으세요.')
    if m['realm']==4:
        index=next((i for i,k in enumerate(KINDS4) if k[5]==m['kind']),0)
        # Hunting rewards follow the monster, not a region access gate.
        drops=[]
        for slot in ('weapon','armor'):
            if random.random()<(.25 if index==9 else .01+.002*index):
                gear=immortal_loot(p,immortal_tier(index),slot)
                if gear:drops.append(gear)
        if drops:
            immortal_drops=drops
            say(p,'불멸 장비 드랍! '+' · '.join('['+gear['grade']+'] '+gear['name'] for gear in drops));effect('purchase',p,actor=p['name'])
            if any(gear['slot']=='weapon' for gear in drops):return
    if random.random()<(.35 if m['kind'] in BOSS_KINDS else .07):
        kinds=REALM_KINDS[m['realm']]
        index=next((i for i,k in enumerate(kinds) if k[5]==m['kind']),0)
        rank=min(65,62+index) if m['realm']==4 else min(65,58+index) if m['realm']==3 else 63 if m['realm']==2 and index==9 else min(63,1+index*3+(30 if m['realm']==2 else 0))
        gear=loot_item(p,rank)
        if gear:say(p,(p['msg']+' · ' if immortal_drops else '')+'아이템 획득! ['+gear['grade']+'] '+gear['name']);effect('purchase',p,actor=p['name'])
def npc_action(p,act,nid):
    if not isinstance(nid,str) or nid not in NPCS:return 404,'NPC를 찾을 수 없습니다.'
    n=NPCS[nid]
    if not npc_unlocked(p,n):return 403,'스토리를 진행해 지역을 해금하세요.'
    if not npc_near(p,n):return 400,'NPC 가까이 이동한 뒤 대화하세요.'
    if p['name'] in ARENA_BY_PLAYER:return 403,'대전 중에는 사용할 수 없습니다.'
    if n.get('divine') and act!='npc_duel':return 400,'초월 NPC는 결투 전용입니다.'
    count=p['npc_quests'].get(nid);now=time.time()
    if act=='npc_accept':
        if count is not None:return 409,'이미 수락한 의뢰입니다.'
        if p['npc_cooldowns'].get(nid,0)>now:return 429,'다음 의뢰까지 기다려 주세요.'
        p['npc_quests'][nid]=0;say(p,n['title']+' 수락! '+n['target_name']+' '+str(n['goal'])+'마리를 처치하세요.')
    elif act=='npc_claim':
        if count is None or count<n['goal']:return 400,'의뢰 목표를 완료하세요.'
        p['npc_quests'].pop(nid);p['npc_cooldowns'][nid]=now+120
        say(p,'의뢰 보상 획득! '+npc_reward(p,n))
    elif act=='npc_duel':
        if any(p['name'] in k for k in DUEL_REQUESTS):return 409,'진행 중인 PvP 요청을 먼저 처리하세요.'
        return npc_arena_start(p,n)
    else:return 400,'알 수 없는 NPC 행동'
    save(p);return 200,p['msg']
def arena_player(q,x):
    return dict(name=q['name'],x=x,y=300.,hp=q['maxhp'],maxhp=q['maxhp'],job=q['job'],level=q['level'],admin=admin(q),atk=normal_attack_base(q),skill_atk=skill_attack_base(q),defense=total_defense(q),weapon_rank=item_info(q['equipped']['weapon'])['grade'],armor_rank=item_info(q['equipped']['armor'])['grade'],swing=0,skill=0,guard=0,skill_cd=0,attack_cd=0,skill_slots=equipped_skills(q),extra_cds={},silenced_until=0)|gear_appearance(q)
def npc_arena_start(p,n):
    t=time.monotonic();aid=secrets.token_hex(8);name=p['name'];bot='@npc:'+n['id']
    r=rank_info(n['rank']);f=arena_player(p,240.);g=dict(name=n['name']+' [NPC]',npc=True,x=720.,y=300.,hp=n['maxhp'],maxhp=n['maxhp'],job=n['job'],level=n['level'],admin=False,atk=n['atk']+r['atk'],defense=n['defense']+r['defense'],weapon_rank=r['grade'],armor_rank=r['grade'],gear_weapon_color=r['color'],gear_armor_color=r['color'],swing=0,skill=0,guard=0,skill_cd=t+7,attack_cd=0)
    ARENAS[aid]=dict(id=aid,npc_id=n['id'],npc_key=bot,start=t+3,end=t+93,fighters={name:f,bot:g},events=deque(maxlen=12),seq=0,music=random.choice(('divine-judgment','end-of-existence')))
    if n.get('divine'):
        ARENAS[aid].update(divine=True,end=float('inf'),next_blast=t+7,warning=None,exposed_until=0,weak_charges=0,heal_cd=0)
    ARENA_BY_PLAYER[name]=aid;p['arena_result']='';p['dx']=p['dy']=0;p['move']=0;say(p,n['name']+'와 결투! 3초 후 시작!'+(' · 물약 허용 · 실제 처치만 승리' if n.get('divine') else ''))
    return 200,p['msg']

DUEL_TIERS=[
    ('bronze','브론즈',0),('silver','실버',3),('gold','골드',10),('platinum','플래티넘',25),
    ('diamond','다이아몬드',50),('master','마스터',100),('grandmaster','그랜드마스터',200),('champion','챔피언',500)
]
def duel_tier(wins):
    index=max(i for i,t in enumerate(DUEL_TIERS) if wins>=t[2])
    key,name,minimum=DUEL_TIERS[index]
    nxt=DUEL_TIERS[index+1] if index+1<len(DUEL_TIERS) else None
    return dict(id=key,name=name,min_wins=minimum,next_name=nxt[1] if nxt else None,next_wins=nxt[2] if nxt else None)
def arena_status(p):
    n=p['name'];t=time.monotonic();aid=ARENA_BY_PLAYER.get(n);a=ARENAS.get(aid)
    result={'tier':duel_tier(p['pvp_wins']),'tiers':[dict(id=k,name=n,wins=w) for k,n,w in DUEL_TIERS],'wins':p['pvp_wins'],'losses':p['pvp_losses'],'draws':p['pvp_draws'],'last':p.get('arena_result',''),
            'incoming':[x for (x,y),expiry in DUEL_REQUESTS.items() if y==n and expiry>t],
            'outgoing':[y for (x,y),expiry in DUEL_REQUESTS.items() if x==n and expiry>t],'match':None}
    if a:
        result['match']={'id':aid,'music':a['music'],'npc':bool(a.get('npc_id')),'remaining':None if a.get('divine') else max(0,round(a['end']-t,1)),'divine':bool(a.get('divine')),'healing_allowed':bool(a.get('divine')),'warning':a.get('warning'),'exposed':max(0,round(a.get('exposed_until',0)-t,1)) if a.get('weak_charges',0) else 0,'heal_cd':max(0,round(a.get('heal_cd',0)-t,1)),'countdown':max(0,round(a['start']-t,1)),
            'fighters':[{k:v for k,v in f.items() if k in ('name','x','y','hp','maxhp','job','swing','skill','guard','skill_cd','level','admin','atk','skill_atk','defense','gear_weapon_color','gear_armor_color','gear_family','weapon_rank','armor_rank','npc','appearance')}|{'swing':f['swing']>t,'skill':f['skill']>t,'skill_cd':max(0,f['skill_cd']-t)} for f in a['fighters'].values()],
            'events':list(a['events'])}
    return result

def arena_finish(a,winner=None,reason=''):
    aid=a['id'];ARENAS.pop(aid,None)
    if a.get('npc_id'):
        n=NPCS[a['npc_id']];name=next(k for k in a['fighters'] if k!=a['npc_key']);ARENA_BY_PLAYER.pop(name,None);p=WORLD.get(name)
        if p:
            p['dx']=p['dy']=0;p['move']=0
            p['arena_result']='NPC '+('승리!' if winner==name else '무승부' if winner is None else '패배')+' · '+reason
            if n.get('divine') and a['fighters'][a['npc_key']]['hp']!=0 and winner==name:
                winner=None;p['arena_result']='운명의 경계는 변하지 않았다. · 실제로 쓰러뜨린 경우에만 해금됩니다.'
            if winner==name:
                first=p['npc_duels'].get(n['id'],0)==0
                p['npc_duels'][n['id']]=p['npc_duels'].get(n['id'],0)+1
                if first and n.get('divine'):
                    p['arena_result']+=' · '+('정해진 운명을 거스른 대가' if n['id']=='2:god' else '운명을 정하고 만드는 자의 증표')+' · '+n['unlock_job']+' 해금! 어디서나 전직할 수 있습니다.'
                    effect('level',p,actor=p['name'],label=n['unlock_job']+' 해금!')
                elif first:p['arena_result']+=' · 첫 승리 보상 '+npc_reward(p,n,True)
            say(p,p['arena_result'])
            try:save(p)
            except Exception:pass
        return
    for name in a['fighters']:
        ARENA_BY_PLAYER.pop(name,None);p=WORLD.get(name)
        if not p:continue
        p['dx']=p['dy']=0;p['move']=0
        key='pvp_draws' if winner is None else 'pvp_wins' if winner==name else 'pvp_losses'
        old_tier=duel_tier(p['pvp_wins'])
        p[key]+=1;p['arena_result']=('무승부' if winner is None else '승리!' if winner==name else '패배')+(' · '+reason if reason else '')
        new_tier=duel_tier(p['pvp_wins'])
        if new_tier['id']!=old_tier['id']:
            p['arena_result']+=' · '+new_tier['name']+' 승급!'
            effect('level',p,actor=p['name'],label=new_tier['name']+' 승급!')
        say(p,'아레나 '+p['arena_result'])
        try:save(p)
        except Exception:pass # batched persistence retries on next tick

def arena_action(p,act,target=None):
    n=p['name'];t=time.monotonic();aid=ARENA_BY_PLAYER.get(n)
    if act=='arena_leave':
        if not aid:return 400,'참가 중인 대전이 없습니다.'
        a=ARENAS[aid];arena_finish(a,next(x for x in a['fighters'] if x!=n),'기권');return 200,p['msg']
    if not isinstance(target,str):return 400,'상대를 선택하세요.'
    other=WORLD.get(target)
    if act=='duel_decline':
        if (target,n) not in DUEL_REQUESTS:return 400,'받은 도전이 없습니다.'
        DUEL_REQUESTS.pop((target,n));say(p,'도전을 거절했습니다.');return 200,p['msg']
    if act=='duel_cancel':
        if (n,target) not in DUEL_REQUESTS:return 400,'보낸 도전이 없습니다.'
        DUEL_REQUESTS.pop((n,target));say(p,'도전을 취소했습니다.');return 200,p['msg']
    if target==n or not other or t-other['last']>=12:return 400,'접속 중인 상대가 필요합니다.'
    if aid or target in ARENA_BY_PLAYER:return 409,'이미 대전 중입니다.'
    if act=='duel_request':
        if any(n in k for k in DUEL_REQUESTS):return 409,'진행 중인 도전 요청이 있습니다.'
        if any(target in k for k in DUEL_REQUESTS):return 409,'상대가 다른 도전 요청을 처리 중입니다.'
        DUEL_REQUESTS[(n,target)]=t+30;say(p,target+' 님에게 30초간 유효한 대전 신청을 보냈습니다.')
        say(other,n+' 님이 PvP에 도전했습니다! 아레나 메뉴에서 수락하세요.');return 200,p['msg']
    if act!='duel_accept' or DUEL_REQUESTS.get((target,n),0)<=t:return 400,'유효한 받은 도전이 없습니다.'
    for k in list(DUEL_REQUESTS):
        if n in k or target in k:DUEL_REQUESTS.pop(k)
    aid=secrets.token_hex(8);fighters={}
    for i,q in enumerate((other,p)):
        # Snapshot actual character build; arena HP and cooldowns cannot alter the overworld.
        fighters[q['name']]=arena_player(q,240. if i==0 else 720.)
        ARENA_BY_PLAYER[q['name']]=aid;q['arena_result']='';q['dx']=q['dy']=0;q['move']=0;say(q,'아레나 입장! 3초 후 대전 시작!')
    ARENAS[aid]=dict(id=aid,start=t+3,end=t+93,fighters=fighters,events=deque(maxlen=12),seq=0,music=random.choice(('divine-judgment','end-of-existence')))
    return 200,p['msg']

def arena_attack(p,magic=False,sid=None):
    a=ARENAS[ARENA_BY_PLAYER[p['name']]];t=time.monotonic();f=a['fighters'][p['name']];g=next(x for x in a['fighters'].values() if x is not f)
    f['aim']=p.get('aim',0.)
    code,msg=arena_strike(a,f,g,magic,t,sid)
    if code!=200 and magic:say(p,msg)
    return code,msg
def arena_strike(a,f,g,magic,t,sid=None):
    if t<a['start'] or t>=a['end']:return 400,'결투 시작을 기다리세요.'
    spec=SKILLS.get(sid);cd='skill_cd' if magic else 'attack_cd';cds=f.setdefault('extra_cds',{})
    if magic and not f['admin'] and sid!='authority_null' and t<f.get('silenced_until',0):return 403,'권능 말소: 스킬 봉인 중!'
    if t<(cds.get(sid,0) if spec else f[cd]):return 400,'재사용 대기 중입니다.'
    j=JOBS.get(f['job'],JOBS['novice'])
    reach=j[5]*spec['reach'] if spec else j[5] if magic else j[4]
    family=f.get('gear_family',f['job']);aim=math.atan2(g['x']-f['x'],f['y']-g['y']) if f.get('npc') else f.get('aim',0.)
    physical=not magic and not spec and weapon_kind(family,f['job']) in MELEE and not (a.get('divine') and f.get('npc'))
    if physical:reach={'sword':49,'greatsword':63,'dagger':36,'spear':75}.get(weapon_kind(family,f['job']),reach)
    cooldown=spec['cd'] if spec else j[6] if magic and not f['admin'] else .27 if f['job'] in TRANSCENDENT_JOBS else .32 if base_job(f['job']) in ('swordsman','assassin','shadowlord') else .45
    if spec:cds[sid]=t+cooldown
    else:f[cd]=t+cooldown
    f['skill' if magic else 'swing']=t+.35
    a['seq']+=1;event=dict(id=a['seq'],actor=f['name'],job=f['job'],weapon_family=f.get('gear_family',f['job']),label=spec['name'] if spec else JOB_SKILLS.get(f['job'],'필살기') if magic else '',kind='skill' if magic else 'attack',x=f['x'],y=f['y'],radius=reach,amount=0,hits=spec['hits'] if spec else 1,ranker=sid=='authority_null',arrow=bool(spec and spec['arrow']),tx=f['x']+math.sin(aim)*reach if physical else g['x'],ty=f['y']-math.cos(aim)*reach if physical else g['y'])
    healing=spec['heal'] if spec else j[8] if magic else 0
    if healing:
        before=f['hp'];f['hp']=min(f['maxhp'],f['hp']+max(1,int(f['maxhp']*healing)))
        event['heal']=f['hp']-before
    if (arena_basic_hit(f,g,family,f['job'],aim,j[4],5) if physical else distance(f,g)<=reach) and not g['admin']:
        # Same weapon, class multiplier, armor and class defense formula as overworld.
        raw=max(1,int((f.get('skill_atk',f['atk']) if magic or spec else f['atk'])*(j[3]*spec['mult'] if spec else j[3] if magic else j[2])))
        amount=g['hp'] if f['admin'] else min(g['hp'],max(1,int(raw*JOBS.get(g['job'],JOBS['novice'])[7])-g['defense'])*(spec['hits'] if spec else 1))
        if sid=='authority_null':
            g['silenced_until']=max(g.get('silenced_until',0),t+8)
            if not a.get('divine'):amount=min(g['hp'],max(amount,int(g['maxhp']*.35)))
        if a.get('divine') and g.get('npc') and a.get('weak_charges',0)>0 and t<a['exposed_until']:
            n=NPCS[a['npc_id']];amount=min(g['hp'],max(amount,int(g['maxhp']*n['weak_fraction'])));a['weak_charges']=0
            event['label']='약점 파괴!'
        if a.get('divine') and f.get('npc') and not g['admin']:
            amount=min(g['hp'],max(1,int(g['maxhp']*(.10 if a['npc_id']=='2:god' else .15)*JOBS[g['job']][7])))
        g['hp']=max(0,g['hp']-amount);event.update(amount=amount,target=g['name'],tx=g['x'],ty=g['y'])
    a['events'].append(event)
    if g['hp']==0:arena_finish(a,next(k for k,v in a['fighters'].items() if v is f),'KO')

    return 200,'스킬 사용!' if magic else '공격!'

def arena_heal(p,t=None):
    t=time.monotonic() if t is None else t
    a=ARENAS[ARENA_BY_PLAYER[p['name']]]
    if not a.get('divine'):return 403,'일반 결투에서는 회복 물약을 사용할 수 없습니다.'
    f=a['fighters'][p['name']]
    if t<a['start'] or t<a['heal_cd']:return 400,'회복 재사용 대기 중입니다.'
    if not p['potions'] or f['hp']>=f['maxhp']:return 400,'회복할 체력 또는 물약이 없습니다.'
    p['potions']-=1;before=f['hp'];f['hp']=min(f['maxhp'],f['hp']+max(60,int(f['maxhp']*.25)));a['heal_cd']=t+2
    a['seq']+=1;a['events'].append(dict(id=a['seq'],actor=f['name'],kind='heal',x=f['x'],y=f['y'],radius=45,amount=0,heal=f['hp']-before,label='회복'))
    save(p);return 200,'초월 결투 회복!'

def divine_tick(a,f,target,t,dt):
    n=NPCS[a['npc_id']];w=a['warning']
    if w:
        if t<w['until']:return
        a['warning']=None;a['seq']+=1
        hit=math.hypot(target['x']-w['x'],target['y']-w['y'])<=w['radius']
        dmg=min(target['hp'],max(1,int(target['maxhp']*n['blast_fraction']))) if hit and not target['admin'] else 0
        target['hp']-=dmg
        a['events'].append(dict(id=a['seq'],actor=f['name'],kind='blast',x=w['x'],y=w['y'],radius=w['radius'],amount=dmg,tx=target['x'],ty=target['y'],label='심판의 광역기' if n['name']=='신' else '존재 소멸'))
        if not hit:a['exposed_until']=t+5;a['weak_charges']=1
        if target['hp']==0:arena_finish(a,a['npc_key'],'KO')
        return
    if t>=a['next_blast']:
        a['warning']=dict(x=target['x'],y=target['y'],radius=220 if n['name']=='신' else 260,until=t+1.8)
        a['next_blast']=t+6.5 if n['name']=='신' else t+5.8
        return
    dx=target['x']-f['x'];dy=target['y']-f['y'];dist=math.hypot(dx,dy)
    if dist>80:
        f['x']=clamp(f['x']+dx/max(1,dist)*125*dt,65,895);f['y']=clamp(f['y']+dy/max(1,dist)*125*dt,80,520)
    elif t>=f['attack_cd']:
        arena_strike(a,f,target,False,t);f['attack_cd']=t+1.8

def arena_tick(t,dt):
    for k,expiry in list(DUEL_REQUESTS.items()):
        if expiry<=t:DUEL_REQUESTS.pop(k,None)
    for a in list(ARENAS.values()):
        fs=list(a['fighters'].values());missing=[f for f in fs if not f.get('npc') and (f['name'] not in WORLD or t-WORLD[f['name']]['last']>=12)]
        if missing:
            arena_finish(a,None if len(missing)==2 else next(k for k,f in a['fighters'].items() if f not in missing),'연결 종료');continue
        if t>=a['end']:
            arena_finish(a,None if fs[0]['hp']*fs[1]['maxhp']==fs[1]['hp']*fs[0]['maxhp'] else max(a['fighters'],key=lambda k:a['fighters'][k]['hp']/a['fighters'][k]['maxhp']),'시간 종료');continue
        if t<a['start']:continue
        for f in fs:
            if f.get('npc'):
                target=next(g for g in fs if g is not f);dx=target['x']-f['x'];dy=target['y']-f['y'];dist=math.hypot(dx,dy)
                if a.get('divine'):
                    divine_tick(a,f,target,t,dt);continue
                j=JOBS[f['job']]
                if dist>{'sword':49,'greatsword':63,'dagger':36,'spear':75}.get(weapon_kind(f.get('gear_family',f['job']),f['job']),j[4])*.75:
                    f['x']=clamp(f['x']+dx/max(1,dist)*145*dt,65,895);f['y']=clamp(f['y']+dy/max(1,dist)*145*dt,80,520)
                if dist<=j[5] and t>=f['skill_cd'] and t>=f.get('silenced_until',0):
                    arena_strike(a,f,target,True,t);f['attack_cd']=max(f['attack_cd'],t+.7)
                elif a['id'] in ARENAS and dist<={'sword':49,'greatsword':63,'dagger':36,'spear':75}.get(weapon_kind(f.get('gear_family',f['job']),f['job']),j[4])+5 and t>=f['attack_cd']:arena_strike(a,f,target,False,t)
                continue
            p=WORLD[f['name']]
            if t-p['move']<.7:
                f['x']=clamp(f['x']+p['dx']*210*dt,65,895);f['y']=clamp(f['y']+p['dy']*210*dt,80,520)


def tick():
    last=time.monotonic(); lastsave=last
    while True:
        time.sleep(.05); t=time.monotonic(); dt=min(.15,t-last);last=t
        with LOCK:
            arena_tick(t,dt)
            players=[p for p in active(t) if p['name'] not in ARENA_BY_PLAYER]
            for p in players:
                if t-p['move']<.7:
                    p['x'],p['y']=walk_position(p['x'],p['y'],p['dx']*210*dt,p['dy']*210*dt)
            hunters=defaultdict(list)
            for p in players:
                if not in_town(p):hunters[int(p['x']//850),int(p['y']//850)].append(p)
            for i,m in list(MOBS.items()):
                if not m['hp']:
                    if t>=m['respawn']:MOBS[i]=spawn(i)
                    continue
                gx,gy=int(m['x']//850),int(m['y']//850)
                possible=[p for x in range(gx-1,gx+2) for y in range(gy-1,gy+2) for p in hunters.get((x,y),()) if (p['x']-m['x'])**2+(p['y']-m['y'])**2<850**2]
                if m['warning'] and t>=m['warning']:
                    m['warning']=0;effect('bossblast',m,radius=155)
                    for q in possible:
                        if distance(q,m)<155:damage(q,{1:150,2:450,3:24000,4:65000}[m['realm']])
                if m.get('strike'):
                    a=m['strike']
                    if t>=a['until']:
                        m.pop('strike',None);effect('mob_strike',m,radius=a['reach']+PLAYER_RADIUS,aim=a['aim'],half=a['half'])
                        for q in possible:
                            if mob_attack_hits(m,q,a):damage(q,m['dmg'])
                    continue
                if not possible:continue
                p=min(possible,key=lambda p:distance(p,m));d=distance(p,m)
                if d>360 or math.hypot(m['x']-m['home_x'],m['y']-m['home_y'])>400:
                    dx=m['home_x']-m['x'];dy=m['home_y']-m['y'];dist=math.hypot(dx,dy)
                    if dist>5:m['x'],m['y']=walk_position(m['x'],m['y'],dx/dist*m['speed']*dt,dy/dist*m['speed']*dt)
                    continue
                if m['kind'] in BOSS_KINDS and d<190 and t>=m['pulse']:
                    m['pulse']=t+5;m['warning']=t+1.4;effect('warning',m,radius=155)
                if d>mob_attack_reach(m)-4 and not m['warning']:
                    m['x'],m['y']=walk_position(m['x'],m['y'],(p['x']-m['x'])/d*m['speed']*dt,(p['y']-m['y'])/d*m['speed']*dt)
                if d<=mob_attack_reach(m)+PLAYER_RADIUS and t>=m['cd'] and not m['warning'] and clear_path(m,p):
                    m['cd']=t+1.3;m['strike']=dict(aim=math.atan2(p['x']-m['x'],m['y']-p['y']),reach=mob_attack_reach(m),half=40,until=t+.65)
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

# A shared, short-lived standings cache keeps database reads out of the movement loop.
LEADERBOARD_CACHE=None
def combat_power(p):
    if admin(p):return None # infinity, represented as JSON null
    j=job_config(p)
    atk=normal_attack_base(p)
    defense=total_defense(p)
    return int(p['maxhp']/j[7]+10*atk*j[2]+8*defense+3*skill_attack_base(p)*j[3])

def leaderboard(p):
    global LEADERBOARD_CACHE
    now=time.monotonic()
    if LEADERBOARD_CACHE is None or now-LEADERBOARD_CACHE['at']>=10:
        with db() as c:
            rows=c.execute('SELECT name,data FROM users').fetchall()
        entries=[]
        for row in rows:
            name=row['name']
            if name in WORLD:q=WORLD[name]
            else:
                raw=json.loads(row['data']);q={**default(name),**raw,'name':name}
                migrate_enhancement(q,raw.get('enhancement_version',1))
                migrate_stats(q,raw) # read-only migration for ranking old accounts
                normalize_gear(q)
            w,l,d=(q[k] for k in ('pvp_wins','pvp_losses','pvp_draws'))
            total=w+l+d
            entries.append(dict(name=name,level=q['level'],job=job_config(q)[0],admin=admin(q),
                                power=combat_power(q),wins=w,losses=l,draws=d,total=total,tier=duel_tier(w),
                                win_rate=round(100*w/total,1) if total else 0))
        power=sorted((e for e in entries if not e['admin']),key=lambda e:(-e['power'],e['name'].casefold()))
        duel=sorted((e for e in entries if e['total']),key=lambda e:(-e['wins'],e['name'].casefold()))
        # Equal win totals share a rank, regardless of win rate.
        duel_ranked=[]
        for i,e in enumerate(duel,1):
            rank=duel_ranked[-1]['rank'] if duel_ranked and duel_ranked[-1]['wins']==e['wins'] else i
            duel_ranked.append(dict(e,rank=rank))
        LEADERBOARD_CACHE=dict(at=now,admins=[e for e in entries if e['admin']],
            power=[dict(e,rank=i) for i,e in enumerate(power,1)],
            duel=duel_ranked)
    cache=LEADERBOARD_CACHE
    def public_entry(e):
        return dict(e,online=e['name'] in WORLD and now-WORLD[e['name']]['last']<12)
    boards={}
    for key in ('power','duel'):
        rows=cache[key];own=next((e for e in rows if e['name']==p['name']),None)
        boards[key]=dict(rows=[public_entry(e) for e in rows[:100]],total=len(rows),me=public_entry(own) if own else None)
    return dict(**boards,admins=[public_entry(e) for e in cache['admins']],refresh_seconds=10)

def can_publish(p):return p['name'] in ('태이','태이부계')
def announcement_summary(p):
    unread=[a for a in ANNOUNCEMENTS if a['published_at']>p['announcement_seen']]
    latest=unread[0] if unread else None
    return dict(enabled=p['update_alerts'],can_publish=can_publish(p),unread=len(unread),latest={k:latest[k] for k in ('id','kind','title','published_at')} if latest else None)
def announcement_action(p,act,d):
    if act=='update_alerts':
        if type(d.get('enabled')) is not bool:return 400,'알림 설정을 선택하세요.'
        p['update_alerts']=d['enabled'];save(p);return 200,'업데이트 알림 설정 저장 완료!'
    if act=='announcements_read':
        item=next((a for a in ANNOUNCEMENTS if a['id']==d.get('id')),None)
        if item:p['announcement_seen']=max(p['announcement_seen'],item['published_at']);save(p)
        return 200,'읽음 처리 완료!'
    if not can_publish(p):return 403,'태이와 태이부계만 공지를 작성할 수 있습니다.'
    kind,title,body=d.get('kind'),d.get('title'),d.get('body')
    if kind not in ('preview','log') or not isinstance(title,str) or not isinstance(body,str) or not 1<=len(title.strip())<=100 or not 1<=len(body.strip())<=2000:return 400,'종류, 제목(100자 이내), 내용(2000자 이내)을 입력하세요.'
    now=time.time()
    if p.get('announcement_post_at',0)+3>now:return 429,'잠시 후 다시 게시하세요.'
    row=dict(id=secrets.token_hex(12),kind=kind,title=title.strip(),body=body.strip(),author=p['name'],published_at=max(now,(ANNOUNCEMENTS[0]['published_at']+.001) if ANNOUNCEMENTS else now))
    with db() as c:c.execute('INSERT INTO game_announcements(id,kind,title,body,author,published_at) VALUES(?,?,?,?,?,?)',tuple(row.values()))
    ANNOUNCEMENTS.insert(0,row);del ANNOUNCEMENTS[50:];p['announcement_post_at']=now
    return 200,'공지 게시 완료!'

def story_snapshot(p):
    arc=next((r for r,(_,qs,_,k,_) in REALMS.items() if p[k]<len(qs)),4)
    regions,quests,stories,key,kills=REALMS[arc];q=quests[p[key]] if p[key]<len(quests) else None
    completed=sum(min(p[k],len(qs)) for _,qs,_,k,_ in REALMS.values())
    return dict(description=stories[p[key]] if q else '대륙의 모든 메인 스토리를 완료했습니다! 자유롭게 모험하세요.',stage=min(40,completed+1),title=REALM_NAMES[arc]+' · '+q[0] if q else '대륙 스토리 완결',target=q[1] if q else '',goal=q[3] if q else 0,count=p[kills],zone=q[6] if q else '',target_region=f'{arc}:{regions[p[key]+1][0]}' if q else '',total=40,gold=q[5] if q else 0,completed=q is None)
def field_entities(p,t):
    online=active(t)
    players=[{k:a[k] for k in ('name','x','y','hp','maxhp','level','job')}|{'swing':a['hit']>t,'admin':admin(a),'job_name':job_config(a)[0]}|gear_appearance(a) for a in online if a['name'] not in ARENA_BY_PLAYER and (a is p or distance(a,p)<1450)]
    mobs=[{k:m[k] for k in ('id','name','x','y','hp','maxhp','kind')}|{'warning':m['warning']>t,'strike':({'aim':m['strike']['aim'],'reach':m['strike']['reach']+PLAYER_RADIUS,'half':m['strike']['half']} if m.get('strike') else None)} for m in MOBS.values() if m['hp']>0 and abs(m['x']-p['x'])<1150 and abs(m['y']-p['y'])<900]
    return dict(players=players,mobs=mobs,effects=visible_effects(p),online=len(online),server_time=t,motion={'x':p['dx'] if t-p['move']<.7 else 0,'y':p['dy'] if t-p['move']<.7 else 0})

def field_snapshot(p):
    t=time.monotonic()
    me={k:p[k] for k in ('x','y','hp','maxhp','level','xp','gold','kills','potions','msg','notice')}
    me.update(town=in_town(p),zone=region_at(p),return_cd=max(0,p['return_cd']-t),magic=max(0,p['magic']-t),attack_cd=max(0,p['attack']-t),combat_power=combat_power(p),effective_atk=int(normal_attack_base(p)*job_config(p)[2]),effective_skill_atk=int(skill_attack_base(p)*job_config(p)[3]),defense=total_defense(p))
    return dict(field_frame=True,me=me,story=story_snapshot(p),skills=skill_status(p,compact=True),**field_entities(p,t))

def snapshot(p):
    t=time.monotonic()
    story=story_snapshot(p)
    jobs=[{'id':j,'name':JOBS[j][0],'description':JOBS[j][1],'unlocked':job_unlocked(p,j),'hidden':j in HIDDEN_JOBS,'divine':j=='fatebreaker','clue':HIDDEN_JOBS[j][0] if j in HIDDEN_JOBS else ''} for j in [*BASIC_JOBS,*HIDDEN_JOBS]]
    second_jobs=[dict(id=j,name=JOBS[j][0],description=JOBS[j][1],hidden=parent in HIDDEN_JOBS,unlocked=job_unlocked(p,j),parent=JOBS[parent][0],level=level,chapter=chapter,skill=JOB_SKILLS[j],divine=j=='concept',clue='초월 NPC 존재를 실제로 쓰러뜨린 경우에만 해금 (관리자도 예외 없음) · 깨라고 만든 게 아니다.' if j=='concept' else '') for j,(parent,level,chapter) in SECOND_JOBS.items()]
    return dict(tutorial=tutorial_status(p),stat_info=stat_status(p),skills=skill_status(p),announcements=announcement_summary(p),shop={act:shop_quote(p,act) for act in ('sword','armor','potion')},npcs=npc_status(p),friends=friend_status(p),arena=arena_status(p),online_players=[{'name':a['name'],'level':a['level'],'admin':admin(a),'busy':a['name'] in ARENA_BY_PLAYER} for a in active(t) if a is not p][:100],me={**{k:p[k] for k in default(p['name'])},'admin':admin(p),'town':in_town(p),'zone':region_at(p),'job_name':job_config(p)[0],'skill_name':JOB_SKILLS.get(p['job'],'필살기'),'combat_power':combat_power(p),'job_stage':0 if p['job']=='novice' else 2 if p['job'] in SECOND_JOBS else 1,'equip_families':sorted(equip_families(p)),'effective_atk':int(normal_attack_base(p)*job_config(p)[2]),'effective_skill_atk':int(skill_attack_base(p)*job_config(p)[3]),'free_shop':free_shop(p),'defense':total_defense(p),'return_cd':max(0,p['return_cd']-t),'msg':p['msg'],'notice':p['notice'],'magic':max(0,p['magic']-t)},gear={'weapon':item_info(p['equipped']['weapon']),'armor':item_info(p['equipped']['armor'])},world={'width':W,'height':H,'realm':0,'name':'여명의 대륙','regions':OPEN_REGIONS},jobs=jobs,second_jobs=second_jobs,story=story,chat=CHAT,**field_entities(p,t))


def combat_snapshot(p, compact=False, field=False):
    if compact is True and p['name'] in ARENA_BY_PLAYER:
        return {'arena_frame':True,'server_time':time.monotonic(),'arena':arena_status(p),'skills':skill_status(p,compact=True),'me':{'potions':p['potions'],'msg':p['msg']}}
    if field is True and p['name'] not in ARENA_BY_PLAYER:return field_snapshot(p)
    return snapshot(p)

class Handler(BaseHTTPRequestHandler):
    def send(self,status,data,ctype='application/json; charset=utf-8',cookie=None):
        if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
        compress=(self.path=='/api/sync' and len(data)>1024 and 'gzip' in [v.strip() for v in self.headers.get('Accept-Encoding','').split(',')])
        if compress:data=gzip.compress(data,compresslevel=1)
        self.send_response(status)
        if compress:self.send_header('Content-Encoding','gzip')
        self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','public, max-age=86400' if ctype in ('audio/mpeg','image/webp') else 'no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer');self.send_header('X-Frame-Options','DENY');self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'")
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
        if path=='/api/friend-messages':
            with LOCK:
                p=self.player()
                if not p:return self.errorj(401,'로그인해 주세요.')
                target=parse_qs(urlparse(self.path).query).get('target',[''])[0]
                messages=direct_messages(p,target)
                if messages is None:return self.errorj(403,'친구만 메시지를 볼 수 있습니다.')
                return self.send(200,{'messages':messages})
        if path=='/api/announcements':
            with LOCK:
                p=self.player()
                if not p:return self.errorj(401,'로그인해 주세요.')
                return self.send(200,{'items':ANNOUNCEMENTS,'summary':announcement_summary(p)})
        if path=='/api/leaderboard':
            with LOCK:
                p=self.player()
                if not p:return self.errorj(401,'로그인해 주세요.')
                return self.send(200,leaderboard(p))
        if path=='/api/gear-catalog':
            with LOCK:
                p=self.player()
                if p:self.send(200,gear_catalog(p))
                else:self.errorj(401,'로그인해 주세요.')
            return
        if path=='/api/state':
            with LOCK:
                p=self.player()
                if p:self.send(200,snapshot(p))
                else:self.errorj(401,'로그인해 주세요.')
            return
        files={'/dawn-panorama.webp':('dawn-panorama.webp','image/webp'),'/chronicle-cover.webp':('chronicle-cover.webp','image/webp'),'/':('index.html','text/html; charset=utf-8'),'/app.js':('app.js','text/javascript; charset=utf-8'),'/style.css':('style.css','text/css; charset=utf-8'),'/collision.json':('collision.json','application/json; charset=utf-8'),'/world3d.js':('world3d.js','text/javascript; charset=utf-8'),'/effects.js':('effects.js','text/javascript; charset=utf-8'),'/music/divine-judgment.mp3':('divine-judgment.mp3','audio/mpeg'),'/music/end-of-existence.mp3':('end-of-existence.mp3','audio/mpeg')}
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
        if path in ('/api/sync','/api/input'):
            with LOCK:
                p=self.player()
                if not p:return self.errorj(401,'로그인해 주세요.')
                try:
                    x=float(d.get('x',0));y=float(d.get('y',0))
                    if not math.isfinite(x) or not math.isfinite(y):raise ValueError()
                    seq=d.get('seq');stream=d.get('stream')
                    ordered=type(seq) is int and 0<=seq<2**53 and isinstance(stream,str) and 1<=len(stream)<=48
                    if not ordered or stream!=p.get('_input_stream') or seq>p.get('_input_seq',-1):
                        if ordered:p['_input_stream']=stream;p['_input_seq']=seq
                        l=max(1,math.hypot(x,y));p['dx']=x/l;p['dy']=y/l;p['move']=time.monotonic()
                except (ValueError,TypeError,OverflowError):return self.errorj(400,'잘못된 이동')
                if path=='/api/input':return self.send(200,b'{}')
                frame=combat_snapshot(p,d.get('arena_frame'),d.get('field_frame'))
                cursor=d.get('after_fx')
                if type(cursor) is int and 'effects' in frame:
                    frame['effects']=[e for e in frame['effects'] if e['id']>cursor]
                # Freeze mutable state before releasing the simulation lock.
                payload=json.dumps(frame,ensure_ascii=False,separators=(',',':')).encode()
            return self.send(200,payload)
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
                        if name.lower() in ('system','admin','moderator') or any(reserved and name.casefold()==reserved.casefold() for reserved in (ADMIN_NAME,FREE_SHOP_NAME)):return self.errorj(400,'사용할 수 없는 닉네임입니다.')
                        if row:return self.errorj(409,'이미 사용 중인 닉네임입니다.')
                        salt=secrets.token_hex(16);c.execute('INSERT INTO users VALUES(?,?,?,?)',(name,salt,password(pw,salt),json.dumps(default(name),ensure_ascii=False)))
                    else:
                        if not row or not row['hash'] or not hmac.compare_digest(row['hash'],password(pw,row['salt'])):return self.errorj(401,'닉네임 또는 비밀번호가 올바르지 않습니다.')
                        name=row['name']
                token=secrets.token_urlsafe(32);SESS[token]=(name,time.time()+86400*7)
                if name not in WORLD:WORLD[name]=load(name)
                p=WORLD[name];p['last']=time.monotonic();addchat('SYSTEM',name+' 님이 대륙에 접속했습니다.')
                return self.send(200,snapshot(p),cookie='crazy_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+('; Secure' if os.getenv('CRAZY_HTTPS')=='1' else ''))
            p=self.player()
            if not p:return self.errorj(401,'로그인해 주세요.')
            if path=='/api/logout':
                if p['name'] in ARENA_BY_PLAYER:arena_action(p,'arena_leave')
                save(p);SESS.pop(self.token(),None);p['last']=0;p['move']=0
                return self.send(200,{'ok':True},cookie='crazy_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
            if path!='/api/action':return self.errorj(404,'페이지 없음')
            act=d.get('action')
            if act in ('attack','magic','skill_use'):
                try:
                    aim=float(d.get('aim',p.get('aim',0.)))
                    if math.isfinite(aim):p['aim']=math.remainder(aim,2*math.pi)
                except (ValueError,TypeError,OverflowError):pass
            if act in ('update_alerts','announcements_read','announcement_publish'):
                code,msg=announcement_action(p,act,d)
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act in ('tutorial_answer','tutorial_skip','tutorial_travel'):
                code,msg=tutorial_action(p,act,d)
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act in ('npc_accept','npc_claim','npc_duel'):
                code,msg=npc_action(p,act,d.get('npc'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act=='friend_message':
                code,msg=direct_send(p,d.get('target'),d.get('body'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg})
            if act in ('friend_request','friend_accept','friend_decline','friend_cancel','friend_remove'):
                code,msg=friend_action(p,act,d.get('target'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act in ('duel_request','duel_accept','duel_decline','duel_cancel','arena_leave'):
                code,msg=arena_action(p,act,d.get('target'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act=='skill_use':
                code,msg=use_skill(p,d.get('slot'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':combat_snapshot(p,d.get('arena_frame'),d.get('field_frame'))})
            if p['name'] in ARENA_BY_PLAYER and act in ('attack','magic'):
                arena_attack(p,act=='magic')
                return self.send(200,{'ok':True,'msg':p['msg'],'state':combat_snapshot(p,d.get('arena_frame'),d.get('field_frame'))})
            if p['name'] in ARENA_BY_PLAYER and act=='heal':
                code,msg=arena_heal(p)
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':combat_snapshot(p,d.get('arena_frame'),d.get('field_frame'))})
            if p['name'] in ARENA_BY_PLAYER and act not in ('move','attack','magic','chat'):
                return self.errorj(403,'아레나 대전 중에는 사용할 수 없습니다.')
            if act=='stat_allocate':
                code,msg=stat_allocate(p,d.get('values'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act=='appearance_save':
                code,msg=appearance_action(p,d.get('appearance'))
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act in ('skill_learn','skill_equip'):
                code,msg=skill_action(p,act,d)
                if code!=200:return self.errorj(code,msg)
                return self.send(200,{'ok':True,'msg':msg,'state':snapshot(p)})
            if act=='move':
                try:
                    x=float(d.get('x',0));y=float(d.get('y',0));assert math.isfinite(x) and math.isfinite(y)
                    l=max(1,math.hypot(x,y));p['dx']=x/l;p['dy']=y/l;p['move']=time.monotonic()
                except (ValueError,TypeError,AssertionError):return self.errorj(400,'잘못된 이동')
            elif act=='attack':fight(p)
            elif act=='magic':fight(p,True)
            elif act=='heal':
                if p['potions'] and p['hp']<p['maxhp']:
                    before=p['hp'];p['potions']-=1;p['hp']=min(p['maxhp'],p['hp']+60);effect('heal',p,actor=p['name'],amount=p['hp']-before);say(p,'체력 회복!');save(p)
            elif act=='return_town':
                t=time.monotonic()
                if t<p['return_cd']:say(p,'귀환 재사용 대기 중입니다.')
                else:
                    p['x'],p['y']=safe_position(*nearest_town(p));p['dx']=p['dy']=0;p['move']=0;p['return_cd']=t+30;effect('portal',p,actor=p['name']);say(p,'가장 가까운 마을로 귀환했습니다.');save(p)
            elif act=='travel':
                rid=d.get('region');r=OPEN_REGION_BY_ID.get(rid) if isinstance(rid,str) else None;t=time.monotonic()
                if not r:return self.errorj(400,'존재하지 않는 지역입니다.')
                if t<p['travel_cd']:return self.errorj(429,'이동 대기 중입니다. 잠시 후 다시 시도하세요.')
                p['x'],p['y']=safe_position(r['x'],r['y']);p['dx']=p['dy']=0;p['move']=0;p['travel_cd']=t+5;effect('portal',p,actor=p['name']);say(p,r['name']+'에 도착했습니다!');save(p)
            elif act=='job':
                code,msg=change_job(p,d.get('job'))
                if code!=200:return self.errorj(code,msg)
            elif act in ('gear_buy','gear_equip'):
                code,msg=gear_action(p,act,d.get('item'))
                if code!=200:return self.errorj(code,msg)
            elif act in ('sword','armor','potion'):
                code,msg=shop_purchase(p,act)
                if code!=200:return self.errorj(code,msg)
            elif act=='chat':
                body=d.get('body','');t=time.monotonic()
                if isinstance(body,str) and body.strip() and t-p['chat']>=1:
                    p['chat']=t;addchat(p['name'],body.strip()[:160])
            else:return self.errorj(400,'알 수 없는 행동')
            self.send(200,{'ok':True,'msg':p['msg'],'state':snapshot(p)} if act in ('attack','magic') and p['name'] in ARENA_BY_PLAYER or act in ('sword','armor','potion','return_town','travel','job','gear_buy','gear_equip') else {'ok':True,'msg':p['msg'],'effects':visible_effects(p)})
    def log_message(self,fmt,*args):
        if not self.path.startswith(('/api/','/auth/google')):super().log_message(fmt,*args)

if __name__=='__main__':
    threading.Thread(target=tick,daemon=True).start()
    host=os.getenv('CRAZY_HOST','127.0.0.1');port=int(os.getenv('PORT','8000'))
    print(f'Crazy RPG: http://{host}:{port}',flush=True)
    ThreadingHTTPServer((host,port),Handler).serve_forever()
