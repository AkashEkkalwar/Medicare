const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const EmergencyCall = require('../models/EmergencyCall');

const EMERGENCY_DOCTORS_ROOM = 'emergency-doctors';

const verifySocketToken = (token) => {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return decoded;
  } catch {
    return null;
  }
};

const setupVideoSocket = (io) => {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    const decoded = verifySocketToken(token);
    if (!decoded) {
      return next(new Error('Invalid token'));
    }
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return next(new Error('User not found'));
    }
    socket.user = user;
    next();
  });

  io.on('connection', async (socket) => {
    const user = socket.user;

    socket.on('doctor-join-emergency-channel', async () => {
      if (user.role !== 'doctor') return;
      const doctor = await Doctor.findOne({ userId: user._id });
      if (!doctor) return;
      socket.join(EMERGENCY_DOCTORS_ROOM);
      socket.emergencyAvailable = true;
      socket.doctorId = doctor._id.toString();
    });

    socket.on('doctor-leave-emergency-channel', () => {
      socket.leave(EMERGENCY_DOCTORS_ROOM);
      socket.emergencyAvailable = false;
    });

    socket.on('patient-request-emergency', async (data) => {
      // Allow any user to request emergency call
      const { roomId } = data;
      socket.join(roomId);
      socket.roomId = roomId;
      socket.to(EMERGENCY_DOCTORS_ROOM).emit('emergency-call-incoming', {
        roomId,
        userId: user._id.toString(),
        userName: user.name,
        userRole: user.role,
      });
    });

    socket.on('doctor-join-emergency', async (data) => {
      if (user.role !== 'doctor') return;
      const { roomId } = data;
      const doctor = await Doctor.findOne({ userId: user._id });
      if (!doctor) return;

      const emergencyCall = await EmergencyCall.findOne({ roomId });
      if (!emergencyCall || emergencyCall.status !== 'waiting') {
        socket.emit('error', { message: 'Emergency call no longer available' });
        return;
      }

      emergencyCall.doctorId = doctor._id;
      emergencyCall.status = 'active';
      emergencyCall.startedAt = new Date();
      await emergencyCall.save();

      socket.join(roomId);
      socket.roomId = roomId;
      socket.to(roomId).emit('doctor-joined-emergency', {
        doctorId: doctor._id.toString(),
        doctorName: user.name,
      });
    });

    socket.on('join-consultation', async (data) => {
      const { roomId, appointmentId } = data;
      const appointment = await Appointment.findById(appointmentId)
        .populate('patientId')
        .populate('doctorId');

      if (!appointment) {
        socket.emit('error', { message: 'Appointment not found' });
        return;
      }

      const patient = await Patient.findOne({ userId: user._id });
      const doctor = await Doctor.findOne({ userId: user._id });

      const isPatient = patient && appointment.patientId._id.toString() === patient._id.toString();
      const isDoctor = doctor && appointment.doctorId._id.toString() === doctor._id.toString();

      if (!isPatient && !isDoctor) {
        socket.emit('error', { message: 'Not authorized to join this consultation' });
        return;
      }

      const room = io.sockets.adapter.rooms.get(roomId);
      const existingMembers = room ? room.size : 0;

      socket.join(roomId);
      socket.roomId = roomId;
      socket.consultationRole = isPatient ? 'patient' : 'doctor';

      if (existingMembers > 0) {
        socket.emit('consultation-peer-ready');
        socket.to(roomId).emit('consultation-peer-ready');
      }
    });

    socket.on('leave-room', (data) => {
      const { roomId } = data || {};
      const targetRoom = roomId || socket.roomId;
      if (targetRoom) {
        socket.to(targetRoom).emit('peer-left');
        socket.leave(targetRoom);
      }
    });

    socket.on('webrtc-signal', (data) => {
      socket.to(data.roomId).emit('webrtc-signal', {
        ...data,
        from: socket.id,
      });
    });

    socket.on('disconnect', async () => {
      if (socket.roomId) {
        socket.to(socket.roomId).emit('peer-left');
        if (socket.roomId.startsWith('emergency-')) {
          const emergencyCall = await EmergencyCall.findOne({ roomId: socket.roomId });
          if (emergencyCall && emergencyCall.status === 'active') {
            emergencyCall.status = 'completed';
            emergencyCall.endedAt = new Date();
            await emergencyCall.save();
          }
        }
      }
    });
  });
};

module.exports = { setupVideoSocket };
