import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { meetingAPI } from '../services/api';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function useWebRTC({
  meetingId,
  user,
  initialAudioEnabled = true,
  initialVideoEnabled = true,
  onToast,
  onMeetingEnded,
  onRemoved,
}) {
  const [connected, setConnected] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [localStream, setLocalStream] = useState(null);
  const [displayStream, setDisplayStream] = useState(null);
  const [messages, setMessages] = useState([]);
  const [audioEnabled, setAudioEnabled] = useState(initialAudioEnabled);
  const [videoEnabled, setVideoEnabled] = useState(initialVideoEnabled);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [remoteRecordingBy, setRemoteRecordingBy] = useState(null);
  const [selfSocketId, setSelfSocketId] = useState(null);
  const [mediaError, setMediaError] = useState('');

  const socketRef = useRef(null);
  const peersRef = useRef(new Map());
  const pendingIceRef = useRef(new Map());
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const audioEnabledRef = useRef(initialAudioEnabled);
  const videoEnabledRef = useRef(initialVideoEnabled);

  const onToastRef = useRef(onToast);
  const onMeetingEndedRef = useRef(onMeetingEnded);
  const onRemovedRef = useRef(onRemoved);
  onToastRef.current = onToast;
  onMeetingEndedRef.current = onMeetingEnded;
  onRemovedRef.current = onRemoved;

  const closePeer = useCallback((socketId) => {
    const pc = peersRef.current.get(socketId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
      peersRef.current.delete(socketId);
    }
    pendingIceRef.current.delete(socketId);
    setRemoteStreams((prev) => {
      const copy = { ...prev };
      delete copy[socketId];
      return copy;
    });
  }, []);

  const createPeerConnection = useCallback(
    (targetSocketId) => {
      if (peersRef.current.has(targetSocketId)) {
        return peersRef.current.get(targetSocketId);
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);

      // Attach active local tracks (prefer screen share video if currently sharing)
      const camStream = localStreamRef.current;
      const scrStream = screenStreamRef.current;

      if (camStream) {
        camStream.getAudioTracks().forEach((track) => {
          pc.addTrack(track, camStream);
        });
      }

      if (scrStream && scrStream.getVideoTracks().length > 0) {
        pc.addTrack(scrStream.getVideoTracks()[0], scrStream);
      } else if (camStream) {
        camStream.getVideoTracks().forEach((track) => {
          pc.addTrack(track, camStream);
        });
      }

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [targetSocketId]: stream,
          }));
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('webrtc-ice-candidate', {
            targetSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          // Handled via user-left or reconnect
        }
      };

      peersRef.current.set(targetSocketId, pc);
      return pc;
    },
    []
  );

  const flushPendingIce = useCallback(async (socketId, pc) => {
    const queued = pendingIceRef.current.get(socketId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(socketId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  useEffect(() => {
    if (!meetingId || !user) return undefined;

    let cancelled = false;

    async function initRoom() {
      // 1. Acquire local media gracefully
      let stream = null;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            videoEnabledRef.current = false;
            setVideoEnabled(false);
            setMediaError('Camera unavailable; joined with audio only.');
          } catch {
            audioEnabledRef.current = false;
            videoEnabledRef.current = false;
            setAudioEnabled(false);
            setVideoEnabled(false);
            setMediaError('No camera/microphone detected. Joined in viewer/chat mode.');
          }
        }
      } else {
        audioEnabledRef.current = false;
        videoEnabledRef.current = false;
        setAudioEnabled(false);
        setVideoEnabled(false);
      }

      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (stream) {
        stream.getAudioTracks().forEach((t) => {
          t.enabled = audioEnabledRef.current;
        });
        stream.getVideoTracks().forEach((t) => {
          t.enabled = videoEnabledRef.current;
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
      }

      // 2. Load previous chat messages
      try {
        const msgRes = await meetingAPI.getMessages(meetingId);
        if (!cancelled) {
          setMessages(msgRes.data.messages || []);
        }
      } catch {
        // Ignore
      }

      // 3. Connect Socket.IO
      const token = localStorage.getItem('meetspace_token');
      const socket = io(import.meta.env.VITE_API_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setSelfSocketId(socket.id);
        socket.emit(
          'join-room',
          {
            meetingId,
            audioEnabled: audioEnabledRef.current,
            videoEnabled: videoEnabledRef.current,
          },
          async (ack) => {
            if (cancelled) return;
            if (!ack?.ok) {
              onToastRef.current?.(ack?.error || 'Could not enter meeting room.', 'error');
              return;
            }
            setConnected(true);
            setIsHost(Boolean(ack.isHost));
            setIsLocked(Boolean(ack.isLocked));
            setParticipants(ack.participants || []);

            // Initiate WebRTC offers to existing peers
            for (const peer of ack.participants || []) {
              const pc = createPeerConnection(peer.socketId);
              try {
                const hasLocalTracks = Boolean(localStreamRef.current?.getTracks().length);
                const offer = await pc.createOffer(
                  hasLocalTracks ? undefined : { offerToReceiveAudio: true, offerToReceiveVideo: true }
                );
                await pc.setLocalDescription(offer);
                socket.emit('webrtc-offer', {
                  targetSocketId: peer.socketId,
                  offer,
                });
              } catch (err) {
                console.error('[WebRTC] Offer error:', err);
              }
            }
          }
        );
      });

      socket.on('user-joined', ({ participant }) => {
        setParticipants((prev) => {
          if (prev.some((p) => p.socketId === participant.socketId)) return prev;
          return [...prev, participant];
        });
        onToastRef.current?.(`${participant.name} joined the meeting`, 'info');
      });

      socket.on('user-left', ({ socketId, name }) => {
        closePeer(socketId);
        setParticipants((prev) => prev.filter((p) => p.socketId !== socketId));
        if (name) {
          onToastRef.current?.(`${name} left the meeting`, 'info');
        }
      });

      socket.on('webrtc-offer', async ({ fromSocketId, offer, sender }) => {
        if (sender) {
          setParticipants((prev) =>
            prev.some((p) => p.socketId === sender.socketId) ? prev : [...prev, sender]
          );
        }
        const pc = createPeerConnection(fromSocketId);
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          await flushPendingIce(fromSocketId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('webrtc-answer', {
            targetSocketId: fromSocketId,
            answer,
          });
        } catch (err) {
          console.error('[WebRTC] Answer error:', err);
        }
      });

      socket.on('webrtc-answer', async ({ fromSocketId, answer }) => {
        const pc = peersRef.current.get(fromSocketId);
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await flushPendingIce(fromSocketId, pc);
        } catch (err) {
          console.error('[WebRTC] Remote answer error:', err);
        }
      });

      socket.on('webrtc-ice-candidate', async ({ fromSocketId, candidate }) => {
        const pc = peersRef.current.get(fromSocketId);
        if (!pc || !pc.remoteDescription) {
          const queue = pendingIceRef.current.get(fromSocketId) || [];
          queue.push(candidate);
          pendingIceRef.current.set(fromSocketId, queue);
          return;
        }
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore
        }
      });

      socket.on('participant-media-updated', ({ socketId, audioEnabled: a, videoEnabled: v, screenSharing: s }) => {
        setParticipants((prev) =>
          prev.map((p) =>
            p.socketId === socketId
              ? { ...p, audioEnabled: a, videoEnabled: v, screenSharing: s }
              : p
          )
        );
      });

      socket.on('participant-hand-updated', ({ socketId, name, handRaised: hr }) => {
        setParticipants((prev) =>
          prev.map((p) => (p.socketId === socketId ? { ...p, handRaised: hr } : p))
        );
        if (hr && socketId !== socket.id) {
          onToastRef.current?.(`${name} raised their hand`, 'info');
        }
      });

      socket.on('new-chat-message', (msg) => {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      });

      socket.on('force-mute', ({ by }) => {
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
        audioEnabledRef.current = false;
        setAudioEnabled(false);
        onToastRef.current?.(`You were muted by host (${by}).`, 'info');
      });

      socket.on('meeting-lock-changed', ({ isLocked: locked }) => {
        setIsLocked(locked);
        onToastRef.current?.(locked ? 'Meeting locked by host.' : 'Meeting unlocked by host.', 'info');
      });

      socket.on('recording-status-changed', ({ participantName, isRecording }) => {
        setRemoteRecordingBy(isRecording ? participantName : null);
        if (isRecording) {
          onToastRef.current?.(`${participantName} started recording the meeting.`, 'info');
        }
      });

      socket.on('removed-from-meeting', ({ removedBy }) => {
        onRemovedRef.current?.(removedBy);
      });

      socket.on('meeting-ended', ({ endedBy }) => {
        onMeetingEndedRef.current?.(endedBy);
      });
    }

    initRoom();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.emit('leave-room');
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
      pendingIceRef.current.clear();

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
    };
  }, [meetingId, user, closePeer, createPeerConnection, flushPendingIce]);

  const toggleAudio = useCallback(() => {
    const next = !audioEnabledRef.current;
    if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
      audioEnabledRef.current = next;
      setAudioEnabled(next);
    } else {
      onToastRef.current?.('No microphone available.', 'error');
      return;
    }

    socketRef.current?.emit('media-state-change', {
      meetingId,
      audioEnabled: next,
    });
  }, [meetingId]);

  const toggleVideo = useCallback(() => {
    const next = !videoEnabledRef.current;
    if (localStreamRef.current && localStreamRef.current.getVideoTracks().length > 0) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
      videoEnabledRef.current = next;
      setVideoEnabled(next);
    } else {
      onToastRef.current?.('No camera available.', 'error');
      return;
    }

    socketRef.current?.emit('media-state-change', {
      meetingId,
      videoEnabled: next,
    });
  }, [meetingId]);

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setDisplayStream(null);
    setScreenSharing(false);

    const cameraTrack = localStreamRef.current?.getVideoTracks()?.[0] || null;
    for (const [, pc] of peersRef.current.entries()) {
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        try {
          await videoSender.replaceTrack(cameraTrack);
        } catch {
          // Ignore
        }
      }
    }

    socketRef.current?.emit('media-state-change', {
      meetingId,
      screenSharing: false,
      videoEnabled: videoEnabledRef.current,
    });
  }, [meetingId]);
