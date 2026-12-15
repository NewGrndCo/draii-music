import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, GeoJSON, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { Globe2, ChevronRight, ArrowLeft } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import './geographic-map.css';
import { flagEmoji, toCountryCode, countryName } from '../lib/countries';
import { countryPoint, listenPoint, regionPoint } from '../lib/geography';

import worldBoundaries from '../assets/world-110m.geojson?raw';
import type { FeatureCollection } from 'geojson';

const countries: FeatureCollection = JSON.parse(worldBoundaries);
const RECENT_WINDOW_MS = 48 * 60 * 60 * 1000;
const boundaryStyle = { color: '#81729c', weight: 0.7, fillColor: '#524963', fillOpacity: 1 };

type Listen = {
  created_at?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type FocusTarget = {
  coords: [number, number]; // [lng, lat] (kept for API compatibility with Analytics.tsx)
  zoom: number;
  label: string;
  aggregate?: boolean;
} | null;

interface Props {
  listens: Listen[];
  compact?: boolean;
  focus?: FocusTarget;
  onClearFocus?: () => void;
}

type Level = 'world' | 'country' | 'region';

type Aggregate = { n: number; latSum: number; lngSin: number; lngCos: number; geoN: number; latestListenAt: number };
type Point = [number, number];
type NamedAggregate = [string, Aggregate];

const groupWithCoords = <T extends Listen>(arr: T[], keyFn: (x: T) => string | null, loadedAt: number) => {
  const map = new Map<string, Aggregate>();
  arr.forEach((listen) => {
    const key = keyFn(listen)?.trim();
    if (!key) return;
    const row = map.get(key) ?? { n: 0, latSum: 0, lngSin: 0, lngCos: 0, geoN: 0, latestListenAt: -Infinity };
    row.n += 1;
    const playedAt = listen.created_at ? Date.parse(listen.created_at) : NaN;
    if (Number.isFinite(playedAt) && playedAt <= loadedAt) {
      row.latestListenAt = Math.max(row.latestListenAt, playedAt);
    }
    const point = listenPoint(listen);
    if (point) {
      const [lat, lng] = point;
      row.latSum += lat;
      row.lngSin += Math.sin(lng * Math.PI / 180);
      row.lngCos += Math.cos(lng * Math.PI / 180);
      row.geoN += 1;
    }
    map.set(key, row);
  });
  return map;
};

const byCount = (groups: Map<string, Aggregate>) => [...groups].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
const recordedCenter = (row?: Aggregate): Point | null => (
  row?.geoN ? [row.latSum / row.geoN, Math.atan2(row.lngSin, row.lngCos) * 180 / Math.PI] : null
);

// Convert react-simple-maps zoom (1=world, 4=country, 6=region, 8=city) → Leaflet zoom
const toLeafletZoom = (rsmZoom: number) => {
  if (rsmZoom <= 1) return 2;
  if (rsmZoom <= 3) return 4;
  if (rsmZoom <= 4) return 5;
  if (rsmZoom <= 6) return 7;
  if (rsmZoom <= 8) return 10;
  return 11;
};

// Imperative view-controller: flies the map whenever target changes
const ViewController: React.FC<{ center: [number, number]; zoom: number }> = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  useEffect(() => {
    map.flyTo(center, zoom, { duration: 0.8 });
  }, [map, center[0], center[1], zoom]);
  return null;
};

