const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// MongoDB fallback: serve files from DB if not on disk (survives Render restarts)
const {
  upload,
  complaintUpload,
  uploadsDir,
  getFileFromMongo,
  deleteFileFromMongo,
  persistUploadedFiles,
} = require('./middleware/multer');

app.use('/uploads', async (req, res, next) => {
  const rawPath = req.path.replace(/^\/+/, '');
  if (!rawPath) return next();
  let filename = rawPath;
  try {
    filename = decodeURIComponent(rawPath);
  } catch (_) {
    return res.status(400).json({ success: false, message: 'Invalid filename encoding' });
  }
  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return res.status(400).json({ success: false, message: 'Invalid filename' });
  }
  try {
    const fileDoc = await getFileFromMongo(filename);
    if (fileDoc && fileDoc.data) {
      res.set('Content-Type', fileDoc.mimeType || 'application/octet-stream');
      res.set('Cache-Control', 'public, max-age=31536000');
      return res.send(fileDoc.data);
    }
  } catch (_) {}
  next();
});

// Ensure uploads directory exists
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// In-memory data store for Prototype (fallback when MongoDB is not connected)
const users = [
    { id: 1, email: 'resident@test.com', password: 'resident123', role: 'resident', name: 'John Doe', flat: 'A-101', communityName: null, communityId: null },
    { id: 2, email: 'admin@test.com', password: 'admin123', role: 'admin', name: 'Admin User', flat: 'Admin', communityName: null, communityId: null },
    { id: 3, email: 'worker@test.com', password: 'worker123', role: 'worker', name: 'Bob Builder', flat: 'Worker', communityName: null, communityId: null }
];

// MongoDB (Atlas) integration
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Complaint = require('./models/Complaint');


dotenv.config({ path: path.resolve(__dirname, '.env') });

const notificationRoutes = require('./routes/notificationRoutes');
const { createComplaintSubmittedNotification } = require('./services/notificationService');
const workerRoutes = require('./routes/workerRoutes');
const workerAssignmentRoutes = require('./routes/workerAssignmentRoutes');

const onboardingRoutes = require('./routes/onboardingRoutes');
const adminResidentRequestsRoutes = require('./routes/adminResidentRequestsRoutes');
const financeRoutes = require('./routes/financeRoutes');
const visitorRoutes = require('./routes/visitorRoutes');
const packageRoutes = require('./routes/packageRoutes');
const noticeRoutes = require('./routes/noticeRoutes');
const eventRoutes = require('./routes/eventRoutes');
const pollRoutes = require('./routes/pollRoutes');
const boundaryRoutes = require('./routes/boundaryRoutes');

// Pass Socket.IO and notification service to controllers
const { setIO: setWorkerIO, setNotificationService } = require('./controllers/workerController');
const { setIO: setAssignmentIO } = require('./controllers/workerAssignmentController');
const { setIO: setVisitorIO } = require('./controllers/visitorController');
const { setIO: setPackageIO } = require('./controllers/packageController');
const { setIO: setNoticeIO } = require('./controllers/noticeController');
const { setIO: setEventIO } = require('./controllers/eventController');
const { setIO: setPollIO } = require('./controllers/pollController');
const { setIO: setCommunityIO } = require('./services/communityService');

setWorkerIO(io);
setAssignmentIO(io);
setVisitorIO(io);
setPackageIO(io);
setNoticeIO(io);
setEventIO(io);
setPollIO(io);
setCommunityIO(io);
setNotificationService({ createComplaintSubmittedNotification });

// Notification routes (new)
app.use(notificationRoutes);

// Worker management routes (new)
app.use(workerRoutes);

// Worker assignment routes (new)
app.use(workerAssignmentRoutes);

// Visitor management routes (Phase 4, Module 2)
// Routes define full /api/visitors paths internally.
app.use(visitorRoutes);

// Package management routes (Phase 5, Module 1)
// Routes define full /api/packages paths internally.
app.use(packageRoutes);

// Notice board routes (Phase 5, Module 2)
// Routes define full /api/notices paths internally.
app.use(noticeRoutes);

