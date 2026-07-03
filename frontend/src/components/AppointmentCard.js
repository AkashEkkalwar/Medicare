import React, { useState } from 'react';
import { format } from 'date-fns';
import VideoCallRoom from './VideoCallRoom';

// Check if current time is within the appointment slot (15 min before to 60 min after)
const isWithinAppointmentTime = (appointment) => {
  if (!appointment.date || !appointment.time) return false;
  const apptDate = new Date(appointment.date);
  const [hours, minutes] = (appointment.time || '').split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return false;
  const apptStart = new Date(apptDate);
  apptStart.setHours(hours, minutes, 0, 0);
  const windowStart = new Date(apptStart.getTime() - 15 * 60 * 1000);
  const windowEnd = new Date(apptStart.getTime() + 60 * 60 * 1000);
  const now = new Date();
  return now >= windowStart && now <= windowEnd;
};

const AppointmentCard = ({ appointment, onCancel, onUpdate, userRole }) => {
  const [showVideoCall, setShowVideoCall] = useState(false);
  const hasVideoOption = appointment.videoConsultation === true;
  const canJoinVideo = hasVideoOption && isWithinAppointmentTime(appointment);
  const getStatusColor = (status) => {
    switch (status) {
      case 'confirmed':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'completed':
        return 'bg-blue-100 text-blue-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6 mb-4">
      <div className="flex justify-between items-start">
        <div className="flex-1">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-lg font-semibold">
              {userRole === 'patient'
                ? `Dr. ${appointment.doctorId?.userId?.name || 'N/A'}`
                : appointment.patientId?.userId?.name || 'N/A'}
            </h3>
            <span
              className={`px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(
                appointment.status
              )}`}
            >
              {appointment.status}
            </span>
          </div>
          <p className="text-gray-600 mb-1">
            {userRole === 'patient'
              ? `Specialty: ${appointment.doctorId?.specialty || 'N/A'}`
              : `Age: ${appointment.patientId?.age || 'N/A'}, Gender: ${appointment.patientId?.gender || 'N/A'}`}
          </p>
          <p className="text-gray-600 mb-1">
            Date: {appointment.date ? format(new Date(appointment.date), 'MMM dd, yyyy') : 'N/A'}
          </p>
          <p className="text-gray-600 mb-2">Time: {appointment.time}</p>
          {hasVideoOption && (
            <p className="text-sm text-blue-600 mb-2">📹 Video consultation enabled</p>
          )}
          {appointment.notes && (
            <p className="text-gray-700 mb-2">Notes: {appointment.notes}</p>
          )}
          {appointment.diagnosis && (
            <p className="text-green-700 mb-2">
              <strong>Diagnosis:</strong> {appointment.diagnosis}
            </p>
          )}
          {appointment.prescription && (
            <p className="text-blue-700">
              <strong>Prescription:</strong> {appointment.prescription}
            </p>
          )}
        </div>
        <div className="flex flex-col space-y-2 ml-4">
          {['pending', 'confirmed'].includes(appointment.status) && hasVideoOption && (
            canJoinVideo ? (
              <button
                onClick={() => setShowVideoCall(true)}
                className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6zM14.553 7.106A1 1 0 0014 8v4a1 1 0 00.553.894l2 1A1 1 0 0018 13V7a1 1 0 00-1.447-.894l-2 1z" />
                </svg>
                Video Call
              </button>
            ) : (
              <span className="px-4 py-2 bg-gray-200 text-gray-600 rounded text-sm" title="Available 15 min before until 1 hour after appointment time">
                Video call at appointment time
              </span>
            )
          )}
          {userRole === 'patient' &&
            appointment.status !== 'completed' &&
            appointment.status !== 'cancelled' && (
              <button
                onClick={() => onCancel(appointment._id)}
                className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition"
              >
                Cancel
              </button>
            )}
          {userRole === 'doctor' && appointment.status === 'confirmed' && (
            <button
              onClick={() => onUpdate(appointment)}
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition"
            >
              Update Record
            </button>
          )}
        </div>
      </div>
      {showVideoCall && (
        <VideoCallRoom
          roomId={`appointment-${appointment._id}`}
          roomType="consultation"
          userRole={userRole}
          appointmentId={appointment._id}
          onEndCall={() => setShowVideoCall(false)}
        />
      )}
    </div>
  );
};

export default AppointmentCard;
