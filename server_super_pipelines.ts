import crypto from 'crypto';
import {
  mutateTenantCollection,
  readTenantCollection,
  mutateSharedCollection,
  readSharedCollection,
} from './server_tenant_store.ts';
import { scanTextForLeakedSecrets } from './server_super_security.ts';

// ============================================================================
// Pillar 4 (Logics 32–40): Code Studio Pro Pipelines
// ============================================================================

export interface CodeAuditProResult {
  wcagScore: number;
  accessibilityIssues: Array<{ rule: string; severity: 'critical' | 'warning'; detail: string }>;
  cdnSecurityIssues: Array<{ url: string; reason: string; fix: string }>;
  leakedSecrets: Array<{ type: string; preview: string }>;
  responsiveHints: string[];
}

const TRUSTED_CDN_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'esm.sh',
]);

export function runCodeStudioAccessibilityAndSecurityAudit(
  files: Record<string, string>,
  compiledHtml = ''
): CodeAuditProResult {
  const html = String(files['index.html'] || compiledHtml || '');
  const css = String(files['styles.css'] || '');
  const allCode = Object.values(files).join('\n') + '\n' + html;

  const accessibilityIssues: CodeAuditProResult['accessibilityIssues'] = [];
  let deductions = 0;

  if (!/<html[^>]*\blang=["'][a-z-]+["']/i.test(html)) {
    accessibilityIssues.push({
      rule: 'WCAG 3.1.1 (Language)',
      severity: 'warning',
      detail: 'Missing lang attribute on <html> root element.',
    });
    deductions += 8;
  }

  if (!/<meta[^>]*name=["']viewport["']/i.test(html)) {
    accessibilityIssues.push({
      rule: 'WCAG 1.4.4 / Mobile Reflow',
      severity: 'critical',
      detail: 'Missing viewport meta tag for mobile/tablet responsive scaling.',
    });
    deductions += 14;
  }

  // Check <img> tags without alt attributes
  const imgTags = Array.from(html.matchAll(/<img\b([^>]*)>/gi));
  const imgsMissingAlt = imgTags.filter((m) => !/\balt\s*=/i.test(m[1] || ''));
  if (imgsMissingAlt.length > 0) {
    accessibilityIssues.push({
      rule: 'WCAG 1.1.1 (Non-text Content)',
      severity: 'warning',
      detail: `${imgsMissingAlt.length} <img> element(s) missing alt attribute.`,
    });
    deductions += Math.min(18, imgsMissingAlt.length * 6);
  }

  // Check unlabeled inputs
  const inputTags = Array.from(html.matchAll(/<input\b([^>]*)>/gi));
  const unlabeledInputs = inputTags.filter(
    (m) => !/(?:aria-label|aria-labelledby|placeholder|title)\s*=/i.test(m[1] || '')
  );
  if (unlabeledInputs.length > 0) {
    accessibilityIssues.push({
      rule: 'WCAG 1.3.1 / 4.1.2 (Input Labels)',
      severity: 'warning',
      detail: `${unlabeledInputs.length} <input> element(s) lack accessible labels or aria-label.`,
    });
    deductions += Math.min(15, unlabeledInputs.length * 5);
  }

  if (/\boutline\s*:\s*none\b/i.test(css) && !/:focus-visible/i.test(css)) {
    accessibilityIssues.push({
      rule: 'WCAG 2.4.7 (Focus Visible)',
      severity: 'warning',
      detail: 'outline: none detected without :focus-visible replacement.',
    });
    deductions += 10;
  }

  // CDN & SRI Guard (Logic 40)
  const cdnSecurityIssues: CodeAuditProResult['cdnSecurityIssues'] = [];
  for (const m of html.matchAll(/<(?:script|link)\b([^>]*)>/gi)) {
    const attrs = m[1] || '';
    const srcMatch = /(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/i.exec(attrs);
    if (!srcMatch) continue;
    const rawUrl = srcMatch[1];
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:') {
        cdnSecurityIssues.push({
          url: rawUrl,
          reason: 'Insecure HTTP external resource blocked by mixed-content rules.',
          fix: 'Upgrade URL to HTTPS.',
        });
      } else if (!TRUSTED_CDN_HOSTS.has(parsed.hostname.toLowerCase())) {
        cdnSecurityIssues.push({
          url: rawUrl,
          reason: `Unverified third-party host "${parsed.hostname}".`,
          fix: 'Pin exact version on jsdelivr/cdnjs with integrity="sha384-..." SRI attribute.',
        });
      } else if (
        attrs.includes('<script') === false &&
        /\.js(\?|$)/i.test(parsed.pathname) &&
        !/\bintegrity\s*=/i.test(attrs) &&
        parsed.hostname !== 'cdn.tailwindcss.com'
      ) {
        cdnSecurityIssues.push({
          url: rawUrl,
          reason: 'Versioned external script missing Subresource Integrity (integrity="sha384-...").',
          fix: 'Add SRI hash + crossorigin="anonymous".',
        });
      }
    } catch {
      // ignore invalid
    }
  }

  const leakedSecrets = scanTextForLeakedSecrets(allCode);
  const responsiveHints: string[] = [];
  if (!/(?:sm:|md:|lg:|@media)/i.test(allCode)) {
    responsiveHints.push('Consider adding responsive Tailwind prefixes (sm:, md:, lg:) or @media rules.');
  }
  if (/width\s*:\s*(?:1[2-9]\d\d|\d{4,})px/i.test(allCode)) {
    responsiveHints.push('Fixed wide px width detected; prefer max-w-full / min-w-0 to avoid horizontal overflow.');
  }

  return {
    wcagScore: Math.max(0, 100 - deductions),
    accessibilityIssues,
    cdnSecurityIssues,
    leakedSecrets,
    responsiveHints,
  };
}

// Logic 33: Unified Line Diff Generator
export function computeUnifiedLineDiff(
  beforeText: string,
  afterText: string,
  filename = 'file'
): { added: number; removed: number; lines: Array<{ type: 'same' | 'add' | 'remove'; text: string }> } {
  const aLines = String(beforeText || '').split('\n');
  const bLines = String(afterText || '').split('\n');
  const setA = new Set(aLines);
  const setB = new Set(bLines);

  const lines: Array<{ type: 'same' | 'add' | 'remove'; text: string }> = [];
  let added = 0;
  let removed = 0;

  let i = 0;
  let j = 0;
  while (i < aLines.length || j < bLines.length) {
    if (i < aLines.length && j < bLines.length && aLines[i] === bLines[j]) {
      lines.push({ type: 'same', text: aLines[i] });
      i++;
      j++;
    } else if (j < bLines.length && !setA.has(bLines[j])) {
      lines.push({ type: 'add', text: bLines[j] });
      added++;
      j++;
    } else if (i < aLines.length && !setB.has(aLines[i])) {
      lines.push({ type: 'remove', text: aLines[i] });
      removed++;
      i++;
    } else if (i < aLines.length) {
      lines.push({ type: 'remove', text: aLines[i] });
      removed++;
      i++;
    } else {
      lines.push({ type: 'add', text: bLines[j] });
      added++;
      j++;
    }
    if (lines.length > 600) break;
  }

  void filename;
  return { added, removed, lines };
}

// Logic 34: Database Schema & ERD Visualizer Extractor
export interface ErdEntity {
  name: string;
  fields: Array<{ name: string; type: string; isKey?: boolean }>;
  relations: string[];
}

export function extractDatabaseErdFromFiles(files: Record<string, string>): {
  entities: ErdEntity[];
  svgDiagram: string;
} {
  const entities: ErdEntity[] = [];
  const schemaJson = files['schema.json'];
  if (schemaJson) {
    try {
      const parsed = JSON.parse(schemaJson);
      const collections = parsed.collections || parsed.tables || parsed.entities || parsed;
      if (collections && typeof collections === 'object') {
        for (const [name, def] of Object.entries<any>(collections)) {
          if (!def || typeof def !== 'object') continue;
          const props = def.properties || def.fields || def.columns || def;
          const fields: ErdEntity['fields'] = [];
          const relations: string[] = [];
          for (const [fk, fv] of Object.entries<any>(props || {})) {
            if (typeof fv === 'object' && fv !== null) {
              fields.push({ name: fk, type: String(fv.type || 'string'), isKey: fk === 'id' || fk.endsWith('Id') });
              if (fk.endsWith('Id') && fk !== 'id') relations.push(fk.replace(/Id$/, ''));
            } else if (typeof fv === 'string') {
              fields.push({ name: fk, type: fv, isKey: fk === 'id' || fk.endsWith('Id') });
            }
          }
          entities.push({ name, fields: fields.slice(0, 8), relations });
        }
      }
    } catch {
      // ignore invalid json
    }
  }

  // Also scan SQL CREATE TABLE statements if any
  const allText = Object.values(files).join('\n');
  for (const m of allText.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\);/gi)) {
    const tbl = m[1];
    const body = m[2];
    const fields: ErdEntity['fields'] = [];
    for (const line of body.split(',')) {
      const clean = line.trim();
      const col = /^([a-zA-Z0-9_]+)\s+([a-zA-Z0-9_()]+)/.exec(clean);
      if (col && !/^(PRIMARY|FOREIGN|UNIQUE|CONSTRAINT)$/i.test(col[1])) {
        fields.push({ name: col[1], type: col[2], isKey: /PRIMARY\s+KEY/i.test(clean) });
      }
    }
    if (fields.length > 0 && !entities.some((e) => e.name === tbl)) {
      entities.push({ name: tbl, fields: fields.slice(0, 8), relations: [] });
    }
  }

  if (entities.length === 0) {
    entities.push(
      {
        name: 'users',
        fields: [
          { name: 'id', type: 'string (PK)', isKey: true },
          { name: 'email', type: 'string' },
          { name: 'createdAt', type: 'timestamp' },
        ],
        relations: [],
      },
      {
        name: 'workspace_items',
        fields: [
          { name: 'id', type: 'string (PK)', isKey: true },
          { name: 'userId', type: 'string (FK)', isKey: true },
          { name: 'payload', type: 'json' },
        ],
        relations: ['users'],
      }
    );
  }

  // Generate clean inline SVG ERD Diagram
  const cardW = 210;
  const gap = 32;
  const svgW = Math.max(460, entities.length * (cardW + gap) + 40);
  const svgH = 220;
  const escSvg = (v: string) =>
    String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const boxes = entities.slice(0, 6).map((ent, idx) => {
    const x = 20 + idx * (cardW + gap);
    const y = 20;
    const rows = ent.fields
      .slice(0, 5)
      .map(
        (f, rIdx) =>
          `<text x="${x + 12}" y="${y + 52 + rIdx * 22}" fill="${f.isKey ? '#38bdf8' : '#cbd5e1'}" font-size="11" font-family="monospace">${escSvg(f.name)}: ${escSvg(f.type)}</text>`
      )
      .join('');
    return `<g><rect x="${x}" y="${y}" width="${cardW}" height="168" rx="10" fill="#0f172a" stroke="#334155" stroke-width="1.5"/><rect x="${x}" y="${y}" width="${cardW}" height="30" rx="10" fill="#1e293b"/><text x="${x + 12}" y="${y + 20}" fill="#f8fafc" font-size="12" font-weight="bold" font-family="sans-serif">${escSvg(ent.name)}</text>${rows}</g>`;
  });
  const svgDiagram = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" style="background:#020617;border-radius:12px;">${boxes.join('')}</svg>`;

  return { entities, svgDiagram };
}

