# CRAZY RPG ONLINE — Render 공개 테스트용

소규모 멀티플레이 RPG. 회원가입, 로그인, 캐릭터 저장, 사냥, 강화, 채팅, 보스.

## 배포
1. 이 폴더의 내용을 GitHub 저장소 루트에 업로드합니다.
2. Render Dashboard > New > Blueprint에서 저장소를 선택합니다.
3. render.yaml에서 무료 웹 서비스 및 무료 PostgreSQL 설정을 확인하고 적용합니다.
4. Render가 발급한 HTTPS 주소를 사용합니다. 이름이 사용 중이면 다른 주소가 발급됩니다.

무료 웹 서버는 15분 유휴 후 중지되며, 무료 Render Postgres는 생성 30일 후 만료됩니다. 지속 운영에는 별도 장기 데이터베이스 또는 유료 플랜이 필요합니다. 자동 결제 여부 및 요금은 서비스에서 직접 확인하세요.

## 로컬 실행
Python 3.10 이상에서 `python server.py`, http://localhost:8000. 로컬은 SQLite를 사용합니다. Render에서는 DATABASE_URL이 없으면 실행하지 않으며 HTTPS Secure 쿠키를 사용합니다.

## 제한
프로토타입이며 대규모 접속, 운영용 보안 검토, 신고/차단, 채팅 관리, 비밀번호 복구, 백업 및 운영 서버 검증은 미완료입니다. 실제 개인 정보 또는 다른 사이트에서 쓰는 비밀번호를 입력하지 마세요. 공개 테스트 전에 운영/안전 정책을 마련하세요. PostgreSQL 환경 및 Render 실제 배포는 아직 확인하지 않았습니다.

## Google 로그인 설정
Google Cloud Console의 Google Auth Platform에서 웹 애플리케이션 OAuth 클라이언트를 생성합니다. 승인된 리디렉션 URI는 https://crazy-rpg-online-aexa.onrender.com/auth/google/callback 입니다. Render 서비스의 Environment에 GOOGLE_CLIENT_ID와 GOOGLE_CLIENT_SECRET을 비밀 환경 변수로 설정합니다. GOOGLE_REDIRECT_URI는 필요할 때만 별도로 설정합니다. 인증 요청은 OpenID 범위만 사용하고, Google의 ID 토큰 검증 및 nonce/state/PKCE 검사를 수행합니다. 게임은 Google 계정의 고유 식별자만 저장하며 이메일, 이름, Google 비밀번호, 토큰을 저장하지 않습니다. 첫 로그인 시 임의 닉네임의 새 캐릭터가 생성되고 기존 닉네임 계정과 자동으로 연결하지 않습니다. OAuth 정보가 없으면 버튼은 비활성화됩니다. 실제 Google 로그인은 OAuth 등록 및 공개 서비스 설정 후 테스트해야 합니다.

## 3D 업데이트
WebGL 기반 자체 렌더러, 원근 카메라, 조명과 지형, 애니메이션 캐시, 저사양 그래픽 모드, WebGL 미지원 시 2D 호환 모드. 이동 및 월드 상태 조회를 하나의 요청으로 결합하고 위치 예측과 보간을 적용했습니다. 무료 서버 및 플레이어 기기에 따라 성능과 지연이 달라지며 실제 대규모 동시접속 성능은 검증하지 않았습니다.

### v0.4: Main story, guilds and administrator
- Five persistent story chapters: slime, potato, chicken, guardian and the final 4,200 HP boss. The boss is gated behind chapter 4, with a telegraphed area attack.
- Shop costs and town-return action are visible; guild creation, joining, leaving and ownership transfer are persistent.
- Set `CRAZY_ADMIN_NAME` on the server to an **existing authenticated account's canonical name**. The name is reserved against signup when configured. Administrators have invulnerability, instant kills, free purchases and unlimited-level/power presentation; finite internal numbers remain compatible with JSON and existing saves.

### v0.5: The Great Continent
- World grows from 1,600 × 1,000 to 6,400 × 4,000 (16× area), with 11 named regions and 136 enemies; ten main story chapters, up to the 12,500 HP final boss.
- The minimap and atlas support chapter-unlocked waypoints. 3D terrain is chunked with a bounded GPU buffer cache; 2D draws only the visible viewport.
- Remote shop works outside the capital. Purchases and guild actions return fresh state and inline feedback, and public guilds have direct join buttons. Existing profiles migrate once to the new capital (80 G expansion supplies); existing levels, equipment, guild memberships, story progress and completed stories are preserved.

