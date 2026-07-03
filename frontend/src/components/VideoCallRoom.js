import React, { useEffect, useRef, useState } from 'react';
import SimplePeer from 'simple-peer';
import { useSocket } from '../hooks/useSocket';

const VideoCallRoom = ({
  roomId,
  roomType,
  userRole,
  onEndCall,
  appointmentId,
  emergencyCallId,
}) => {
  const { socket, connected } = useSocket();
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerRef = useRef(null);
  const streamRef = useRef(null);
  const [status, setStatus] = useState('connecting');
  const [remoteUser, setRemoteUser] = useState(null);
  const [error, setError] = useState(null);
  // For emergency calls, the caller (any role) is initiator, doctor joining is responder
  // For consultation, patient is initiator, doctor is responder
  const isInitiator = roomType === 'emergency' 
    ? userRole !== 'doctor'  // Any non-doctor caller is initiator
    : userRole === 'patient';

  useEffect(() => {
    if (!socket || !connected) return;

    const startLocalStream = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        streamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch (err) {
        setError('Could not access camera/microphone. Please check permissions.');
        setStatus('error');
        return;
      }
    };

    const createPeer = (initiator) => {
      if (!streamRef.current) return null;

      const peer = new SimplePeer({
        initiator,
        trickle: true,
        stream: streamRef.current,
      });

      peer.on('signal', (data) => {
        socket.emit('webrtc-signal', {
          roomId,
          signal: data,
          to: null,
        });
      });

      peer.on('stream', (stream) => {
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
        }
        setStatus('connected');
      });

      peer.on('error', (err) => {
        console.error('Peer error:', err);
        setError('Connection error. Please try again.');
      });

      peer.on('close', () => {
        setStatus('ended');
      });

      return peer;
    };

    const handleSignal = (data) => {
      if (data.from === socket.id) return;
      if (peerRef.current) {
        peerRef.current.signal(data.signal);
      } else if (roomType === 'consultation' && !isInitiator && data.signal) {
        peerRef.current = createPeer(false);
        peerRef.current.signal(data.signal);
      }
    };

    const handleDoctorJoined = (data) => {
      setRemoteUser(data.doctorName);
      if (isInitiator && !peerRef.current) {
        peerRef.current = createPeer(true);
      }
    };

    const handlePeerLeft = () => {
      if (peerRef.current) {
        peerRef.current.destroy();
        peerRef.current = null;
      }
      setStatus('ended');
      setRemoteUser(null);
    };

    const handleConsultationPeerReady = () => {
      if (roomType === 'consultation' && isInitiator && !peerRef.current) {
        peerRef.current = createPeer(true);
      }
    };

    const initCall = async () => {
      await startLocalStream();
      if (roomType === 'emergency') {
        if (userRole === 'doctor') {
          // Doctor joining existing emergency call
          socket.emit('doctor-join-emergency', { roomId });
          setStatus('connecting');
          peerRef.current = createPeer(false);
        } else {
          // Any other user (patient, admin, etc.) initiating emergency call
          socket.emit('patient-request-emergency', { roomId });
          setStatus('waiting');
        }
      } else {
        socket.emit('join-consultation', { roomId, appointmentId });
        setStatus('connecting');
        socket.once('consultation-peer-ready', handleConsultationPeerReady);
      }
    };

    socket.on('webrtc-signal', handleSignal);
    socket.on('doctor-joined-emergency', handleDoctorJoined);
    socket.on('peer-left', handlePeerLeft);
    socket.on('error', (data) => setError(data.message || 'An error occurred'));

    initCall();

    return () => {
      socket.off('webrtc-signal', handleSignal);
      socket.off('doctor-joined-emergency', handleDoctorJoined);
      socket.off('peer-left', handlePeerLeft);
      socket.off('consultation-peer-ready', handleConsultationPeerReady);
      socket.off('error');
      socket.emit('leave-room', { roomId });
      if (peerRef.current) {
        peerRef.current.destroy();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [socket, connected, roomId, roomType, userRole, appointmentId, isInitiator]);

  const handleEndCall = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }
    onEndCall?.();
  };

  if (error) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-90 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg p-6 max-w-md text-center">
          <p className="text-red-600 mb-4">{error}</p>
          <button
            onClick={handleEndCall}
            className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-gray-900 flex flex-col z-50">
      <div className="flex-1 flex p-4 gap-4">
        <div className="flex-1 relative rounded-lg overflow-hidden bg-black">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
          {remoteUser && (
            <div className="absolute bottom-2 left-2 bg-black/60 text-white px-2 py-1 rounded text-sm">
              {remoteUser}
            </div>
          )}
          {status === 'waiting' && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70">
              <div className="text-center text-white">
                <div className="animate-pulse text-xl mb-2">Connecting to available doctors...</div>
                <p className="text-sm text-gray-300">Please wait, a doctor will join shortly</p>
              </div>
            </div>
          )}
        </div>
        <div className="w-48 h-36 rounded-lg overflow-hidden bg-black border-2 border-white shadow-lg">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover mirror"
          />
        </div>
      </div>
      <div className="p-4 bg-gray-800 flex justify-center gap-4">
        <span className="text-white self-center">
          {status === 'waiting' && 'Waiting for doctor...'}
          {status === 'connecting' && 'Connecting...'}
          {status === 'connected' && 'Connected'}
        </span>
        <button
          onClick={handleEndCall}
          className="px-6 py-3 bg-red-600 text-white rounded-full hover:bg-red-700 transition font-semibold"
        >
          End Call
        </button>
      </div>
    </div>
  );
};

export default VideoCallRoom;
