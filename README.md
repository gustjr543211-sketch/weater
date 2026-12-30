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

## 당직근무자 이름

- 명단은 `duty/roster.enc.json` 에 **암호화**되어 있습니다. 공개 저장소에는 암호문만 올라가고, 풀 수 있는 열쇠는 Secret `DUTY_KEY` 에만 있습니다.
- 자동 작업은 그날(08시 전에는 전날) 당직자 **한 명의 이름만** `weather.json` 에 넣습니다.
- 명단 바꾸기: 한 줄에 `2027-02-01 홍길동` 형식의 글을 만든 뒤 `node scripts/encrypt-roster.mjs 명단.txt` → `duty/roster.enc.json` 을 커밋. (명단 원문은 저장소에 올리지 않습니다.)
- Secret `DUTY_ROSTER` 에 같은 형식으로 넣어도 되며, 같은 날짜는 암호화 명단이 우선합니다.
