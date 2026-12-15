# Claude Code — 한 소식으로 숏폼 + 캐러셀 뽑기

`news/data.json` 의 소식 하나를 골라, **같은 주제로** 산출물 두 개를 만든다.

- `shorts/` : 9:16 세로 숏폼 30초, 모션그래픽(이미지 → 영상) + 자막
- `carousel/` : 1080×1350 카드 6장 (표지 1 · 본문 4 · 마무리 1)

## 사용법

```
/make-news <item-id>
```

예: `/make-news aseyoung-15point-1215`

## 작업 순서

1. `news/data.json` 을 읽고 `items` 에서 `id` 가 일치하는 항목을 찾는다.
   없으면 id 목록을 보여 주고 멈춘다.
2. 항목의 `title`·`summary`·`why`·`hooks`·`source`·`url` 을 근거로 쓴다.
   **데이터에 없는 사실을 새로 만들지 않는다.** 확인이 필요한 수치는 `확인 필요` 로 남긴다.
3. 출력 폴더: `output/<오늘 날짜 YYYY-MM-DD>-<item-id>/`
   - `shorts/script.md` — 30초 구성표(초 단위, 자막 8자 이내, 화면 지시)
   - `shorts/render.py` — Pillow + ffmpeg 로 이미지 시퀀스 → mp4 (9:16, 1080×1920, 30fps)
   - `shorts/*.mp4` — 렌더 결과
   - `carousel/cards.html` — 카드 6장 (1080×1350, 인쇄 가능한 CSS)
   - `carousel/*.png` — 카드별 PNG (Playwright 또는 Pillow)
   - `carousel/captions.md` — 인스타 캡션 + 해시태그 3세트
4. 편집 규칙(민턴루팡 기준):
   - 자막은 짧게, 8자 이내. 폰트는 Pretendard 계열 굵은 것.
   - 테두리는 레드 또는 불꽃 효과. 배경은 채널 그린(#0b7d55) 계열과 대비되게.
   - 원본 클립이 있으면 **올린 순서 그대로** 사용한다.
   - 안세영·선수 관련 표현은 사실만. 비하·조롱 금지.
   - 3×15점제는 국제대회 규정임을 화면에 한 번 명시하고, 국내 동호인 대회 규정과 섞지 않는다.
5. 결과를 커밋하고, 두 산출물 경로와 한 줄 요약을 보고한다.

## 자동 실행(GitHub)

페이지의 **작업 시작** 버튼은 `claude-code` 라벨이 붙은 이슈를 연다.
`.github/workflows/claude.yml` 이 그 이슈를 받아 같은 작업을 저장소 안에서 수행한다.