// Event management routes (Phase 5, Module 3)
// Routes define full /api/events paths internally.
app.use(eventRoutes);

// Community poll routes (Phase 5, Module 4)
// Routes define full /api/polls paths internally.
app.use(pollRoutes);

// Community geofence boundary routes
app.use(boundaryRoutes);

// Society onboarding routes (new)
// IMPORTANT: onboardingRoutes already defines paths like /create-community and /join-community.
// Mount under /api/onboarding to match frontend calls.
app.use('/api/onboarding', onboardingRoutes);


// Admin resident request approval routes (new)
// Keep all admin approval REST endpoints under /api to match frontend calls.
app.use('/api', adminResidentRequestsRoutes);

// Finance & Maintenance routes (Phase 4, Module 1)
// Routes define full /api/finance paths internally.
app.use(financeRoutes);

// Auth session & token routes (/api/auth/me, /api/logout)
const authRoutes = require('./routes/authRoutes');
app.use(authRoutes);

const MONGODB_URI = process.env.MONGODB_URI;
let mongoConnected = false;
let mongodServer = null;

mongoose.connection.on('connected', () => {
    mongoConnected = true;
});

mongoose.connection.on('disconnected', () => {
    mongoConnected = false;
});

async function startMongo() {
    if (!MONGODB_URI) {
        console.warn('MONGODB_URI is not set. Trying mongodb-memory-server...');
        await startMemoryMongo();
        return;
    }

    try {
        await mongoose.connect(MONGODB_URI, {
            autoIndex: true,
            serverSelectionTimeoutMS: 10000,
            connectTimeoutMS: 10000,
        });
        mongoConnected = true;
        console.log('MongoDB connected to database:', mongoose.connection.name);
    } catch (err) {
        mongoConnected = false;
        console.error('MongoDB connection error:', err.message);
        if (process.env.ALLOW_MEMORY_MONGO_FALLBACK === 'true') {
            console.log('Falling back to mongodb-memory-server...');
            await startMemoryMongo();
        }
    }
}

async function startMemoryMongo() {
    try {
        const { MongoMemoryServer } = require('mongodb-memory-server');
        mongodServer = await MongoMemoryServer.create();
        const uri = mongodServer.getUri();
        console.log('MongoMemoryServer started at:', uri);
        await mongoose.connect(uri, {
            autoIndex: true,
            serverSelectionTimeoutMS: 5000,
            connectTimeoutMS: 5000,
        });
        mongoConnected = true;
        console.log('MongoDB connected to in-memory instance');
    } catch (memErr) {
        console.error('Failed to start mongodb-memory-server:', memErr.message);
        console.log('Server will run with in-memory data only.');
    }
}

// Start MongoDB connection
const mongoReadyPromise = startMongo();

const ensureMongoConnected = async (req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
        try {
            await mongoReadyPromise;
        } catch (_) {}
    }
    if (mongoose.connection.readyState !== 1) {
        mongoConnected = false;
        return res.status(503).json({ success: false, message: 'MongoDB not connected' });
    }
    mongoConnected = true;
    next();
};

// Login API (DB-backed for newly onboarded users; fallback to in-memory demo users)
const CommunityUser = require('./models/CommunityUser');
const Worker = require('./models/Worker');
const { createSession, verifySession } = require('./services/authService');

function isValidObjectId(v) {
    return !!v && /^[a-fA-F0-9]{24}$/.test(String(v));
}

function getBearerSession(req) {
    const authHeader = req.headers['authorization'];
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        return verifySession(authHeader.slice(7).trim());
    }
    return null;
}

