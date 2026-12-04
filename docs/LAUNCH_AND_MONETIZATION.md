# Stagecraft — 10,000 GitHub Stars & Open-Core Monetization Playbook

이 문서는 초기자본 **5만원 이내(서버 렌더링 비용 0원)** 구조로 **GitHub 10,000+ Star 달성**과 **월 반복 수익(MRR)**을 연결하는 실전 런칭 매뉴얼입니다.

---

## 1. 초기 비용 구조 (50만원 예산 중 실제 지출 약 2~3만원)

| 항목 | 비용 | 설명 |
| :--- | :---: | :--- |
| **웹 호스팅 & CDN** | **0원** | GitHub Pages (`.github/workflows/deploy-pages.yml` 기본 탑재) 또는 Cloudflare Pages 무료 티어 |
| **비디오/SVG 렌더링 서버** | **0원** | WebCodecs API + Canvas 3D 엔진으로 **사용자 브라우저 GPU**에서 직접 인코딩 |
| **커스텀 도메인 (선택)** | **약 2만원/년** | `.so`, `.dev`, `.studio` 도메인 1개 연결 |
| **결제 & 세금 대행 (MoR)** | **초기 0원** | **Polar.sh** 연동 (결제 발생 시에만 수수료 차감, 해외 VAT/세금 자동 처리) |

---

## 2. GitHub 10,000 Star 달성 4단계 런칭 시퀀스

### Step 1: 레포지토리 첫인상 (5초 법칙)
- `README.md` 최상단에 **Stagecraft 자체 엔진으로 구운 무(無)JS 애니메이션 히어로 SVG**(`assets/hero-showcase.svg`)를 배치합니다.
- 방문자가 GIF 특유의 화질 저하 없이 60fps로 움직이는 벡터 3D 애니메이션이 GitHub 마크다운 안에서 그대로 재생되는 것을 보는 순간 Star 전환율이 3~5배 상승합니다.
- **Zero-Signup 라이브 링크**를 최상단 배지에 배치해 클릭 즉시 5개 쇼케이스가 자동 재생되게 합니다.

### Step 2: Hacker News (`Show HN`) 런칭
- **권장 제목 포맷**:
  `Show HN: Stagecraft – Open-source 3D mockup & zero-JS animated SVG studio in the browser`
- **첫 댓글 포인트**:
  1. 왜 만들었는가: Screen Studio·Rotato는 맥 전용 유료 앱이고, GitHub README는 `<script>`를 막아서 고화질 애니메이션 넣기가 고통스러웠음.
  2. 기술적 흥미 요소(HN 개발자 취향 저격): 해석적 감쇠 조화 진동자(Analytical Spring Solver), Canvas 3D 원근 메쉬 투영 및 역호모그래피(Inverse Homography) 클릭 타겟팅, WebCodecs 무서버 MP4 인코딩, GitHub Camo 호환 순수 CSS/SMIL SVG 컴파일러.

### Step 3: 오픈소스 생태계 '기생형 바이럴' (Badge & PR 전략)
- 최근 트렌딩에 올라온 오픈소스 프로젝트 20~30곳의 투박한 정적 스크린샷을 Stagecraft로 10초 만에 **다크/라이트 반응형 애니메이션 히어로 SVG**로 변환해 무료 PR/이슈 선물로 제안합니다.
- 해당 레포지토리들에 적용될 때마다 수만 명의 개발자가 이미지 출처를 타고 유입됩니다.

### Step 4: 비개발자 채널 확장 (Product Hunt · X · Reddit · 쇼츠)
- `r/SideProject`, `r/indiehackers`, `r/webdev`, `r/FigmaDesign`, 국내 `디스콰이엇(Disquiet)`·`메이커스` 커뮤니티에 **"녹화 없이 캡처 1장으로 5초 만에 애플 광고급 릴스/랜딩 영상 만들기"** 비포·애프터 비교 영상을 게시합니다.

---

## 3. Open-Core 수익화 전환 공식 (Polar.sh 연동)

오픈소스 명성을 해치지 않으면서 비개발자·마케터·기업의 지갑을 여는 가장 깔끔한 경계선입니다.

1. **100% MIT 무료 영역 (Star & 트래픽 엔진)**
   - 로컬 설치, CLI(`npx stagecraft`), 에이전트 `SKILL.md`, 1080p 내보내기, 기본 디바이스 목업 & 애니메이션 SVG 무제한 생성.
2. **Hosted Web Pro 플랜 (월 $12 또는 $39 Lifetime Deal — Polar.sh 라이선스 키)**
   - **워터마크 원클릭 제거** (`watermark.enabled = false` 기본 잠금 해제)
   - **4K 60fps 초고화질 시네마 비트레이트 내보내기**
   - **프리미엄 3D 디바이스 & 모션 템플릿 팩 30종** (아이패드, 멀티 디바이스 동시 등장, 앱스토어 프리뷰 패키지)
   - **클라우드 프리셋 저장 & 브랜드 키트** (내 로고·폰트·배경 컬러 1클릭 적용)