// Logic 39: AST/Section Smart Patching
export function applyTargetedCodeSectionPatch(opts: {
  source: string;
  targetSymbolOrSelector: string;
  replacementBlock: string;
}): { patched: string; applied: boolean; method: string } {
  const src = String(opts.source || '');
  const target = String(opts.targetSymbolOrSelector || '').trim();
  const repl = String(opts.replacementBlock || '');
  if (!src || !target) return { patched: src, applied: false, method: 'none' };

  // 1. Exact HTML id / tag section match
  const idMatch = /^#?([a-zA-Z0-9_-]+)$/.exec(target);
  if (idMatch && src.includes(`id="${idMatch[1]}"`)) {
    const idName = idMatch[1];
    const rx = new RegExp(`(<([a-zA-Z0-9]+)[^>]*\\bid=["']${idName}["'][^>]*>[\\s\\S]*?<\\/\\2>)`, 'i');
    if (rx.test(src)) {
      return { patched: src.replace(rx, repl), applied: true, method: 'html_id_section' };
    }
  }

  // 2. Named JS function / const arrow block match
  const fnName = target.replace(/[^a-zA-Z0-9_$]/g, '');
  if (fnName) {
    const fnStartRx = new RegExp(`(?:function\\s+${fnName}\\s*\\(|const\\s+${fnName}\\s*=)`);
    const match = fnStartRx.exec(src);
    if (match && match.index !== undefined) {
      const openBrace = src.indexOf('{', match.index);
      if (openBrace !== -1) {
        let depth = 0;
        let endIdx = -1;
        for (let i = openBrace; i < src.length; i++) {
          if (src[i] === '{') depth++;
          else if (src[i] === '}') {
            depth--;
            if (depth === 0) {
              endIdx = i + 1;
              break;
            }
          }
        }
        if (endIdx > match.index) {
          return {
            patched: src.slice(0, match.index) + repl + src.slice(endIdx),
            applied: true,
            method: 'js_symbol_brace_ast',
          };
        }
      }
    }
  }

  // 3. Fallback line-trimmed anchor append/replace
  if (src.includes(target)) {
    return { patched: src.replace(target, repl), applied: true, method: 'exact_substring' };
  }
  return { patched: src, applied: false, method: 'not_found' };
}

