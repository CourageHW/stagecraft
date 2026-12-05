<div align="center">

# Stagecraft

**평범한 스크린샷·실사 사진·AI 영상 클립을 단 5초 만에 Apple 키노트급 3D 모션 광고(60fps MP4/WebM)와 GitHub 호환 무(無)JS 애니메이션 SVG로 바꿔주는 오픈소스 브라우저 스튜디오 & CLI**

*`Screen Studio` + `Rotato` + `Shots.so` + `BYOK Image-to-Video`의 오픈소스 웹 통합판 — 화면 녹화 없음 · 서버 렌더링 비용 0원*

<p>
  <a href="./README.md">English</a> · <strong>한국어</strong> · <a href="./ARCHITECTURE.md">아키텍처</a> · <a href="./docs/LAUNCH_AND_MONETIZATION.md">런칭 &amp; 수익화 플레이북</a> · <a href="./skills/stagecraft/SKILL.md">Agent SKILL.md</a>
</p>

</div>

---

<p align="center">
  <img src="./assets/hero-keynote.svg" alt="Stagecraft 무JS 애니메이션 SVG 히어로" width="100%" />
  <br />
  <sub>▲ <strong>GIF가 아닙니다.</strong> Stagecraft CLI로 생성한 <strong>약 68 KB 순수 CSS/SVG 애니메이션</strong>으로, 광학 글래스 반사·스튜디오 라이팅·보케까지 자바스크립트 없이 GitHub 마크다운 안에서 레티나 화질로 부드럽게 재생됩니다.</sub>
</p>

---

## 왜 Stagecraft인가요?

제품 홍보 영상이나 오픈소스 데모를 만들 때마다 마우스가 떨리고, 개인 알림이 찍혀 다시 녹화하거나, 15MB짜리 흐릿한 GIF를 올려야 했습니다.

**Stagecraft는 화면을 녹화하지 않습니다.** 캡처 이미지를 붙여넣고(`Ctrl/Cmd+V`) 강조하고 싶은 버튼만 클릭하면, **해석적 스프링 물리(Analytical Spring Physics) + 3D 원근 투영 엔진**이 카메라 줌인·3D 틸트·스무스 커서 클릭·후킹 오버레이(iOS 결제 알림, 스포트라이트 검색 타이핑, 성능 레이싱 바, Before/After 레이저 비교)를 자동 연출하고 **사용자 브라우저 GPU(WebCodecs)**에서 즉시 렌더링합니다.

- **비개발자·창업자·마케터**: 설치·회원가입 없이 브라우저에서 16:9(유튜브·랜딩), 9:16(릴스·쇼츠·틱톡), 1:1(SNS), 2:1(GitHub README) 포맷으로 바로 내보내기 + **`⌘K` 내장 AI Director 채팅**으로 API 키 없이 한국어 자연어(*"2초에 우측 상단 1.9배 줌인하고 Stripe 결제 알림 추가해줘"*)만으로 즉시 연출(BYOK OpenAI/Claude/Gemini/Ollama 비전 자동 연출 지원).
- **개발자 & AI 에이전트**: 초고속 **stdio MCP 서버(`cli/mcp-server.mjs`)**, Claude Code 플러그인([`.claude-plugin/plugin.json`](./.claude-plugin/plugin.json)), `SKILL.md`, 그리고 **`capture <url>` CLI**를 통해 로컬 `localhost:3000` 앱 화면을 캡처해 3D 애니메이션 README SVG로 원샷 자동 생성.

---

## 실사 사진 1장 → 살아 움직이는 영상(Image → Living Video) & 3D 광고

UI 스크린샷뿐 아니라 **제품·카페·건축·포트폴리오 등 일반 실사 사진이나 `MP4/WebM` 영상 클립**을 그대로 3D 플로팅 글래스 무대 위에 올려 애플 광고급 영상(MP4/WebM)과 약 100 KB 무(無)JS 애니메이션 SVG로 완성할 수 있습니다.

