# 오늘의 날씨 (키오스크용)

입구 키오스크(1080x1920 세로)에 띄우는 실시간 날씨 페이지입니다.

- 페이지: `gh-pages` 브랜치의 `index.html` → https://gustjr543211-sketch.github.io/weater/
- 기상청 자료: `main` 브랜치의 GitHub Actions(`.github/workflows/kma.yml`)가 10분마다
  기상청 초단기실황·초단기예보·단기예보와 에어코리아 미세먼지를 받아 `data` 브랜치의 `weather.json`으로 올립니다.
  인증키는 저장소 Secret `KMA_KEY`에만 저장되어 공개되지 않습니다.
- 일출·일몰·자외선, 그리고 기상청 자료가 끊겼을 때의 대체 자료: [Open-Meteo](https://open-meteo.com/)

## 위치 바꾸기
`kma.yml`의 `LAT`, `LON`, `AREA_NAME`, `AIR_STATIONS`와 `index.html`의 `CONFIG`를 같이 바꿉니다.

## 자동 갱신이 멈췄을 때
공개 저장소는 60일 동안 활동이 없으면 예약 작업이 꺼질 수 있습니다.
저장소 **Actions** 탭 → "기상청 날씨 갱신" → **Enable workflow**를 누르면 다시 켜집니다.