const startScreenShare = useCallback(async () => {
  if (
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== 'function'
  ) {
    onToastRef.current?.(
      'Screen sharing is not supported on this mobile browser. Please use a supported desktop browser.',
      'error'
    );
    return;
  }

  try {
    const scrStream =
      await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

    const screenTrack = scrStream.getVideoTracks()[0];

    if (!screenTrack) {
      scrStream.getTracks().forEach((track) => track.stop());
      throw new Error('No screen video track available.');
    }

    screenStreamRef.current = scrStream;
    setDisplayStream(scrStream);
    setScreenSharing(true);

    for (const [peerSocketId, pc] of peersRef.current.entries()) {
      const videoSender = pc.getSenders().find(
        (sender) => sender.track?.kind === 'video'
      );

      if (videoSender) {
        await videoSender.replaceTrack(screenTrack);
      } else {
        pc.addTrack(screenTrack, scrStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        socketRef.current?.emit('webrtc-offer', {
          targetSocketId: peerSocketId,
          offer,
        });
      }
    }

    screenTrack.onended = () => {
      stopScreenShare();
    };

    socketRef.current?.emit('media-state-change', {
      meetingId,
      screenSharing: true,
    });

  } catch (error) {
    console.error('[Screen Share Error]', error);

    onToastRef.current?.(
      `Unable to share screen: ${error.name || 'Error'} - ${error.message || 'Unknown error'}`,
      'error'
    );
  }
}, [meetingId, stopScreenShare]);
  const toggleScreenShare = useCallback(() => {
    if (screenSharing) {
      stopScreenShare();
    } else {
      startScreenShare();
    }
  }, [screenSharing, startScreenShare, stopScreenShare]);

  const toggleRaiseHand = useCallback(() => {
    const next = !handRaised;
    setHandRaised(next);
    socketRef.current?.emit('raise-hand', { meetingId, handRaised: next });
  }, [handRaised, meetingId]);

  const sendChatMessage = useCallback(
    (text) =>
      new Promise((resolve) => {
        if (!socketRef.current || !text.trim()) {
          resolve(false);
          return;
        }
        socketRef.current.emit('send-chat-message', { meetingId, text }, (ack) => {
          resolve(Boolean(ack?.ok));
        });
      }),
    [meetingId]
  );

  const notifyRecordingStatus = useCallback(
    (isRecording) => {
      socketRef.current?.emit('recording-status', { meetingId, isRecording });
    },
    [meetingId]
  );

  // Host Controls
  const hostMuteParticipant = useCallback(
    (targetSocketId) => {
      socketRef.current?.emit('host-mute-participant', { meetingId, targetSocketId });
    },
    [meetingId]
  );

  const hostMuteAll = useCallback(() => {
    socketRef.current?.emit('host-mute-all', { meetingId });
    onToastRef.current?.('Muted all participants.', 'info');
  }, [meetingId]);

  const hostRemoveParticipant = useCallback(
    (targetSocketId) => {
      socketRef.current?.emit('host-remove-participant', { meetingId, targetSocketId });
    },
    [meetingId]
  );

  const hostEndMeeting = useCallback(
    () =>
      new Promise((resolve) => {
        if (!socketRef.current) {
          resolve(false);
          return;
        }
        socketRef.current.emit('host-end-meeting', { meetingId }, (ack) => {
          resolve(Boolean(ack?.ok));
        });
      }),
    [meetingId]
  );

  const hostToggleLock = useCallback(async () => {
    try {
      const { data } = await meetingAPI.toggleLock(meetingId);
      setIsLocked(data.isLocked);
    } catch (err) {
      onToastRef.current?.(err.response?.data?.message || 'Could not update lock status.', 'error');
    }
  }, [meetingId]);

  return {
    connected,
    selfSocketId,
    participants,
    remoteStreams,
    localStream,
    displayStream,
    messages,
    audioEnabled,
    videoEnabled,
    screenSharing,
    handRaised,
    isHost,
    isLocked,
    remoteRecordingBy,
    mediaError,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
    toggleRaiseHand,
    sendChatMessage,
    notifyRecordingStatus,
    hostMuteParticipant,
    hostMuteAll,
    hostRemoveParticipant,
    hostEndMeeting,
    hostToggleLock,
  };
}