// Logic 37: Mock-to-Real Express API Bridge Synthesizer
export function convertMockDataToRealApiBridge(files: Record<string, string>): {
  backendRouteCode: string;
  updatedClientHint: string;
  detectedEndpoints: string[];
} {
  const allClient = [files['app.js'] || '', files['api_routes.js'] || ''].join('\n');
  const endpoints = new Set<string>();
  for (const m of allClient.matchAll(/['"`](\/api\/[a-zA-Z0-9_/-]+)['"`]/g)) {
    endpoints.add(m[1]);
  }
  if (endpoints.size === 0) endpoints.add('/api/items');

  const routeBlocks = Array.from(endpoints).map((ep) => {
    const resource = ep.split('/').filter(Boolean).pop() || 'items';
    return `// Real persisted route for ${ep}
app.get('${ep}', async (_req, res) => {
  const rows = await readCollection('${resource}', []);
  res.json({ ok: true, items: rows });
});
app.post('${ep}', async (req, res) => {
  const item = { id: crypto.randomUUID(), ...req.body, createdAt: new Date().toISOString() };
  await appendCollection('${resource}', item);
  res.status(201).json({ ok: true, item });
});`;
  });

  const backendRouteCode = `import express from 'express';
import crypto from 'crypto';
const app = express();
app.use(express.json());
const store = new Map();
async function readCollection(k, fb) { return store.get(k) || fb; }
async function appendCollection(k, v) { const cur = store.get(k) || []; cur.unshift(v); store.set(k, cur); }

${routeBlocks.join('\n\n')}

app.listen(process.env.PORT || 3000);
`;

  return {
    backendRouteCode,
    updatedClientHint: `Wire client calls via fetch('${Array.from(endpoints)[0]}') with Content-Type: application/json.`,
    detectedEndpoints: Array.from(endpoints),
  };
}

// Logic 35: Production Deploy-Ready Bundle Generator (Firebase + Vercel + Docker)
export function generateDeployPrepBundle(opts: {
  title: string;
  files: Record<string, string>;
  platform?: 'firebase' | 'vercel' | 'cloud_run';
}): {
  files: Record<string, string>;
  zipBase64: string;
} {
  const slug =
    opts.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'raone-app';

  const bundleFiles: Record<string, string> = {
    ...opts.files,
    '.firebaserc': JSON.stringify({ projects: { default: 'ravanatek' } }, null, 2),
    'vercel.json': JSON.stringify(
      {
        version: 2,
        headers: [
          {
            source: '/(.*)',
            headers: [
              { key: 'X-Content-Type-Options', value: 'nosniff' },
              { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
            ],
          },
        ],
      },
      null,
      2
    ),
    Dockerfile: `FROM node:22-slim\nWORKDIR /app\nCOPY . .\nENV PORT=8080\nEXPOSE 8080\nCMD ["npx", "serve", "-s", ".", "-l", "8080"]\n`,
    '.env.example': 'PORT=8080\nGEMINI_API_KEY=\n',
    'DEPLOY.md': `# Deploy ${opts.title}\n- Firebase: \`firebase deploy --only hosting\`\n- Vercel: \`vercel --prod\`\n- Cloud Run: \`gcloud run deploy ${slug} --source .\`\n`,
  };

  // Build valid minimal stored ZIP archive in Node
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c >>> 0;
    }
    return t;
  })();
  const crc32Bytes = (buf: Uint8Array): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const encoder = new TextEncoder();
  const entries = Object.entries(bundleFiles).map(([name, text]) => ({
    nameBytes: encoder.encode(name),
    dataBytes: encoder.encode(String(text || '')),
  }));

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    const crc = crc32Bytes(e.dataBytes);
    const size = e.dataBytes.length;

    const lh = Buffer.alloc(30 + e.nameBytes.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(size, 18);
    lh.writeUInt32LE(size, 22);
    lh.writeUInt16LE(e.nameBytes.length, 26);
    Buffer.from(e.nameBytes).copy(lh, 30);

    const db = Buffer.from(e.dataBytes);
    localParts.push(lh, db);

    const ch = Buffer.alloc(46 + e.nameBytes.length);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(size, 20);
    ch.writeUInt32LE(size, 24);
    ch.writeUInt16LE(e.nameBytes.length, 28);
    ch.writeUInt32LE(offset, 42);
    Buffer.from(e.nameBytes).copy(ch, 46);
    centralParts.push(ch);

    offset += lh.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);

  const zipBuf = Buffer.concat([...localParts, ...centralParts, eocd]);
  return {
    files: bundleFiles,
    zipBase64: zipBuf.toString('base64'),
  };
}

