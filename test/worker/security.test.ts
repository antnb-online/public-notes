import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import spaHeaders from '../../public/_headers?raw';
import wranglerConfig from '../../wrangler.jsonc?raw';
import { ORIGIN, gateHeaders } from '../helpers/gate';

// Các mục tự động của docs/ops/security-checklist.md (T31) chưa có ở file test khác.

const sources = import.meta.glob<string>('../../src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Header một dòng `Tên: giá trị` trong public/_headers. */
const spaHeader = (name: string) =>
  spaHeaders.match(new RegExp(`^\\s+${name}:\\s*(.+)$`, 'm'))?.[1]?.trim();

describe('header bảo mật', () => {
  it('phản hồi API (cả 401, 404) có CSP chặt, nosniff, no-referrer, chặn nhúng khung', async () => {
    const cookie = await gateHeaders();
    const responses = [
      await exports.default.fetch(`${ORIGIN}/api/health`, { headers: cookie }),
      await exports.default.fetch(`${ORIGIN}/api/health`),
      await exports.default.fetch(`${ORIGIN}/api/khong-co`, { headers: cookie }),
    ];
    for (const res of responses) {
      expect(res.headers.get('Content-Security-Policy')).toBe(
        "default-src 'none'; frame-ancestors 'none'",
      );
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    }
  });

  it('SPA (public/_headers): CSP chỉ cho tài nguyên cùng origin, không inline/eval', () => {
    expect(spaHeaders).toMatch(/^\/\*$/m);
    const csp = spaHeader('Content-Security-Policy')!;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("img-src 'self' blob:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-|\*|https?:|data:/);
    expect(spaHeader('Referrer-Policy')).toBe('no-referrer');
    expect(spaHeader('X-Content-Type-Options')).toBe('nosniff');
  });
});

describe('log (T32)', () => {
  it('mọi môi trường tắt Workers Logs', () => {
    expect(wranglerConfig.match(/"observability": \{ "enabled": false \}/g)).toHaveLength(3);
    expect(wranglerConfig).not.toMatch(/"enabled": true/);
  });
});

describe('chưa qua cổng', () => {
  const routes: [string, string][] = [
    ['GET', '/api/me'],
    ['GET', '/api/meta'],
    ['GET', '/api/wall'],
    ['GET', '/api/wall/since?ts=1'],
    ['GET', '/api/archive'],
    ['GET', '/api/notes/x/comments'],
    ['GET', '/api/images/x'],
    ['GET', '/api/admin/summary'],
    ['POST', '/api/notes'],
    ['POST', '/api/notes/x/reactions'],
    ['POST', '/api/notes/x/comments'],
    ['POST', '/api/notes/x/reports'],
    ['POST', '/api/images'],
    ['POST', '/api/login'],
    ['POST', '/api/admin/words'],
  ];

  it('mọi route API → 401, không tạo cookie thiết bị', async () => {
    for (const [method, path] of routes) {
      const res = await exports.default.fetch(`${ORIGIN}${path}`, {
        method,
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: method === 'POST' ? '{}' : undefined,
      });
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(res.headers.getSetCookie().join()).not.toContain('did=');
    }
  });
});

describe('quét mã nguồn', () => {
  it('đọc được mã nguồn', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
  });

  it('không có dangerouslySetInnerHTML, innerHTML, eval', () => {
    for (const [file, code] of Object.entries(sources)) {
      expect(code, file).not.toMatch(
        /dangerouslySetInnerHTML|\.innerHTML\b|\beval\(|new Function\(/,
      );
    }
  });

  it('chỉ cron được log; không nơi nào nhắc tới email', () => {
    for (const [file, code] of Object.entries(sources)) {
      if (file.includes('worker-configuration.d.ts')) continue;
      if (!file.includes('/src/worker/cron/')) expect(code, file).not.toMatch(/console\./);
      expect(code, file).not.toMatch(/e-?mail/i);
    }
  });
});
