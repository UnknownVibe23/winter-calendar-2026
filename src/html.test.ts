import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const html = readFileSync(path.join(root, 'index.html'), 'utf8');

describe('index.html', () => {
  it('declares German as the document language', () => {
    expect(html).toContain('<html lang="de">');
  });

  it('has a German title and meta description', () => {
    expect(html).toContain('<title>Adventskalender 2026</title>');
    expect(html).toMatch(
      /<meta name="description" content="Adventskalender 2026 – 24 Türchen bis Heiligabend" \/>/,
    );
  });
});
