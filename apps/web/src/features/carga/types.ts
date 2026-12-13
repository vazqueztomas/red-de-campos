export interface Pluviometro {
  id: string;
  campoId: string;
  name: string;
  location: { lat: number; lng: number } | null;
}

export interface LoteLite {
  id: string;
  name: string;
}
