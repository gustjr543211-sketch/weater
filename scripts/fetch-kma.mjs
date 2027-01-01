// 기상청(공공데이터포털) 단기예보 + 에어코리아 자료를 받아 키오스크 페이지가 읽을 weather.json 으로 정리한다.
// GitHub Actions 에서 10분마다 실행된다. 인증키는 저장소 Secret(KMA_KEY)에서만 읽는다.
//
// 환경변수
//   KMA_KEY      공공데이터포털 일반 인증키 (Decoding 키 권장, Encoding 키도 자동 처리)
//   LAT, LON     위치 (기본: 목포 시내)
//   AREA_NAME    화면에 표시할 지역 이름 (기본: 목포)
//   AIR_STATIONS 미세먼지 측정소 이름, 쉼표로 여러 개 (앞에서부터 값이 있는 곳 사용)
//   OUT          출력 파일 경로 (기본: weather.json)

import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const RAW_KEY = (process.env.KMA_KEY || '').trim();
const KEY = RAW_KEY.includes('%') ? decodeURIComponent(RAW_KEY) : RAW_KEY;
const LAT = parseFloat(process.env.LAT || '34.8118');
const LON = parseFloat(process.env.LON || '126.3922');
const AREA_NAME = process.env.AREA_NAME || '목포';
const AIR_STATIONS = (process.env.AIR_STATIONS || '용당동,부흥동,연산동').split(',').map(s => s.trim()).filter(Boolean);
const OUT = process.env.OUT || 'weather.json';

// 당직 명단: 한 줄에 "2027-01-04 김현석" 형식.
// 1) duty/roster.enc.json (암호화된 명단, Secret DUTY_KEY 로 풀어 씀)  2) Secret DUTY_ROSTER
// 같은 날짜가 둘 다 있으면 암호화 명단이 우선. 명단 전체는 어디에도 공개하지 않고 그날 한 명만 내보냄
let rosterText = null, rosterInfo = '';
async function loadRoster() {
  if (rosterText !== null) return rosterText;
  let enc = '';
  if (process.env.DUTY_KEY && existsSync('duty/roster.enc.json')) {
    try {
      const { decrypt } = await import('./duty-crypto.mjs');
      enc = decrypt(JSON.parse(readFileSync('duty/roster.enc.json', 'utf8')), process.env.DUTY_KEY);
      rosterInfo = '암호화 명단 사용';
    } catch (e) { rosterInfo = '암호화 명단을 풀지 못함(DUTY_KEY 확인)'; }
  } else if (existsSync('duty/roster.enc.json')) rosterInfo = '암호화 명단 있음, DUTY_KEY 없음';
  rosterText = enc + '\n' + (process.env.DUTY_ROSTER || '');
  return rosterText;
}
function rosterDays(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{4})[-.\/]\s*(\d{1,2})[-.\/]\s*(\d{1,2})\.?\s+(\S.*)$/);
    if (m) out.push([`${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`, m[4].trim()]);
  }
  return out;
}
async function dutyFor(dateStr) {
  const hit = rosterDays(await loadRoster()).find(d => d[0] === dateStr);
  return hit ? hit[1] : null;
}

const BASE = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0';
const AIR = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc';

// ---------- 위경도 → 기상청 5km 격자 ----------
function toGrid(lat, lon) {
  const RE = 6371.00877, GRID = 5.0, SLAT1 = 30.0, SLAT2 = 60.0, OLON = 126.0, OLAT = 38.0, XO = 43, YO = 136;
  const D = Math.PI / 180;
  const re = RE / GRID, s1 = SLAT1 * D, s2 = SLAT2 * D, olon = OLON * D, olat = OLAT * D;
  let sn = Math.tan(Math.PI * 0.25 + s2 * 0.5) / Math.tan(Math.PI * 0.25 + s1 * 0.5);
  sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + s1 * 0.5);
  sf = Math.pow(sf, sn) * Math.cos(s1) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = re * sf / Math.pow(ro, sn);
  let ra = Math.tan(Math.PI * 0.25 + lat * D * 0.5);
  ra = re * sf / Math.pow(ra, sn);
  let theta = lon * D - olon;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + XO + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5) };
}

