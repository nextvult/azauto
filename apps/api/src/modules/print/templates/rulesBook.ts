import { esc, pdfFontFaceCss } from '../../../lib/pdf.js';

/**
 * «Kelishilgan qoidalar kitobi» (7.10.4). `body` — oddiy matn: `# ` sarlavha, `## ` kichik sarlavha,
 * `- ` ro'yxat, bo'sh qator — abzats. Kichik ichki konvertor (Markdown emas): hamma qiymat `esc()`.
 */
export function rulesBodyToHtml(body: string): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(esc).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list.length) out.push(`<ul>${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
    list = [];
  };
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    if (line.startsWith('## ')) {
      flushPara();
      flushList();
      out.push(`<h2>${esc(line.slice(3).trim())}</h2>`);
    } else if (line.startsWith('# ')) {
      flushPara();
      flushList();
      out.push(`<h1>${esc(line.slice(2).trim())}</h1>`);
    } else if (line.startsWith('- ')) {
      flushPara();
      list.push(line.slice(2).trim());
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return out.join('\n');
}

export function rulesBookHtml(i: {
  title: string;
  body: string;
  company: string;
  logoDataUri: string | null;
  dateLabel: string;
  date: string;
}): string {
  const logo = i.logoDataUri ? `<img class="logo" src="${esc(i.logoDataUri)}">` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${pdfFontFaceCss()}
body{font-family:'Noto Sans',sans-serif;font-size:11pt;color:#111;margin:0}
header{display:flex;align-items:center;gap:12px;border-bottom:1px solid #ccc;padding-bottom:8px;margin-bottom:12px}
.logo{max-height:40px}
.company{font-weight:700;font-size:13pt}
.date{margin-left:auto;color:#555;font-size:9pt}
h1{font-size:16pt;margin:14px 0 6px}
h2{font-size:13pt;margin:12px 0 4px}
p{margin:6px 0;line-height:1.45}
ul{margin:4px 0 8px 18px;padding:0}
</style></head><body>
<header>${logo}<span class="company">${esc(i.company)}</span><span class="date">${esc(i.dateLabel)}: ${esc(i.date)}</span></header>
<h1>${esc(i.title)}</h1>
${rulesBodyToHtml(i.body)}
</body></html>`;
}
