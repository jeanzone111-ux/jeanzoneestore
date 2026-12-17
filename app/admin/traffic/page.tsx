'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Globe, TrendingUp, ShoppingBag, MapPin, Download, Loader2 } from '@/components/common/Icons';
import { formatPrice } from '@/lib/utils/whatsapp';
import { KNOWN_CITIES } from '@/lib/traffic/cities';
import dynamic from 'next/dynamic';
import { createClient } from '@/lib/supabase/client';

const TrafficMap = dynamic(() => import('./MapView'), { ssr: false });

interface TrafficData {
  liveCount: number;
  totalVisitors: number;
  totalPageviews: number;
  countries: { code: string; name: string; visitors: number; pageviews: number; percent: number }[];
  cities: { city: string; country: string; visitors: number }[];
  orderCities: { city: string; country: string; orders: number; revenue: number }[];
}

function getCountryFlag(code: string): string {
  if (!code || code.length !== 2) return '';
  return code
    .toUpperCase()
    .split('')
    .map(c => String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65))
    .join('');
}

function exportCSV(data: TrafficData | null) {
  if (!data) return;
  const rows: string[] = ['Type,City/Country,Visitors/Orders,Revenue'];
  for (const c of data.countries) {
    rows.push(`Country,${c.name},${c.visitors},`);
  }
  for (const c of data.cities) {
    rows.push(`City,${c.city},${c.visitors},`);
  }
  for (const oc of data.orderCities) {
    rows.push(`Order,${oc.city},${oc.orders},${oc.revenue}`);
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `traffic-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function TrafficPage() {
  const [data, setData] = useState<TrafficData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState('24h');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<{
    city: string;
    lat: number;
    lng: number;
    zoom?: number;
    timestamp: number;
  } | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleCityClick = useCallback((cityName: string) => {
    const coords = KNOWN_CITIES[cityName];
    if (!coords) return;
    setMapFocusTarget({
      city: cityName,
      lat: coords.lat,
      lng: coords.lng,
      zoom: 20,
      timestamp: Date.now(),
    });
    const mapEl = document.getElementById('traffic-map-card');
    if (mapEl) {
      mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const isCustom = range === 'custom' && customStart && customEnd;
      const qs = isCustom
        ? `start=${customStart}&end=${customEnd}`
        : `range=${range}`;
      const res = await fetch(`/api/admin/traffic?${qs}`);
      const json = await res.json();
      setData(json);
      setLastUpdated(new Date());
    } catch {
      // Silently fail — keep last data
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd]);

  useEffect(() => {
    fetchData();
    intervalRef.current = setInterval(fetchData, 30000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchData();
        if (intervalRef.current) clearInterval(intervalRef.current);
        intervalRef.current = setInterval(fetchData, 30000);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Realtime: refresh the moment a new order lands so it appears on the
    // Orders-by-City table + map markers immediately (no 30s poll wait).
    const supabase = createClient();
    const channel = supabase
      .channel('traffic-orders-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => { fetchData(); }
      )
      .subscribe();

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

  const visitorDotMap = new Map<string, number>();
  if (data) {
    for (const c of data.cities) {
      const coords = KNOWN_CITIES[c.city];
      if (coords) visitorDotMap.set(c.city, (visitorDotMap.get(c.city) || 0) + c.visitors);
    }
  }

  const visitorDots = Array.from(visitorDotMap.entries()).map(([city, count]) => {
    const coords = KNOWN_CITIES[city];
    return { city, lat: coords.lat, lng: coords.lng, count };
  });

  const orderDotMap = new Map<string, { count: number; revenue: number }>();
  if (data) {
    for (const oc of data.orderCities) {
      const coords = KNOWN_CITIES[oc.city];
      if (coords) {
        const prev = orderDotMap.get(oc.city) || { count: 0, revenue: 0 };
        orderDotMap.set(oc.city, {
          count: prev.count + oc.orders,
          revenue: prev.revenue + (oc.revenue || 0),
        });
      }
    }
  }

  const orderDots = Array.from(orderDotMap.entries()).map(([city, info]) => {
    const coords = KNOWN_CITIES[city];
    return {
      city,
      lat: coords.lat,
      lng: coords.lng,
      count: info.count,
      revenue: info.revenue,
      type: 'order' as const,
    };
  });

  const ranges = [
    { key: '1h', label: '1h' },
    { key: '24h', label: '24h' },
    { key: '7d', label: '7d' },
    { key: '30d', label: '30d' },
    { key: '90d', label: '3M' },
  ];

  const todayIso = new Date().toISOString().split('T')[0];
  const floorIso = new Date(Date.now() - 90 * 86400000).toISOString().split('T')[0];

  const [countriesLimit, setCountriesLimit] = useState(6);
  const [citiesLimit, setCitiesLimit] = useState(8);
  const [orderCitiesLimit, setOrderCitiesLimit] = useState(8);

  const displayedCountries = (data?.countries || []).slice(0, countriesLimit);
  const displayedCities = (data?.cities || []).slice(0, citiesLimit);
  const displayedOrderCities = (data?.orderCities || []).slice(0, orderCitiesLimit);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-500/10 flex items-center justify-center">
            <Globe className="h-5 w-5 text-indigo-500" />
          </div>
          <div>
            <h1 className="text-lg font-black text-gray-900 dark:text-white">Traffic & Visitors</h1>
            <p className="text-xs text-gray-500 font-semibold">Real-time visitor locations and order cities</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => exportCSV(data)}
            disabled={!data || loading}
            className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all bg-white dark:bg-[#16162a] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
            title="Export CSV"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          {ranges.map(r => (
            <button
              key={r.key}
              onClick={() => { if (loading) return; setRange(r.key); setLoading(true); }}
              disabled={loading}
              aria-busy={(loading && range === r.key) || undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${
                range === r.key
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white dark:bg-[#16162a] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              {loading && range === r.key && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {r.label}
            </button>
          ))}
          <div className="flex items-center gap-1.5 pl-1.5 border-l border-gray-200 dark:border-gray-800">
            <input
              type="date"
              value={customStart}
              min={floorIso}
              max={customEnd || todayIso}
              disabled={loading}
              onChange={(e) => {
                if (loading) return;
                setCustomStart(e.target.value);
                if (customEnd) { setRange('custom'); setLoading(true); }
              }}
              style={{ borderWidth: 0 }}
              className="px-2 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-[#16162a] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <span className="text-xs text-gray-400">—</span>
            <input
              type="date"
              value={customEnd}
              min={customStart || floorIso}
              max={todayIso}
              disabled={loading}
              onChange={(e) => {
                if (loading) return;
                setCustomEnd(e.target.value);
                if (customStart) { setRange('custom'); setLoading(true); }
              }}
              style={{ borderWidth: 0 }}
              className="px-2 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-[#16162a] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="animate-pulse space-y-6">
          <div className="h-48 bg-gray-200 dark:bg-gray-700 rounded-2xl" />
          <div className="grid grid-cols-2 gap-4">
            <div className="h-32 bg-gray-200 dark:bg-gray-700 rounded-2xl" />
            <div className="h-32 bg-gray-200 dark:bg-gray-700 rounded-2xl" />
          </div>
        </div>
      ) : (
        <>
          {/* Map + Stats */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div id="traffic-map-card" className="lg:col-span-2 bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs overflow-hidden" style={{ minHeight: 500 }}>
              <TrafficMap
                visitorDots={visitorDots}
                orderDots={orderDots}
                countries={data?.countries || []}
                height={500}
                liveCount={data?.liveCount ?? 0}
                rangeLabel={range === 'custom' ? 'Custom' : range}
                focusTarget={mapFocusTarget}
              />
            </div>

            <div className="space-y-4">
              <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-5 space-y-4">
                <h3 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-indigo-500" />
                  Live Overview
                </h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-800">
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-gray-500">Live Now</span>
                      <span className="text-[10px] text-gray-400 font-medium">Past 30 mins</span>
                    </div>
                    <span className="text-sm font-black text-emerald-500 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      ~{Math.max(0, data?.liveCount ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-800">
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-gray-500">Total Visitors</span>
                      <span className="text-[10px] text-gray-400 font-medium">{range === 'custom' ? 'Custom period' : range}</span>
                    </div>
                    <span className="text-sm font-black text-gray-900 dark:text-white">{data?.totalVisitors ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-800">
                    <span className="text-xs font-semibold text-gray-500">Pageviews</span>
                    <span className="text-sm font-black text-gray-900 dark:text-white">{data?.totalPageviews ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-xs font-semibold text-gray-500">Top City</span>
                    <span className="text-sm font-black text-gray-900 dark:text-white">
                      {data?.cities?.[0] ? `${data.cities[0].city} (${data.cities[0].visitors})` : '—'}
                    </span>
                  </div>
                </div>
                {lastUpdated && (
                  <p className="text-[10px] text-gray-400 font-medium text-center">
                    Last updated: {lastUpdated.toLocaleTimeString()}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Countries + Cities */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-gray-400" />
                  <h3 className="text-sm font-black text-gray-900 dark:text-white">Countries</h3>
                </div>
                {data?.countries && data.countries.length > 0 && (
                  <span className="text-[11px] font-bold text-gray-400">
                    {data.countries.length} total
                  </span>
                )}
              </div>
              {data?.countries && data.countries.length > 0 ? (
                <>
                  <div className="space-y-2">
                    {displayedCountries.map(c => (
                      <div key={c.code} className="flex items-center gap-3 py-1.5">
                        <span className="text-lg">{getCountryFlag(c.code)}</span>
                        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 w-28 truncate">{c.name}</span>
                        <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${c.percent}%` }} />
                        </div>
                        <span className="text-xs font-bold text-gray-900 dark:text-white w-10 text-right">{c.visitors}</span>
                        <span className="text-[11px] text-gray-400 w-8 text-right">{c.percent}%</span>
                      </div>
                    ))}
                  </div>

                  {data.countries.length > 6 && (
                    <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
                      <span className="text-gray-400 font-semibold text-[11px]">
                        Showing {Math.min(countriesLimit, data.countries.length)} of {data.countries.length}
                      </span>
                      <div className="flex items-center gap-2">
                        {data.countries.length > countriesLimit && (
                          <button
                            type="button"
                            onClick={() => setCountriesLimit(prev => prev + 10)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-all cursor-pointer"
                          >
                            Load More (+{Math.min(10, data.countries.length - countriesLimit)})
                          </button>
                        )}
                        {countriesLimit > 6 && (
                          <button
                            type="button"
                            onClick={() => setCountriesLimit(6)}
                            className="px-2 py-1 rounded-lg text-[11px] font-semibold text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-all cursor-pointer"
                          >
                            Show Less
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-8 text-center text-xs text-gray-400">No country data yet</div>
              )}
            </div>

            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-gray-400" />
                  <h3 className="text-sm font-black text-gray-900 dark:text-white">Cities</h3>
                </div>
                {data?.cities && data.cities.length > 0 && (
                  <span className="text-[11px] font-bold text-gray-400">
                    {data.cities.length} total
                  </span>
                )}
              </div>
              {data?.cities && data.cities.length > 0 ? (
                <>
                  <div className="space-y-1.5">
                    {displayedCities.map((c, i) => {
                      const hasCoords = Boolean(KNOWN_CITIES[c.city]);
                      return (
                        <div
                          key={i}
                          onClick={() => hasCoords && handleCityClick(c.city)}
                          className={`flex items-center gap-3 py-1.5 px-2 rounded-xl transition-all ${
                            hasCoords ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-white/5 group' : ''
                          }`}
                          title={hasCoords ? `Click to zoom map directly into ${c.city}` : undefined}
                        >
                          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex-1 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 flex items-center gap-1.5">
                            <span>{c.city}</span>
                            {hasCoords && (
                              <span className="text-[9px] font-bold text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity">
                                ⌖ Zoom
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-gray-400 font-medium uppercase">{c.country}</span>
                          <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden max-w-[80px]">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, c.visitors * 5)}%` }} />
                          </div>
                          <span className="text-xs font-bold text-gray-900 dark:text-white w-8 text-right">{c.visitors}</span>
                        </div>
                      );
                    })}
                  </div>

                  {data.cities.length > 8 && (
                    <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
                      <span className="text-gray-400 font-semibold text-[11px]">
                        Showing {Math.min(citiesLimit, data.cities.length)} of {data.cities.length}
                      </span>
                      <div className="flex items-center gap-2">
                        {data.cities.length > citiesLimit && (
                          <button
                            type="button"
                            onClick={() => setCitiesLimit(prev => prev + 10)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-all cursor-pointer"
                          >
                            Load More (+{Math.min(10, data.cities.length - citiesLimit)})
                          </button>
                        )}
                        {citiesLimit > 8 && (
                          <button
                            type="button"
                            onClick={() => setCitiesLimit(8)}
                            className="px-2 py-1 rounded-lg text-[11px] font-semibold text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-all cursor-pointer"
                          >
                            Show Less
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-8 text-center text-xs text-gray-400">No city data yet</div>
              )}
            </div>
          </div>

          {/* Orders by City */}
          <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-gray-400" />
                <h3 className="text-sm font-black text-gray-900 dark:text-white">Orders by City</h3>
              </div>
              {data?.orderCities && data.orderCities.length > 0 && (
                <span className="text-[11px] font-bold text-gray-400">
                  {data.orderCities.length} cities
                </span>
              )}
            </div>
            {data?.orderCities && data.orderCities.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-gray-100 dark:border-gray-800 text-[10px] font-black uppercase tracking-wider text-gray-400">
                        <th className="py-3">City</th>
                        <th className="py-3 text-right">Orders</th>
                        <th className="py-3 text-right">Revenue</th>
                        <th className="py-3 text-right">Avg Order Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50 font-semibold text-gray-700 dark:text-gray-300">
                      {displayedOrderCities.map((c, i) => {
                        const hasCoords = Boolean(KNOWN_CITIES[c.city]);
                        return (
                          <tr
                            key={i}
                            onClick={() => hasCoords && handleCityClick(c.city)}
                            className={`hover:bg-gray-50/50 dark:hover:bg-white/5 transition-colors ${
                              hasCoords ? 'cursor-pointer group' : ''
                            }`}
                            title={hasCoords ? `Click to zoom map directly into ${c.city}` : undefined}
                          >
                            <td className={`py-3 font-bold ${c.city === 'Unknown' ? 'text-gray-400 italic' : 'text-gray-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400'}`}>
                              <div className="flex items-center gap-1.5">
                                <span>{c.city}</span>
                                {hasCoords && (
                                  <span className="text-[9px] font-bold text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity">
                                    ⌖
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 text-right font-bold">{c.orders}</td>
                            <td className="py-3 text-right font-black text-gray-900 dark:text-white">{formatPrice(c.revenue, 'Rs.')}</td>
                            <td className="py-3 text-right text-gray-500">{formatPrice(c.orders > 0 ? c.revenue / c.orders : 0, 'Rs.')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {data.orderCities.length > 8 && (
                  <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
                    <span className="text-gray-400 font-semibold text-[11px]">
                      Showing {Math.min(orderCitiesLimit, data.orderCities.length)} of {data.orderCities.length} cities
                    </span>
                    <div className="flex items-center gap-2">
                      {data.orderCities.length > orderCitiesLimit && (
                        <button
                          type="button"
                          onClick={() => setOrderCitiesLimit(prev => prev + 10)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-500/10 hover:bg-orange-100 dark:hover:bg-orange-500/20 transition-all cursor-pointer"
                        >
                          Load More (+{Math.min(10, data.orderCities.length - orderCitiesLimit)})
                        </button>
                      )}
                      {orderCitiesLimit > 8 && (
                        <button
                          type="button"
                          onClick={() => setOrderCitiesLimit(8)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-all cursor-pointer"
                        >
                          Show Less
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-8 text-center text-xs text-gray-400">No orders yet</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