app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Email and password are required' });
        }

        const normalizedEmail = String(email).toLowerCase().trim();

        // PRIORITY 1: If MongoDB is connected, query DB first
        if (mongoConnected) {
            // Check CommunityUser collection (admin, resident, onboarded worker)
            const dbUser = await CommunityUser.findOne({ email: normalizedEmail }).lean();
            if (dbUser) {
                const bcrypt = require('bcryptjs');
                const ok = await bcrypt.compare(password, dbUser.password);
                if (!ok) {
                    return res.status(401).json({ success: false, message: 'Invalid credentials' });
                }

                if (dbUser.status === 'pending') {
                    return res.status(403).json({
                        success: false,
                        message: 'Your registration is waiting for Admin approval.'
                    });
                }

                if (dbUser.status === 'rejected' || dbUser.isActive === false) {
                    return res.status(403).json({
                        success: false,
                        message: 'Your registration was rejected by the Community Administrator.'
                    });
                }

                // Lookup community name
                const Community = require('./models/Community');
                let communityName = null;
                try {
                    const community = await Community.findById(dbUser.communityId).lean();
                    communityName = community?.name || null;
                } catch (e) {
                    console.error(`Community lookup failed for id ${dbUser.communityId}:`, e.message);
                }

                const userWithoutPassword = {
                    id: dbUser._id?.toString(),
                    fullName: dbUser.fullName,
                    name: dbUser.fullName,
                    role: dbUser.role,
                    block: dbUser.block,
                    flat: dbUser.flatNumber,
                    communityId: dbUser.communityId?.toString(),
                    communityName: communityName,
                    status: dbUser.status
                };

                const { token } = createSession(userWithoutPassword);
                return res.json({ success: true, token, user: userWithoutPassword });
            }

            // Check Worker collection
            const workerDb = await Worker.findOne({ email: normalizedEmail }).lean();
            if (workerDb) {
                const bcrypt = require('bcryptjs');
                const ok = await bcrypt.compare(password, workerDb.password);
                if (!ok) {
                    return res.status(401).json({ success: false, message: 'Invalid credentials' });
                }

                if (workerDb.status === 'Pending') {
                    return res.status(403).json({ success: false, message: 'Your registration is awaiting approval from the Society Admin.' });
                }

                if (workerDb.status === 'Rejected' || workerDb.isActive === false) {
                    return res.status(403).json({
                        success: false,
                        message: workerDb.rejectionReason
                            ? `Your registration was rejected: ${workerDb.rejectionReason}`
                            : 'Your registration was rejected by the Community Administrator.'
                    });
                }

                if (workerDb.status === 'Suspended') {
                    return res.status(403).json({ success: false, message: 'Your account has been suspended. Please contact the Community Administrator.' });
                }

                const workerCommunityId = workerDb.communityId?.toString?.() || workerDb.societyId || null;

                // Determine worker role (for role-based dashboards)
                const { professionToRole } = require('./constants/workerRoles');
                const workerRole = workerDb.role || professionToRole(workerDb.profession);

                let workerCommunityName = null;
                if (workerCommunityId) {
                    try {
                        const Community = require('./models/Community');
                        const community = await Community.findById(workerCommunityId).lean();
                        workerCommunityName = community?.name || null;
                    } catch (e) {
                        console.error(`Worker community lookup failed for id ${workerCommunityId}:`, e.message);
                    }
                }

                const workerUser = {
                    id: workerDb._id?.toString(),
                    name: workerDb.name,
                    role: 'worker',
                    workerId: workerDb._id?.toString(),
                    profession: workerDb.profession,
                    workerRole,
                    communityId: workerCommunityId,
                    communityName: workerCommunityName,
                    status: workerDb.status
                };

                const { token } = createSession(workerUser);
                return res.json({
                    success: true,
                    token,
                    user: workerUser
                });
            }
        }

        // PRIORITY 2: Fallback to in-memory demo users (MongoDB not connected, or user not found in DB)
        const demoUser = users.find(u => u.email === email && u.password === password);
        if (demoUser) {
            const { password: _, ...userWithoutPassword } = demoUser;
            const { token } = createSession(userWithoutPassword);
            return res.json({ success: true, token, user: userWithoutPassword });
        }

        return res.status(401).json({ success: false, message: 'Invalid credentials' });
    } catch (err) {
        console.error('login error:', err);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
});


