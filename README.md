# 추천 선반

영화·책 추천 목록을 보여주는 정적 페이지입니다. 프런트엔드는 이 repo(GitHub Pages)에 두고, 데이터는 Google Sheets에서 Apps Script 웹앱을 통해 읽기 전용 JSON으로 받아옵니다.

## 구조

```
.
├── index.html   # 페이지 뼈대 (마스트헤드·탭·검색·정렬·영화/책 섹션)
├── style.css    # 시네마틱 다크 테마 스타일
├── app.js       # 데이터 로딩, 검색·정렬·렌더링, 평점 정규화
├── config.js    # DATA_URL, NEXT_RECOMMENDATION 설정
├── assets/      # 포스터·북커버 이미지 (repo에 함께 올려야 함)
└── README.md
```

- 데이터 자체는 코드에 넣지 않습니다. `app.js`가 `DATA_URL + '?sheet=recommendations'`를 fetch해 렌더링합니다.
- 종류 탭(전체/영화/책), 제목·감독/저자·이유 검색, 최신순/제목순/평점순 정렬(섹션 내부 적용)을 지원합니다.
- 평점순은 Yes24×10 → 로튼토마토 평론가 % → 네이버(5점 만점 ×20, 실관람객 10점 만점 ×10) → IMDb×10 → 메타크리틱 순으로 파싱해 0~100으로 정규화하고, 동점이면 최신순입니다.
- 가장 최근 날짜의 항목에만 빨간 점과 '새 추천' 표시가 붙습니다.
- 이미지가 없거나 로드에 실패하면 영화는 레드 그라데이션+NETFLIX, 책은 다크 그레이+BOOK 폴백 카드로 대체됩니다.

## 시트 열 구성

Google Sheets에 `recommendations` 시트를 만들고, 첫 행에 아래 헤더를 둡니다. Apps Script는 각 행을 같은 이름의 필드를 가진 JSON 객체 배열로 반환해야 합니다.

| 열 이름 | 값 | 비고 |
| --- | --- | --- |
| `type` | `movie` 또는 `book` | 영화/책 구분 |
| `title` | 제목 | 필수 |
| `creator` | 감독(영화) / 저자(책) | |
| `rating` | 평점 문자열 | 예: `로튼토마토 평론가 92%`, `네이버 4.5`, `예스24 9.2`, `IMDb 7.8`, `메타크리틱 75`. 카드에는 `★ 평점`으로 그대로 표시되고, 평점순 정렬 때 정규화됩니다 |
| `recommendedDate` | 추천 날짜 | `YYYY-MM-DD` 권장. 카드 하단에 `YYYY년 M월 D일 추천`으로 표시 |
| `reason` | 추천 이유 | 검색 대상에 포함 |
| `imageUrl` | 포스터·북커버 이미지 주소 | `assets/파일명.jpg` 같은 repo 상대경로 또는 외부 URL. 비우면 폴백 카드 표시 |
| `sourceUrl` | 원본 링크 | 있으면 제목 클릭 시 새 탭으로 열림 |

응답 형식은 JSON 배열(`[{...}, ...]`)이 기본이며, `{ "data": [...] }` 형태도 읽을 수 있습니다.

## 이미지 파일

- 포스터·북커버 이미지는 **repo의 `assets/` 폴더에 함께 올려야** 합니다. 시트의 `imageUrl`에 `assets/파일명.jpg`처럼 상대경로로 적으면 이 페이지 기준으로 불러옵니다.
- 이미지를 올리지 않거나 경로가 틀리면 폴백 카드(NETFLIX/BOOK 라벨 + 제목·작가)가 대신 표시되므로 페이지가 깨지지는 않습니다.
- 파일명은 영문·숫자·하이픈 사용을 권장합니다(공백·한글 파일명은 URL 인코딩 문제가 생길 수 있음).

## DATA_URL 설정법

1. Google Sheets에 `recommendations` 시트를 위 열 구성대로 만듭니다.
2. Apps Script 프로젝트에서 `doGet(e)`가 `e.parameter.sheet === 'recommendations'`일 때 시트 행을 JSON으로 반환하도록 작성하고, 웹앱으로 배포합니다(실행: 나, 액세스: 모든 사용자 — 읽기 전용 공개 JSON).
3. 배포된 웹앱 주소(`https://script.google.com/macros/s/.../exec`)를 `config.js`의 `DATA_URL`에 넣습니다.

```js
const DATA_URL = "https://script.google.com/macros/s/XXXX/exec";
const NEXT_RECOMMENDATION = "12월 25일 금요일 오전 8시 넷플릭스 영화 3편과 12월 26일 토요일 오전 sam 무제한 책 3권이에요.";
```

- `NEXT_RECOMMENDATION`은 마스트헤드 아래 "다음 추천은 …" 문구의 뒷부분입니다. 다음 추천 일정이 바뀌면 이 값만 고치면 됩니다.
- `DATA_URL`이 비어 있거나 fetch에 실패하면 페이지에 오류 메시지가 표시됩니다.
- 영화·책 개수는 데이터에서 자동 계산됩니다.
