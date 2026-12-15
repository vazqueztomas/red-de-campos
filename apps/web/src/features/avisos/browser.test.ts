import { describe, expect, it } from 'vitest';
import { detectSupport, isIos, urlBase64ToUint8Array } from './browser';

const base = {
  userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130',
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
};

describe('detectSupport', () => {
  it('Android/Chrome: soportado, instalada o no', () => {
    expect(detectSupport(base)).toBe('supported');
    expect(detectSupport({ ...base, standalone: true })).toBe('supported');
  });
  it('iPhone en Safari común: pide instalar la app primero', () => {
    const ios = {
      ...base,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4) Safari',
      hasPushManager: false,
    };
    expect(detectSupport(ios)).toBe('ios-install');
  });
  it('iPhone con la app instalada (iOS 16.4+): soportado', () => {
    const ios = {
      ...base,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4) Safari',
      standalone: true,
    };
    expect(detectSupport(ios)).toBe('supported');
  });
  it('iPad que se presenta como Mac se detecta por la pantalla táctil', () => {
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
  });
  it('navegador sin Push: no soportado', () => {
    expect(detectSupport({ ...base, hasPushManager: false })).toBe('unsupported');
  });
});

describe('urlBase64ToUint8Array', () => {
  it('decodifica base64url sin padding', () => {
    expect([...urlBase64ToUint8Array('AQID')]).toEqual([1, 2, 3]);
    expect([...urlBase64ToUint8Array('-_8')]).toEqual([251, 255]);
  });
});