- **API 키 없는 Living Photo FX**: 정적 사진 위에 `Steam & Pour`(피어오르는 스팀·커피 추출 광채), `Studio Caustics`(메탈릭 빛 파동·스펙큘러 글린트), `Cinema Dust`(시네마 보케·웜 라이트 리크) 효과를 실시간 60fps·WebCodecs 영상·무JS SVG 모두에 즉시 적용합니다.
- **3D 무대 위 네이티브 비디오 재생 & 내보내기**: Veo·Sora·Kling·Runway로 만든 영상이나 직접 촬영한 `.mp4`/`.webm`/`.mov` 파일을 드래그 앤 드롭하면 기울어진 3D 유리 프레임 안에서 실시간 재생되며, WebCodecs 오프라인 내보내기 시 프레임 단위로 정확하게 동기화됩니다.
- **AI Director(`⌘K`) 내장 BYOK Image-to-Video**: 채팅창에 *"커피가 추출되면서 스팀이 올라오게 해줘"* 라고 입력하면 즉시 Living FX와 매크로 카메라 연출을 적용하고, 최적화된 영상 프롬프트와 함께 **원클릭 `Generate AI Video (Veo / fal)`** 버튼을 띄워줍니다. **Google Gemini Veo**, **fal.ai (Kling v2 / Wan 2.1 / Luma)**, **Custom / ComfyUI** 엔드포인트를 브라우저 `localStorage` BYOK 방식(서버비 0원)으로 바로 연결할 수 있습니다.

<table>
  <tr>
    <th width="36%">원본 정적 사진 1장</th>
    <th width="64%">Stagecraft 변환 결과 (라이브 ~100 KB 무JS 애니메이션 SVG)</th>
  </tr>
  <tr>
    <td align="center">
      <img src="./public/samples/studio-headphones.jpg" alt="원본 헤드폰 사진" width="100%" />
      <br />
      <sub>정적 제품 사진 (46 KB)</sub>
    </td>
    <td align="center">
      <img src="./assets/photo-headphones-demo.svg" alt="3D 헤드폰 광고 애니메이션 SVG" width="100%" />
      <br />
      <sub>▲ 3D 플로팅 글래스 + Studio Caustics + 매크로 줌 + 광학 빛 스윕 + 스펙·리뷰 카드</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="./public/samples/espresso-craft.jpg" alt="원본 에스프레소 사진" width="100%" />
      <br />
      <sub>정적 라이프스타일 사진 (50 KB)</sub>
    </td>
    <td align="center">
      <img src="./assets/photo-espresso-demo.svg" alt="3D 에스프레소 광고 애니메이션 SVG" width="100%" />
      <br />
      <sub>▲ 웜 스튜디오 사이클로라마 + Steam &amp; Pour FX + 크레마 매크로 줌 + 에디토리얼 배지</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./assets/studio-photo-mode.png" alt="Stagecraft 스튜디오 실사 사진 및 리빙 비디오 모드" width="100%" />
</p>

---

## 프로 모션 스튜디오 & 내장 AI Director 채팅

<p align="center">
  <img src="./assets/studio-ai-director.png" alt="Stagecraft 스튜디오 및 AI Director 채팅" width="100%" />
</p>

---

## 빠른 시작

### 1. 웹 스튜디오 실행
```bash
npm install
npm run dev
```

### 2. CLI & MCP로 라이브 URL 또는 스크린샷 → 애니메이션 SVG 생성
```bash
# 실행 중인 로컬 앱을 캡처해 자연어 연출 + 3D 애니메이션 SVG 생성
node ./cli/stagecraft.mjs capture http://localhost:3000 \
  --preset keynote-glide \
  --aspect readme \
  --prompt "2초에 우측 상단 2배 줌인하고 +340% 지표 배지 추가" \
  -o ./assets/readme-hero.svg

# Claude Code / Cursor / Codex용 stdio MCP 서버 실행
node ./cli/stagecraft.mjs mcp
```

### 3. 테스트 및 빌드 검증
```bash
npm run typecheck
npm test
npm run build
```

---

## 런칭 및 Open-Core 수익화 가이드
- GitHub 10,000+ Star 달성 런칭 시퀀스 및 서버비 0원 기반 Polar.sh Pro 전환 전략은 [docs/LAUNCH_AND_MONETIZATION.md](./docs/LAUNCH_AND_MONETIZATION.md)에 정리되어 있습니다.
