import { execSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import en from '../../messages/en/toasts.json';
import { msg, setMessageLocale } from '../i18n/msg';

afterEach(() => setMessageLocale('es'));

describe('msg', () => {
  it('returns Spanish by default and fills placeholders', () => {
    expect(msg('Pedido enviado')).toBe('Pedido enviado');
    expect(msg('Error al crear mesa: {message}', { message: 'x' })).toBe('Error al crear mesa: x');
  });

  it('translates once the locale is loaded and falls back for unknown text', async () => {
    await setMessageLocale('en');
    expect(msg('Error al crear mesa: {message}', { message: 'x' })).toBe('Could not create table: x');
    expect(msg('sin traducir {count}')).toBe('sin traducir {count}');
  });

  it('every message used in code has an English entry with the same placeholders', () => {
    const source = execSync('git ls-files -z app components lib | xargs -0 cat', { maxBuffer: 1 << 26 }).toString();
    const used = [...source.matchAll(/\bmsg\(\s*("(?:[^"\\]|\\.)*")/g)].map((m) => JSON.parse(m[1]) as string);
    const dictionary = en as Record<string, string>;
    const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    expect(used.length).toBeGreaterThan(150);
    expect(used.filter((text) => !(text in dictionary) || String(names(text)) !== String(names(dictionary[text])))).toEqual([]);
  });
});