// ---------- 한국시간 도우미 ----------
const pad = n => String(n).padStart(2, '0');
const kst = (ms = Date.now()) => new Date(ms + 9 * 3600e3); // UTC getter 로 읽으면 KST
const ymd = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const hm = d => `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
const iso = (date, time) => `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}`;

// ---------- API 호출 ----------
const errors = [];
async function call(url, params) {
  const q = new URLSearchParams({ serviceKey: KEY, ...params });
  let lastErr;
  for (let i = 0; i < 3; i++) {
    // https 연결이 가끔 끊겨서, 마지막 시도는 http 로
    const full = `${i === 2 ? url.replace('https://', 'http://') : url}?${q}`;
    try {
      const res = await fetch(full, { signal: AbortSignal.timeout(15000) });
      const text = await res.text();
      if (text.trim().startsWith('<')) {
        // 인증 오류 등은 JSON 요청이어도 XML 로 돌아온다
        const m = text.match(/<(?:returnAuthMsg|errMsg|resultMsg)>([^<]+)</);
        throw new Error(`XML 응답: ${m ? m[1] : text.slice(0, 120)}`);
      }
      let j;
      try { j = JSON.parse(text); } catch (e) { throw new Error(`해석 실패: ${text.slice(0, 160)}`); }
      if (!j.response) {
        const m = text.match(/"(?:returnAuthMsg|errMsg)"\s*:\s*"([^"]+)"/);
        throw new Error(m ? `인증 오류: ${m[1]}` : `응답 형식: ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
      }
      const h = j.response && j.response.header;
      if (h && h.resultCode !== '00') throw new Error(`${h.resultCode} ${h.resultMsg}`);
      return j.response.body;
    } catch (e) {
      lastErr = e.cause ? new Error(`${e.message} (${e.cause.code || e.cause.message})`) : e;
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}
// 기상청은 body.items.item, 에어코리아는 body.items 가 배열
const items = body => (body && body.items && (Array.isArray(body.items) ? body.items : body.items.item)) || [];

// 발표시각 후보: 가장 최근 것부터, 안 나오면 그 이전 것
async function firstAvailable(label, bases, fn) {
  for (const b of bases) {
    try {
      const r = await fn(b);
      if (r && r.length) return { base: b, items: r };
    } catch (e) {
      errors.push(`${label} ${b.date}${b.time}: ${e.message}`);
    }
  }
  return null;
}

