import React from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { MapPin, ExternalLink } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export function getValidLocation(location) {
  if (!location) return null;
  const lat = Number(location.lat);
  const lng = Number(location.lng);
  if (
    location.lat === null ||
    location.lat === undefined ||
    location.lat === '' ||
    location.lng === null ||
    location.lng === undefined ||
    location.lng === '' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

const ComplaintLocationPreview = ({
  location,
  label = 'Complaint Location',
  height = 'h-48',
  zoom = 16,
  showMap = true,
}) => {
  const coords = getValidLocation(location);
  if (!coords) return null;

  const osmUrl = `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=${zoom}/${coords.lat}/${coords.lng}`;
  const gmapsUrl = `https://www.google.com/maps?q=${coords.lat},${coords.lng}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1 rounded-lg">
          <MapPin className="w-3.5 h-3.5 mr-1.5 shrink-0" />
          {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
        </span>
        <div className="flex items-center gap-2 text-xs">
          <a
            href={gmapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center text-primary hover:underline font-medium"
          >
            Google Maps
            <ExternalLink className="w-3 h-3 ml-1" />
          </a>
          <a
            href={osmUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center text-gray-500 dark:text-gray-400 hover:text-primary hover:underline"
          >
            OpenStreetMap
            <ExternalLink className="w-3 h-3 ml-1" />
          </a>
        </div>
      </div>

      {showMap && (
        <div className={`w-full ${height} rounded-xl overflow-hidden border border-gray-200 dark:border-gray-800 relative z-0`}>
          <MapContainer
            key={`${coords.lat}-${coords.lng}`}
            center={[coords.lat, coords.lng]}
            zoom={zoom}
            style={{ height: '100%', width: '100%', zIndex: 0 }}
            scrollWheelZoom={false}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <Marker position={[coords.lat, coords.lng]}>
              <Popup>
                <div className="text-xs font-medium">
                  <div>{label}</div>
                  <div className="text-gray-500 mt-0.5">
                    {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </div>
                </div>
              </Popup>
            </Marker>
          </MapContainer>
        </div>
      )}
    </div>
  );
};

export default ComplaintLocationPreview;
