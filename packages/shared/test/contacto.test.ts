import { describe, expect, it } from 'vitest';
import { contactoLinks, telefonoInternacional } from '../src/campos';

describe('teléfono de contacto', () => {
  it('normaliza números internacionales y locales', () => {
    expect(telefonoInternacional('+54 9 2477 12-3456', 'AR')).toBe('5492477123456');
    expect(telefonoInternacional('0054 2477 123456', 'AR')).toBe('542477123456');
    expect(telefonoInternacional('02477 123456', 'AR')).toBe('542477123456');
    expect(telefonoInternacional('099 123 456', 'UY')).toBe('59899123456');
    expect(telefonoInternacional('abc', 'AR')).toBeNull();
    expect(telefonoInternacional('123456', 'XX')).toBeNull();
  });

  it('para WhatsApp en Argentina agrega el 9 de celular', () => {
    expect(telefonoInternacional('02477 123456', 'AR', { whatsapp: true })).toBe('5492477123456');
    expect(telefonoInternacional('+54 9 2477 123456', 'AR', { whatsapp: true })).toBe(
      '5492477123456',
    );
    expect(telefonoInternacional('+598 99 123 456', 'UY', { whatsapp: true })).toBe('59899123456');
  });

  it('arma los links de WhatsApp (con mensaje) y de llamada', () => {
    const l = contactoLinks('02477 123456', 'AR', 'Hola, te escribo por La Unión');
    expect(l).toEqual({
      whatsapp: 'https://wa.me/5492477123456?text=Hola%2C%20te%20escribo%20por%20La%20Uni%C3%B3n',
      llamar: 'tel:+542477123456',
    });
    expect(contactoLinks('', 'AR', 'x')).toBeNull();
  });
});
