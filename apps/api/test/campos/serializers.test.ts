import { superficieRango } from '@campos/shared/campos';
import { describe, expect, it } from 'vitest';
import {
  type CampoRow,
  puedeVerContacto,
  toFullCampo,
  toPublicCampo,
} from '../../src/modules/campos/serializers';

const row: CampoRow = {
  id: 'c1',
  name: 'La Esperanza',
  countryCode: 'AR',
  area1Id: 'a1',
  area2Id: 'a2',
  area1Name: 'Buenos Aires',
  area2Name: 'Pergamino',
  localidad: 'Pergamino',
  location: { type: 'Point', coordinates: [-60.5, -33.9] },
  locationPublic: { type: 'Point', coordinates: [-60.52, -33.92] },
  superficieHa: 250,
  fotoKey: null,
  comoLlegar: 'Ruta 8 km 200, tranquera azul',
  contactoNombre: 'Juan',
  contactoTelefono: '+54911',
  contactoVisibilidad: 'miembros',
  datosPublicos: 'nada',
  showResponsableName: false,
  hidden: false,
  moderatedHiddenAt: null,
  modoLotes: false,
  createdBy: 'u1',
  deletedAt: null,
  responsableNombre: 'María Pérez',
  createdAt: new Date('2026-12-13T00:00:00Z'),
  updatedAt: new Date('2026-12-13T00:00:00Z'),
};

const FORBIDDEN = [
  'location',
  'comoLlegar',
  'contactoNombre',
  'contactoTelefono',
  'superficieHa',
  'lotes',
];

function keysDeep(o: unknown, acc: string[] = []): string[] {
  if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      acc.push(k);
      keysDeep(v, acc);
    }
  }
  return acc;
}

describe('superficieRango', () => {
  it.each([
    [1, '<100'],
    [99.9, '<100'],
    [100, '100–500'],
    [499, '100–500'],
    [500, '500–1000'],
    [999, '500–1000'],
    [1000, '1000–5000'],
    [5000, '1000–5000'],
    [5001, '>5000'],
  ])('%s ha → %s', (ha, rango) => {
    expect(superficieRango(ha)).toBe(rango);
  });
});

describe('toPublicCampo', () => {
  it('no expone ninguna clave prohibida (a ningún nivel)', () => {
    const json = JSON.parse(JSON.stringify(toPublicCampo(row)));
    const keys = keysDeep(json);
    for (const k of FORBIDDEN) expect(keys).not.toContain(k);
    expect(JSON.stringify(json)).not.toContain('-60.5,');
  });

  it('trae ubicacionAprox (≠ location real), rango, provincia y partido', () => {
    const pub = toPublicCampo(row);
    expect(pub.ubicacionAprox).toEqual({ lat: -33.92, lng: -60.52 });
    expect(pub.ubicacionAprox).not.toEqual({ lat: -33.9, lng: -60.5 });
    expect(pub.superficieRango).toBe('100–500');
    expect(pub.area1).toEqual({ id: 'a1', name: 'Buenos Aires' });
    expect(pub.area2).toEqual({ id: 'a2', name: 'Pergamino' });
  });

  it('responsableNombre solo si show_responsable_name', () => {
    expect(toPublicCampo(row)).not.toHaveProperty('responsableNombre');
    expect(toPublicCampo({ ...row, showResponsableName: true }).responsableNombre).toBe(
      'María Pérez',
    );
  });

  it('distanciaKmAprox solo si se pasa', () => {
    expect(toPublicCampo(row)).not.toHaveProperty('distanciaKmAprox');
    expect(toPublicCampo(row, { distanciaKmAprox: 25 }).distanciaKmAprox).toBe(25);
  });

  it('no filtra campos internos (hidden, createdBy, deletedAt)', () => {
    const keys = Object.keys(toPublicCampo(row));
    for (const k of ['hidden', 'createdBy', 'deletedAt', 'modoLotes', 'fotoKey']) {
      expect(keys).not.toContain(k);
    }
  });
});

describe('toFullCampo', () => {
  it('incluye la ubicación real y los datos privados', () => {
    const full = toFullCampo(row, 'lector');
    expect(full.location).toEqual({ lat: -33.9, lng: -60.5 });
    expect(full.superficieHa).toBe(250);
    expect(full.comoLlegar).toBe('Ruta 8 km 200, tranquera azul');
    expect(full.contactoNombre).toBe('Juan');
    expect(full.ubicacionAprox).toEqual({ lat: -33.92, lng: -60.52 });
    expect(full.createdAt).toBe('2026-12-13T00:00:00.000Z');
  });
});

describe('contacto según contacto_visibilidad', () => {
  it('nadie: solo el responsable lo ve en la ficha completa', () => {
    const r = { ...row, contactoVisibilidad: 'nadie' };
    expect(toFullCampo(r, 'responsable').contactoTelefono).toBe('+54911');
    expect(toFullCampo(r, 'editor').contactoTelefono).toBeNull();
    expect(toFullCampo(r, 'lector').contactoNombre).toBeNull();
  });

  it('matriz de quién puede verlo', () => {
    expect(puedeVerContacto('nadie', null)).toBe(false);
    expect(puedeVerContacto('miembros', null)).toBe(false);
    expect(puedeVerContacto('cuentas', null)).toBe(true);
    expect(puedeVerContacto('miembros', 'lector')).toBe(true);
    expect(puedeVerContacto('nadie', 'responsable')).toBe(true);
  });

  it('la ficha pública nunca lleva el contacto, aunque sea para cualquier cuenta', () => {
    const pub = toPublicCampo({ ...row, contactoVisibilidad: 'cuentas' });
    expect(JSON.stringify(pub)).not.toContain('54911');
    expect(pub).not.toHaveProperty('contactoTelefono');
  });
});
