import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { CheckCircle, Clock, ShieldCheck, ArrowLeft, MapPin, Image as ImageIcon, Tag } from 'lucide-react';
import { API_BASE_URL, getUploadUrl } from '../config/api';
import { connectAsRole } from '../services/socket';
import ComplaintLocationPreview, { getValidLocation } from '../components/ComplaintLocationPreview';

const PublicBoard = () => {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authUser, setAuthUser] = useState(null);
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const navigate = useNavigate();

  const fetchComplaints = useCallback(async (userObj) => {
    try {
      setError('');
      const user = userObj || (() => {
        const raw = localStorage.getItem('user');
        return raw ? JSON.parse(raw) : null;
      })();

      const communityId =
        user?.communityId || user?.communityID || user?.community_id || null;

      // Strict tenant isolation: Transparency Hub only fetches complaints within the user's community.
      if (!communityId) {
        setComplaints([]);
        setLoading(false);
        return;
      }

      const headers = { 'x-community-id': String(communityId) };
      if (user?.role === 'admin' && user?.id) {
        headers['x-admin-id'] = String(user.id);
      }
      const effectiveRole =
        user?.role === 'admin' ? 'admin' : user?.role === 'worker' ? 'worker' : 'resident';
      const effectiveUserId = user?.workerId || user?.id || user?._id || '';

      const res = await axios.get(
        `${API_BASE_URL}/complaints/public?role=${encodeURIComponent(effectiveRole)}&userId=${encodeURIComponent(effectiveUserId)}`,
        { headers }
      );

      if (res.data.success) {
        setComplaints(res.data.complaints || []);
      } else {
        setError(res.data.message || 'Unable to load complaints.');
      }
    } catch (err) {
      console.error('Error fetching complaints', err);
      setError(err?.response?.data?.message || 'Unable to load Transparency Hub complaints.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const raw = localStorage.getItem('user');
    let parsed = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
        setAuthUser(parsed);
      } catch (_) {}
    }

    fetchComplaints(parsed);

    const communityId = parsed?.communityId || parsed?.communityID || parsed?.community_id || null;
    if (communityId && parsed?.role) {
      const socket = connectAsRole(parsed.role, communityId);
      const onComplaintChange = () => fetchComplaints(parsed);
      socket.on('complaint:updated', onComplaintChange);
      socket.on('complaint:deleted', onComplaintChange);
      return () => {
        socket.off('complaint:updated', onComplaintChange);
        socket.off('complaint:deleted', onComplaintChange);
      };
    }
  }, [fetchComplaints]);

  if (loading)
    return <div className="text-center py-20 text-gray-500 animate-pulse">Synchronizing Data...</div>;

  return (
    <div className="space-y-6 max-w-6xl mx-auto animate-fade-in pb-12 transition-colors duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-center bg-white/80 dark:bg-gray-900/60 backdrop-blur-xl p-8 rounded-3xl shadow-sm dark:shadow-none border border-gray-200 dark:border-gray-800 relative overflow-hidden transition-colors">
        <div className="absolute -top-20 -left-20 w-64 h-64 bg-primary/10 dark:bg-primary/5 rounded-full blur-[60px] transition-colors"></div>

        <div className="relative z-10 text-center sm:text-left mb-5 sm:mb-0">
          <div className="flex items-center justify-center sm:justify-start mb-2">
            <ShieldCheck className="w-6 h-6 text-primary mr-2" />
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight transition-colors">Transparency Hub</h1>
          </div>
          <p className="text-gray-500 dark:text-gray-400 transition-colors">
            Public log of {authUser?.communityName ? `${authUser.communityName} ` : 'community '}issues and resolution tracking ({complaints.length} total).
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-3">
          {authUser && (
            <button
              onClick={() => {
                if (authUser.role === 'admin') navigate('/admin/dashboard');
                else if (authUser.role === 'worker') navigate('/worker/dashboard');
                else navigate('/user/dashboard');
              }}
              className="flex items-center text-white dark:text-gray-950 font-bold bg-gradient-to-r from-primary to-cyan-500 dark:from-primary dark:to-cyan-400 hover:from-cyan-500 hover:to-primary dark:hover:from-cyan-400 dark:hover:to-primary px-6 py-2.5 rounded-xl transition-all shadow-md dark:shadow-lg shadow-primary/20 dark:shadow-primary/20 transform hover:-translate-y-0.5"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </button>
          )}
          {!authUser && (
            <Link to="/login" className="text-white dark:text-gray-950 font-bold bg-gradient-to-r from-primary to-cyan-500 dark:from-primary dark:to-cyan-400 hover:from-cyan-500 hover:to-primary dark:hover:from-cyan-400 dark:hover:to-primary px-6 py-2.5 rounded-xl transition-all shadow-md dark:shadow-lg shadow-primary/20 dark:shadow-primary/20 transform hover:-translate-y-0.5">
              Go to Portal
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-2xl text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {complaints.length === 0 ? (
          <div className="col-span-full text-center py-16 bg-gray-50 dark:bg-gray-900/40 rounded-3xl border border-gray-200 dark:border-gray-800/50 text-gray-500 transition-colors">
            {authUser?.communityId
              ? 'No complaints logged in the community yet. Everything is pristine!'
              : 'Please sign in to view your community’s Transparency Hub.'}
          </div>
        ) : (
          complaints.map((c) => {
            const loc = getValidLocation(c.location);
            return (
              <div
                key={c.id}
                className="bg-white/80 dark:bg-gray-900/60 backdrop-blur-md rounded-3xl border border-gray-200 dark:border-gray-800 p-6 hover:border-gray-300 dark:hover:border-gray-700 shadow-sm hover:shadow-md dark:shadow-none dark:hover:shadow-lg dark:hover:shadow-primary/5 transition-all flex flex-col relative group"
              >
                <div className="absolute inset-0 bg-gradient-to-b from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity rounded-3xl pointer-events-none"></div>

                <div className="flex justify-between items-start mb-3 relative z-10 gap-2">
                  <span className="text-sm font-bold text-gray-800 dark:text-white bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 px-3 py-1.5 rounded-lg shadow-inner transition-colors">
                    Flat {c.flatNumber}
                  </span>
                  {c.status === 'Completed' || c.status === 'Closed' ? (
                    <span className="flex items-center text-xs font-semibold text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-950/50 border border-green-200 dark:border-green-900/50 px-2.5 py-1.5 rounded-lg transition-colors">
                      <CheckCircle className="w-3.5 h-3.5 mr-1.5" /> {c.status === 'Closed' ? 'Closed' : 'Done'}
                    </span>
                  ) : (
                    <span className="flex items-center text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-2.5 py-1.5 rounded-lg transition-colors">
                      <Clock className="w-3.5 h-3.5 mr-1.5" /> {c.status}
                    </span>
                  )}
                </div>

                {c.category && (
                  <div className="mb-3 relative z-10">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-medium">
                      <Tag className="w-3 h-3 mr-1" />
                      {c.category}
                    </span>
                  </div>
                )}

                {c.image && (
                  <a
                    href={getUploadUrl(c.image)}
                    target="_blank"
                    rel="noreferrer"
                    className="block mb-4 rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50 relative z-10"
                  >
                    <img
                      src={getUploadUrl(c.image)}
                      alt={`Complaint from Flat ${c.flatNumber}`}
                      className="w-full h-44 object-cover hover:scale-[1.02] transition-transform"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.style.display = 'none';
                      }}
                    />
                  </a>
                )}

                <div className="flex-grow mb-4 relative z-10">
                  <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed transition-colors">
                    {c.text || <span className="italic text-gray-400 dark:text-gray-600">Attachment Provided</span>}
                  </p>
                </div>

                {loc && (
                  <div className="mb-4 relative z-10">
                    <button
                      type="button"
                      onClick={() => setSelectedComplaint(c)}
                      className="inline-flex items-center text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 mr-1.5" />
                      {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)} • View Map
                    </button>
                  </div>
                )}

                <div className="flex flex-col space-y-2 mt-auto pt-4 border-t border-gray-100 dark:border-gray-800/80 text-xs relative z-10 transition-colors">
                  <div className="flex justify-between items-center bg-gray-50 dark:bg-gray-950/30 p-2 rounded-lg transition-colors">
                    <span className="text-gray-500 uppercase tracking-wide">ID</span>
                    <span className="font-mono font-medium text-primary">#{c.id.substring(c.id.length - 6)}</span>
                  </div>
                  <div className="flex justify-between items-center bg-gray-50 dark:bg-gray-950/30 p-2 rounded-lg transition-colors">
                    <span className="text-gray-500 uppercase tracking-wide">Reported</span>
                    <span className="font-medium text-gray-700 dark:text-gray-300 transition-colors">{new Date(c.date).toLocaleDateString()}</span>
                  </div>
                  {c.assignedWorker && (
                    <div className="flex justify-between items-center bg-gray-50 dark:bg-gray-950/30 p-2 rounded-lg transition-colors">
                      <span className="text-gray-500 uppercase tracking-wide">Assigned</span>
                      <span className="font-medium text-gray-700 dark:text-gray-300 transition-colors">{c.assignedWorker}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedComplaint(c)}
                    className="w-full mt-1 py-2 text-xs font-semibold text-primary bg-primary/5 hover:bg-primary/10 border border-primary/20 rounded-xl transition-colors"
                  >
                    View Full Details
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Complaint Details Modal */}
      {selectedComplaint && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-950/80 backdrop-blur-sm"
          onClick={() => setSelectedComplaint(null)}
        >
          <div
            className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-gray-800 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-mono text-xs text-primary bg-primary/10 px-2 py-0.5 rounded">
                    #{selectedComplaint.id.substring(selectedComplaint.id.length - 6)}
                  </span>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                    Flat {selectedComplaint.flatNumber}
                  </span>
                  {selectedComplaint.category && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-primary/10 text-primary">
                      {selectedComplaint.category}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                  Complaint Details • {selectedComplaint.status}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Reported on {new Date(selectedComplaint.date).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedComplaint(null)}
                className="px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 text-sm font-semibold hover:bg-gray-200 dark:hover:bg-gray-700"
              >
                Close
              </button>
            </div>

            <div className="bg-gray-50 dark:bg-gray-950/50 p-4 rounded-2xl border border-gray-200 dark:border-gray-800">
              <span className="text-xs uppercase tracking-wide text-gray-500 block mb-1">Description</span>
              <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap">
                {selectedComplaint.text || 'Attachment provided without description.'}
              </p>
            </div>

            {selectedComplaint.image && (
              <div>
                <span className="text-xs uppercase tracking-wide text-gray-500 flex items-center mb-2">
                  <ImageIcon className="w-3.5 h-3.5 mr-1.5" />
                  Attached Image
                </span>
                <a href={getUploadUrl(selectedComplaint.image)} target="_blank" rel="noreferrer">
                  <img
                    src={getUploadUrl(selectedComplaint.image)}
                    alt="Complaint evidence"
                    className="w-full max-h-80 object-contain rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950"
                  />
                </a>
              </div>
            )}

            {getValidLocation(selectedComplaint.location) && (
              <div>
                <span className="text-xs uppercase tracking-wide text-gray-500 flex items-center mb-2">
                  <MapPin className="w-3.5 h-3.5 mr-1.5" />
                  Pinned Location
                </span>
                <ComplaintLocationPreview
                  location={selectedComplaint.location}
                  label={`Flat ${selectedComplaint.flatNumber} Complaint`}
                />
              </div>
            )}

            {selectedComplaint.assignedWorker && (
              <div className="bg-gray-50 dark:bg-gray-950/50 p-3 rounded-xl border border-gray-200 dark:border-gray-800 text-sm">
                <span className="text-xs uppercase tracking-wide text-gray-500 block mb-0.5">Assigned Worker</span>
                <span className="font-medium text-gray-900 dark:text-white">{selectedComplaint.assignedWorker}</span>
              </div>
            )}

            {selectedComplaint.adminRemarks && (
              <div className="bg-primary/5 p-3 rounded-xl border border-primary/20 text-sm">
                <span className="text-xs uppercase tracking-wide text-primary block mb-0.5">Admin Remarks</span>
                <span className="text-gray-800 dark:text-gray-200">{selectedComplaint.adminRemarks}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicBoard;
