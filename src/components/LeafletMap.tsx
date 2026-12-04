"use client";

import { useEffect, useRef } from "react";

export interface MapMarker {
  id: string | number;
  label: string;
  sublabel?: string;
  latitude: number;
  longitude: number;
  kind: "truck" | "location";
}

export default function LeafletMap({ markers }: { markers: MapMarker[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<unknown>(null);

  useEffect(() => {
    let active = true;

    async function initMap() {
      if (!containerRef.current) return;
      const L = (await import("leaflet")).default;
      // Inject Leaflet CSS once
      if (!document.getElementById("leaflet-css-cdn")) {
        const link = document.createElement("link");
        link.id = "leaflet-css-cdn";
        link.rel = "stylesheet";
        link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(link);
      }

      if (!active || !containerRef.current) return;

      if (mapInstanceRef.current) {
        (mapInstanceRef.current as { remove: () => void }).remove();
      }

      const center: [number, number] = markers.length
        ? [markers[0].latitude, markers[0].longitude]
        : [-1.2921, 36.8219];

      const map = L.map(containerRef.current).setView(center, 7);
      mapInstanceRef.current = map;

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      markers.forEach((m) => {
        const color = m.kind === "truck" ? "#0284c7" : "#059669";
        const marker = L.circleMarker([m.latitude, m.longitude], {
          radius: m.kind === "truck" ? 9 : 7,
          color: "#ffffff",
          weight: 2,
          fillColor: color,
          fillOpacity: 0.9,
        }).addTo(map);

        marker.bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;">
            <strong>${m.label}</strong><br/>
            <span>${m.sublabel || ""}</span><br/>
            <span style="color:#6b7280;">Lat: ${m.latitude.toFixed(4)}, Lng: ${m.longitude.toFixed(4)}</span>
          </div>`
        );
      });

      if (markers.length > 1) {
        const bounds = L.latLngBounds(markers.map((m) => [m.latitude, m.longitude]));
        map.fitBounds(bounds, { padding: [30, 30] });
      }
    }

    initMap();

    return () => {
      active = false;
      if (mapInstanceRef.current) {
        (mapInstanceRef.current as { remove: () => void }).remove();
        mapInstanceRef.current = null;
      }
    };
  }, [markers]);

  return (
    <div className="relative w-full h-80 rounded-xl overflow-hidden border border-gray-200 bg-slate-100">
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="absolute bottom-2 left-2 z-[400] bg-white/95 backdrop-blur px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm text-xs flex items-center gap-4">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" /> GPS Trucks
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Collection Hubs
        </span>
      </div>
    </div>
  );
}