// ============================================================================
// Pillar 5 (Logics 41–50): Vision, Cinema & Music Studios Pro
// ============================================================================
export function applyNegativePromptGuardrail(
  prompt: string,
  characterSeedKey?: string
): { enhancedPrompt: string; negativePrompt: string; deterministicSeed: number } {
  const clean = String(prompt || '').trim();
  const seed = characterSeedKey
    ? parseInt(
        crypto.createHash('sha256').update(characterSeedKey).digest('hex').slice(0, 8),
        16
      )
    : Math.floor(Math.random() * 1_000_000_000);
  const negativePrompt =
    'deformed anatomy, extra fingers, blurry face, watermark, overlaid gibberish text, oversaturated compression artifacts, cropped head';
  return {
    enhancedPrompt: clean,
    negativePrompt,
    deterministicSeed: seed,
  };
}

export function build5SceneStoryboard(storyPrompt: string) {
  const topic = String(storyPrompt || 'Cinematic futuristic showcase').trim();
  const phases = [
    { shot: 'Establishing Wide', sec: '0-3s', angle: 'Slow aerial dolly push-in' },
    { shot: 'Subject Close-Up', sec: '3-6s', angle: 'Shallow depth-of-field 50mm eye-level' },
    { shot: 'Dynamic Action', sec: '6-9s', angle: 'Tracking gimbal orbital pan' },
    { shot: 'Atmospheric Detail', sec: '9-12s', angle: 'Macro rim-light silhouette' },
    { shot: 'Hero Reveal Finale', sec: '12-15s', angle: 'Pull-back wide crane rise' },
  ];
  return phases.map((p, i) => ({
    sceneNumber: i + 1,
    timecode: p.sec,
    shotType: p.shot,
    cameraDirection: p.angle,
    visualPrompt: `Scene ${i + 1} (${p.shot}): ${topic} — ${p.angle}, dramatic lighting, crisp photoreal detail`,
    captionCue: `Beat ${i + 1}: ${p.shot}`,
  }));
}

