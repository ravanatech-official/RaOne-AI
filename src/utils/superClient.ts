// Logics 71, 77, 91, 93, 99: SWR Fetcher, Progressive WebP Image Compression,
// Client Singlish Hinting, Smart Quick-Replies & Bilingual TTS Pronunciation Tuner

const swrMemoryCache = new Map<string, { data: unknown; cachedAt: number }>();

export async function swrFetchJson<T>(
  url: string,
  opts?: { ttlMs?: number; onRevalidated?: (fresh: T) => void }
): Promise<T> {
  const ttlMs = opts?.ttlMs ?? 30_000;
  const now = Date.now();
  const memHit = swrMemoryCache.get(url);
  if (memHit && now - memHit.cachedAt < ttlMs) {
    // Trigger background refresh seamlessly
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((fresh) => {
        if (fresh) {
          swrMemoryCache.set(url, { data: fresh, cachedAt: Date.now() });
          opts?.onRevalidated?.(fresh as T);
        }
      })
      .catch(() => {});
    return memHit.data as T;
  }

  const res = await fetch(url);
  if (!res.ok) {
    if (memHit) return memHit.data as T;
    throw new Error(`HTTP ${res.status}`);
  }
  const json = (await res.json()) as T;
  swrMemoryCache.set(url, { data: json, cachedAt: Date.now() });
  return json;
}

// Logic 77: Client-Side Canvas Image Compressor before Cloud Upload
export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1440,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image data.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', quality);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// Logic 91: Client Singlish Intent Preview Hint
export function detectSinglishClientHint(text: string): string | null {
  const s = String(text || '').toLowerCase();
  if (/\b(hadala diyan|hoyala diyan|kiyala diyan|podi|loku|serama|machan|sudda)\b/.test(s)) {
    return 'Singlish intent recognized automatically';
  }
  if (/[\u0D80-\u0DFF]/.test(s)) {
    return 'සිංහල විධානය හඳුනාගත්තා';
  }
  return null;
}

// Logic 93: Context-Aware Quick-Reply Chip Synthesizer
export function generateContextualQuickReplies(assistantText: string): string[] {
  const txt = String(assistantText || '');
  if (!txt || txt.length < 30) return [];
  const lower = txt.toLowerCase();
  const chips: string[] = [];

  if (/```|function\s+|const\s+|<!doctype|<html/i.test(txt)) {
    chips.push('Explain line by line', 'Convert to TypeScript', 'Add mobile responsive CSS');
  } else if (/\b(summary|report|market|analysis|table|\|.*\|)\b/i.test(lower)) {
    chips.push('Summarize in 3 bullets', 'Translate to සිංහල', 'Turn into PDF brief');
  } else if (/[\u0D80-\u0DFF]/.test(txt)) {
    chips.push('තවත් සරලව පැහැදිලි කරන්න', 'English version එකත් දෙන්න', 'ඊළඟ පියවර මොකක්ද?');
  } else {
    chips.push('Explain even simpler', 'Give a practical example', 'Translate to සිංහල');
  }

  return chips.slice(0, 3);
}

// Logic 99: Bilingual Sinhala-English TTS Pronunciation Tuner
export function tuneBilingualTtsText(rawText: string): string {
  return String(rawText || '')
    .replace(/```[\s\S]*?```/g, ' Code snippet generated. ')
    .replace(/[#*`_~]/g, '')
    .replace(/\bJ\.A\.R\.V\.I\.S\.?\b/gi, 'Jarvis')
    .replace(/\bRaOne\b/g, 'Ra-One')
    .replace(/\bRavanaTec\b/gi, 'Ravana Tech')
    .replace(/\bAPI\b/g, 'A P I')
    .replace(/\bURL\b/g, 'U R L')
    .replace(/\bUI\b/g, 'U I')
    .replace(/\(https?:\/\/[^\)]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
