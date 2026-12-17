'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Layers, LocateFixed, Minus, Plus } from 'lucide-react';
import type { GeoCircle, LatLng, Member, RestaurantCandidate } from '@/lib/types';

interface MapViewProps {
  members: Member[];
  currentMemberId?: string;
  circle: GeoCircle | null;
  restaurants?: RestaurantCandidate[];
  selectedRestaurantId?: string | null;
  showCircle?: boolean;
  showRoutes?: boolean;
  onMapClick?: (latlng: LatLng) => void;
  onSelectRestaurant?: (id: string) => void;
}

const MEMBER_COLORS = ['#4ade80', '#eab308', '#38bdf8', '#f472b6', '#a78bfa', '#fb923c'];

export default function MapView({
  members,
  currentMemberId,
  circle,
  restaurants = [],
  selectedRestaurantId = null,
  showCircle = true,
  showRoutes = true,
  onMapClick,
  onSelectRestaurant,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const onSelectRestaurantRef = useRef(onSelectRestaurant);
  const hasAutoFittedRef = useRef(false);
  const [darkLabels, setDarkLabels] = useState(true);

  onMapClickRef.current = onMapClick;
  onSelectRestaurantRef.current = onSelectRestaurant;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [37.7749, -122.4194],
      zoom: 13,
      zoomControl: false,
    });

    const tiles = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        maxZoom: 19,
      }
    ).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    mapRef.current = map;
    tileLayerRef.current = tiles;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Switch between labeled dark tiles and minimal dark tiles
  useEffect(() => {
    if (!tileLayerRef.current) return;
    const style = darkLabels ? 'dark_all' : 'dark_nolabels';
    tileLayerRef.current.setUrl(
      `https://{s}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png`
    );
  }, [darkLabels]);

  // Sync markers, Welzl circle, center crosshair, and route lines
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    // 1. Welzl Minimum Enclosing Circle overlay
    if (showCircle && circle && circle.radiusMeters > 0) {
      L.circle([circle.center.lat, circle.center.lng], {
        radius: circle.radiusMeters,
        color: '#eab308',
        weight: 1.5,
        dashArray: '6 6',
        fillColor: '#eab308',
        fillOpacity: 0.06,
        interactive: false,
      }).addTo(group);
    }

    // 2. Optimal center marker
    if (showCircle && circle) {
      const centerIcon = L.divIcon({
        className: '',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:center;border:1.5px solid #ffffff;box-shadow:0 0 18px rgba(255,255,255,0.45);">
          <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div>
        </div>`,
      });
      L.marker([circle.center.lat, circle.center.lng], {
        icon: centerIcon,
        interactive: true,
      })
        .bindTooltip('Optimal Meeting Center', {
          direction: 'top',
          className: 'dark-tooltip',
        })
        .addTo(group);
      boundsPoints.push([circle.center.lat, circle.center.lng]);
    }

    // 3. Route lines from each member to the selected restaurant
    const selectedRestaurant = restaurants.find((r) => r.id === selectedRestaurantId);
    if (showRoutes && selectedRestaurant) {
      members.forEach((m, idx) => {
        const color = MEMBER_COLORS[idx % MEMBER_COLORS.length];
        L.polyline(
          [
            [m.location.lat, m.location.lng],
            [selectedRestaurant.location.lat, selectedRestaurant.location.lng],
          ],
          {
            color,
            weight: 2.5,
            opacity: 0.75,
            dashArray: '5 6',
            interactive: false,
          }
        ).addTo(group);
      });
    }

    // 4. Member pins with soft HUD halo
    members.forEach((m, idx) => {
      const color = MEMBER_COLORS[idx % MEMBER_COLORS.length];
      const isSelf = m.id === currentMemberId;
      const haloSize = isSelf ? 32 : 24;
      const icon = L.divIcon({
        className: '',
        iconSize: [haloSize, haloSize],
        iconAnchor: [haloSize / 2, haloSize / 2],
        html: `<div style="width:${haloSize}px;height:${haloSize}px;border-radius:9999px;background:${color}26;border:2px solid ${color};display:flex;align-items:center;justify-content:center;box-shadow:0 0 16px ${color}66;">
          <div style="width:8px;height:8px;border-radius:9999px;background:${color};"></div>
        </div>`,
      });

      L.marker([m.location.lat, m.location.lng], { icon })
        .bindTooltip(
          `${m.name}${isSelf ? ' (You)' : ''} · ${m.travelMode}`,
          { direction: 'top', className: 'dark-tooltip' }
        )
        .addTo(group);

      boundsPoints.push([m.location.lat, m.location.lng]);
    });

    // 5. Restaurant markers
    restaurants.forEach((r, idx) => {
      const isSelected = r.id === selectedRestaurantId;
      const bg = isSelected ? '#4ade80' : '#18181b';
      const fg = isSelected ? '#09090b' : '#f4f4f5';
      const border = isSelected ? '#ffffff' : '#52525b';
      const icon = L.divIcon({
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9px;background:${bg};color:${fg};border:1.5px solid ${border};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;box-shadow:0 4px 14px rgba(0,0,0,0.65);cursor:pointer;">
          ${idx + 1}
        </div>`,
      });

      const marker = L.marker([r.location.lat, r.location.lng], { icon })
        .bindTooltip(`${r.name} · ${r.fairnessScore}% Fair`, {
          direction: 'top',
          className: 'dark-tooltip',
        })
        .addTo(group);

      marker.on('click', () => {
        onSelectRestaurantRef.current?.(r.id);
      });

      boundsPoints.push([r.location.lat, r.location.lng]);
    });

    // Auto-fit once when initial points appear
    if (boundsPoints.length > 0 && !hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14);
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [70, 70], maxZoom: 15 });
      }
    }
  }, [members, currentMemberId, circle, restaurants, selectedRestaurantId, showCircle, showRoutes]);

  const handleRecenterCircle = () => {
    const map = mapRef.current;
    if (!map) return;
    if (members.length > 1) {
      const bounds = L.latLngBounds(members.map((m) => [m.location.lat, m.location.lng]));
      map.fitBounds(bounds, { padding: [80, 80], maxZoom: 15 });
    } else if (circle) {
      map.setView([circle.center.lat, circle.center.lng], 14);
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-zinc-800/90 bg-[#0f0f11]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-right HUD compass / MEC lock indicator */}
      {circle && (
        <div className="pointer-events-none absolute right-4 top-4 z-[400] hidden sm:flex flex-col items-center justify-center rounded-full border border-zinc-700/70 bg-zinc-950/85 p-3 backdrop-blur-md shadow-2xl h-20 w-20">
          <span className="text-[9px] uppercase tracking-widest text-zinc-500">MEC</span>
          <span className="text-xs font-semibold text-emerald-400">
            {circle.radiusMeters >= 1000
              ? `${(circle.radiusMeters / 1000).toFixed(1)} km`
              : `${Math.round(circle.radiusMeters)} m`}
          </span>
          <span className="text-[9px] text-zinc-400">Radius</span>
        </div>
      )}

      {/* Right-edge floating vertical toolbar */}
      <div className="absolute bottom-10 right-4 z-[400] flex flex-col gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-950/90 p-1.5 backdrop-blur-md shadow-xl">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
        >
          <Minus className="h-4 w-4" />
        </button>
        <div className="my-0.5 h-px bg-zinc-800" />
        <button
          type="button"
          onClick={handleRecenterCircle}
          aria-label="Center map on group"
          title="Fit group in view"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-emerald-400"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (circle && mapRef.current) {
              mapRef.current.setView([circle.center.lat, circle.center.lng], 14);
            }
          }}
          aria-label="Focus optimal center"
          title="Focus Welzl center"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-amber-400"
        >
          <Crosshair className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setDarkLabels((prev) => !prev)}
          aria-label="Toggle map labels"
          title="Toggle street labels"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
        >
          <Layers className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom map hint bar */}
      <div className="pointer-events-none absolute bottom-3 left-4 right-16 z-[400] flex items-center justify-between text-[11px] text-zinc-400">
        <span className="rounded-lg bg-zinc-950/75 px-2.5 py-1 backdrop-blur-sm border border-zinc-800/80">
          Click map to set or move pin · Scroll to zoom
        </span>
      </div>
    </div>
  );
}
