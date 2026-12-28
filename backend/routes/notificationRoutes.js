const express = require('express');
const router = express.Router();

const {
  getNotificationsForRole,
  markNotificationRead,
  markAllReadForRole
} = require('../controllers/notificationController');

router.get('/api/notifications', getNotificationsForRole);
router.put('/api/notifications/read-all', markAllReadForRole);
router.put('/api/notifications/:id/read', markNotificationRead);

module.exports = router;

