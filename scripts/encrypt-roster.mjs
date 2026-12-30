// 사용법: node scripts/encrypt-roster.mjs 명단.txt
// 명단.txt 는 한 줄에 "2027-01-04 김현석". 결과는 duty/roster.enc.json (암호문만 저장소에 올라감)
import { readFileSync, writeFileSync } from 'node:fs';
import { encrypt } from './duty-crypto.mjs';

const src = process.argv[2];
if (!src) { console.error('사용법: node scripts/encrypt-roster.mjs 명단.txt'); process.exit(1); }
const text = readFileSync(src, 'utf8');
const days = text.split(/\r?\n/).filter(l => /^\d{4}[-.\/]\s*\d{1,2}[-.\/]\s*\d{1,2}\.?\s+\S/.test(l.trim()));
const box = encrypt(text, readFileSync(new URL('../duty/public-key.txt', import.meta.url), 'utf8'));
box.days = days.length;
box.updated = new Date().toISOString();
writeFileSync(new URL('../duty/roster.enc.json', import.meta.url), JSON.stringify(box, null, 1) + '\n');
console.log(`암호화 완료: ${days.length}일 → duty/roster.enc.json`);
