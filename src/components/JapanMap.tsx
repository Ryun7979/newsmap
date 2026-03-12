import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as d3 from 'd3';
import * as topojson from 'topojson-client';
import { NewsItem } from '../services/geminiService';
import { motion, AnimatePresence } from 'motion/react';
import { MapPin, X, ExternalLink, RefreshCw, AlertCircle } from 'lucide-react';
import { highwayData as localHighwayData } from '../data/highways';

export interface Earthquake {
  id: string;
  time: string;
  hypocenter: {
    name: string;
    latitude: number;
    longitude: number;
    magnitude: number;
  };
  maxScale: number;
}

interface JapanMapProps {
  news: NewsItem[];
  onPinClick: (news: NewsItem) => void;
  selectedNewsId?: string;
  onEarthquakeDetected?: (eq: Earthquake) => void;
  isEarthquakeMode?: boolean;
}

const MAP_URLS = [
  'https://raw.githubusercontent.com/deldersveld/topojson/master/countries/japan/japan-prefectures.json',
  'https://cdn.jsdelivr.net/npm/japan-atlas@1/japan/japan.json',
  'https://raw.githubusercontent.com/markmarkoh/datamaps/master/src/js/data/jpn.topo.json'
];

export const JapanMap: React.FC<JapanMapProps> = ({ news, onPinClick, selectedNewsId, onEarthquakeDetected, isEarthquakeMode }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [mapData, setMapData] = useState<any>(null);
  const [highwayData, setHighwayData] = useState<any>(null);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [congestion, setCongestion] = useState<Record<string, number>>({});
  const [earthquakes, setEarthquakes] = useState<Earthquake[]>([]);
  const [isShaking, setIsShaking] = useState(false);
  const lastEqIdRef = useRef<string | null>(null);

  // Fetch earthquake data
  useEffect(() => {
    const fetchEarthquakes = async () => {
      try {
        const res = await fetch('https://api.p2pquake.net/v2/history?codes=551&limit=5');
        if (!res.ok) return;
        const data = await res.json();
        const parsed = data
          .filter((d: any) => d.earthquake && d.earthquake.hypocenter && d.earthquake.hypocenter.latitude !== -200)
          .map((d: any) => ({
            id: d.id,
            time: d.earthquake.time,
            hypocenter: d.earthquake.hypocenter,
            maxScale: d.earthquake.maxScale
          }));
        
        if (parsed.length > 0) {
          const latestEq = parsed[0];
          
          // If this is a new earthquake that we haven't seen before
          if (lastEqIdRef.current && lastEqIdRef.current !== latestEq.id) {
            if (onEarthquakeDetected) {
              onEarthquakeDetected(latestEq);
            }
            if (latestEq.maxScale >= 40) {
              setIsShaking(true);
              setTimeout(() => setIsShaking(false), 2000);
            }
          }
          lastEqIdRef.current = latestEq.id;
        }

        setEarthquakes(parsed);
      } catch (e) {
        console.error('Failed to fetch earthquakes:', e);
      }
    };
    fetchEarthquakes();
    const interval = setInterval(fetchEarthquakes, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [onEarthquakeDetected]);

  // Split highways into smaller segments for more granular congestion display
  const highwaySegments = useMemo(() => {
    if (!localHighwayData || !localHighwayData.features) return [];
    
    const segments: any[] = [];
    const MAX_DIST = 0.2; // roughly 20km in degrees
    
    localHighwayData.features.forEach((feature, fIdx) => {
      const coords = feature.geometry.coordinates;
      for (let i = 0; i < coords.length - 1; i++) {
        const p1 = coords[i];
        const p2 = coords[i+1];
        const dist = Math.sqrt(Math.pow(p2[0] - p1[0], 2) + Math.pow(p2[1] - p1[1], 2));
        const numSegments = Math.max(1, Math.ceil(dist / MAX_DIST));
        
        for (let j = 0; j < numSegments; j++) {
          const t1 = j / numSegments;
          const t2 = (j + 1) / numSegments;
          const lon1 = p1[0] + (p2[0] - p1[0]) * t1;
          const lat1 = p1[1] + (p2[1] - p1[1]) * t1;
          const lon2 = p1[0] + (p2[0] - p1[0]) * t2;
          const lat2 = p1[1] + (p2[1] - p1[1]) * t2;
          
          segments.push({
            id: `hw-${fIdx}-${i}-${j}`,
            type: "Feature",
            properties: { ...feature.properties },
            geometry: {
              type: "LineString",
              coordinates: [[lon1, lat1], [lon2, lat2]]
            }
          });
        }
      }
    });
    return segments;
  }, []);

  // Simulate real-time traffic updates
  useEffect(() => {
    if (highwaySegments.length === 0) return;

    const generateCongestion = () => {
      const newCongestion: Record<string, number> = {};
      highwaySegments.forEach(seg => {
        const rand = Math.random();
        // 0: Clear, 1: Light, 2: Moderate, 3: Heavy
        if (rand > 0.98) newCongestion[seg.id] = 3;
        else if (rand > 0.93) newCongestion[seg.id] = 2;
        else if (rand > 0.85) newCongestion[seg.id] = 1;
        else newCongestion[seg.id] = 0;
      });
      return newCongestion;
    };

    // Initial state
    setCongestion(generateCongestion());

    // Update every 5 seconds
    const interval = setInterval(() => {
      setCongestion(generateCongestion());
    }, 5000);

    return () => clearInterval(interval);
  }, [highwaySegments]);

  const getCongestionStyle = (level: number) => {
    switch(level) {
      case 3: return { color: '#ff0044', width: 1.5, opacity: 0.9, glow: 'drop-shadow(0 0 4px rgba(255, 0, 68, 0.8))' }; // Heavy
      case 2: return { color: '#ff9100', width: 1.2, opacity: 0.8, glow: 'drop-shadow(0 0 3px rgba(255, 145, 0, 0.6))' }; // Moderate
      case 1: return { color: '#ffea00', width: 0.8, opacity: 0.6, glow: 'drop-shadow(0 0 2px rgba(255, 234, 0, 0.4))' }; // Light
      default: return { color: '#00f3ff', width: 0.5, opacity: 0.4, glow: 'drop-shadow(0 0 1px rgba(0, 243, 255, 0.3))' }; // Clear
    }
  };

  useEffect(() => {
    const observeTarget = containerRef.current;
    if (!observeTarget) return;

    const resizeObserver = new ResizeObserver((entries) => {
      if (entries[0]) {
        const { width, height } = entries[0].contentRect;
        setDimensions({ width, height });
      }
    });

    resizeObserver.observe(observeTarget);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const fetchMap = async () => {
      setMapLoading(true);
      setMapError(null);
      
      let success = false;
      for (const url of MAP_URLS) {
        try {
          const response = await fetch(url);
          if (!response.ok) continue;
          const data = await response.json();
          setMapData(data);
          success = true;
          break;
        } catch (error) {
          console.error(`Failed to fetch map from ${url}:`, error);
        }
      }

      // Use local highway data
      setHighwayData(localHighwayData);

      if (!success) {
        setMapError('地図データの読み込みに失敗しました。複数のソースを試しましたが、すべて404またはエラーとなりました。');
      }
      setMapLoading(false);
    };
    fetchMap();
  }, []);

  useEffect(() => {
    if (!dimensions.width || !dimensions.height || !svgRef.current || !mapData) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const renderMap = () => {
      try {
        if (!mapData || !mapData.objects) throw new Error('Invalid map data');
        const objectName = mapData.objects.japan ? 'japan' : Object.keys(mapData.objects)[0];
        if (!objectName) throw new Error('No objects found in TopoJSON');
        
        const japan = topojson.feature(mapData, mapData.objects[objectName]) as any;
        if (!japan || !japan.features) throw new Error('No features found in map data');

        // Projection for Japan and surrounding hexes
        const projection = d3.geoMercator()
          .center([137, 38])
          .scale(dimensions.width * 2.5)
          .translate([dimensions.width / 2, dimensions.height / 2]);

        const path = d3.geoPath().projection(projection);

        // Draw Map
        const g = svg.append('g');

        // Draw Continent Hexagons (Hokkaido-sized and close to Japan)
        const CONTINENTS = [
          { id: 'na', name: 'North America', lng: 152, lat: 42, size: 65 },
          { id: 'sa', name: 'South America', lng: 152, lat: 28, size: 60 },
          { id: 'eu', name: 'Europe', lng: 123, lat: 48, size: 60 },
          { id: 'af', name: 'Africa', lng: 121, lat: 28, size: 60 },
          { id: 'as', name: 'Asia', lng: 123, lat: 38, size: 70 },
          { id: 'oc', name: 'Oceania', lng: 142, lat: 18, size: 55 },
        ];

        const getContinentForLocation = (lat: number, lng: number) => {
          let nLng = lng;
          while (nLng > 180) nLng -= 360;
          while (nLng < -180) nLng += 360;

          if (nLng < -30) {
            return lat > 15 ? 'na' : 'sa';
          } else if (nLng >= -30 && nLng < 60) {
            return lat > 35 ? 'eu' : 'af';
          } else if (nLng >= 60) {
            if (lat <= 10) return 'oc';
            // Check if it's Japan (roughly)
            if (lat >= 24 && lat <= 46 && nLng >= 122 && nLng <= 153) return 'jp';
            return 'as';
          }
          return 'jp';
        };

        const getMappedLocation = (lat: number, lng: number, id: string) => {
          const continentId = getContinentForLocation(lat, lng);
          if (continentId === 'jp') return { lat, lng };

          const continent = CONTINENTS.find(c => c.id === continentId);
          if (continent) {
            // Add slight deterministic jitter based on news ID so pins don't perfectly overlap
            let hash = 0;
            for (let i = 0; i < id.length; i++) {
              hash = ((hash << 5) - hash) + id.charCodeAt(i);
              hash |= 0;
            }
            const jitterLng = ((hash % 100) / 100) * 4 - 2;
            const jitterLat = (((hash >> 8) % 100) / 100) * 4 - 2;
            return {
              lat: continent.lat + jitterLat,
              lng: continent.lng + jitterLng
            };
          }
          return { lat, lng };
        };

        const getHexagonPath = (r: number) => {
          let p = "";
          for (let i = 0; i < 6; i++) {
            const angle = (Math.PI / 3) * i - Math.PI / 6;
            const x = r * Math.cos(angle);
            const y = r * Math.sin(angle);
            p += (i === 0 ? "M" : "L") + `${x},${y}`;
          }
          return p + "Z";
        };

        const continentsGroup = g.append('g').attr('class', 'continents-layer');
        
        const continentNodes = continentsGroup.selectAll('.continent-node')
          .data(CONTINENTS)
          .enter()
          .append('g')
          .attr('class', 'continent-node')
          .attr('transform', d => {
            const coords = projection([d.lng, d.lat]);
            return coords ? `translate(${coords[0]}, ${coords[1]})` : '';
          });

        continentNodes.append('path')
          .attr('d', d => getHexagonPath(d.size))
          .attr('fill', '#050505')
          .attr('stroke', '#00f3ff')
          .attr('stroke-width', 1)
          .attr('stroke-dasharray', '4,4')
          .attr('opacity', 0.3);

        continentNodes.append('g')
          .attr('class', 'scaler')
          .append('text')
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'middle')
          .attr('fill', '#00f3ff')
          .attr('opacity', 0.5)
          .style('font-family', 'monospace')
          .style('font-size', '12px')
          .style('pointer-events', 'none')
          .text(d => d.name);

        // Draw Japan Map
        g.selectAll('.japan-path')
          .data(japan.features)
          .enter()
          .append('path')
          .attr('class', 'japan-path transition-all duration-300')
          .attr('d', path as any)
          .attr('fill', '#0d0d0d')
          .attr('stroke', '#00f3ff')
          .attr('stroke-width', 0.5)
          .attr('opacity', 0.8)
          .on('mouseover', function() {
            d3.select(this)
              .attr('fill', '#1a1a1a')
              .attr('stroke-width', 1)
              .attr('opacity', 1);
          })
          .on('mouseout', function() {
            d3.select(this)
              .attr('fill', '#0d0d0d')
              .attr('stroke-width', 0.5)
              .attr('opacity', 0.8);
          });

        // Draw Highways if available
        if (highwaySegments.length > 0) {
          console.log('Rendering local highways with segments');
          g.append('g')
            .attr('class', 'highways-layer')
            .selectAll('path')
            .data(highwaySegments)
            .enter()
            .append('path')
            .attr('id', d => d.id)
            .attr('d', path as any)
            .attr('fill', 'none')
            .attr('stroke', '#00f3ff')
            .attr('stroke-width', 0.5)
            .attr('opacity', 0.4)
            .style('filter', 'drop-shadow(0 0 1px rgba(0, 243, 255, 0.3))')
            .style('pointer-events', 'none');
        }

        // Draw Earthquakes
        if (earthquakes.length > 0) {
          const eqGroup = g.append('g').attr('class', 'earthquakes-layer');
          
          const eqs = eqGroup.selectAll('.earthquake')
            .data(earthquakes)
            .enter()
            .append('g')
            .attr('class', 'earthquake')
            .attr('transform', (d) => {
              const coords = projection([d.hypocenter.longitude, d.hypocenter.latitude]);
              return coords ? `translate(${coords[0]}, ${coords[1]})` : null;
            })
            .append('g')
            .attr('class', 'scaler');

          const getEqParams = (scale: number) => {
            if (scale >= 60) return { r: 16, dur: 600, color: '#ff0000', label: scale === 70 ? '7' : '6強' };
            if (scale >= 50) return { r: 14, dur: 800, color: '#ff1a1a', label: scale === 55 ? '6弱' : '5強' };
            if (scale >= 40) return { r: 12, dur: 1000, color: '#ff3333', label: scale === 45 ? '5弱' : '4' };
            if (scale >= 30) return { r: 10, dur: 1500, color: '#ff6666', label: '3' };
            if (scale >= 20) return { r: 8, dur: 2000, color: '#ff9999', label: '2' };
            return { r: 6, dur: 2500, color: '#ffcccc', label: '1' };
          };

          eqs.each(function(d) {
            const params = getEqParams(d.maxScale);
            const el = d3.select(this);
            
            // Background intense glow
            el.append('circle')
              .attr('r', params.r * 2)
              .attr('fill', params.color)
              .attr('opacity', 0.15)
              .style('filter', `blur(${params.r}px)`);

            // Multiple ripples
            const numRipples = 3;
            for (let i = 0; i < numRipples; i++) {
              const ripple = el.append('circle')
                .attr('r', params.r)
                .attr('fill', 'none')
                .attr('stroke', params.color)
                .attr('stroke-width', 2 + (d.maxScale / 20))
                .attr('opacity', 0);

              const animateRipple = (isFirst = false) => {
                ripple
                  .attr('r', params.r)
                  .attr('stroke-width', 2 + (d.maxScale / 20))
                  .transition()
                  .delay(isFirst ? i * (params.dur * 2 / numRipples) : 0)
                  .on('start', () => {
                    ripple.attr('opacity', 1);
                  })
                  .duration(params.dur * 2)
                  .ease(d3.easeQuadOut)
                  .attr('r', params.r * 12) // Expand much further
                  .attr('opacity', 0)
                  .attr('stroke-width', 0)
                  .on('end', () => animateRipple(false));
              };
              animateRipple(true);
            }

            // Rotating dashed warning ring for moderate/high intensity
            if (d.maxScale >= 30) {
              const ring = el.append('circle')
                .attr('r', params.r * 3)
                .attr('fill', 'none')
                .attr('stroke', params.color)
                .attr('stroke-width', 1.5)
                .attr('stroke-dasharray', '4,4')
                .attr('opacity', 0.8);

              const rotateRing = () => {
                ring.transition()
                  .duration(3000)
                  .ease(d3.easeLinear)
                  .attrTween('transform', () => d3.interpolateString('rotate(0)', 'rotate(360)'))
                  .on('end', rotateRing);
              };
              rotateRing();
            }

            // Center pin
            const centerPin = el.append('circle')
              .attr('r', params.r)
              .attr('fill', params.color)
              .attr('opacity', 1)
              .style('filter', `drop-shadow(0 0 ${params.r}px ${params.color})`);

            // Pulse center pin
            const pulsePin = () => {
              centerPin.transition()
                .duration(params.dur / 2)
                .attr('r', params.r * 1.3)
                .attr('opacity', 0.8)
                .transition()
                .duration(params.dur / 2)
                .attr('r', params.r)
                .attr('opacity', 1)
                .on('end', pulsePin);
            };
            pulsePin();
              
            // Label
            el.append('text')
              .text(`震度${params.label}`)
              .attr('y', -params.r * 1.5 - 8)
              .attr('text-anchor', 'middle')
              .attr('fill', params.color)
              .attr('font-size', '10px')
              .attr('font-weight', 'bold')
              .attr('font-family', 'monospace')
              .style('text-shadow', '0 0 4px #000, 0 0 2px #000');

            // Flashing WARNING text for severe earthquakes
            if (d.maxScale >= 50) {
              const warningText = el.append('text')
                .text('WARNING')
                .attr('y', params.r * 1.5 + 12)
                .attr('text-anchor', 'middle')
                .attr('fill', '#ff0000')
                .attr('font-size', '12px')
                .attr('font-weight', 'bold')
                .attr('font-family', 'monospace')
                .style('text-shadow', '0 0 8px #ff0000, 0 0 4px #000');

              const flashWarning = () => {
                warningText.transition()
                  .duration(300)
                  .attr('opacity', 0)
                  .transition()
                  .duration(300)
                  .attr('opacity', 1)
                  .on('end', flashWarning);
              };
              flashWarning();
            }
          });
        }

        // Add Pins
        const sortedNews = [...news].sort((a, b) => {
          if (a.id === selectedNewsId) return 1;
          if (b.id === selectedNewsId) return -1;
          return 0;
        });

        const pins = g.selectAll('.pin')
          .data(sortedNews)
          .enter()
          .append('g')
          .attr('class', 'pin cursor-pointer transition-opacity duration-500')
          .attr('opacity', (d) => {
            if (!selectedNewsId) return 1;
            return d.id === selectedNewsId ? 1 : 0.15;
          })
          .attr('transform', (d) => {
            const mapped = getMappedLocation(d.location.lat, d.location.lng, d.id);
            const coords = projection([mapped.lng, mapped.lat]);
            return coords ? `translate(${coords[0]}, ${coords[1]})` : null;
          })
          .on('click', (event, d) => {
            onPinClick(d);
          })
          .append('g')
          .attr('class', 'scaler');

        // Pin Circle (Outer Glow)
        pins.append('circle')
          .attr('r', (d) => 6 + (d.importance || 5) * 1.5)
          .attr('fill', (d) => d.id === selectedNewsId ? '#ff00ff' : '#00f3ff')
          .attr('opacity', (d) => 0.2 + (d.importance || 5) * 0.05)
          .attr('class', 'animate-pulse')
          .style('filter', (d) => `blur(${(d.importance || 5) / 2}px)`);

        // Pin Circle (Inner)
        pins.append('circle')
          .attr('r', (d) => 3 + (d.importance || 5) * 0.2)
          .attr('fill', (d) => d.id === selectedNewsId ? '#ff00ff' : '#00f3ff')
          .attr('stroke', '#fff')
          .attr('stroke-width', 1.5)
          .style('filter', (d) => `drop-shadow(0 0 ${(d.importance || 5)}px ${d.id === selectedNewsId ? '#ff00ff' : '#00f3ff'})`);

        // Zoom behavior
        const zoom = d3.zoom<SVGSVGElement, unknown>()
          .scaleExtent([1, 30])
          .interpolate(d3.interpolateZoom) // Use smooth fly-to interpolation
          .on('zoom', (event) => {
            g.attr('transform', event.transform);
            const invScale = 1 / event.transform.k;
            g.selectAll('.scaler')
              .attr('transform', `scale(${invScale})`);
          });

        svg.call(zoom);

        // Auto-zoom to selected pin
        if (selectedNewsId) {
          const selectedItem = news.find(n => n.id === selectedNewsId);
          if (selectedItem) {
            const mapped = getMappedLocation(selectedItem.location.lat, selectedItem.location.lng, selectedItem.id);
            const coords = projection([mapped.lng, mapped.lat]);
            if (coords) {
              const x = coords[0];
              const y = coords[1];
              const scale = 8; // Adjusted for new base scale
              const translate = [dimensions.width / 2 - scale * x, dimensions.height / 2 - scale * y];

              // Single smooth "fly-to" transition
              svg.transition()
                .duration(2000)
                .call(
                  zoom.transform,
                  d3.zoomIdentity.translate(translate[0], translate[1]).scale(scale)
                );
            }
          }
        } else {
          // Reset zoom if nothing selected
          svg.transition()
            .duration(300)
            .call(zoom.transform, d3.zoomIdentity);
        }

      } catch (error) {
        console.error('Error rendering map:', error);
      }
    };

    renderMap();
  }, [dimensions, news, selectedNewsId, mapData, highwaySegments, earthquakes]); // Re-render when segments or earthquakes change, but not on congestion change

  // Apply congestion updates directly to DOM for performance
  useEffect(() => {
    if (!svgRef.current) return;
    const svg = d3.select(svgRef.current);
    
    Object.entries(congestion).forEach(([id, level]) => {
      const style = getCongestionStyle(level);
      svg.select(`path[id="${id}"]`)
        .transition()
        .duration(1000)
        .attr('stroke', style.color)
        .attr('stroke-width', style.width)
        .attr('opacity', style.opacity)
        .style('filter', style.glow);
    });
  }, [congestion]);

  return (
    <div 
      ref={containerRef} 
      className={`w-full h-full relative bg-cyber-black overflow-hidden rounded-lg border shadow-[inset_0_0_20px_rgba(0,243,255,0.05)] transition-colors duration-300 ${
        isEarthquakeMode 
          ? 'border-red-500/80 shadow-[inset_0_0_50px_rgba(255,0,0,0.2)]' 
          : 'border-cyber-cyan/30'
      } ${isShaking ? 'animate-shake' : ''}`}
    >
      {mapLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-cyber-black/80 backdrop-blur-sm z-20">
          <RefreshCw className="w-8 h-8 text-cyber-cyan animate-spin mb-3" />
          <p className="text-xs font-mono font-bold text-cyber-cyan tracking-widest uppercase">Initializing Map Data...</p>
        </div>
      )}
      {mapError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-red-950/80 backdrop-blur-sm z-20 p-6 text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mb-3" />
          <p className="text-xs font-mono text-red-400">{mapError}</p>
          <button 
            onClick={() => window.location.reload()}
            className="mt-4 text-[10px] font-bold text-red-500 underline underline-offset-4 uppercase tracking-widest"
          >
            SYSTEM_REBOOT
          </button>
        </div>
      )}
      <svg ref={svgRef} className="w-full h-full" />
      
      {/* Legend */}
      <div className="absolute bottom-14 right-4 flex flex-col gap-1.5 z-10 pointer-events-none">
        <div className="bg-cyber-black/80 backdrop-blur-md p-2 rounded-lg border border-cyber-cyan/30 shadow-lg pointer-events-auto">
          <h4 className="text-[8px] font-mono font-bold text-cyber-cyan mb-1 tracking-widest uppercase border-b border-cyber-cyan/20 pb-0.5">Traffic</h4>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-0.5 bg-[#00f3ff] shadow-[0_0_2px_rgba(0,243,255,0.5)]"></div>
              <span className="text-[8px] font-mono text-gray-400">Clear</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-1 bg-[#ffea00] shadow-[0_0_3px_rgba(255,234,0,0.6)]"></div>
              <span className="text-[8px] font-mono text-gray-300">Light</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-1 bg-[#ff9100] shadow-[0_0_4px_rgba(255,145,0,0.8)]"></div>
              <span className="text-[8px] font-mono text-gray-200">Moderate</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-1.5 bg-[#ff0044] shadow-[0_0_5px_rgba(255,0,68,0.9)]"></div>
              <span className="text-[8px] font-mono text-white">Heavy</span>
            </div>
          </div>
        </div>

        {earthquakes.length > 0 && (
          <div className="bg-red-950/80 backdrop-blur-md p-2 rounded-lg border border-red-500/30 shadow-[0_0_10px_rgba(255,0,0,0.2)] pointer-events-auto">
            <h4 className="text-[8px] font-mono font-bold text-red-400 mb-1 tracking-widest uppercase border-b border-red-500/20 pb-0.5 flex items-center gap-1">
              <AlertCircle className="w-2.5 h-2.5" />
              Seismic
            </h4>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-[#ff0000] shadow-[0_0_4px_#ff0000] animate-pulse"></div>
                <span className="text-[8px] font-mono text-red-200">High</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-1 h-1 rounded-full bg-[#ff6666] shadow-[0_0_2px_#ff6666]"></div>
                <span className="text-[8px] font-mono text-red-300">Moderate</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-0.5 h-0.5 rounded-full bg-[#ffcccc]"></div>
                <span className="text-[8px] font-mono text-red-400">Low</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="absolute bottom-4 right-4 bg-cyber-black/60 backdrop-blur-sm p-2 rounded border border-cyber-cyan/20 text-[9px] text-cyber-cyan font-mono tracking-wider">
        [ ZOOM_SCROLL ] [ PAN_DRAG ]
      </div>
    </div>
  );
};
