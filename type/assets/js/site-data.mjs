import { parseCSV, safeAsset, imageSource, normalizeBrackets } from './cms-data.mjs?v=7';

// 운영 시트의 Info / Archive / Publish 탭 gid. Type 탭은 cms-data.mjs의 SHEET_GID.
export const TABS = { info: '119225931', archive: '1287932855', publish: '1811725569' };

// Info 탭은 1행이 묶음 제목(기본 정보 / 구성원 / 활동 / 연락처), 2행이 열 제목이다.
// 기본 정보는 한 줄만 쓰고(위에 줄을 끼워 넣어도 찾아 읽는다), 나머지 묶음은 아래로 한 줄에 하나씩 쓴다.
export const INFO_BASE = ['제목 국문', '제목 영문', '소개 국문', '소개 영문', '이미지', '이미지 설명', '문의 안내 국문', '문의 안내 영문', '탭 메뉴 색'];
export const INFO_HEADERS = [
  ...INFO_BASE,
  '구성원 국문', '구성원 영문', '구성원 링크',
  '활동 날짜', '활동 국문', '활동 영문',
  '연락처 항목 국문', '연락처 항목 영문', '연락처 주소',
  '크레딧 역할 국문', '크레딧 역할 영문', '크레딧 이름 국문', '크레딧 이름 영문', '크레딧 링크',
];
export const ARCHIVE_HEADERS = ['날짜', '공개', '제목 국문', '제목 영문', '카테고리', '사진', '설명 국문', '설명 영문'];
export const TAP_COLOR = '#15B9FF';
export const PUBLISH_HEADERS = ['제목'];

// 열 제목이 바뀌었거나 로그인 페이지 같은 HTML이 오면 throw해서 마지막 정상 데이터를 유지한다.
// headerRow: 열 제목이 있는 행(0부터). 그 위의 행은 묶음 제목이라 읽지 않는다.
export function rowsFromCSV(text, required, headerRow = 0) {
  const rows = parseCSV(text).slice(headerRow);
  const headers = rows.shift()?.map(h => h.trim());
  if (!headers || required.some(h => !headers.includes(h)) || new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) throw new Error('CMS headers changed');
  return rows.filter(r => r.some(v => v.trim())).map(row => Object.fromEntries(headers.map((h, i) => [h, normalizeBrackets((row[i] || '').trim())]).filter(([h]) => h)));
}

// 연락처 링크는 메일과 https만 허용한다. 표시 문구는 링크에서 만든다.
export function contactLink(value) {
  const raw = String(value || '').trim();
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(raw)) return { href: raw, text: raw.slice(7) };
  if (/^[^\s@:/]+@[^\s@]+\.[^\s@]+$/.test(raw)) return { href: 'mailto:' + raw, text: raw };
  const href = /^https:\/\//i.test(raw) ? safeAsset(raw) : '';
  if (!href) return null;
  const insta = new URL(href);
  if (/(^|\.)instagram\.com$/.test(insta.hostname)) {
    const handle = insta.pathname.split('/').filter(Boolean)[0];
    if (handle) return { href, text: '@' + handle };
  }
  return { href, text: raw };
}

// 셀 안에서 빈 줄로 문단을 나눈다.
const paragraphs = value => String(value || '').split(/\r?\n\s*\r?\n/).map(s => s.trim()).filter(Boolean);
// 셀 안에서 줄을 바꿔 여러 장. 한 장이 잘못돼도 나머지 사진은 보여준다.
const images = value => String(value || '').split(/\r?\n/).map(imageSource).filter(Boolean);

// '2026.09.27', '2026. 9', '26. 9' → 정렬용 숫자(20260927, 20260900). 읽을 수 없으면 null.
export function dateKey(value) {
  const m = String(value || '').match(/(\d{2,4})\D+(\d{1,2})(?:\D+(\d{1,2}))?/);
  if (!m) return null;
  const year = m[1].length === 2 ? 2000 + +m[1] : +m[1];
  return year * 10000 + +m[2] * 100 + (+m[3] || 0);
}

