export interface TripGpsPoint {
  photo: string;
  file: string;
  source: string;
  time: string;
  lat: number;
  lng: number;
  gpsSource: string;
  day?: number;
}

export interface TripGpsDay {
  index: number;
  date: string;
  count: number;
  gpsCount: number;
  bbox: [number, number, number, number];
  points: TripGpsPoint[];
}

export interface TripGpsData {
  trip: string;
  generatedAt?: string;
  sourceDir?: string;
  stats?: {
    totalPhotos: number;
    withGps: number;
    gpsRatio: number;
    gpsSource: Record<string, number>;
    byDay: Array<{ day: number; date: string; count: number; bbox: number[] }>;
    outliers: Array<{
      day: number;
      km: number;
      from: string;
      to: string;
      fromTime: string;
      toTime: string;
    }>;
  };
  days: TripGpsDay[];
}
