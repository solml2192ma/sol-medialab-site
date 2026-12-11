// 레이아웃 → SVG 문자열. (PNG/PDF 내보내기에서도 같은 문자열을 사용)
import { config } from './config.js?warnings=1';
export const LAN_COLORS = [
  '#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#0aa5a5',
  '#c2185b', '#7a8b00', '#795548', '#00796b', '#5c6bc0', '#ef6c00',
];
const MARGIN_L = 8; // 기준 길이 단위(u) 배수
const MARGIN_R = 10;
const DETAIL_MIN_PX = 95; // 칸 한 장이 화면에서 이만큼(px) 커지면 칸 안에 상세 정보를 표시

/** 도면을 displayWidth(px) 너비로 보여줄 때 칸 안 상세 정보를 표시할지 */
export function detailFor(lay, displayWidth) {
  const u = Math.max(lay.totalW, lay.totalH) / 220;
  const vbW = u * (MARGIN_L + MARGIN_R) + lay.totalW;
  const cellPx = (displayWidth * (lay.totalW / lay.cols)) / vbW;
  return cellPx >= DETAIL_MIN_PX;
}

/**
 * @param {object} lay buildLayout() 결과
 * @param {{showLan?: boolean, showPower?: boolean, title?: string, detail?: boolean, resolution?: {w: number, h: number}}} opt
 *   detail=true 이면 칸 안에 포트 번호·연결 순서를 적는다. 해상도는 LAN에만 표시한다.
 */