// 날짜가 있는 줄은 최신순, 없는 줄은 그 아래에 시트 순서대로.
function newestFirst(list, date) {
  return list.map((item, i) => ({ item, i, key: dateKey(date(item)) }))
    .sort((a, b) => (a.key == null) - (b.key == null) || (b.key ?? 0) - (a.key ?? 0) || a.i - b.i)
    .map(x => x.item);
}

// 사람 이름에 거는 링크는 https만.
const personLink = value => /^https:\/\//i.test(String(value || '').trim()) ? safeAsset(value) : '';

// 같은 역할이 연달아 오면 한 줄로 묶는다: [{ ko, en, people: [{ ko, en, href }] }]
function creditGroups(rows) {
  const groups = [];
  for (const r of rows.filter(r => r['크레딧 이름 국문'] || r['크레딧 이름 영문'])) {
    const role = { ko: r['크레딧 역할 국문'], en: r['크레딧 역할 영문'] };
    const last = groups[groups.length - 1];
    const group = last && last.ko === role.ko && last.en === role.en ? last : (groups.push({ ...role, people: [] }), groups[groups.length - 1]);
    group.people.push({ ko: r['크레딧 이름 국문'], en: r['크레딧 이름 영문'], href: personLink(r['크레딧 링크']) });
  }
  return groups;
}

export const tapColor = value => /^#[\da-f]{6}$/i.test(String(value || '').trim()) ? String(value).trim() : TAP_COLOR;

// 묶음마다 해당 열이 채워진 줄만 모은다. 잘못된 링크는 화면에 넣지 않고 건너뛴다.
export function infoFromRows(rows) {
  const base = rows.find(r => INFO_BASE.some(k => r[k])) || {};
  const ko = paragraphs(base['소개 국문']), en = paragraphs(base['소개 영문']);
  const notice = base['문의 안내 국문'] || base['문의 안내 영문'];
  // '활동 링크'(P열)는 나중에 더한 열이라 필수 열 목록에는 넣지 않는다(없으면 링크 없이 보여준다).
  const works = rows.filter(r => r['활동 국문'] || r['활동 영문']).map(r => ({ date: r['활동 날짜'], ko: r['활동 국문'], en: r['활동 영문'], href: personLink(r['활동 링크']) }));
  return {
    title: { ko: base['제목 국문'] || '타입앤퍼블리셔', en: base['제목 영문'] || 'Typeandpublisher' },
    intro: Array.from({ length: Math.max(ko.length, en.length) }, (_, i) => ({ ko: ko[i] || '', en: en[i] || '' })),
    images: images(base['이미지']),
    // 이미지 설명도 셀 안 줄바꿈으로 사진마다 하나씩. 한 줄뿐이면 모든 사진에 같은 설명.
    captions: String(base['이미지 설명'] || '').split(/\r?\n/).map(c => c.trim()),
    members: rows.filter(r => r['구성원 국문'] || r['구성원 영문']).map(r => ({ ko: r['구성원 국문'], en: r['구성원 영문'], href: personLink(r['구성원 링크']) })),
    works: newestFirst(works, w => w.date),
    notice: notice ? { ko: base['문의 안내 국문'], en: base['문의 안내 영문'] } : null,
    contacts: rows.filter(r => r['연락처 주소']).map(r => ({ ko: r['연락처 항목 국문'], en: r['연락처 항목 영문'], link: contactLink(r['연락처 주소']) })).filter(c => c.link),
    credits: creditGroups(rows),
    tapColor: tapColor(base['탭 메뉴 색']),
  };
}

// '공개'에 체크된 항목만, 날짜 최신순. 번호는 정렬된 순서대로 1부터, 썸네일은 첫 번째 사진.
export function archiveFromRows(rows) {
  const visible = rows.filter(r => /^true$/i.test(r['공개']) && (r['제목 국문'] || r['제목 영문']));
  // 번호는 가장 오래된(맨 아래) 항목이 1번. 공개한 항목만 센다.
  return newestFirst(visible, r => r['날짜']).map((r, i, list) => {
    const photos = images(r['사진']);
    return {
      no: String(list.length - i),
      ko: r['제목 국문'],
      en: r['제목 영문'],
      category: r['카테고리'],
      thumb: photos[0] || '',
      images: photos,
      descKo: r['설명 국문'],
      descEn: r['설명 영문'],
    };
  });
}