// Create Complaint API
app.post(
    '/api/complaints',
    ensureMongoConnected,
    complaintUpload.fields([{ name: 'image', maxCount: 1 }, { name: 'voice', maxCount: 1 }]),
    persistUploadedFiles,
    async (req, res) => {
        try {
            const { text, userId, userName, flatNumber, location, category, priority } = req.body;

            const session = getBearerSession(req);
            if (req.headers['authorization'] && !session) {
                return res.status(401).json({ success: false, message: 'Invalid or expired session' });
            }
            if (session && session.role !== 'resident') {
                return res.status(403).json({ success: false, message: 'Forbidden: only residents can submit complaints' });
            }

            const effectiveUserId = session?.id || (userId ? String(userId).trim() : null);
            if (!effectiveUserId || !isValidObjectId(effectiveUserId)) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }
            if (session && userId && String(userId).trim() !== String(session.id)) {
                return res.status(403).json({ success: false, message: 'Forbidden: user identity mismatch' });
            }

            // Derive communityId strictly from CommunityUser on the backend
            const userDoc = await CommunityUser.findOne({
                _id: effectiveUserId,
                role: 'resident',
                isActive: true,
                status: { $ne: 'rejected' }
            }).lean();

            const derivedCommunityId = userDoc?.communityId?.toString?.() || null;

            // Hard requirement: never allow creation without a valid communityId.
            if (!derivedCommunityId) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }

            const imageFile = req.files?.image?.[0]?.filename || null;
            const voiceFile = req.files?.voice?.[0]?.filename || null;

            if (!String(text || '').trim() && !imageFile && !voiceFile) {
                return res.status(400).json({ success: false, message: 'Please provide text, an image, or voice recording for your complaint.' });
            }

            let parsedLocation = null;
            if (location) {
                try {
                    const locObj = typeof location === 'string' ? JSON.parse(location) : location;
                    if (locObj && Number.isFinite(Number(locObj.lat)) && Number.isFinite(Number(locObj.lng))) {
                        parsedLocation = { lat: Number(locObj.lat), lng: Number(locObj.lng) };
                    }
                } catch (_) {
                    return res.status(400).json({ success: false, message: 'Invalid location format' });
                }
            }

            const allowedPriorities = ['Low', 'Medium', 'High', 'Urgent'];
            const validPriority = allowedPriorities.includes(priority) ? priority : 'Medium';
            const nowISO = new Date().toISOString();

            const newComplaint = {
                id: Date.now().toString(),
                communityId: derivedCommunityId,
                userId: String(userDoc._id),
                residentId: String(userDoc._id),
                userName: String(userName || userDoc.fullName || '').trim() || 'Resident',
                flatNumber: String(flatNumber || userDoc.flatNumber || '').trim() || '-',
                text: String(text || '').trim(),
                category: category ? String(category).trim() : '',
                priority: validPriority,
                image: imageFile,
                voice: voiceFile,
                location: parsedLocation,
                status: 'Submitted',
                assignedWorker: null,
                expectedCompletionDate: null,
                adminRemarks: '',
                timeline: { submitted: nowISO },
                date: nowISO,
                createdAt: nowISO
            };

            const saved = await Complaint.create(newComplaint);
            const savedObj = saved.toObject ? saved.toObject() : saved;

            // Create a role-based notification for Admins and emit via Socket.IO (real-time).
            try {
                const notification = await createComplaintSubmittedNotification({ complaint: savedObj });
                const communityId = notification?.communityId ? String(notification.communityId) : derivedCommunityId;
                const adminRoom = communityId ? `admin:${communityId}` : 'admin:unknown';
                io.to(adminRoom).emit('notification:new', notification);
                io.to(adminRoom).emit('complaint:updated', savedObj);
                if (communityId) {
                    io.to(`resident:${communityId}`).emit('complaint:updated', savedObj);
                }
            } catch (notifyErr) {
                console.error('Notification emit error:', notifyErr);
            }

            return res.status(201).json({ success: true, complaint: savedObj });
        } catch (error) {
            console.error('POST /api/complaints error:', error);
            return res.status(500).json({
                success: false,
                message: 'Failed to submit complaint'
            });
        }
    }
);

