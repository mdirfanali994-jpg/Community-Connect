import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ArrowLeft, MapPin } from 'lucide-react';
import InteractiveComplaintMap from '../components/InteractiveComplaintMap';
import { API_BASE_URL } from '../config/api';

const CommunityMap = () => {
  const [complaints, setComplaints] = useState([]);
  const [boundary, setBoundary] = useState(null);
  const [boundaryConfigured, setBoundaryConfigured] = useState(false);
  const [boundaryError, setBoundaryError] = useState(null);
  const [boundaryCenter, setBoundaryCenter] = useState(null);
  const [communityName, setCommunityName] = useState('');
  const [unlocatedCount, setUnlocatedCount] = useState(0);
  const [userRole, setUserRole] = useState('user');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const raw = localStorage.getItem('user');
        const user = raw ? JSON.parse(raw) : null;
        const communityId = user?.communityId || user?.communityID || user?.community_id || null;
        const userId = user?.id || user?._id || user?.workerId || null;
        const role = user?.role || 'user';
        setUserRole(role);
        setCommunityName(user?.communityName || 'Your Society');
        const token = localStorage.getItem('token');

        const headers = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        if (communityId) headers['x-community-id'] = String(communityId);
        if (userId) {
          if (role === 'admin') {
            headers['x-admin-id'] = String(userId);
          } else if (role === 'worker' || role === 'security') {
            headers['x-worker-id'] = String(userId);
          } else {
            headers['x-user-id'] = String(userId);
          }
        }

        // Coordinate validator: strictly checks finite numbers within valid geographic ranges
        // Never relies on truthiness checks so valid zero coordinates are preserved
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

        // If unauthenticated or no community context, display neutral map view cleanly
        if (!userId && !communityId) {
          setComplaints([]);
          setBoundary(null);
          setBoundaryConfigured(false);
          setBoundaryError(null);
          setBoundaryCenter(null);
          setLoading(false);
          return;
        }

        // 1. Fetch complaints for community
        const complaintsPromise = axios.get(`${API_BASE_URL}/complaints`, {
          headers,
          params: { role, userId }
        }).catch((err) => {
          console.warn('Map complaints fetch notice:', err?.response?.data?.message || err?.message);
          return null;
        });

        // 2. Fetch community boundary from backend
        const boundaryPromise = axios.get(`${API_BASE_URL}/boundary`, {
          headers,
          params: { userId }
        }).catch((err) => {
          console.warn('Map boundary fetch notice:', err?.response?.data?.message || err?.message);
          return null;
        });

        const [complaintsRes, boundaryRes] = await Promise.all([complaintsPromise, boundaryPromise]);

        // Process complaints
        if (complaintsRes?.data?.success && Array.isArray(complaintsRes.data.complaints)) {
          let validComplaints = [];
          let unlocated = 0;
          complaintsRes.data.complaints.forEach((c) => {
            const rawLat = c.location?.lat ?? c.lat;
            const rawLng = c.location?.lng ?? c.lng;
            if (isValidCoordinate(rawLat, rawLng)) {
              const lat = Number(rawLat);
              const lng = Number(rawLng);
              validComplaints.push({
                ...c,
                location: {
                  ...(c.location || {}),
                  lat,
                  lng
                },
                lat,
                lng
              });
            } else {
              unlocated++;
            }
          });
          setComplaints(validComplaints);
          setUnlocatedCount(unlocated);
        } else {
          setComplaints([]);
          setUnlocatedCount(0);
        }

        // Process boundary
        if (boundaryRes?.data?.success && boundaryRes.data.configured && boundaryRes.data.boundary) {
          const b = boundaryRes.data.boundary;
          setBoundary(b);
          setBoundaryConfigured(true);
          setBoundaryError(null);

          if (b.mode === 'radius' && b.center && isValidCoordinate(b.center.lat, b.center.lng)) {
            setBoundaryCenter([Number(b.center.lat), Number(b.center.lng)]);
          } else if (b.mode === 'polygon' && Array.isArray(b.polygon)) {
            const validPts = b.polygon.filter(pt => isValidCoordinate(pt?.lat, pt?.lng));
            if (validPts.length >= 3) {
              const sum = validPts.reduce(
                (acc, pt) => ({ lat: acc.lat + Number(pt.lat), lng: acc.lng + Number(pt.lng) }),
                { lat: 0, lng: 0 }
              );
              setBoundaryCenter([sum.lat / validPts.length, sum.lng / validPts.length]);
            }
          }
        } else {
          setBoundary(null);
          setBoundaryConfigured(false);
          if (boundaryRes?.data?.message) {
            setBoundaryError(boundaryRes.data.message);
          } else if (!boundaryRes) {
            setBoundaryError('Unable to retrieve community boundary configuration.');
          } else {
            setBoundaryError('No boundary configured for this community.');
          }
        }
      } catch (error) {
        console.error('Error fetching map data:', error);
        setBoundaryError('Failed to load map data from server.');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  return (
    <div className="space-y-6 animate-fade-in transition-colors duration-300 h-[calc(100vh-6rem)] flex flex-col pb-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 bg-white/80 dark:bg-gray-900/60 backdrop-blur-xl p-6 rounded-3xl shadow-sm dark:shadow-none border border-gray-200 dark:border-gray-800 transition-colors shrink-0">
        <div className="flex items-center min-w-0">
          <div className="p-3 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl mr-4 shrink-0">
            <MapPin className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white transition-colors break-words">
              Community Map {communityName ? `— ${communityName}` : ''}
            </h1>
            <p className="text-gray-500 dark:text-gray-400 mt-1 transition-colors text-sm">
              Real geographical map view of community boundary, coordinates, and complaint statuses
            </p>
          </div>
        </div>
        <Link
          to={userRole === 'admin' ? '/admin/dashboard' : userRole === 'worker' ? '/worker/dashboard' : '/user/dashboard'}
          className="flex items-center whitespace-nowrap shrink-0 self-start sm:self-center px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-sm font-medium text-gray-700 dark:text-gray-300 rounded-xl transition-colors"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Link>
      </div>

      <div className="flex-grow w-full relative z-0">
        {loading ? (
          <div className="w-full h-full flex items-center justify-center bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
          </div>
        ) : (
          <InteractiveComplaintMap
            complaintsData={complaints}
            communityBoundary={boundary}
            communityCenter={boundaryCenter}
            communityName={communityName}
            boundaryConfigured={boundaryConfigured}
            boundaryError={boundaryError}
            unlocatedCount={unlocatedCount}
          />
        )}
      </div>
    </div>
  );
};

export default CommunityMap;
