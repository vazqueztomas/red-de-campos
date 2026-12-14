import { CreateCampoInput, UpdateCampoInput } from '@campos/shared/campos';
import { describe, expect, it } from 'vitest';
import {
  buildCreateInput,
  buildUpdateInput,
  type CampoFormState,
  EMPTY_FORM,
  parseSuperficie,
  validateDatos,
  validateUbicacion,
} from './form-state';

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const valid: CampoFormState = {
  ...EMPTY_FORM,
  name: ' La Esperanza ',
  area1Id: A1,
  localidad: 'Pergamino',
  superficieHa: '1.250,5',
  location: { lat: -33.89, lng: -60.57 },
};

describe('parseSuperficie', () => {
  it('acepta formatos es-AR y punto decimal', () => {
    expect(parseSuperficie('1.250,5')).toBe(1250.5);
    expect(parseSuperficie('300')).toBe(300);
    expect(parseSuperficie('12.5')).toBe(12.5);
    expect(parseSuperficie('120,5')).toBe(120.5);
  });
  it('rechaza vacío, cero y basura', () => {
    expect(parseSuperficie('')).toBeNull();
    expect(parseSuperficie('0')).toBeNull();
    expect(parseSuperficie('abc')).toBeNull();
    expect(parseSuperficie('-4')).toBeNull();
  });
});

describe('validación', () => {
  it('pide ubicación', () => {
    expect(validateUbicacion(EMPTY_FORM)).toEqual({ location: 'ubicacion' });
    expect(validateUbicacion(valid)).toEqual({});
  });
  it('datos vacíos marcan todos los campos obligatorios', () => {
    expect(Object.keys(validateDatos(EMPTY_FORM)).sort()).toEqual(
      ['area1Id', 'localidad', 'name', 'superficieHa'].sort(),
    );
    expect(validateDatos(valid)).toEqual({});
  });
  it('al editar no exige país', () => {
    expect(validateDatos({ ...valid, countryCode: '' }, { editing: true })).toEqual({});
    expect(validateDatos({ ...valid, countryCode: '' })).toHaveProperty('countryCode');
  });
});

describe('buildCreateInput', () => {
  it('produce un body que pasa el esquema compartido', () => {
    const body = buildCreateInput({ ...valid, area2Id: A2, contactoNombre: 'Juan' });
    const parsed = CreateCampoInput.parse(body);
    expect(parsed.name).toBe('La Esperanza');
    expect(parsed.superficieHa).toBe(1250.5);
    expect(parsed.contacto).toEqual({ nombre: 'Juan', telefono: undefined });
    expect(parsed.area2Id).toBe(A2);
  });
  it('omite opcionales vacíos', () => {
    const body = buildCreateInput(valid);
    expect(body.area2Id).toBeUndefined();
    expect(body.contacto).toBeUndefined();
    expect(body.comoLlegar).toBeUndefined();
  });
});

describe('buildUpdateInput', () => {
  const original: CampoFormState = { ...valid, name: 'La Esperanza', superficieHa: '1250.5' };
  it('sin cambios: parche vacío (y no manda la ubicación)', () => {
    expect(
      buildUpdateInput(original, { ...original, location: { ...original.location! } }),
    ).toEqual({});
  });
  it('manda solo lo cambiado y pasa el esquema strict', () => {
    const patch = buildUpdateInput(original, {
      ...original,
      name: 'Nuevo',
      area2Id: '',
      comoLlegar: 'Ruta 8',
      contactoTelefono: '',
      hidden: true,
      location: { lat: -34, lng: -60 },
    });
    expect(UpdateCampoInput.parse(patch)).toEqual(patch);
    expect(patch).toEqual({
      name: 'Nuevo',
      comoLlegar: 'Ruta 8',
      hidden: true,
      location: { lat: -34, lng: -60 },
    });
  });
  it('quitar partido y cómo llegar manda null', () => {
    const base = { ...original, area2Id: A2, comoLlegar: 'x' };
    expect(buildUpdateInput(base, { ...base, area2Id: '', comoLlegar: '  ' })).toEqual({
      area2Id: null,
      comoLlegar: null,
    });
  });
});

describe('visibilidad del contacto', () => {
  it('default "miembros" en el alta y solo se manda en el PATCH si cambia', () => {
    expect(EMPTY_FORM.contactoVisibilidad).toBe('miembros');
    const base = { ...EMPTY_FORM, location: { lat: -33, lng: -60 } };
    expect(buildUpdateInput(base, base)).toEqual({});
    expect(buildUpdateInput(base, { ...base, contactoVisibilidad: 'cuentas' })).toEqual({
      contactoVisibilidad: 'cuentas',
    });
  });
});

describe('datos públicos', () => {
  it('por defecto no se comparte nada y solo se manda en el PATCH si cambia', () => {
    expect(EMPTY_FORM.datosPublicos).toBe('nada');
    const base = { ...EMPTY_FORM, location: { lat: -33, lng: -60 } };
    expect(buildUpdateInput(base, { ...base, datosPublicos: 'basicos' })).toEqual({
      datosPublicos: 'basicos',
    });
  });
});