### v0.6: Beyond the Portal
- World 1 remains intact. Complete all ten chapters to activate the capital portal at (3200,1850). Enter it from nearby to reach World 2; return through the same portal.
- One account and database preserve level, XP, stats, currency, gear, potions, kills, guilds and both independent story progress counters. Multiplayer movement/combat and regional snapshots are separated by world.
- World 2 features another 11 regions, 136 independently spawned enemies, ten chapters and a 90,000 HP final boss.
- Choose one of six basic classes at the World 2 capital; unlock five hidden classes through achievements. Class selection changes attack multiplier/range, skill, cooldown, damage resistance, and/or healing. Free switching among unlocked jobs in the capital does not mutate base stats.

### v0.7: Impact & Sound
- Server-confirmed, bounded combat events with per-world/proximity filtering and client deduplication.
- Class-colored attack/skill animations, impact particles, actual floating damage and healing numbers, boss warning/blast, level-up, quest clear, travel and purchase feedback in both 3D and 2D.
- Original Web Audio synthesized sound effects, footstep sounds and ambient background music, with master mute, volume and independent music toggle. Audio starts after a browser click/key gesture; visuals remain usable if Web Audio is unavailable.

### v0.8: Equipment & Ranks
- Equipment is independent of existing global weapon and armor reinforcement. All players receive a shared Normal 1 weapon and armor; current enhancement/level/gold is preserved.
- 65 purchasable ranks: Normal, Rare, Unique, Ancient, Legendary, Mythic (1–10 each), and 最強 (1–5). Admin gear is a separate numberless rank, granted automatically only to the configured authenticated admin.
- Common and class-specific weapons/armor have server-authoritative attack and defense bonuses; basic class pieces have higher same-rank stats than common pieces, hidden class pieces higher still. Inventory and equipped slots are persistent; changing jobs automatically falls back to compatible owned gear.
- Configure `CRAZY_FREE_SHOP_NAME` to an existing canonical account name to make all remote shop purchases free, without granting admin status, invulnerability, job bypass, or admin gear.

## v0.9 — Friends & PvP Arena
- Persistent nickname-based friend requests, accept/decline/cancel/remove, cross-world online status and persistent private direct messages between accepted friends.
- Consensual 1v1 real-time duels, 3-second countdown and 90-second match; actual equipment, enhancement, HP, attack, defense, class skills and admin powers with isolated arena HP and cooldowns, KO/timeout/forfeit/disconnect and persistent W/L/D records. All accounts can join, including admins with their existing powers. Potions are disabled; class healing skills work. No overworld gear, gold, HP, or location changes during matches.

## v0.10 — NPC Adventures
- 22 named NPCs across the two worlds, with map markers, proximity interaction and region unlock checks.
- Repeatable hunt quests with gold, XP and equipment rewards; 120-second cooldown after claim; 7% ordinary monster equipment drop chance and 35% boss drop chance (eligible unowned items).
- NPC AI duels in the existing isolated arena, with movement, attacks, class skills, actual character stats and no potions. First victory against each NPC grants gold, XP and equipment; NPC wins are tracked separately from PvP.

## v0.11 — Leaderboards
- Server-authoritative global combat-power and cumulative PvP win leaderboards across both worlds, including offline players, top 100 and personal rank. Combat power weights max HP, equipped/strengthened attack and defense, job defense and skill multipliers. Infinite admin power is shown separately.
- PvP ranks count completed player-vs-player matches only, ordered by wins, win rate, fewer losses, then draws; admin PvP results are marked. No PvP record means unranked. Shared 10-second cache, separate authenticated endpoint; no extra database requests in movement polling.

## v0.12 — Duel Tiers & Second Awakening
- Lifetime PvP wins determine tier (Bronze 0, Silver 3, Gold 10, Platinum 25, Diamond 50, Master 100, Grandmaster 200, Champion 500). Losses do not demote, NPC wins do not count. Rankings are strictly win totals; equal wins share a rank. Existing wins count immediately.
- Eleven advanced jobs, one per first job. World 2 capital, matching first job and level 40/chapter 3 for basic classes, 60/chapter 6 for hidden classes, 80/final chapter for Chaos. Hidden prerequisite remains required. Admin bypasses unlock requirements. All existing equipment, enhancements, currency and progress are preserved; advanced classes retain parent gear compatibility and gain stronger exclusive gear. New skill multipliers, names, range, cooldowns, defense and visual effects apply to field and arena.

