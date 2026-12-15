const express = require('express');
const meetingController = require('../controllers/meetingController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/history', meetingController.getMeetingHistory);
router.post('/', meetingController.createMeeting);
router.get('/:meetingId', meetingController.getMeetingById);
router.post('/:meetingId/join', meetingController.joinMeeting);
router.post('/:meetingId/leave', meetingController.leaveMeeting);
router.post('/:meetingId/end', meetingController.endMeeting);
router.patch('/:meetingId/lock', meetingController.toggleLock);
router.get('/:meetingId/messages', meetingController.getMeetingMessages);

module.exports = router;