// Public Transparency Hub API (community-scoped for authenticated users)
app.get('/api/complaints/public', ensureMongoConnected, async (req, res) => {
    try {
        const session = getBearerSession(req);
        if (req.headers['authorization'] && !session) {
            return res.status(401).json({ success: false, message: 'Invalid or expired session' });
        }

        let scopeCommunityId = null;

        if (session?.communityId && isValidObjectId(session.communityId)) {
            scopeCommunityId = String(session.communityId);
        } else {
            const xCommunityId = req.headers['x-community-id'];
            const xAdminId = req.headers['x-admin-id'];
            const queryUserId = req.query.userId ? String(req.query.userId).trim() : null;
            const queryRole = req.query.role ? String(req.query.role).trim() : null;

            if (xAdminId && xCommunityId && isValidObjectId(xAdminId) && isValidObjectId(xCommunityId)) {
                const admin = await CommunityUser.findOne({ _id: xAdminId, role: 'admin', communityId: xCommunityId }).lean();
                scopeCommunityId = admin?.communityId?.toString?.() || null;
            } else if (queryUserId && isValidObjectId(queryUserId)) {
                if (queryRole === 'worker') {
                    const workerDoc = await Worker.findOne({ _id: queryUserId, isActive: true }).lean();
                    scopeCommunityId = workerDoc?.communityId?.toString?.() || workerDoc?.societyId || null;
                } else {
                    const userDoc = await CommunityUser.findOne({
                        _id: queryUserId,
                        isActive: { $ne: false },
                        status: { $ne: 'rejected' }
                    }).lean();
                    scopeCommunityId = userDoc?.communityId?.toString?.() || null;
                }
            }
        }

        if (!scopeCommunityId) {
            return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
        }

        const complaints = await Complaint.find(
            { communityId: scopeCommunityId },
            {
                id: 1,
                flatNumber: 1,
                text: 1,
                category: 1,
                priority: 1,
                image: 1,
                voice: 1,
                location: 1,
                status: 1,
                assignedWorker: 1,
                adminRemarks: 1,
                date: 1,
                createdAt: 1,
                timeline: 1,
                completion: 1,
            }
        )
            .sort({ createdAt: -1, date: -1 })
            .lean();

        return res.json({ success: true, complaints });
    } catch (err) {
        console.error('GET /api/complaints/public error:', err);
        return res.status(500).json({ success: false, message: 'Server error retrieving transparency hub complaints' });
    }
});