## v0.13 — Transcendence
- World 2 capital: God (99,999,999,999 HP) and Existence (999,999,999,999 HP). Both require actual KO, no time limit, and no administrator unlock bypass. Defeat God to unlock Fatebreaker, equip Fatebreaker to challenge Existence, defeat Existence to unlock Concept permanently.
- Telegraphed area attacks; dodge to expose a single weak-point strike (2%/1% max HP minimum damage). Only these two duels allow inventory potions (25% max HP or 60 HP minimum, 2-second cooldown). Regular PvP/NPC rules remain unchanged.

## v0.14 — Progressive Enhancements
- On current enhancement level n, next weapon gain is 12+4n base attack, next armor gain is 25+8n max HP (and current HP), same existing prices. The shop displays exact server-calculated prices and gains.
- Existing enhancement progress is migrated once: only add the difference versus former flat gains, including offline leaderboard calculations. Existing gear grades, gold, class modifiers and free-shop privileges remain unchanged.

## v0.15 — World 3: Celestial Frontier
- Complete World 2 story to access World 3 at the capital portal. Return to Worlds 1/2 via adjacent portals. All character data and jobs stay intact. Ten new story chapters with stronger creatures and final boss, eleven new named NPCs with repeatable quests and duels, higher-tier rewards.
- System settings: persistent opt-in/out in-game update notifications, cached unread count, separate announcement feed, and read receipts. Only the exact authenticated accounts 태이 and 태이부계 may publish previews or patch logs. Announcements persist in the database; no notifications outside the game.

## v0.16 — World Teleport & Invites
- Atlas world selector under the map: free direct teleport to the capital of any unlocked world, from any location outside a duel. Existing story gates and physical portals remain available. All character data is retained. Server validates destinations and blocks arena travel.
- Public landing page and in-game friend invite buttons share a promotional message and canonical game URL using native sharing or clipboard, with a copy fallback. Public page metadata describes the game for link previews.

## v0.17 — Arena OST
- Two original orchestral compositions randomly selected once per PvP or NPC duel by the server (same song for both players), looped during the match and stopped when the match ends. Existing field background music resumes. Audio volume and music/master mute controls apply to both soundtrack types. The MP3 files load only on demand; original procedural field music remains the fallback.

## v0.18 — Skill awakening
- 50 learnable class skills, including double/triple arrows, multi-hit attacks, healing and area attacks; 3 equip slots (1–3), independent cooldowns, original Q skill retained.
- Top hidden ranker skill: 권능 말소, unlocked at 100 PvP wins. 8 seconds of lower-skill suppression and at least 35% max HP damage in ordinary duels; administrators are immune, equivalent ranker skills remain usable, divine challenge AoE and actual KO requirements remain intact.
- Learned skills and slots are persisted, with job compatibility enforced by the server in both field and arena.

## v0.19 — Player handbook
- Searchable in-game manual, accessible before login and during gameplay.
- Ten sections with controls, progression, class unlocks, skills, gear, NPCs, PvP, social features and troubleshooting.
- Live character-state checklist for World 2 capital access and safe navigation to map, return-to-town and job menu. No changes to progression requirements.

## v0.20 — Realm visual renewal
- World 1: natural green terrain, timber houses, and medieval scenery.
- World 2: twilight hues, arcane crystal clusters, gothic towers, and rune-marked boss grounds.
- World 3: pale celestial terrain, floating crystals, ivory and gold temples, and luminous boss grounds.
- Realm-specific fog, roads, landmarks and monster colors/silhouettes, with distinct 2D fallback scenery. Static realm geometry is cached; gameplay, movement, unlocks and saved character data remain unchanged.

## v0.21 — Regional biomes
- All 20 named hunting regions across Worlds 2 and 3 have independent palettes, terrain patterns, scenery geometry, and atmospheric colors. Capitals retain their distinct architecture.
- Cached static terrain; scene sky and fog interpolate at regional boundaries. Canvas fallback uses the same palettes and distinct silhouettes. No gameplay, coordinates, collisions, unlocks, or character data changes.

## v0.22 — Colosseum arena

- GPU-rendered stone colosseum with cached architecture, animated equipment models and projected combat effects; cached shaded fallback for devices without WebGL.
- Local movement prediction and interpolation, adaptive arena graphics, bounded effects, lightweight combat snapshots, fixed recursive result-panel rendering.
- Existing arena bounds, win/loss rules, divine trials and saved player data unchanged.

