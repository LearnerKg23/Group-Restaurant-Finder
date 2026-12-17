export interface LatLng {
  lat: number;
  lng: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Circle2D {
  center: Point2D;
  radius: number;
}

export interface GeoCircle {
  center: LatLng;
  radiusMeters: number;
}

export type TravelMode = 'driving' | 'walking' | 'cycling';

export type AlgorithmMode = 'mec' | 'median';

export type CuisineFilter =
  | 'all'
  | 'italian'
  | 'indian'
  | 'asian'
  | 'mexican'
  | 'cafe'
  | 'fast_food';

export interface Member {
  id: string;
  name: string;
  location: LatLng;
  travelMode: TravelMode;
  updatedAt: number;
}

export interface RestaurantCandidate {
  id: string;
  name: string;
  cuisine: string;
  category: CuisineFilter;
  address?: string;
  location: LatLng;
  /** Travel duration in minutes keyed by memberId */
  etasMinutes: Record<string, number>;
  maxEta: number;
  meanEta: number;
  stdDevEta: number;
  /** 0-100 score where 100 is maximally fair and fast */
  fairnessScore: number;
  penaltyScore: number;
}

export interface Room {
  id: string;
  code: string;
  createdAt: number;
  cuisineFilter: CuisineFilter;
  algorithmMode: AlgorithmMode;
  winningPlaceId: string | null;
}

export interface VoteRecord {
  placeId: string;
  voterIds: string[];
}