async function main() {
  // 실패해도 exit 0: 실패 알림 메일이 10분마다 가지 않도록. 파일을 만들지 않으면 업로드 단계가 건너뛰어짐
  if (!KEY) { console.log('KMA_KEY Secret 이 아직 없습니다. 건너뜁니다.'); return; }
  const { nx, ny } = toGrid(LAT, LON);
  const now = Date.now();
  const grid = { nx: String(nx), ny: String(ny) };
  const common = { pageNo: '1', dataType: 'JSON', ...grid };

  // 초단기실황: 매시 정시 자료, 정시+10분 이후 제공
  const ncstBases = [];
  for (let k = 0; k < 3; k++) {
    const d = kst(now - 10 * 60e3 - k * 3600e3);
    d.setUTCMinutes(0);
    ncstBases.push({ date: ymd(d), time: hm(d) });
  }
  // 초단기예보: 매시 30분 발표, 45분 이후 제공
  const ultraBases = [];
  for (let k = 0; k < 3; k++) {
    const d = kst(now - 45 * 60e3 - k * 3600e3);
    if (d.getUTCMinutes() < 30) d.setUTCHours(d.getUTCHours() - 1);
    d.setUTCMinutes(30);
    ultraBases.push({ date: ymd(d), time: hm(d) });
  }
  // 단기예보: 02,05,08,11,14,17,20,23시 발표, 10분 이후 제공
  const vilBases = [];
  {
    let d = kst(now - 10 * 60e3);
    while (vilBases.length < 3) {
      const h = d.getUTCHours();
      if ((h + 1) % 3 === 0) {
        const b = new Date(d); b.setUTCMinutes(0);
        vilBases.push({ date: ymd(b), time: hm(b) });
      }
      d = new Date(d.getTime() - 3600e3); d.setUTCMinutes(59);
    }
  }
  // 오늘 최저/최고는 전날 23시 발표분에 온전히 들어 있음
  const y = kst(now - 24 * 3600e3);
  const prev23 = { date: ymd(y), time: '2300' };

  const [ncst, ultra, vil, vilPrev] = await Promise.all([
    firstAvailable('초단기실황', ncstBases, b => call(`${BASE}/getUltraSrtNcst`, { ...common, numOfRows: '100', base_date: b.date, base_time: b.time }).then(items)),
    firstAvailable('초단기예보', ultraBases, b => call(`${BASE}/getUltraSrtFcst`, { ...common, numOfRows: '200', base_date: b.date, base_time: b.time }).then(items)),
    firstAvailable('단기예보', vilBases, b => call(`${BASE}/getVilageFcst`, { ...common, numOfRows: '2000', base_date: b.date, base_time: b.time }).then(items)),
    firstAvailable('단기예보(전날23시)', [prev23], b => call(`${BASE}/getVilageFcst`, { ...common, numOfRows: '2000', base_date: b.date, base_time: b.time }).then(items)),
  ]);

  const out = {
    v: 1,
    generatedAt: new Date(now).toISOString(),
    area: AREA_NAME,
    lat: LAT, lon: LON,
    grid: { nx, ny },
    ncst: null, ultra: [], vilage: [], daily: [], air: null,
    bases: {},
    errors,
  };

  if (ncst) {
    const o = { time: iso(ncst.base.date, ncst.base.time) };
    for (const it of ncst.items) o[it.category] = it.obsrValue;
    out.ncst = o;
    out.bases.ncst = o.time;
  }
  const byTime = list => {
    const m = new Map();
    for (const it of list) {
      const t = iso(it.fcstDate, it.fcstTime);
      if (!m.has(t)) m.set(t, { time: t });
      m.get(t)[it.category] = it.fcstValue;
    }
    return [...m.values()].sort((a, b) => a.time.localeCompare(b.time));
  };
  if (ultra) { out.ultra = byTime(ultra.items); out.bases.ultra = iso(ultra.base.date, ultra.base.time); }

  // 일별 최저/최고: 전날 23시 발표분 → 최신 발표분 순으로 덮어씀
  const daily = new Map();
  const addDaily = list => {
    for (const it of list) {
      if (it.category !== 'TMN' && it.category !== 'TMX') continue;
      const d = `${it.fcstDate.slice(0, 4)}-${it.fcstDate.slice(4, 6)}-${it.fcstDate.slice(6, 8)}`;
      if (!daily.has(d)) daily.set(d, { date: d });
      daily.get(d)[it.category] = it.fcstValue;
    }
  };
  if (vilPrev) addDaily(vilPrev.items);
  if (vil) {
    addDaily(vil.items);
    out.vilage = byTime(vil.items.filter(it => it.category !== 'TMN' && it.category !== 'TMX'));
    out.bases.vilage = iso(vil.base.date, vil.base.time);
  }
  // 전날 23시 발표분에만 있는 오늘 지난 시각(POP 등)도 채워 둠
  if (vilPrev) {
    const have = new Set(out.vilage.map(r => r.time));
    const today = ymd(kst(now));
    const extra = byTime(vilPrev.items.filter(it => it.fcstDate === today && it.category !== 'TMN' && it.category !== 'TMX'))
      .filter(r => !have.has(r.time));
    out.vilage = [...extra, ...out.vilage].sort((a, b) => a.time.localeCompare(b.time));
  }
  out.daily = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));

  // 에어코리아: 전남 측정소 실시간 값 중 지정한 측정소
  try {
    const body = await call(`${AIR}/getCtprvnRltmMesureDnsty`, { returnType: 'json', numOfRows: '200', pageNo: '1', sidoName: '전남', ver: '1.0' });
    const list = items(body);
    console.log('전남 측정소:', list.map(s => s.stationName).join(', '));
    const num = v => (v === undefined || v === null || v === '' || v === '-' ? null : Number(v));
    // 항목별로 앞 순서 측정소부터 값이 있는 곳을 사용 (측정기 점검 등으로 한 항목만 빠지는 경우가 있음)
    const pick = field => {
      for (const name of AIR_STATIONS) {
        const s = list.find(x => x.stationName === name);
        if (s && num(s[field]) !== null) return { v: num(s[field]), station: name, time: s.dataTime };
      }
      return null;
    };
    const p10 = pick('pm10Value'), p25 = pick('pm25Value');
    if (p10 || p25) {
      const names = [...new Set([p10 && p10.station, p25 && p25.station].filter(Boolean))];
      out.air = { station: names.join('·'), time: (p25 || p10).time, pm10: p10 ? p10.v : null, pm25: p25 ? p25.v : null };
    }
    if (!out.air) errors.push(`에어코리아: 지정 측정소(${AIR_STATIONS.join(',')}) 값 없음`);
  } catch (e) {
    errors.push(`에어코리아: ${e.message}`);
  }

  if (!out.ncst && !out.vilage.length) {
    console.log('기상청 자료를 하나도 받지 못해 이번에는 올리지 않습니다.\n' + errors.join('\n'));
    return;
  }
  // 당직자는 자정(0시, 한국시간) 기준. 오늘·명일 두 사람만 내보냄 (명단 전체는 공개하지 않음)
  // 22시 이후에는 모레 사람도 미리 넣어, 자정에 자료 갱신이 늦어도 화면이 바로 넘어가게 함
  const ymdK = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const dk = kst(now), dutyDate = ymdK(dk);
  const dutyName = await dutyFor(dutyDate);
  out.duty = dutyName ? { date: dutyDate, name: dutyName } : null;
  out.dutyList = [];
  for (let i = 0; i < (dk.getUTCHours() >= 22 ? 3 : 2); i++) {
    const d = ymdK(kst(now + i * 24 * 3600e3)), n = await dutyFor(d);
    if (n) out.dutyList.push({ date: d, name: n });
  }
  out.dutySrc = rosterInfo || 'Secret 명단'; // 이름 없이 출처만 (점검용)
  {
    // 명단 점검용 로그: 이름은 찍지 않고 날짜 수와 기간만
    const ds = [...new Set(rosterDays(await loadRoster()).map(d => d[0]))].sort();
    console.log(`당직 명단 ${ds.length}일${ds.length ? ` (${ds[0]} ~ ${ds[ds.length - 1]})` : ''} · ${rosterInfo || 'Secret 명단만'} · ${dutyDate} 당직자 ${dutyName ? '있음' : '없음'}`);
  }

  writeFileSync(OUT, JSON.stringify(out));
  console.log(`격자 ${nx},${ny} · 실황 ${out.bases.ncst || '없음'} · 초단기 ${out.bases.ultra || '없음'} · 단기 ${out.bases.vilage || '없음'} · 미세먼지 ${out.air ? out.air.station : '없음'}`);
  if (errors.length) console.log('경고:\n' + errors.join('\n'));
}

main().catch(e => { console.error(e); process.exit(1); });
