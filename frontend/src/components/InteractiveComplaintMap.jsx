import React, { useState, useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polygon, Circle, useMap } from 'react-leaflet';
import {
  Filter,
  Clock,
  CheckCircle,
  AlertCircle,
  MapPin,
  User,
  Calendar,
  Hash,
  LocateFixed,
  Shield,
  Info,
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getCurrentLocation } from '../services/geolocationService';
import { getUploadUrl } from '../config/api';

// Fix for default Leaflet icon paths in Vite bundles
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// Strict coordinate validator: guarantees finite numbers within valid geographic bounds
// Never uses truthiness checks so valid zero coordinates are strictly preserved
const isValidCoordinate = (lat, lng) => {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  if (lat === '' || lng === '') return false;
  const numLat = Number(lat);
  const numLng = Number(lng);
  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  );
};

const isValidLatLngPair = (coord) =>
  Array.isArray(coord) &&
  coord.length === 2 &&
  isValidCoordinate(coord[0], coord[1]);

// Map auto-fitting component based on boundary polygon/center and complaint markers
const MapBounds = ({ markers, boundary }) => {
  const map = useMap();

  useEffect(() => {
    const validCoords = [];

    // 1. Include boundary polygon vertices in exact order
    if (boundary?.mode === 'polygon' && Array.isArray(boundary.polygon)) {
      boundary.polygon.forEach((pt) => {
        if (isValidCoordinate(pt?.lat, pt?.lng)) {
          validCoords.push([Number(pt.lat), Number(pt.lng)]);
        }
      });
    } else if (
      boundary?.mode === 'radius' &&
      boundary.center &&
      isValidCoordinate(boundary.center.lat, boundary.center.lng)
    ) {
      const lat = Number(boundary.center.lat);
      const lng = Number(boundary.center.lng);
      const radiusMeters = Number(boundary.radius) || 500;
      const latDelta = radiusMeters / 111320;
      const lngDelta = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
      validCoords.push([lat - latDelta, lng - lngDelta]);
      validCoords.push([lat + latDelta, lng + lngDelta]);
    }

    // 2. Include valid complaint marker coordinates
    if (Array.isArray(markers)) {
      markers.forEach((m) => {
        const rawLat = m.location?.lat ?? m.lat;
        const rawLng = m.location?.lng ?? m.lng;
        if (isValidCoordinate(rawLat, rawLng)) {
          validCoords.push([Number(rawLat), Number(rawLng)]);
        }
      });
    }

    if (validCoords.length > 0) {
      const bounds = L.latLngBounds(validCoords);
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
    }
  }, [markers, boundary, map]);

  return null;
};

// Map view controller for interactive user GPS positioning and center adjustments
const MapViewController = ({ center, userLocation, hasData }) => {
  const map = useMap();

  useEffect(() => {
    if (isValidLatLngPair(userLocation)) {
      map.flyTo(userLocation, 16);
    } else if (!hasData && isValidLatLngPair(center)) {
      map.setView(center, 15);
    }
  }, [center, userLocation, hasData, map]);

  return null;
};

