# 오늘의 날씨 (키오스크용)

입구 키오스크(TZ-SW4300-AN, 1080x1920 세로)에 띄우는 실시간 날씨 페이지입니다.

- 페이지: `index.html` (GitHub Pages, `gh-pages` 브랜치)
- 날씨 데이터: [Open-Meteo](https://open-meteo.com/) (무료, API 키 없음), 10분마다 갱신
- 위치 좌표는 `index.html` 위쪽 `CONFIG`의 `LAT`, `LON`에서 바꿀 수 있습니다.

## 수정해서 올릴 때
`index.html`의 `APP_VERSION`과 `version.txt`를 같은 새 값으로 바꿔서 함께 올리면, 키오스크가 5분 안에 새 버전을 자동으로 불러옵니다.