const GeographicMap: React.FC<Props> = ({ listens, compact = false, focus, onClearFocus }) => {
  const [level, setLevel] = useState<Level>('world');
  const [country, setCountry] = useState<string | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const loadedAt = useMemo(() => Date.now(), [listens]);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, []);
  const isRecent = (row: Aggregate) => !compact && row.latestListenAt >= Math.max(now, loadedAt) - RECENT_WINDOW_MS;

  const normalised = useMemo(
    () => listens.map((l) => ({ ...l, code: toCountryCode(l.country) })),
    [listens],
  );

  const countryAgg = useMemo(
    () => groupWithCoords(normalised, (l) => l.code, loadedAt),
    [normalised, loadedAt],
  );
  const regionAgg = useMemo(
    () => groupWithCoords(normalised.filter((l) => l.code === country), (l) => l.region || null, loadedAt),
    [normalised, country, loadedAt],
  );
  const cityAgg = useMemo(
    () => groupWithCoords(
      normalised.filter((l) => l.code === country && (l.region?.trim() || null) === region),
      (l) => l.city || null,
      loadedAt,
    ),
    [normalised, country, region, loadedAt],
  );

  const topCountries = useMemo(() => byCount(countryAgg), [countryAgg]);
  const topRegions = useMemo(() => byCount(regionAgg), [regionAgg]);
  const topCities = useMemo(() => byCount(cityAgg), [cityAgg]);
  const noCountry = normalised.reduce((total, listen) => total + (listen.code ? 0 : 1), 0);

  const countryCenter = country ? countryPoint(country) ?? recordedCenter(countryAgg.get(country)) : null;
  const regionCenter = country && region ? regionPoint(country, region) ?? recordedCenter(regionAgg.get(region)) : null;
  const view = (() => {
    if (focus) {
      const [lng, lat] = focus.coords;
      return { center: [lat, lng] as Point, zoom: toLeafletZoom(focus.zoom) };
    }
    if (level === 'region' && regionCenter) return { center: regionCenter, zoom: 6 };
    if (level !== 'world' && countryCenter) return { center: countryCenter, zoom: 4 };
    return { center: [20, 0] as Point, zoom: compact ? 0 : 1 };
  })();

  const goWorld = () => { setLevel('world'); setCountry(null); setRegion(null); onClearFocus?.(); };
  const goCountry = (code: string) => { setCountry(code); setRegion(null); setLevel('country'); onClearFocus?.(); };
  const goRegion = (regionName: string) => { setRegion(regionName); setLevel('region'); onClearFocus?.(); };
  const current: NamedAggregate[] = level === 'world' ? topCountries : level === 'country' ? topRegions : topCities;
  const labelFor = (key: string) => level === 'world' ? countryName(key) : key;
  const drillDown = (key: string) => level === 'world' ? () => goCountry(key)
    : level === 'country' ? () => goRegion(key) : undefined;
  const markers = current.flatMap(([key, row]) => {
    const recorded = recordedCenter(row);
    const fallback = level === 'world' ? countryPoint(key) : level === 'country' && country ? regionPoint(country, key) : null;
    const pos = recorded ?? fallback;
    return pos ? [{ key, pos, label: labelFor(key), row, aggregate: !recorded, onClick: drillDown(key) }] : [];
  });
  const visible = focus ? [] : markers.slice(0, level === 'country' ? 30 : 50);
  const max = Math.max(1, ...visible.map((marker) => marker.row.n));
  const list = current.slice(0, 12).map(([key, row]) => ({
    key, n: row.n, label: labelFor(key), recent: isRecent(row), flag: level === 'world' ? flagEmoji(key) : undefined, onClick: drillDown(key),
  }));

  const breadcrumb = (
    <div className="flex items-center gap-1.5 text-xs text-white/55 flex-wrap">
      <button onClick={goWorld} className="hover:text-white transition">World</button>
      {country && (
        <>
          <ChevronRight className="h-3 w-3" />
          <button onClick={() => { setLevel('country'); setRegion(null); onClearFocus?.(); }} className="hover:text-white transition flex items-center gap-1">
            <span>{flagEmoji(country)}</span>{countryName(country)}
          </button>
        </>
      )}
      {region && (
        <>
          <ChevronRight className="h-3 w-3" />
          <span className="text-white/85">{region}</span>
        </>
      )}
      {focus && (
        <>
          <ChevronRight className="h-3 w-3" />
          <span className="text-white/85">{focus.label}</span>
        </>
      )}
    </div>
  );

  return (
    <div className="admin-glass rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <h3 className="font-display text-base font-semibold flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-purple-300" /> Geographic listenership
          </h3>
          {(level !== 'world' || focus) && (
            <button
              onClick={goWorld}
              className="text-xs flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-white/70"
            >
              <ArrowLeft className="h-3 w-3" /> World
            </button>
          )}
        </div>
        <span className="text-xs text-white/55">{countryAgg.size} {countryAgg.size === 1 ? "country" : "countries"}</span>
      </div>

      {(!compact || country) && <div className="mb-3">{breadcrumb}</div>}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/65">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full border border-pink-300 bg-fuchsia-500/70" /> Recorded area</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full border border-dashed border-violet-300" /> Country/region total</span>
        {!compact && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full border-2 border-sky-300" /> Listen in the past 48 hours</span>}
        {!compact && <span>Dots represent approximate areas, not exact listener locations.</span>}
      </div>
      {!focus && (
        <p role="status" className="mb-2 text-xs text-white/60">
          {current.length > 0 && visible.length === 0
            ? 'These locations are listed below, but there is not enough detail to place dots at this level.'
            : current.length > 0 && visible.length < current.length
              ? `Showing ${visible.length} of ${current.length} locations on the map.` : null}
          {level === 'world' && noCountry > 0 && ` ${noCountry.toLocaleString()} ${noCountry === 1 ? 'event lacks' : 'events lack'} a recognized country.`}
        </p>
      )}
      <div className={compact ? 'grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]' : ''}>

      <div className="relative rounded-xl overflow-hidden border border-white/5" style={{ height: compact ? 168 : 460 }}>
        <MapContainer
          center={view.center}
          zoom={view.zoom}
          minZoom={0}
          maxZoom={14}
          scrollWheelZoom={!compact}
          maxBounds={[[-85, -180], [85, 180]]}
          maxBoundsViscosity={1}
          style={{ height: '100%', width: '100%', background: '#151221' }}
        >
          <GeoJSON data={countries} interactive={false} style={boundaryStyle} attribution="Natural Earth" />
          <ViewController center={view.center} zoom={view.zoom} />
          {focus && (
            <CircleMarker center={[focus.coords[1], focus.coords[0]]} radius={9} pathOptions={{
              color: focus.aggregate ? '#c4b5fd' : '#f9a8d4',
              dashArray: focus.aggregate ? '3 3' : undefined, fillOpacity: focus.aggregate ? 0.1 : 0.55,
            }}>
              <Tooltip>{focus.label} · {focus.aggregate ? 'area reference' : 'approximate live area'}</Tooltip>
            </CircleMarker>
          )}
          {visible.map((m) => {
            const radius = (compact ? 3 : 5) + Math.sqrt(m.row.n / max) * (compact ? 5 : 16);
            const recent = isRecent(m.row);
            return (
              <React.Fragment key={m.key}>
                {recent && (
                  <CircleMarker center={m.pos} radius={radius + 4} interactive={false} className="geo-recent-ring"
                    pathOptions={{ color: '#7dd3fc', weight: 2, fill: false }} />
                )}
                <CircleMarker
                  center={m.pos}
                  radius={radius}
                  pathOptions={{
                    color: m.aggregate ? '#c4b5fd' : '#f9a8d4',
                    weight: m.aggregate ? 2 : 1.3,
                    dashArray: m.aggregate ? '3 3' : undefined,
                    fillColor: m.aggregate ? '#a78bfa' : '#d946ef',
                    fillOpacity: m.aggregate ? 0.15 : 0.65,
                  }}
                  eventHandlers={m.onClick ? { click: m.onClick } : undefined}
                >
                  <Tooltip direction="top" offset={[0, -4]} opacity={1}>
                    <div style={{ fontWeight: 600 }}>{m.label}</div>
                    <div style={{ opacity: 0.7 }}>
                      {m.row.n.toLocaleString()} recorded {m.row.n === 1 ? 'event' : 'events'}
                    </div>
                    {recent && <div>Listen in the past 48 hours</div>}
                    <div>{m.aggregate ? 'Approximate area reference' : `Based on ${m.row.geoN.toLocaleString()} recorded ${m.row.geoN === 1 ? 'location' : 'locations'}`}</div>
                  </Tooltip>
                </CircleMarker>
              </React.Fragment>
            );
          })}
        </MapContainer>
      </div>

      {list.length === 0 ? (
        <div className="text-sm text-white/45 py-6 text-center">
          {level === 'country'
            ? 'No state or region was recorded for this country.'
            : level === 'region'
              ? 'No city was recorded for this region.'
              : 'No data at this level yet.'}
        </div>
      ) : (
        <ul aria-label="Recorded locations" className={compact ? "space-y-1 max-h-44 overflow-auto" : "grid grid-cols-2 md:grid-cols-4 gap-2 mt-4"}>
          {list.map((row) => (
            <li key={row.key}>
            <button
              onClick={row.onClick}
              disabled={!row.onClick}
              className={`w-full flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-2 text-xs transition ${
                row.onClick ? 'hover:bg-white/[0.09] cursor-pointer' : 'cursor-default'
              }`}
            >
              <span className="text-white/80 font-medium flex items-center gap-1.5 truncate">
                {row.flag && <span className="text-base leading-none">{row.flag}</span>}
                <span className="truncate">{row.label}</span>
                {row.recent && <span className="text-sky-300 shrink-0" aria-label="Listen in the past 48 hours">48h</span>}
              </span>
              <span className="tabular-nums text-white/85 ml-2">{row.n.toLocaleString()}</span>
            </button>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
};

export default GeographicMap;