export function renderSvg(lay, opt = {}) {
  const { showLan = true, showPower = true, title = '', detail = false, resolution } = opt;
  const resolutionLabel = showLan && resolution
    ? `Resolution ${resolution.w.toLocaleString('ko-KR')} × ${resolution.h.toLocaleString('ko-KR')} px`
    : '';
  const lanTitle = resolutionLabel ? title.replace(/ · (?=\d+×\d+(?:$| — ))/, ' ') : title;
  const heading = [lanTitle, resolutionLabel].filter(Boolean).join(' · ');
  const spacedHeading = resolutionLabel ? heading.replaceAll(' · ', '\u2003·\u2003') : heading;
  const W = lay.totalW;
  const H = lay.totalH;
  const u = Math.max(W, H) / 220; // 기준 길이 단위 (선 굵기/글자 크기)
  const marginL = u * MARGIN_L;
  const marginT = u * 14; // 제목과 열 번호
  const marginR = u * MARGIN_R;
  const legendRows = (showLan ? Math.ceil(lay.lanLines.length / 4) : 0) + (showPower ? Math.ceil(lay.powerChains.length / 4) : 0) + 2;
  const legendH = u * (5 + legendRows * 5);
  const marginB = legendH + u * 12; // 아래쪽 가로 치수선과 범례
  const vbW = marginL + W + marginR;
  const vbH = marginT + H + marginB;
  const out = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" data-ox="${f(marginL)}" data-oy="${f(marginT)}" viewBox="0 0 ${f(vbW)} ${f(vbH)}" width="${f(vbW)}" height="${f(vbH)}" font-family="Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif">`,
  );
  out.push(`<rect width="${f(vbW)}" height="${f(vbH)}" fill="#fff"/>`);
  if (heading) {
    const headingSize = resolutionLabel ? Math.min(u * 3.4, (W + marginR / 2) / heading.length) : u * 3.4;
    out.push(text(marginL, u * 4, spacedHeading, headingSize, '#111', 'start', 'bold'));
  }
  out.push(`<g transform="translate(${f(marginL)} ${f(marginT)})">`);

  // 상단 열 번호 / 좌측 행 번호: 각 실제 캐비닛의 중심에 맞춘다.
  const axisFont = Math.min(u * 3.2, ...lay.cells.map((c) => Math.min(c.w, c.h) * 0.24));
  const numberBadge = (x, y, n, color = '#000') => {
    const label = String(n);
    const size = axisFont * 0.8 * Math.min(1, 2 / label.length);
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(axisFont * 0.75)}" fill="${color}"/>`
      + text(x, y + size * 0.35, label, size, '#fff', 'middle', 'bold');
  };
  out.push('<g data-axis="columns" aria-label="열 번호">');
  for (const c of lay.cells.filter((c) => c.row === 0)) {
    out.push(numberBadge(c.x + c.w / 2, -u * 5, c.col + 1));
  }
  out.push('</g><g data-axis="rows" aria-label="행 번호">');
  for (const c of lay.cells.filter((c) => c.col === 0)) {
    out.push(numberBadge(-u * 4, c.y + c.h / 2, c.row + 1));
  }
  out.push('</g>');

  // 치수선: 전체 가로 길이는 아래쪽, 세로 길이는 오른쪽.
  out.push('<g data-dimension="width">');
  out.push(`<line x1="0" y1="${f(H + u * 3)}" x2="${f(W)}" y2="${f(H + u * 3)}" stroke="#555" stroke-width="${f(u * 0.3)}"/>`);
  out.push(text(W / 2, H + u * 7, `${W.toLocaleString()} mm`, u * 3, '#333', 'middle'));
  out.push('</g>');
  out.push(`<line x1="${f(W + u * 3)}" y1="0" x2="${f(W + u * 3)}" y2="${f(H)}" stroke="#555" stroke-width="${f(u * 0.3)}"/>`);
  out.push(
    `<text transform="translate(${f(W + u * 6)} ${f(H / 2)}) rotate(90)" font-size="${f(u * 3)}" text-anchor="middle" fill="#333">${H.toLocaleString()} mm</text>`,
  );

  // 캐비닛
  const uncovered = new Set([...(showLan ? lay.uncovered ?? [] : []), ...(showPower ? lay.powerUncovered ?? [] : [])]);
  for (const c of lay.cells) {
    const fill = uncovered.has(c.id) ? '#d1d5db' : c.h === 500 && lay.cells.some((x) => x.h !== 500) ? '#e3f2fd' : '#f4f6f8';
    out.push(`<rect x="${f(c.x)}" y="${f(c.y)}" width="${f(c.w)}" height="${f(c.h)}" fill="${fill}" stroke="#78909c" stroke-width="${f(u * 0.25)}"/>`);
    const fs = Math.min(c.w, c.h) * 0.2;
    out.push(text(c.x + c.w * 0.06, c.y + fs * 1.05, String(c.id), fs, '#37474f', 'start'));
  }

  // LAN·POWER: 구간(part)마다 선과 영역 테두리, 구간 사이는 점선으로 연결
  for (const lines of [showLan ? lay.lanLines : [], showPower ? lay.powerChains : []]) {
    const at = (c) => [c.x + c.w * 0.5, c.y + c.h * (detail ? 0.25 : 0.4)]; // 상세 표시 때는 선을 위로 올려 아래 글자 자리 확보
    lines.forEach((line) => {
      const color = LAN_COLORS[(line.id - 1) % LAN_COLORS.length];
      const c2 = line.over ? '#d50000' : color;
      line.parts.forEach((part, pi) => {
        const rc = bboxOf(part);
        if (part.length === (rc.r1 - rc.r0 + 1) * (rc.c1 - rc.c0 + 1) || line.over) {
          out.push(`<rect x="${f(rc.x0 + u * 0.4)}" y="${f(rc.y0 + u * 0.4)}" width="${f(rc.x1 - rc.x0 - u * 0.8)}" height="${f(rc.y1 - rc.y0 - u * 0.8)}" fill="${c2}" fill-opacity="0.07" stroke="${c2}" stroke-width="${f(u * (line.over ? 0.8 : 0.45))}" stroke-dasharray="${f(u * 2)} ${f(u * 1.2)}"/>`);
          if (line.over && pi === 0) out.push(text(rc.x0 + u * 1.5, rc.y1 - u * 1.5, '포트 한도 초과', u * 2.4, '#d50000', 'start', 'bold'));
        }
      });
      line.parts.forEach((part, pi) => {
        const pts = part.map((c) => at(c).map(f).join(','));
        out.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="${f(u * 0.9)}" stroke-linejoin="round" stroke-linecap="round" opacity="0.95"/>`);
        if (pi > 0) {
          const [x1, y1] = at(line.parts[pi - 1][line.parts[pi - 1].length - 1]);
          const [x2, y2] = at(part[0]);
          out.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${color}" stroke-width="${f(u * 0.8)}" stroke-dasharray="${f(u * 1.6)} ${f(u * 1.2)}" stroke-linecap="round" opacity="0.9"/>`);
        }
      });
      const a = line.cells[0];
      const z = line.cells[line.cells.length - 1];
      const [ax, ay] = at(a);
      const [zx, zy] = at(z);
      out.push(numberBadge(ax, ay, line.id, color));
      out.push(`<rect x="${f(zx - u * 0.9)}" y="${f(zy - u * 0.9)}" width="${f(u * 1.8)}" height="${f(u * 1.8)}" fill="${color}"/>`);
    });
  }
  // 칸 안 상세 정보 (확대했을 때): 선 위에 흰 테두리 글자로 적어 읽기 쉽게 한다
  if (detail) {
    const lan = new Map();
    for (const l of lay.lanLines) l.cells.forEach((c, i) => lan.set(c.id, { id: l.id, order: i + 1 }));
    const pw = new Map();
    for (const ch of lay.powerChains) {
      ch.cells.forEach((c, i) => pw.set(c.id, { id: ch.id, order: i + 1 }));
    }
    for (const c of lay.cells) {
      const rows = [];
      if (showLan && lan.has(c.id)) rows.push(`LAN ${lan.get(c.id).id}`, `${lan.get(c.id).order}번째`);
      if (showPower && pw.has(c.id)) rows.push(`POWER ${pw.get(c.id).id}`, `${pw.get(c.id).order}번째`);
      const fs = Math.min(c.w * 0.165, c.h * 0.165, (c.h * 0.72) / (rows.length * 1.1));
      rows.forEach((s, i) => {
        const y = c.y + c.h - fs * 0.45 - (rows.length - 1 - i) * fs * 1.1; // 아래 테두리와 간격
        out.push(`<text x="${f(c.x + c.w * 0.06)}" y="${f(y)}" font-size="${f(fs)}" fill="#263238" stroke="#fff" stroke-width="${f(fs * 0.22)}" paint-order="stroke" stroke-linejoin="round">${esc(s)}</text>`);
      });
    }
  }
  out.push('</g>');

  // 범례
  const ly = marginT + H + u * 15;
  let row = 0;
  out.push(text(marginL, ly, `LED ${lay.cols}×${lay.rows}열·행${showLan ? ` / LAN ${lay.lanLines.length}줄` : ''}${showPower ? ` / POWER ${lay.powerChains.length}포트` : ''}`, u * 2.8, '#222', 'start', 'bold'));
  if (showLan) {
    lay.lanLines.forEach((line, i) => {
      const col = i % 4;
      const r = Math.floor(i / 4);
      const x = marginL + col * (vbW - marginL - marginR) / 4;
      const y = ly + u * 5 * (r + 1);
      out.push(`<rect x="${f(x)}" y="${f(y - u * 2)}" width="${f(u * 3.5)}" height="${f(u * 1.2)}" fill="${LAN_COLORS[(line.id - 1) % LAN_COLORS.length]}"/>`);
      out.push(text(x + u * 4.5, y - u * 0.3, `LAN ${line.id}: ${line.cells.length}장 (${line.cells[0].id}→${line.cells[line.cells.length - 1].id})`, u * 2.2, '#222', 'start'));
      row = r + 1;
    });
  }
  if (showPower) {
    const base = row;
    lay.powerChains.forEach((ch, i) => {
      const col = i % 4;
      const r = Math.floor(i / 4);
      const x = marginL + col * (vbW - marginL - marginR) / 4;
      const y = ly + u * 5 * (base + r + 1);
      out.push(`<rect x="${f(x)}" y="${f(y - u * 2)}" width="${f(u * 3.5)}" height="${f(u * 1.2)}" fill="${LAN_COLORS[(ch.id - 1) % LAN_COLORS.length]}"/>`);
      out.push(text(x + u * 4.5, y - u * 0.3, `POWER ${ch.id}: ${ch.cells.length}장 (${ch.cells[0].id}→${ch.cells[ch.cells.length - 1].id})`, u * 2.2, '#222', 'start'));
      row = base + r + 1;
    });
  }
  out.push('</svg>');
  return out.join('');
}