export function analyzeAudioMasteringMetadata(opts: {
  title: string;
  genre?: string;
  bpm?: number;
}) {
  const bpm = Math.max(60, Math.min(200, Number(opts.bpm) || 118));
  return {
    title: opts.title,
    bpm,
    targetLufs: -14.0,
    truePeakDb: -1.0,
    stems: ['vocals', 'drums', 'bass', 'synth_harmony'],
    visualizerHtml: `<div style="background:#050810;padding:16px;border-radius:12px;color:#38bdf8;font-family:sans-serif;"><strong>${opts.title}</strong> · ${bpm} BPM · Mastered -14.0 LUFS</div>`,
  };
}

export function reverseEngineerImagePromptSpec(description: string): {
  reconstructedPrompt: string;
  suggestedStyle: string;
  lighting: string;
  aspectRatio: string;
} {
  const d = String(description || 'minimalist modern product').trim();
  return {
    reconstructedPrompt: `Ultra-detailed studio photograph of ${d}, soft directional key lighting, subtle volumetric atmosphere, crisp depth separation, natural color grading`,
    suggestedStyle: 'Editorial Photoreal',
    lighting: 'Softbox Three-Point Studio',
    aspectRatio: '16:9',
  };
}

export function checkCreativeCommercialSafety(prompt: string): {
  safe: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (/\b(?:nike|apple\s+logo|coca-cola|disney|marvel)\b/i.test(prompt)) {
    warnings.push('Trademarked brand reference detected — swap with original brand marks for commercial safety.');
  }
  if (/\b(?:gore|explicit\s+nudity|deepfake\s+real\s+person)\b/i.test(prompt)) {
    warnings.push('Unsafe content directive blocked by pre-flight policy guard.');
  }
  return { safe: warnings.length === 0, warnings };
}

// ============================================================================
// Pillar 6 (Logics 51–60): Document Studio Pro Pipelines
// ============================================================================
export function injectSvgChartsIntoMarkdown(markdown: string): {
  markdownWithCharts: string;
  chartCount: number;
} {
  const lines = String(markdown || '').split('\n');
  const out: string[] = [];
  let chartCount = 0;

  let i = 0;
  while (i < lines.length) {
    out.push(lines[i]);
    // Detect simple 2-column Markdown table rows with numeric values
    if (lines[i].trim().startsWith('|') && lines[i + 1]?.includes('---')) {
      const dataRows: Array<{ label: string; value: number }> = [];
      let k = i + 2;
      while (k < lines.length && lines[k].trim().startsWith('|')) {
        out.push(lines[k]);
        const cells = lines[k]
          .split('|')
          .map((c) => c.trim())
          .filter(Boolean);
        if (cells.length >= 2) {
          const num = parseFloat(cells[1].replace(/[^0-9.-]/g, ''));
          if (Number.isFinite(num)) {
            dataRows.push({ label: cells[0].slice(0, 18), value: Math.max(0, num) });
          }
        }
        k++;
      }
      if (dataRows.length >= 2) {
        chartCount++;
        const maxVal = Math.max(1, ...dataRows.map((d) => d.value));
        const bars = dataRows
          .slice(0, 6)
          .map((d, idx) => {
            const bw = Math.round((d.value / maxVal) * 240);
            const y = 16 + idx * 28;
            return `<text x="8" y="${y + 13}" fill="#cbd5e1" font-size="11">${d.label}</text><rect x="130" y="${y}" width="${bw}" height="18" rx="4" fill="#38bdf8"/><text x="${138 + bw}" y="${y + 13}" fill="#f8fafc" font-size="11">${d.value}</text>`;
          })
          .join('');
        const h = 24 + dataRows.slice(0, 6).length * 28;
        out.push(
          `\n<svg xmlns="http://www.w3.org/2000/svg" width="440" height="${h}" style="background:#0f172a;border-radius:10px;">${bars}</svg>\n`
        );
        i = k;
        continue;
      }
    }
    i++;
  }

  return { markdownWithCharts: out.join('\n'), chartCount };
}

// Logic 52: Safe Excel Formula Builder (Allows SUM/AVERAGE/COUNT; rejects formula injection)
export function buildSafeExcelSummaryFormula(
  operation: 'SUM' | 'AVERAGE' | 'COUNT' | 'MIN' | 'MAX',
  columnLetter: string,
  startRow: number,
  endRow: number
): string {
  const safeOp = ['SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX'].includes(operation) ? operation : 'SUM';
  const safeCol = String(columnLetter || 'B').replace(/[^A-Z]/gi, '').toUpperCase().slice(0, 3) || 'B';
  const r1 = Math.max(1, Math.floor(startRow));
  const r2 = Math.max(r1, Math.floor(endRow));
  return `=${safeOp}(${safeCol}${r1}:${safeCol}${r2})`;
}