## v0.23 — Character Studio & world detail
- Free persistent cosmetic choices for body, skin, hair style and color, eyes and cloak; server-validated and shared across realms and arena. No stat changes.
- Proportional humanoid mesh, detailed plate armor, facial features and hair. GPU preview, cached software-projected sprite fallback.
- Capital landmarks and terrain detail, cheaper shader noise, byte-budgeted pose cache and automatic quality adjustment.

## v0.24 — Stat points & transcendence
- Three points per earned level (retroactive). Strength +5 base attack, intelligence +8 skill base attack for designated class families, health +25 max HP, defense +4.
- Fatebreaker and Concept use unified Concept (+5 attack and +8 skill attack). On transcendence, physical/intelligence points merge; unavailable points are refunded on normal job change, preserving earned point budget.
- All class equipment and skills for transcendent classes, except admin-only gear and still-gated ranking powers. Per-job combat advantages improved; stats shared by field/NPC/PvP and leaderboard.

## v0.25 — Forbidden transcendence lore
- God and Existence are transcendent NPCs, not bosses, required quests, or intended progression targets. “깨라고 만든 게 아니다.”
- Fatebreaker is the consequence of defying the creator's predetermined fate. Concept signifies defining and creating fate itself rather than merely changing it. The hidden routes are disclosed, but challenging them is optional.
- Descriptions, NPC cards, job clues, arena labels, guide and release announcement updated; existing stats, prerequisites and combat mechanics unchanged.

## v0.26 — World 4: Ashen Machine Kingdom
- Complete World 3 to unlock World 4 via the portal or atlas. Ten story chapters, ten enemy types, eleven named NPCs, repeatable quests, duels, and existing high-rank gear drops.
- Distinct mechanical biomes, rearranged geography, machine architecture and enemy models in 3D and 2D. New jobs are not introduced. Existing progress, equipment, character stats, and divine NPC rules remain intact.

## v0.27 — Immortal weapons
- Five player weapon-only ranks above 最強5 and below admin; existing rank 66 admin item IDs preserved. Existing armor and class restrictions unchanged.
- Purchase using existing shop rules, World 4 even-numbered story chapter rewards, unlocked region monster drops and NPC quest chance rewards. No retroactive story rewards; repeatable farming is available.

## v0.28 — Immortal armor
- Immortal 1–5 armor added with base defense 450/650/950/1400/2200. Existing weapon stats and admin IDs unchanged.
- Same shop prices per rank, class multipliers, both slots guaranteed for newly completed World 4 even chapters, independent weapon and armor chance drops from unlocked regions and NPC quests. No retroactive story rewards.

## v0.29 — Unbounded level-scaled stats
- Each allocated point scales linearly with current level: strength 5L, intelligence 8L, health 25L, defense 4L. All existing allocations grow automatically.
- Both transcendent jobs have only Concept, which applies every stat effect per point; existing allocations merge without loss. Switching back refunds Concept points. Persistent HP contribution accounting prevents double counting and preserves enhancement HP.

### v0.30: Unified open continent
- Four map sectors form a seamless 12,800 × 8,000 map: 44 regions, 544 monsters, 46 NPCs. All 40 hunting areas are sorted by recommended combat power, with no travel or combat gates.
- Existing positions migrate once to global coordinates; progression, classes, inventory, friend and duel records are preserved. Job changes are available anywhere outside duels, with existing unlock requirements.
- Guild UI and server actions permanently retired. Historical database rows are inactive and not exposed; no player records deleted.
- All regional waypoints, closest-town return, continuous 3D and 2D terrain and unified proximity-based combat are supported.

### v0.31 — Player-centered combat & mobile controls
- Articulated sword, greatsword, daggers, spear, bow and staff models with bounded cached action poses; no basic attack ground rings in overworld or duels. Retain damage and danger telegraphs.
- Third-person follow camera and first-person weapon view, V toggle, drag to look, camera-relative WASD. Same camera projection for arena labels and effects.
- Responsive touch HUD with independent analog stick, hold-to-attack, class power, recovery and three skill buttons. Canvas 2D compatibility keeps animated sprites if WebGL is unavailable. Existing game data and combat calculations unchanged.

### v0.32 — Weapon audio, lighting and low-latency rendering
- Original cached weapon clips for sword, greatsword, dagger, spear, bow and staff, with attack/impact variants and a 10-voice limit.
- Directional blade trails, projectile/magic trails and directional hit sparks in the field and arena.
- Directional/ambient light, metallic highlights and fog; conservative view culling, mesh LOD and reusable GPU buffers.
- Backward-compatible compact field movement snapshots between full state updates; unchanged persistent player data, combat rules, items and quests.
