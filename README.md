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