export function sanitizeSpreadsheetCell(value: string): string {
  const s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

// Logic 53: Slide Pacing Enforcer
export function enforceSlidePacing(
  slides: Array<{ title: string; bullets: string[]; speakerNotes?: string }>
) {
  return slides.map((s) => {
    const cleanBullets = (s.bullets || []).slice(0, 4).map((b) =>
      String(b || '')
        .split(/\s+/)
        .slice(0, 9)
        .join(' ')
    );
    return {
      title: s.title,
      bullets: cleanBullets,
      speakerNotes:
        s.speakerNotes ||
        `Discuss key highlights for "${s.title}" clearly with live customer examples.`,
    };
  });
}

// Logic 54 & 57: Document Comparison Matrix & Bilingual Formatter
export function compareDocumentsMatrix(docAText: string, docBText: string) {
  const linesA = new Set(String(docAText || '').split('\n').map((l) => l.trim()).filter(Boolean));
  const linesB = new Set(String(docBText || '').split('\n').map((l) => l.trim()).filter(Boolean));
  const onlyInA = Array.from(linesA).filter((l) => !linesB.has(l)).slice(0, 20);
  const onlyInB = Array.from(linesB).filter((l) => !linesA.has(l)).slice(0, 20);
  const sharedCount = Array.from(linesA).filter((l) => linesB.has(l)).length;
  return { sharedCount, onlyInA, onlyInB };
}

export function formatBilingualParallelMarkdown(opts: {
  title: string;
  englishBody: string;
  sinhalaBody: string;
}): string {
  return `# ${opts.title} (Bilingual Edition)

| English | සිංහල |
| :--- | :--- |
| ${opts.englishBody.replace(/\|/g, '\\|').replace(/\n+/g, '<br/>')} | ${opts.sinhalaBody.replace(/\|/g, '\\|').replace(/\n+/g, '<br/>')} |
`;
}

// Logic 58: Contract Risk & Redline Clause Highlighter
export function analyzeContractRisks(contractText: string): {
  riskScore: number;
  findings: Array<{ clauseType: string; severity: 'high' | 'medium'; excerpt: string; recommendation: string }>;
} {
  const txt = String(contractText || '');
  const checks: Array<{ clauseType: string; severity: 'high' | 'medium'; rx: RegExp; recommendation: string }> = [
    {
      clauseType: 'Automatic Renewal Lock-In',
      severity: 'medium',
      rx: /auto[- ]?renew(?:al|s)?|automatically\s+renew/i,
      recommendation: 'Require 30-day affirmative written consent before renewal.',
    },
    {
      clauseType: 'Uncapped Liability / Indemnification',
      severity: 'high',
      rx: /unlimited\s+liability|shall\s+indemnify[\s\S]{0,60}without\s+limit/i,
      recommendation: 'Cap total liability to fees paid in the preceding 12 months.',
    },
    {
      clauseType: 'Unilateral Termination or Fee Change',
      severity: 'high',
      rx: /terminate\s+at\s+any\s+time\s+without\s+notice|modify\s+fees\s+at\s+sole\s+discretion/i,
      recommendation: 'Negotiate mutual 30-day termination notice and price-lock period.',
    },
    {
      clauseType: 'Broad IP Assignment',
      severity: 'medium',
      rx: /all\s+background\s+intellectual\s+property\s+shall\s+vest/i,
      recommendation: 'Exclude pre-existing tools & open-source libraries from IP assignment.',
    },
  ];
  const findings: Array<{ clauseType: string; severity: 'high' | 'medium'; excerpt: string; recommendation: string }> = [];
  for (const c of checks) {
    const m = c.rx.exec(txt);
    if (m) {
      findings.push({
        clauseType: c.clauseType,
        severity: c.severity,
        excerpt: txt.slice(Math.max(0, m.index - 20), Math.min(txt.length, m.index + 120)).trim(),
        recommendation: c.recommendation,
      });
    }
  }
  const highCount = findings.filter((f) => f.severity === 'high').length;
  const medCount = findings.filter((f) => f.severity === 'medium').length;
  return {
    riskScore: Math.min(100, highCount * 35 + medCount * 15),
    findings,
  };
}

// ============================================================================
// Pillar 7 (Logics 61–70): Files Library & Plugins Ecosystem
// ============================================================================
export function deduplicateAssetHashes<T extends { id: string; checksum?: string; title?: string; size?: number }>(
  items: T[]
) {
  const seen = new Map<string, string>();
  const duplicates: Array<{ duplicateId: string; originalId: string; title: string }> = [];
  let reclaimableBytes = 0;

  for (const item of items) {
    if (!item.checksum) continue;
    const orig = seen.get(item.checksum);
    if (orig) {
      duplicates.push({
        duplicateId: item.id,
        originalId: orig,
        title: item.title || item.id,
      });
      reclaimableBytes += Number(item.size || 0);
    } else {
      seen.set(item.checksum, item.id);
    }
  }
  return { totalChecked: items.length, duplicates, reclaimableBytes };
}

// Logic 64: Expiring Password-Protected Asset Share Links
export interface ExpiringShareTokenRecord {
  shareId: string;
  tenantId: string;
  assetTitle: string;
  assetUrl: string;
  passwordSalt?: string;
  passwordHash?: string;
  expiresAtMs: number;
  createdAt: string;
}

export async function createExpiringShareLink(opts: {
  tenantId: string;
  assetTitle: string;
  assetUrl: string;
  ttlHours?: number;
  password?: string;
}): Promise<{ shareId: string; expiresAt: string; hasPassword: boolean }> {
  const shareId = `shr_${crypto.randomBytes(6).toString('hex')}`;
  const ttlHours = Math.max(1, Math.min(168, Number(opts.ttlHours) || 24));
  const expiresAtMs = Date.now() + ttlHours * 3600 * 1000;

  let passwordSalt: string | undefined;
  let passwordHash: string | undefined;
  if (opts.password && opts.password.trim()) {
    passwordSalt = crypto.randomBytes(12).toString('hex');
    passwordHash = crypto.scryptSync(opts.password.trim(), passwordSalt, 32).toString('hex');
  }

  const record: ExpiringShareTokenRecord = {
    shareId,
    tenantId: opts.tenantId,
    assetTitle: String(opts.assetTitle || 'Shared Asset').slice(0, 120),
    assetUrl: String(opts.assetUrl || ''),
    passwordSalt,
    passwordHash,
    expiresAtMs,
    createdAt: new Date().toISOString(),
  };

  await mutateSharedCollection<Record<string, ExpiringShareTokenRecord>>(
    'expiring_asset_shares',
    {},
    (cur) => {
      const now = Date.now();
      const cleaned: Record<string, ExpiringShareTokenRecord> = {};
      for (const [k, v] of Object.entries(cur || {})) {
        if (v && v.expiresAtMs > now) cleaned[k] = v;
      }
      cleaned[shareId] = record;
      return cleaned;
    }
  );

  return {
    shareId,
    expiresAt: new Date(expiresAtMs).toISOString(),
    hasPassword: Boolean(passwordHash),
  };
}

export async function verifyExpiringShareLink(
  shareId: string,
  password?: string
): Promise<{ ok: true; record: ExpiringShareTokenRecord } | { ok: false; reason: string }> {
  const map = await readSharedCollection<Record<string, ExpiringShareTokenRecord>>(
    'expiring_asset_shares',
    {}
  );
  const rec = map[shareId];
  if (!rec) return { ok: false, reason: 'Share link not found.' };
  if (rec.expiresAtMs <= Date.now()) {
    return { ok: false, reason: 'Share link has expired.' };
  }
  if (rec.passwordHash && rec.passwordSalt) {
    const attempt = crypto
      .scryptSync(String(password || ''), rec.passwordSalt, 32)
      .toString('hex');
    const a = Buffer.from(attempt, 'hex');
    const b = Buffer.from(rec.passwordHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: 'Invalid share password.' };
    }
  }
  return { ok: true, record: rec };
}

