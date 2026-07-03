const express = require('express');
const router = express.Router();
const {
  getConsultationRoom,
  createEmergencyRoom,
  getEmergencyCallInfo,
} = require('../controllers/videoController');
const { protect, authorize } = require('../middlewares/authMiddleware');

router.use(protect);

// Consultation (appointment-based) - patient and doctor
router.get('/consultation/:appointmentId', getConsultationRoom);

// Emergency - any authenticated user can create
router.post('/emergency', createEmergencyRoom);

// Emergency - doctor gets call info
router.get('/emergency/:roomId', authorize('doctor'), getEmergencyCallInfo);

module.exports = router;