// Get Complaints API (community-scoped)
app.get('/api/complaints', ensureMongoConnected, async (req, res) => {
    try {
        const session = getBearerSession(req);
        if (req.headers['authorization'] && !session) {
            return res.status(401).json({ success: false, message: 'Invalid or expired session' });
        }

        const requestedRole = req.query.role || session?.role;
        const requestedUserId = req.query.userId || (requestedRole !== 'admin' ? session?.id : null);

        let query = {};
        let scopeCommunityId = null;

        if (requestedRole === 'user' || requestedRole === 'resident') {
            if (!requestedUserId) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }
            if (session && session.role === 'resident' && String(requestedUserId) !== String(session.id)) {
                return res.status(403).json({ success: false, message: 'Forbidden: resident ownership mismatch' });
            }

            const uidStr = String(requestedUserId).trim();
            if (isValidObjectId(uidStr)) {
                const userDoc = await CommunityUser.findOne({
                    _id: uidStr,
                    role: 'resident',
                    isActive: { $ne: false },
                    status: { $ne: 'rejected' }
                }).lean();
                scopeCommunityId = userDoc?.communityId?.toString?.() || null;
                if (!scopeCommunityId) {
                    return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
                }
                const residentOr = [
                    { residentId: uidStr },
                    { userId: uidStr },
                    { userId: new mongoose.Types.ObjectId(uidStr) }
                ];
                const parsedPrefix = parseInt(uidStr, 10);
                if (Number.isFinite(parsedPrefix) && userDoc.fullName && userDoc.flatNumber) {
                    residentOr.push({
                        residentId: null,
                        userId: parsedPrefix,
                        userName: userDoc.fullName,
                        flatNumber: userDoc.flatNumber
                    });
                }
                query = {
                    communityId: scopeCommunityId,
                    $or: residentOr
                };
            } else if (/^\d+$/.test(uidStr)) {
                // Demo fallback only for purely numeric prototype IDs
                const numericId = Number(uidStr);
                query = {
                    $or: [
                        { userId: numericId },
                        { userId: uidStr },
                        { residentId: uidStr }
                    ]
                };
            } else {
                return res.status(403).json({ success: false, message: 'Forbidden: invalid user identity' });
            }
        } else if (requestedRole === 'worker') {
            const widStr = String(requestedUserId || session?.workerId || session?.id || '').trim();
            if (!widStr || !isValidObjectId(widStr)) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }
            if (session && session.role === 'worker' && widStr !== String(session.workerId || session.id)) {
                return res.status(403).json({ success: false, message: 'Forbidden: worker identity mismatch' });
            }
            const workerDoc = await Worker.findOne({ _id: widStr, isActive: true }).lean();
            scopeCommunityId = workerDoc?.communityId?.toString?.() || workerDoc?.societyId || null;
            if (!scopeCommunityId) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }
            const workerOr = [{ 'assignment.workerId': widStr }];
            if (workerDoc?.name) {
                workerOr.push({ assignedWorker: workerDoc.name });
            }
            query = {
                communityId: scopeCommunityId,
                $or: workerOr
            };
        } else {
            // Admin: validate identity via headers or Bearer token
            let xAdminId = req.headers['x-admin-id'];
            let xCommunityId = req.headers['x-community-id'];
            if ((!xAdminId || !xCommunityId) && session && session.role === 'admin') {
                xAdminId = xAdminId || session.id;
                xCommunityId = xCommunityId || session.communityId;
            }
            if (!xAdminId || !xCommunityId || !isValidObjectId(xAdminId) || !isValidObjectId(xCommunityId)) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }
            const admin = await CommunityUser.findOne({ _id: xAdminId, role: 'admin', communityId: xCommunityId }).lean();
            scopeCommunityId = admin?.communityId?.toString?.() || null;
            if (!scopeCommunityId) {
                return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
            }
            query = { communityId: scopeCommunityId };
        }

        const filteredComplaints = await Complaint.find(query).sort({ createdAt: -1, date: -1 }).lean();
        return res.json({ success: true, complaints: filteredComplaints });
    } catch (err) {
        console.error('GET /api/complaints error:', {
            name: err?.name,
            message: err?.message,
            stack: err?.stack,
            role: req.query?.role || null,
            userId: req.query?.userId || null,
            mongoReadyState: mongoose.connection.readyState,
        });
        return res.status(500).json({ success: false, message: 'Server error retrieving complaints' });
    }
});