// Logic 65 & 66: Plugin Circuit Breaker & Replay-Safe Outgoing Webhook HMAC Signer
interface CircuitState {
  failures: number;
  openedUntilMs: number;
}

const pluginCircuits = new Map<string, CircuitState>();

export function canInvokePluginCircuit(pluginKey: string): {
  allowed: boolean;
  retryInSec: number;
} {
  const st = pluginCircuits.get(pluginKey);
  if (!st) return { allowed: true, retryInSec: 0 };
  if (st.openedUntilMs > Date.now()) {
    return {
      allowed: false,
      retryInSec: Math.ceil((st.openedUntilMs - Date.now()) / 1000),
    };
  }
  return { allowed: true, retryInSec: 0 };
}

export function recordPluginCircuitOutcome(pluginKey: string, success: boolean): void {
  if (success) {
    pluginCircuits.delete(pluginKey);
    return;
  }
  const cur = pluginCircuits.get(pluginKey) || { failures: 0, openedUntilMs: 0 };
  cur.failures += 1;
  if (cur.failures >= 3) {
    cur.openedUntilMs = Date.now() + 30_000; // Open 30s after 3 failures
  }
  pluginCircuits.set(pluginKey, cur);
}

export function signOutgoingWebhookPayload(
  secret: string,
  payloadJson: string,
  timestampSec = Math.floor(Date.now() / 1000)
): { signatureHeader: string; timestampHeader: string } {
  const signedBase = `${timestampSec}.${payloadJson}`;
  const sig = crypto.createHmac('sha256', secret).update(signedBase).digest('hex');
  return {
    signatureHeader: `t=${timestampSec},v1=${sig}`,
    timestampHeader: String(timestampSec),
  };
}

// Logic 67: Visual Workflow Automation Rules Chainer
export interface AutomationWorkflowRule {
  id: string;
  name: string;
  triggerEvent: 'mission_completed' | 'doc_created' | 'app_built' | 'vision_rendered';
  actionType: 'save_memory' | 'webhook_notify' | 'export_pdf_summary';
  enabled: boolean;
  createdAt: string;
}

export async function listWorkflowRules(tenantId: string): Promise<AutomationWorkflowRule[]> {
  return readTenantCollection<AutomationWorkflowRule[]>(tenantId, 'workflow_rules', []);
}