// Progress Tracker component for complaint stages
const ProgressTracker = ({ status }) => {
  const stages = ['Submitted', 'Verified', 'Assigned', 'WIP', 'Completed'];

  let currentStageIdx = 0;
  const s = String(status || '').trim().toLowerCase();
  if (s === 'verified') currentStageIdx = 1;
  else if (s.includes('assign') || s === 'accepted') currentStageIdx = 2;
  else if (s === 'wip' || s.includes('progress') || s === 'started' || s === 'rework') currentStageIdx = 3;
  else if (['completed', 'closed', 'resolved', 'approved'].includes(s)) currentStageIdx = 4;

  return (
    <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700/50">
      <div className="flex justify-between relative">
        <div className="absolute top-1.5 left-0 w-full h-0.5 bg-gray-200 dark:bg-gray-700 -z-10"></div>
        <div
          className="absolute top-1.5 left-0 h-0.5 bg-blue-500 transition-all duration-500 ease-in-out -z-10"
          style={{ width: `${(currentStageIdx / (stages.length - 1)) * 100}%` }}
        ></div>

        {stages.map((stage, idx) => (
          <div key={stage} className="flex flex-col items-center">
            <div
              className={`w-3 h-3 rounded-full border-2 border-white dark:border-gray-800 transition-colors duration-300 ${
                idx <= currentStageIdx ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'
              }`}
            ></div>
            <span
              className={`text-[9px] mt-1.5 font-medium ${
                idx <= currentStageIdx ? 'text-gray-800 dark:text-gray-200' : 'text-gray-400 dark:text-gray-500'
              }`}
            >
              {stage}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

// Categorize complaint status strictly according to specifications:
// - Green (Completed): Completed, Closed, Resolved, Approved
// - Yellow (WIP): Assigned, Assigned to Worker, Accepted, Started, WIP, Work In Progress, In Progress, rework
// - Red (Pending): Pending, Submitted, Verified, Open, Not Registered
export const getComplaintCategory = (status) => {
  if (!status) return 'Pending';
  const s = String(status).trim().toLowerCase();

  // Green — Work Completed
  if (['completed', 'closed', 'resolved', 'approved'].includes(s)) {
    return 'Completed';
  }

  // Yellow — Work in Progress
  if (
    [
      'in progress',
      'work in progress',
      'wip',
      'assigned',
      'assigned to worker',
      'accepted',
      'started',
      'rework',
    ].includes(s)
  ) {
    return 'WIP';
  }

  // Red — Not Registered / Open
  return 'Pending';
};

// Neutral default coordinates for unconfigured communities (neutral view, not a fabricated fake society)
const NEUTRAL_CENTER = [20.5937, 78.9629];
const NEUTRAL_ZOOM = 5;

const InteractiveComplaintMap = ({
  complaintsData = [],
  communityBoundary = null,
  communityCenter = null,
  communityName = '',
  boundaryConfigured = true,
  boundaryError = null,
  unlocatedCount = 0,
}) => {
  const complaints = Array.isArray(complaintsData) ? complaintsData : [];
  const boundary = communityBoundary;
  const hasValidCenter = isValidLatLngPair(communityCenter);
  const [filter, setFilter] = useState('All');
  const [userLocation, setUserLocation] = useState(null);
  const [userAccuracy, setUserAccuracy] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(null);

  // Live GPS geolocation handler
  const handleLocateMe = async () => {
    if (locating) return;
    setLocating(true);
    setLocationError(null);
    try {
      const loc = await getCurrentLocation({ enableHighAccuracy: true, timeout: 12000 });
      if (isValidCoordinate(loc?.lat, loc?.lng)) {
        setUserLocation([Number(loc.lat), Number(loc.lng)]);
        setUserAccuracy(Number.isFinite(loc.accuracy) ? loc.accuracy : null);
        if (loc.accuracy && loc.accuracy > 10000) {
          setLocationError(`Location acquired with low accuracy (±${Math.round(loc.accuracy / 1000)} km).`);
        }
      } else {
        throw new Error('Received invalid coordinate fix from browser geolocation.');
      }
    } catch (err) {
      let message = 'Unable to acquire location.';
      if (err?.code === 'PERMISSION_DENIED') {
        message = 'Location permission was denied. Please allow location access in your browser settings to locate your position.';
      } else if (err?.code === 'POSITION_UNAVAILABLE') {
        message = 'GPS position unavailable. Please ensure device location services or GPS are turned on.';
      } else if (err?.code === 'TIMEOUT') {
        message = 'Location request timed out. Please verify your GPS signal or network connection and try again.';
      } else if (err?.code === 'NOT_SUPPORTED') {
        message = 'Geolocation is not supported by your browser.';
      } else if (err?.message) {
        message = err.message;
      }
      setLocationError(message);
    } finally {
      setLocating(false);
    }
  };

  // Distinct icon for the live user location
  const getUserMarkerIcon = () => {
    return L.divIcon({
      className: 'bg-transparent border-0',
      html: `<div class="relative w-6 h-6 flex items-center justify-center">
               <div class="absolute w-full h-full rounded-full opacity-40 animate-ping bg-purple-600"></div>
               <div class="w-4 h-4 rounded-full border-2 border-white dark:border-gray-900 bg-purple-600 shadow-lg z-10"></div>
             </div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  };

  // Status-colored complaint marker generator:
  // - Red: Pending / Open
  // - Yellow: Work In Progress / Assigned
  // - Green: Completed
  const getMarkerIcon = (category) => {
    let colorClass = '';
    let ringClass = '';

    switch (category) {
      case 'Pending':
        colorClass = 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)]';
        ringClass = 'bg-red-500';
        break;
      case 'WIP':
        colorClass = 'bg-yellow-500 shadow-[0_0_10px_rgba(234,179,8,0.9)]';
        ringClass = 'bg-yellow-500';
        break;
      case 'Completed':
        colorClass = 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.9)]';
        ringClass = 'bg-emerald-500';
        break;
      default:
        colorClass = 'bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.9)]';
        ringClass = 'bg-blue-500';
        break;
    }

    return L.divIcon({
      className: 'bg-transparent border-0',
      html: `<div class="relative w-6 h-6 flex items-center justify-center">
               <div class="absolute w-full h-full rounded-full opacity-50 animate-ping ${ringClass}"></div>
               <div class="w-4 h-4 rounded-full border-[2.5px] border-white dark:border-gray-900 z-10 ${colorClass}"></div>
             </div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  };

  // Filter complaints based on selected status filter
  const filteredComplaints = useMemo(() => {
    return filter === 'All'
      ? complaints
      : complaints.filter((c) => getComplaintCategory(c.status) === filter);
  }, [complaints, filter]);

  // Status statistics for filter counts & legend
  const stats = useMemo(() => {
    const counts = { All: complaints.length, Pending: 0, WIP: 0, Completed: 0 };
    complaints.forEach((c) => {
      const cat = getComplaintCategory(c.status);
      if (counts[cat] !== undefined) counts[cat]++;
    });
    return counts;
  }, [complaints]);

  // Helper to render badge with corresponding semantic color
  const StatusBadge = ({ status }) => {
    const cat = getComplaintCategory(status);
    switch (cat) {
      case 'Pending':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border border-red-200 dark:border-red-800">
            <AlertCircle className="w-3 h-3 mr-1" /> {status || 'Open / Pending'}
          </span>
        );
      case 'WIP':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-800">
            <Clock className="w-3 h-3 mr-1" /> {status || 'Work In Progress'}
          </span>
        );
      case 'Completed':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle className="w-3 h-3 mr-1" /> {status || 'Completed'}
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
            {status}
          </span>
        );
    }
  };

  // Determine boundary polygon vertices (preserving original saved order)
  const polygonLatLngs = useMemo(() => {
    if (boundary?.mode === 'polygon' && Array.isArray(boundary.polygon)) {
      return boundary.polygon
        .filter((pt) => isValidCoordinate(pt?.lat, pt?.lng))
        .map((pt) => [Number(pt.lat), Number(pt.lng)]);
    }
    return [];
  }, [boundary]);

  const hasBoundaryData =
    (boundary?.mode === 'polygon' && polygonLatLngs.length >= 3) ||
    (boundary?.mode === 'radius' &&
      boundary?.center &&
      isValidCoordinate(boundary.center.lat, boundary.center.lng));

  const hasData = hasBoundaryData || complaints.length > 0;

  return (
    <div className="flex flex-col h-full min-h-[600px] w-full bg-white dark:bg-gray-900/50 rounded-3xl shadow-lg border border-gray-200 dark:border-gray-800 overflow-hidden relative">
      {/* Top Filter Controls & Status Header */}
      <div className="p-4 bg-white/90 dark:bg-gray-900/90 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
            <Filter className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">Complaint Map</h3>
              {boundary && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  <Shield className="w-3 h-3 mr-1" />
                  Boundary Active ({boundary.mode === 'polygon' ? `${polygonLatLngs.length} pts` : `${boundary.radius}m`})
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Showing {filteredComplaints.length} of {complaints.length} geolocated complaints
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filters */}
          {[
            { id: 'All', label: 'All', count: stats.All },
            { id: 'Pending', label: 'Open (Red)', count: stats.Pending },
            { id: 'WIP', label: 'In Progress (Yellow)', count: stats.WIP },
            { id: 'Completed', label: 'Completed (Green)', count: stats.Completed },
          ].map(({ id, label, count }) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 flex items-center space-x-1 border
                ${
                  filter === id
                    ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white shadow-md'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700'
                }`}
            >
              <span>{label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  filter === id ? 'bg-white/20 dark:bg-black/10' : 'bg-gray-100 dark:bg-gray-700'
                }`}
              >
                {count}
              </span>
            </button>
          ))}

          {/* Locate Me Button */}
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 flex items-center space-x-1 border border-purple-200 dark:border-purple-800 bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/30 dark:hover:bg-purple-900/50 text-purple-600 dark:text-purple-400 disabled:opacity-50"
            title="Locate my position via browser GPS"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${locating ? 'animate-spin' : ''}`} />
            <span>{locating ? 'Locating...' : 'Locate Me'}</span>
          </button>
        </div>
      </div>

      {/* Warning banner if complaints lack coordinates */}
      {unlocatedCount > 0 && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Info className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Note:</strong> {unlocatedCount} complaint{unlocatedCount > 1 ? 's' : ''} in this community do not have GPS coordinates and cannot be displayed on the map.
            </span>
          </div>
        </div>
      )}

      {/* Notice if boundary is missing or not configured */}
      {!boundaryConfigured && (
        <div className="px-4 py-2 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            {boundaryError || 'No boundary has been configured yet for this community. Configure a boundary in the Boundary Configuration section.'}
          </span>
        </div>
      )}

      {/* Map Viewport */}
      <div className="flex-1 relative z-0">
        <MapContainer
          center={hasValidCenter ? [Number(communityCenter[0]), Number(communityCenter[1])] : NEUTRAL_CENTER}
          zoom={hasValidCenter ? 15 : NEUTRAL_ZOOM}
          style={{ height: '100%', width: '100%' }}
          className="z-0"
        >
          {/* Real geographical map background using OpenStreetMap tiles */}
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapViewController
            center={communityCenter}
            userLocation={userLocation}
            hasData={hasData}
          />

          <MapBounds markers={filteredComplaints} boundary={boundary} />

          {/* Exact Saved Community Boundary Polygon */}
          {boundary?.mode === 'polygon' && polygonLatLngs.length >= 3 && (
            <Polygon
              positions={polygonLatLngs}
              pathOptions={{
                color: boundary.enabled ? '#2563eb' : '#9ca3af',
                fillColor: boundary.enabled ? '#3b82f6' : '#d1d5db',
                fillOpacity: 0.18,
                weight: 3,
              }}
            >
              <Popup className="custom-popup" minWidth={260}>
                <div className="p-2 space-y-1.5">
                  <div className="flex items-center space-x-2 text-blue-600 dark:text-blue-400 font-bold text-sm">
                    <Shield className="w-4 h-4 shrink-0" />
                    <span>{communityName ? `${communityName} Boundary` : 'Community Boundary'}</span>
                  </div>
                  <div className="text-xs text-gray-600 dark:text-gray-300">
                    <span className="font-semibold">Type:</span> Polygon ({polygonLatLngs.length} configured points)
                  </div>
                  <div className="text-xs text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                    <span className="font-semibold">Status:</span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        boundary.enabled
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                          : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {boundary.enabled ? 'Active / Enforced' : 'Inactive'}
                    </span>
                  </div>
                  {boundary.updatedByName && (
                    <div className="text-[10px] text-gray-400 dark:text-gray-500 pt-1 border-t border-gray-100 dark:border-gray-800">
                      Configured by: {boundary.updatedByName}
                    </div>
                  )}
                </div>
              </Popup>
            </Polygon>
          )}

          {/* Exact Saved Community Boundary Circle (Radius Mode) */}
          {boundary?.mode === 'radius' &&
            boundary?.center &&
            isValidCoordinate(boundary.center.lat, boundary.center.lng) && (
              <Circle
                center={[Number(boundary.center.lat), Number(boundary.center.lng)]}
                radius={Number(boundary.radius) || 500}
                pathOptions={{
                  color: boundary.enabled ? '#059669' : '#9ca3af',
                  fillColor: boundary.enabled ? '#10b981' : '#d1d5db',
                  fillOpacity: 0.18,
                  weight: 2.5,
                }}
              >
                <Popup className="custom-popup" minWidth={260}>
                  <div className="p-2 space-y-1.5">
                    <div className="flex items-center space-x-2 text-emerald-600 dark:text-emerald-400 font-bold text-sm">
                      <Shield className="w-4 h-4 shrink-0" />
                      <span>{communityName ? `${communityName} Boundary` : 'Community Boundary'}</span>
                    </div>
                    <div className="text-xs text-gray-600 dark:text-gray-300">
                      <span className="font-semibold">Type:</span> Center-Radius ({boundary.radius || 500}m)
                    </div>
                    <div className="text-xs text-gray-600 dark:text-gray-300">
                      <span className="font-semibold">Center:</span> {Number(boundary.center.lat).toFixed(5)},{' '}
                      {Number(boundary.center.lng).toFixed(5)}
                    </div>
                    <div className="text-xs text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                      <span className="font-semibold">Status:</span>
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          boundary.enabled
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                            : 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300'
                        }`}
                      >
                        {boundary.enabled ? 'Active / Enforced' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                </Popup>
              </Circle>
            )}

          {/* Live User Location Marker */}
          {isValidLatLngPair(userLocation) && (
            <Marker position={userLocation} icon={getUserMarkerIcon()}>
              <Popup className="custom-popup" minWidth={220}>
                <div className="p-2 text-center">
                  <div className="flex items-center justify-center space-x-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 mb-1">
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>Your Current Location</span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Acquired via browser GPS fix
                  </p>
                  {Number.isFinite(userAccuracy) && (
                    <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1">
                      Accuracy: &plusmn;{Math.round(userAccuracy)}m
                    </p>
                  )}
                </div>
              </Popup>
            </Marker>
          )}

          {/* Real Complaint Markers */}
          {filteredComplaints.map((complaint) => {
            const rawLat = complaint.location?.lat ?? complaint.lat;
            const rawLng = complaint.location?.lng ?? complaint.lng;
            if (!isValidCoordinate(rawLat, rawLng)) {
              return null;
            }
            const lat = Number(rawLat);
            const lng = Number(rawLng);
            const category = getComplaintCategory(complaint.status);

            return (
              <Marker
                key={complaint.id || complaint._id || `${lat}-${lng}`}
                position={[lat, lng]}
                icon={getMarkerIcon(category)}
              >
                <Popup className="custom-popup" minWidth={310} maxWidth={330}>
                  <div className="p-1 space-y-2">
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center space-x-1.5 text-xs text-gray-500 font-mono bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-md">
                        <Hash className="w-3 h-3" />
                        <span>{complaint.id || complaint._id || 'N/A'}</span>
                      </div>
                      <StatusBadge status={complaint.status} />
                    </div>

                    <div>
                      <h4 className="text-base font-bold text-gray-900 dark:text-white leading-tight">
                        {complaint.title || complaint.text || 'Complaint Report'}
                      </h4>
                      {complaint.category && (
                        <span className="inline-block mt-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded">
                          {complaint.category}
                        </span>
                      )}
                    </div>

                    {complaint.image && (
                      <div className="w-full h-32 bg-gray-100 dark:bg-gray-800 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                        <img
                          src={getUploadUrl(complaint.image)}
                          alt="Complaint evidence"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.style.display = 'none';
                          }}
                        />
                      </div>
                    )}

                    <p className="text-sm text-gray-600 dark:text-gray-400 line-clamp-3">
                      {complaint.description || complaint.text || 'No description provided.'}
                    </p>

                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 dark:text-gray-400 pt-1 border-t border-gray-100 dark:border-gray-800">
                      <div
                        className="flex items-center truncate"
                        title={
                          complaint.assignedWorker ||
                          complaint.workerDetails?.name ||
                          complaint.worker ||
                          'Unassigned'
                        }
                      >
                        <User className="w-3.5 h-3.5 mr-1 text-gray-400 shrink-0" />
                        <span className="truncate">
                          {complaint.assignedWorker ||
                            complaint.workerDetails?.name ||
                            complaint.worker ||
                            'Unassigned'}
                        </span>
                      </div>
                      <div className="flex items-center">
                        <Calendar className="w-3.5 h-3.5 mr-1 text-gray-400 shrink-0" />
                        <span>
                          {new Date(complaint.date || complaint.createdAt || Date.now()).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center text-[11px] text-gray-500 dark:text-gray-400">
                      <MapPin className="w-3.5 h-3.5 mr-1 text-gray-400 shrink-0" />
                      <span>
                        {complaint.flatNumber ? `Flat ${complaint.flatNumber} • ` : ''}
                        {lat.toFixed(5)}, {lng.toFixed(5)}
                      </span>
                    </div>

                    <ProgressTracker status={complaint.status} />
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        {/* Floating Map Legend */}
        <div className="absolute bottom-4 right-4 z-[1000] bg-white/95 dark:bg-gray-900/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-800 text-xs max-w-xs transition-all pointer-events-auto">
          <div className="font-bold text-gray-900 dark:text-white mb-2 flex items-center justify-between">
            <span>Map Legend</span>
            <span className="text-[10px] font-normal text-gray-500">Live Status</span>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-red-500 shadow-sm border border-white"></span>
                <span className="text-gray-700 dark:text-gray-300">Open / Not Registered</span>
              </div>
              <span className="font-semibold text-gray-900 dark:text-gray-100">{stats.Pending}</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-yellow-500 shadow-sm border border-white"></span>
                <span className="text-gray-700 dark:text-gray-300">Work In Progress</span>
              </div>
              <span className="font-semibold text-gray-900 dark:text-gray-100">{stats.WIP}</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500 shadow-sm border border-white"></span>
                <span className="text-gray-700 dark:text-gray-300">Work Completed</span>
              </div>
              <span className="font-semibold text-gray-900 dark:text-gray-100">{stats.Completed}</span>
            </div>
            {hasBoundaryData && (
              <div className="flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center space-x-2">
                  <span className="w-3 h-3 rounded bg-blue-500/30 border border-blue-600"></span>
                  <span className="text-gray-700 dark:text-gray-300">Community Boundary</span>
                </div>
                <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium capitalize">
                  {boundary?.mode || 'Active'}
                </span>
              </div>
            )}
            {isValidLatLngPair(userLocation) && (
              <div className="flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center space-x-2">
                  <span className="w-3 h-3 rounded-full bg-purple-600 shadow-sm border border-white"></span>
                  <span className="text-gray-700 dark:text-gray-300">Your GPS Location</span>
                </div>
                <span className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">Live</span>
              </div>
            )}
          </div>
        </div>

        {/* Empty State Overlay if no complaints exist or match */}
        {filteredComplaints.length === 0 && (
          <div className="absolute top-6 left-1/2 -translate-x-1/2 z-[1000] max-w-sm w-full px-4 pointer-events-none">
            <div className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-md p-5 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-800 text-center pointer-events-auto">
              {complaints.length === 0 ? (
                !hasData && !userLocation ? (
                  <>
                    <MapPin className="w-8 h-8 text-blue-500 dark:text-blue-400 mx-auto mb-2 opacity-80" />
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Neutral Map View</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-4 leading-relaxed">
                      No community boundary center or geolocated complaints are configured. Click below or enable location permissions in your browser to center on your position.
                    </p>
                    <button
                      type="button"
                      onClick={handleLocateMe}
                      disabled={locating}
                      className="inline-flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-xl shadow transition-colors disabled:opacity-50"
                    >
                      <LocateFixed className={`w-3.5 h-3.5 mr-1.5 ${locating ? 'animate-spin' : ''}`} />
                      {locating ? 'Acquiring GPS...' : 'Locate My Position'}
                    </button>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-2 opacity-80" />
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Zero Complaints</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      There are currently no geolocated complaints reported in {communityName || 'your community'}.
                    </p>
                  </>
                )
              ) : (
                <>
                  <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2 opacity-80" />
                  <h4 className="text-sm font-semibold text-gray-900 dark:text-white">No Matching Complaints</h4>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3">
                    No complaints found under the &ldquo;{filter}&rdquo; filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('All')}
                    className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 text-xs font-medium rounded-lg transition-colors"
                  >
                    Show All ({complaints.length})
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* GPS Error Notification */}
        {locationError && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[1000] max-w-sm w-full px-4 pointer-events-none">
            <div className="bg-red-50 dark:bg-red-950/90 border border-red-200 dark:border-red-800 p-3 rounded-xl shadow-lg flex items-center justify-between text-xs text-red-700 dark:text-red-300 pointer-events-auto">
              <div className="flex items-center space-x-2 mr-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{locationError}</span>
              </div>
              <button
                type="button"
                onClick={() => setLocationError(null)}
                className="text-red-500 hover:text-red-700 dark:hover:text-red-200 font-bold ml-2 shrink-0 p-1"
              >
                &times;
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Embedded CSS for custom styling in Leaflet popups */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        /* Custom Popup Styling */
        .leaflet-popup-content-wrapper {
          background-color: var(--tw-prose-body) !important;
          border-radius: 1rem !important;
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1) !important;
          overflow: hidden;
        }
        
        html.dark .leaflet-popup-content-wrapper, html.dark .leaflet-popup-tip {
          background-color: #1f2937 !important; /* gray-800 */
          color: #f3f4f6 !important; /* gray-100 */
        }
        
        .leaflet-popup-tip {
          background-color: white !important;
        }
        
        html.dark .leaflet-popup-tip {
          background-color: #1f2937 !important;
        }
        
        .leaflet-popup-content {
          margin: 12px 14px !important;
          line-height: normal !important;
        }
        
        /* Hide default close button to keep UI clean */
        .leaflet-container a.leaflet-popup-close-button {
          color: #9ca3af !important;
          padding: 6px !important;
          border-radius: 50% !important;
        }
        
        html.dark .leaflet-container a.leaflet-popup-close-button {
          color: #6b7280 !important;
        }
        
        .leaflet-container a.leaflet-popup-close-button:hover {
          background-color: rgba(0,0,0,0.05) !important;
          color: #4b5563 !important;
        }
        
        html.dark .leaflet-container a.leaflet-popup-close-button:hover {
          background-color: rgba(255,255,255,0.1) !important;
          color: #e5e7eb !important;
        }
      `,
        }}
      />
    </div>
  );
};

export default InteractiveComplaintMap;