// Update Complaint Status API (Admin or assigned Worker) - community-scoped
app.put('/api/complaints/:id', ensureMongoConnected, async (req, res) => {
    try {
        const { id } = req.params;
        const { status, assignedWorker, adminRemarks, expectedCompletionDate } = req.body;

        const session = getBearerSession(req);
        if (req.headers['authorization'] && !session) {
            return res.status(401).json({ success: false, message: 'Invalid or expired session' });
        }

        let xAdminId = req.headers['x-admin-id'];
        let xCommunityId = req.headers['x-community-id'];
        if ((!xAdminId || !xCommunityId) && session && session.role === 'admin') {
            xAdminId = xAdminId || session.id;
            xCommunityId = xCommunityId || session.communityId;
        }

        let scopeCommunityId = null;
        let callerRole = null;
        let callerWorkerId = null;

        // Admin scope
        if (xAdminId && xCommunityId && isValidObjectId(xAdminId) && isValidObjectId(xCommunityId)) {
            const admin = await CommunityUser.findOne({
                _id: xAdminId,
                role: 'admin',
                communityId: xCommunityId
            }).lean();
            if (admin) {
                scopeCommunityId = admin.communityId.toString();
                callerRole = 'admin';
            }
        }

        // Worker scope (restricted to complaints assigned to them, status updates only)
        if (!scopeCommunityId) {
            const candidateWorkerId = session?.role === 'worker'
                ? (session.workerId || session.id)
                : (req.query?.workerId || req.body?.workerId || ((req.query?.role || req.body?.role) === 'worker' ? (req.query?.userId || req.body?.userId) : null));
            if (candidateWorkerId && isValidObjectId(candidateWorkerId)) {
                const workerDoc = await Worker.findOne({ _id: String(candidateWorkerId), isActive: true }).lean();
                if (workerDoc) {
                    scopeCommunityId = workerDoc.communityId?.toString?.() || workerDoc.societyId || null;
                    callerRole = 'worker';
                    callerWorkerId = String(workerDoc._id);
                }
            }
        }

        if (!scopeCommunityId) {
            return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
        }

        const update = {};
        if (status) {
            update.status = status;
            const nowISO = new Date().toISOString();
            if (status === 'Verified') update['timeline.verified'] = nowISO;
            if (status === 'Completed') update['timeline.completed'] = nowISO;
        }
        if (callerRole === 'admin') {
            if (assignedWorker !== undefined) {
                update.assignedWorker = assignedWorker;
                if (!assignedWorker) {
                    update['assignment.workerId'] = null;
                    update['assignment.assignmentStatus'] = null;
                    update.workerDetails = { workerId: null, name: '', photo: '', phone: '', skills: [] };
                }
            }
            if (adminRemarks !== undefined) update.adminRemarks = adminRemarks;
            if (expectedCompletionDate !== undefined) update.expectedCompletionDate = expectedCompletionDate;
        }

        const filter = { id, communityId: scopeCommunityId };
        if (callerRole === 'worker') {
            filter['assignment.workerId'] = callerWorkerId;
        }

        const updated = await Complaint.findOneAndUpdate(
            filter,
            update,
            { new: true, lean: true }
        );

        if (updated) {
            io.to(`admin:${scopeCommunityId}`).emit('complaint:updated', updated);
            io.to(`resident:${scopeCommunityId}`).emit('complaint:updated', updated);
            io.to(`worker:${scopeCommunityId}`).emit('complaint:updated', updated);
            return res.json({ success: true, complaint: updated });
        }

        return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
    } catch (err) {
        console.error('PUT /api/complaints/:id error:', err);
        return res.status(500).json({ success: false, message: 'Server error updating complaint' });
    }
});

// Delete Complaint API (Admin only)
app.delete('/api/complaints/:id', ensureMongoConnected, async (req, res) => {
    try {
        const { id } = req.params;

        const session = getBearerSession(req);
        if (req.headers['authorization'] && !session) {
            return res.status(401).json({ success: false, message: 'Invalid or expired session' });
        }

        let xAdminId = req.headers['x-admin-id'];
        let xCommunityId = req.headers['x-community-id'];
        if ((!xAdminId || !xCommunityId) && session && session.role === 'admin') {
            xAdminId = xAdminId || session.id;
            xCommunityId = xCommunityId || session.communityId;
        }

        if (!xAdminId || !xCommunityId || !isValidObjectId(xAdminId) || !isValidObjectId(xCommunityId)) {
            return res.status(403).json({ success: false, message: 'Forbidden: admin identity required' });
        }

        const admin = await CommunityUser.findOne({ _id: xAdminId, role: 'admin', communityId: xCommunityId }).lean();
        const scopeCommunityId = admin?.communityId?.toString?.() || null;
        if (!scopeCommunityId) {
            return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
        }

        const deletedComplaint = await Complaint.findOneAndDelete({ id, communityId: scopeCommunityId }).lean();

        if (deletedComplaint) {
            if (deletedComplaint.image) {
                const imagePath = path.join(uploadsDir, deletedComplaint.image);
                if (fs.existsSync(imagePath)) {
                    fs.unlinkSync(imagePath);
                }
                await deleteFileFromMongo(deletedComplaint.image);
            }
            if (deletedComplaint.voice) {
                const voicePath = path.join(uploadsDir, deletedComplaint.voice);
                if (fs.existsSync(voicePath)) {
                    fs.unlinkSync(voicePath);
                }
                await deleteFileFromMongo(deletedComplaint.voice);
            }

            io.to(`admin:${scopeCommunityId}`).emit('complaint:deleted', { id });
            io.to(`resident:${scopeCommunityId}`).emit('complaint:deleted', { id });
            io.to(`worker:${scopeCommunityId}`).emit('complaint:deleted', { id });
            return res.json({ success: true, message: 'Complaint deleted successfully' });
        }

        return res.status(403).json({ success: false, message: 'Forbidden: community isolation' });
    } catch (err) {
        console.error('DELETE /api/complaints/:id error:', err);
        return res.status(500).json({ success: false, message: 'Server error deleting complaint' });
    }
});

