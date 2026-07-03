const Appointment = require('../models/Appointment');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const EmergencyCall = require('../models/EmergencyCall');

// @desc    Verify user can join consultation room (appointment-based)
// @route   GET /api/video/consultation/:appointmentId
// @access  Private
const getConsultationRoom = async (req, res) => {
  try {
    const { appointmentId } = req.params;

    const appointment = await Appointment.findById(appointmentId)
      .populate('patientId', 'userId')
      .populate('doctorId', 'userId');

    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    if (appointment.status === 'cancelled') {
      return res.status(400).json({ message: 'This appointment has been cancelled' });
    }

    if (!appointment.videoConsultation) {
      return res.status(400).json({ message: 'Video consultation was not selected for this appointment' });
    }

    const patient = await Patient.findOne({ userId: req.user._id });
    const doctor = await Doctor.findOne({ userId: req.user._id });

    const isPatient = patient && appointment.patientId._id.toString() === patient._id.toString();
    const isDoctor = doctor && appointment.doctorId._id.toString() === doctor._id.toString();

    if (!isPatient && !isDoctor) {
      return res.status(403).json({ message: 'Not authorized to join this consultation' });
    }

    const roomId = `appointment-${appointmentId}`;
    const role = isPatient ? 'patient' : 'doctor';

    res.json({
      roomId,
      appointment,
      role,
      canJoin: ['pending', 'confirmed'].includes(appointment.status),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create emergency call room
// @route   POST /api/video/emergency
// @access  Private (Any authenticated user)
const createEmergencyRoom = async (req, res) => {
  try {
    // Try to find patient profile, but allow any user to create emergency call
    const patient = await Patient.findOne({ userId: req.user._id });
    const patientId = patient ? patient._id : null;

    const roomId = `emergency-${Date.now()}-${req.user._id}`;

    const emergencyCall = await EmergencyCall.create({
      patientId: patientId,
      userId: req.user._id,
      roomId,
      status: 'waiting',
    });

    res.status(201).json({
      roomId,
      emergencyCallId: emergencyCall._id,
      message: 'Emergency call initiated. Connecting to available doctors...',
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get emergency call info for doctor
// @route   GET /api/video/emergency/:roomId
// @access  Private (Doctor)
const getEmergencyCallInfo = async (req, res) => {
  try {
    const { roomId } = req.params;

    const emergencyCall = await EmergencyCall.findOne({ roomId })
      .populate('patientId', 'age gender')
      .populate({
        path: 'patientId',
        populate: { path: 'userId', select: 'name email' },
      });

    if (!emergencyCall) {
      return res.status(404).json({ message: 'Emergency call not found' });
    }

    if (emergencyCall.status === 'completed' || emergencyCall.status === 'cancelled') {
      return res.status(400).json({ message: 'This emergency call has ended' });
    }

    res.json(emergencyCall);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getConsultationRoom,
  createEmergencyRoom,
  getEmergencyCallInfo,
};