const f = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function text(x, y, s, size, fill, anchor = 'start', weight = 'normal') {
  return `<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}">${esc(s)}</text>`;
}

/**
 * 내보내기용: 위에 LAN 도면, 아래에 POWER 도면을 세로로 쌓은 SVG.
 * sized=false 이면 width/height 없이 viewBox만 둔다 (인쇄 화면에서 CSS로 크기를 맞출 때).
 */
export function renderCombined(lay, opt = {}) {
  const { title = '', sized = true, detail = false, logoDataUrl = '', alerts = [], resolution } = opt;
  const a = renderSvg(lay, { showLan: true, showPower: false, detail, resolution, title: logoDataUrl ? title : `${title}${title ? ' — ' : ''}LAN 배선` });
  const b = renderSvg(lay, { showLan: false, showPower: true, detail, title: logoDataUrl ? title : `${title}${title ? ' — ' : ''}POWER 배선` });
  const dim = (s) => {
    const m = s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    return [Number(m[1]), Number(m[2])];
  };
  const framed = (svg, label) => {
    if (!logoDataUrl) return svg;
    const [w, h] = dim(svg), brand = config.pngBrand;
    const head = w * brand.headerHeightRatio;
    const x = w * (1 - brand.widthRatio), y = (head - w * brand.logoHeightRatio) / 2;
    const tx = x + w * (brand.logoWidthRatio + 0.018);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h + head)}" width="${f(w)}" height="${f(h + head)}">` +
      `<rect width="${f(w)}" height="${f(h + head)}" fill="#fff"/>` +
      `<g data-png-brand="${label}">${text(w * 0.034, head * 0.63, label, w * 0.019, '#111', 'start', 'bold')}` +
      `<image href="${esc(logoDataUrl)}" x="${f(x)}" y="${f(y)}" width="${f(w * brand.logoWidthRatio)}" height="${f(w * brand.logoHeightRatio)}" preserveAspectRatio="xMidYMid meet"/>` +
      text(tx, head * 0.45, brand.companyKo, w * 0.014, '#17212b', 'start', 'bold') +
      text(tx, head * 0.75, brand.companyEn, w * 0.0105, '#64707d', 'start', 'bold') + '</g>' +
      svg.replace('<svg ', `<svg x="0" y="${f(head)}" `) + '</svg>';
  };
  const brandedA = framed(a, 'LAN 배선'), brandedB = framed(b, 'POWER 배선');
  const [aw, ah] = dim(brandedA);
  const [bw, bh] = dim(brandedB);
  const W = Math.max(aw, bw);
  const warningLines = alerts.flatMap(message => {
    const chars = [...String(message)], lines = [];
    for (let i = 0; i < chars.length; i += config.outputWarnings.maxLineChars) lines.push(chars.slice(i, i + config.outputWarnings.maxLineChars).join(''));
    return lines;
  });
  const warningHeight = warningLines.length ? W * (0.03 + warningLines.length * 0.023) : 0;
  const warningBox = warningLines.length ? `<g data-output-warnings="true"><rect x="${f(W * 0.015)}" y="${f(W * 0.008)}" width="${f(W * 0.97)}" height="${f(warningHeight - W * 0.012)}" fill="#fff0f0" stroke="#b91c1c" stroke-width="${f(W / 1000)}"/>${warningLines.map((line, i) => text(W * 0.03, W * (0.031 + i * 0.023), line, W * 0.013, '#b91c1c', 'start', 'bold')).join('')}</g>` : '';
  const H = ah + bh + warningHeight;
  const place = (s, y) => s.replace('<svg xmlns="http://www.w3.org/2000/svg"', `<svg x="0" y="${f(y)}" xmlns="http://www.w3.org/2000/svg"`);
  const size = sized ? ` width="${f(W)}" height="${f(H)}"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}"${size} font-family="Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif">` +
    `<rect width="${f(W)}" height="${f(H)}" fill="#fff"/>${warningBox}${place(brandedA, warningHeight)}${place(brandedB, ah + warningHeight)}` +
    `<line x1="0" y1="${f(ah + warningHeight)}" x2="${f(W)}" y2="${f(ah + warningHeight)}" stroke="#b0bec5" stroke-width="${f(W / 600)}" stroke-dasharray="${f(W / 120)} ${f(W / 200)}"/></svg>`
  );
}

function bboxOf(cs) {
  return cs.reduce(
    (m, c) => ({ x0: Math.min(m.x0, c.x), y0: Math.min(m.y0, c.y), x1: Math.max(m.x1, c.x + c.w), y1: Math.max(m.y1, c.y + c.h), r0: Math.min(m.r0, c.row), r1: Math.max(m.r1, c.row), c0: Math.min(m.c0, c.col), c1: Math.max(m.c1, c.col) }),
    { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, r0: Infinity, r1: -Infinity, c0: Infinity, c1: -Infinity },
  );
}