const Community = require('./models/Community');

// Map Settings API — per-society
app.get('/api/settings/map', ensureMongoConnected, async (req, res) => {
    try {
        // Derive communityId from identity headers
        const xAdminId = req.headers['x-admin-id'];
        const xCommunityId = req.headers['x-community-id'];
        const communityId = xCommunityId || null;

        if (!communityId) {
            return res.json({ success: true, mapUrl: null });
        }

        const community = await Community.findById(communityId).select({ mapFilename: 1 }).lean();
        const mapFilename = community?.mapFilename || null;

        res.json({
            success: true,
            mapUrl: mapFilename
                ? `/uploads/${mapFilename}`
                : null
        });
    } catch (error) {
        console.error('GET /api/settings/map error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

app.post('/api/settings/map', ensureMongoConnected, upload.single('mapImage'), persistUploadedFiles, async (req, res) => {
    try {
        // Require admin identity to set per-society map
        const xAdminId = req.headers['x-admin-id'];
        const xCommunityId = req.headers['x-community-id'];
        if (!xAdminId || !xCommunityId) {
            return res.status(403).json({ success: false, message: 'Forbidden: admin identity required' });
        }
        // Verify admin belongs to this community
        const admin = await CommunityUser.findOne({ _id: xAdminId, role: 'admin', communityId: xCommunityId }).lean();
        if (!admin) {
            return res.status(403).json({ success: false, message: 'Forbidden: invalid admin identity' });
        }

        if (req.file) {
            await Community.findByIdAndUpdate(xCommunityId, { mapFilename: req.file.filename });
            res.json({
                success: true,
                mapUrl: `/uploads/${req.file.filename}`
            });
        } else {
            res.status(400).json({ success: false, message: 'No image provided' });
        }
    } catch (error) {
        console.error('POST /api/settings/map error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});

io.on("connection", (socket) => {
  console.log("✅ User connected:", socket.id);

  // Role-based room join for future scalable notifications
  socket.on('joinRole', (payload = {}) => {
    const { role, communityId } = payload;
    console.log('🔌 [socket] joinRole received:', payload);
    if (!role) return;

    // Legacy room for role-only listeners
    socket.join(role);
    console.log(`✅ [socket] socket ${socket.id} joined room '${role}'`);

    // If communityId is provided, also join community-scoped rooms
    if (communityId) {
      socket.join(`${role}:${communityId}`);
      console.log(`✅ [socket] socket ${socket.id} joined room '${role}:${communityId}'`);
    }
  });

  socket.on('joinCommunity', (payload = {}) => {
    const { communityId, role } = payload;
    if (!communityId || !role) return;

    socket.join(`${role}:${communityId}`);
    console.log(`✅ [socket] socket ${socket.id} joined room '${role}:${communityId}' via joinCommunity`);
  });



  socket.on("disconnect", () => {
    console.log("❌ User disconnected:", socket.id);
  });
});

// Multer and generic upload error handler
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err && err.message && err.message.includes('Unsupported file type')) {
    return res.status(400).json({ success: false, message: err.message });
  }
  return next(err);
});

const PORT = process.env.PORT || 5001;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
