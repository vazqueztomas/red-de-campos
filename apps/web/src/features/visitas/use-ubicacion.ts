'use client';

import { useEffect, useState } from 'react';

export type UbicacionEstado =
  | { status: 'buscando' }
  | { status: 'ok'; lat: number; lng: number; precisionM: number }
  | { status: 'denegada' }
  | { status: 'noDisponible' };

/**
 * Toma la ubicación apenas se abre la pantalla (el celular puede estar sin señal de datos pero con
 * GPS). Se guarda con la visita aunque se envíe horas después. Nunca bloquea el formulario.
 */
export function useUbicacion(): UbicacionEstado {
  const [estado, setEstado] = useState<UbicacionEstado>({ status: 'buscando' });
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setEstado({ status: 'noDisponible' });
      return;
    }
    let alive = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!alive) return;
        setEstado({
          status: 'ok',
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          precisionM: Math.round(pos.coords.accuracy),
        });
      },
      (err) => {
        if (!alive) return;
        setEstado({ status: err.code === err.PERMISSION_DENIED ? 'denegada' : 'noDisponible' });
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
    return () => {
      alive = false;
    };
  }, []);
  return estado;
}