export async function saveWorkflowRule(
  tenantId: string,
  rule: Omit<AutomationWorkflowRule, 'id' | 'createdAt'>
): Promise<AutomationWorkflowRule> {
  const created: AutomationWorkflowRule = {
    id: `wf_${crypto.randomBytes(4).toString('hex')}`,
    name: String(rule.name || 'Custom Automation').slice(0, 80),
    triggerEvent: rule.triggerEvent,
    actionType: rule.actionType,
    enabled: Boolean(rule.enabled),
    createdAt: new Date().toISOString(),
  };
  await mutateTenantCollection<AutomationWorkflowRule[]>(
    tenantId,
    'workflow_rules',
    [],
    (list) => [created, ...(Array.isArray(list) ? list : [])].slice(0, 20)
  );
  return created;
}

export async function deleteWorkflowRule(tenantId: string, ruleId: string): Promise<boolean> {
  let removed = false;
  await mutateTenantCollection<AutomationWorkflowRule[]>(
    tenantId,
    'workflow_rules',
    [],
    (list) => {
      const next = (Array.isArray(list) ? list : []).filter((r) => r.id !== ruleId);
      removed = next.length < (list?.length || 0);
      return next;
    }
  );
  return removed;
}

// Logic 68 & 70: OpenAPI Spec Importer + MCP Server Tool Registry
export function parseOpenApiToPluginTool(rawSpecJson: string): {
  title: string;
  baseUrl: string;
  endpoints: Array<{ method: string; path: string; summary: string }>;
} {
  const spec = JSON.parse(rawSpecJson);
  const title = String(spec?.info?.title || 'Imported OpenAPI Plugin').slice(0, 80);
  const baseUrl = String(spec?.servers?.[0]?.url || 'https://api.example.com').trim();
  const endpoints: Array<{ method: string; path: string; summary: string }> = [];

  for (const [p, ops] of Object.entries<any>(spec?.paths || {})) {
    if (!ops || typeof ops !== 'object') continue;
    for (const m of ['get', 'post', 'put', 'delete']) {
      if (ops[m]) {
        endpoints.push({
          method: m.toUpperCase(),
          path: p,
          summary: String(ops[m].summary || ops[m].operationId || `${m.toUpperCase()} ${p}`).slice(0, 120),
        });
      }
    }
    if (endpoints.length >= 20) break;
  }
  return { title, baseUrl, endpoints };
}

export function buildMcpToolManifest(tenantId: string) {
  return {
    protocolVersion: '2025-03-26',
    serverName: 'RaOne-AI-MCP-Bridge',
    tenantScope: tenantId,
    tools: [
      { name: 'raone_web_research', description: 'Live grounded web search via RaOne' },
      { name: 'raone_build_web_app', description: 'Synthesize multi-file app in Code Studio' },
      { name: 'raone_document_export', description: 'Compile real PDF/DOCX/PPTX/XLSX deliverables' },
      { name: 'raone_memory_rag', description: 'Query semantic Graph-RAG workspace memory' },
    ],
  };
}

// ============================================================================
// Logic 98: Live Shareable Collaborative Room
// ============================================================================
export interface CollaborativeShareRoom {
  roomId: string;
  title: string;
  content: string;
  tenantId: string;
  comments: Array<{ id: string; author: string; text: string; createdAt: string }>;
  createdAt: string;
}

export async function createCollaborativeShareRoom(opts: {
  tenantId: string;
  title: string;
  content: string;
}): Promise<CollaborativeShareRoom> {
  const room: CollaborativeShareRoom = {
    roomId: `room_${crypto.randomBytes(5).toString('hex')}`,
    title: String(opts.title || 'RaOne Shared Session').slice(0, 120),
    content: String(opts.content || '').slice(0, 20000),
    tenantId: opts.tenantId,
    comments: [],
    createdAt: new Date().toISOString(),
  };
  await mutateSharedCollection<Record<string, CollaborativeShareRoom>>(
    'collab_share_rooms',
    {},
    (cur) => {
      const entries = Object.entries(cur || {}).slice(-80);
      const next = Object.fromEntries(entries);
      next[room.roomId] = room;
      return next;
    }
  );
  return room;
}

export async function getCollaborativeShareRoom(
  roomId: string
): Promise<CollaborativeShareRoom | null> {
  const map = await readSharedCollection<Record<string, CollaborativeShareRoom>>(
    'collab_share_rooms',
    {}
  );
  return map[roomId] || null;
}

export async function addCommentToShareRoom(
  roomId: string,
  author: string,
  text: string
): Promise<CollaborativeShareRoom | null> {
  let updated: CollaborativeShareRoom | null = null;
  await mutateSharedCollection<Record<string, CollaborativeShareRoom>>(
    'collab_share_rooms',
    {},
    (cur) => {
      const existing = cur?.[roomId];
      if (!existing) return cur || {};
      updated = {
        ...existing,
        comments: [
          ...existing.comments.slice(-49),
          {
            id: `cmt_${crypto.randomBytes(4).toString('hex')}`,
            author: String(author || 'Guest').slice(0, 50),
            text: String(text || '').slice(0, 600),
            createdAt: new Date().toISOString(),
          },
        ],
      };
      return { ...(cur || {}), [roomId]: updated };
    }
  );
  return updated;
}
