const Meeting = require('../models/Meeting');
const Message = require('../models/Message');
const { verifySocketToken } = require('../middleware/auth');
const { normalizeMeetingId } = require('../utils/generateMeetingId');

// Map<meetingId, Map<socketId, participantState>>
const rooms = new Map();

function getRoomParticipants(meetingId) {
  const room = rooms.get(meetingId);
  if (!room) return [];
  return Array.from(room.values());
}

async function cleanupSocketFromRooms(io, socket) {
  const meetingId = socket.currentMeetingId;
  if (!meetingId) return;

  const room = rooms.get(meetingId);
  if (room) {
    const leavingParticipant = room.get(socket.id);
    room.delete(socket.id);
    if (room.size === 0) {
      rooms.delete(meetingId);
    }

    if (leavingParticipant) {
      io.to(meetingId).emit('user-left', {
        socketId: socket.id,
        userId: leavingParticipant.userId,
        name: leavingParticipant.name,
      });
    }
  }

  socket.leave(meetingId);
  socket.currentMeetingId = null;

  try {
    const meeting = await Meeting.findOne({ meetingId });
    if (meeting && socket.user) {
      const record = meeting.participants.find(
        (p) => p.user.toString() === socket.user._id.toString()
      );
      if (record) {
        record.leftAt = new Date();
        await meeting.save();
      }
    }
  } catch (err) {
    console.error('[Socket] Error updating leave time:', err.message);
  }
}

function registerSocketHandlers(io) {
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      const user = await verifySocketToken(token);
      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('join-room', async (payload, ack) => {
      try {
        const meetingId = normalizeMeetingId(payload?.meetingId);
        if (!meetingId) {
          if (ack) ack({ ok: false, error: 'Invalid meeting ID' });
          return;
        }

        const meeting = await Meeting.findOne({ meetingId });
        if (!meeting) {
          if (ack) ack({ ok: false, error: 'Meeting not found' });
          return;
        }
        if (meeting.status === 'ended') {
          if (ack) ack({ ok: false, error: 'This meeting has already ended' });
          return;
        }

        const isHost = meeting.host.toString() === socket.user._id.toString();
        if (meeting.isLocked && !isHost) {
          if (ack) ack({ ok: false, error: 'This meeting is locked by the host' });
          return;
        }

        if (socket.currentMeetingId && socket.currentMeetingId !== meetingId) {
          await cleanupSocketFromRooms(io, socket);
        }

        if (!rooms.has(meetingId)) {
          rooms.set(meetingId, new Map());
        }
        const room = rooms.get(meetingId);

        // Remove any stale duplicate socket for the same user in this room
        for (const [existingSocketId, existingParticipant] of room.entries()) {
          if (existingParticipant.userId === socket.user._id.toString() && existingSocketId !== socket.id) {
            room.delete(existingSocketId);
            io.to(meetingId).emit('user-left', {
              socketId: existingSocketId,
              userId: existingParticipant.userId,
              name: existingParticipant.name,
            });
          }
        }

        const participantState = {
          socketId: socket.id,
          userId: socket.user._id.toString(),
          name: socket.user.name,
          email: socket.user.email,
          avatarColor: socket.user.avatarColor,
          role: isHost ? 'host' : 'participant',
          audioEnabled: payload?.audioEnabled !== false,
          videoEnabled: payload?.videoEnabled !== false,
          screenSharing: false,
          handRaised: false,
        };

        const existingParticipants = getRoomParticipants(meetingId);
        room.set(socket.id, participantState);
        socket.currentMeetingId = meetingId;
        socket.join(meetingId);

        // Ensure user is recorded in MongoDB participants list
        const now = new Date();
        const existingDbParticipant = meeting.participants.find(
          (p) => p.user.toString() === socket.user._id.toString()
        );
        if (existingDbParticipant) {
          existingDbParticipant.leftAt = null;
          existingDbParticipant.name = socket.user.name;
        } else {
          meeting.participants.push({
            user: socket.user._id,
            name: socket.user.name,
            email: socket.user.email,
            role: isHost ? 'host' : 'participant',
            joinedAt: now,
          });
        }
        if (meeting.status === 'scheduled') {
          meeting.status = 'active';
          meeting.startedAt = now;
        }
        await meeting.save();

        // Notify others in room
        socket.to(meetingId).emit('user-joined', {
          participant: participantState,
        });

        // Send current peers and self info back
        if (ack) {
          ack({
            ok: true,
            self: participantState,
            participants: existingParticipants,
            isLocked: meeting.isLocked,
            isHost,
          });
        }
      } catch (err) {
        console.error('[Socket] join-room error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to join meeting room' });
      }
    });

    // WebRTC Signaling
    socket.on('webrtc-offer', ({ targetSocketId, offer }) => {
      const meetingId = socket.currentMeetingId;
      const room = meetingId ? rooms.get(meetingId) : null;
      const sender = room ? room.get(socket.id) : null;
      if (!targetSocketId || !offer) return;
      io.to(targetSocketId).emit('webrtc-offer', {
        fromSocketId: socket.id,
        offer,
        sender,
      });
    });

    socket.on('webrtc-answer', ({ targetSocketId, answer }) => {
      if (!targetSocketId || !answer) return;
      io.to(targetSocketId).emit('webrtc-answer', {
        fromSocketId: socket.id,
        answer,
      });
    });

    socket.on('webrtc-ice-candidate', ({ targetSocketId, candidate }) => {
      if (!targetSocketId || !candidate) return;
      io.to(targetSocketId).emit('webrtc-ice-candidate', {
        fromSocketId: socket.id,
        candidate,
      });
    });

    // Media & UI Status
    socket.on('media-state-change', ({ meetingId, audioEnabled, videoEnabled, screenSharing }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const room = rooms.get(normalizedId);
      if (!room || !room.has(socket.id)) return;

      const current = room.get(socket.id);
      if (typeof audioEnabled === 'boolean') current.audioEnabled = audioEnabled;
      if (typeof videoEnabled === 'boolean') current.videoEnabled = videoEnabled;
      if (typeof screenSharing === 'boolean') current.screenSharing = screenSharing;

      io.to(normalizedId).emit('participant-media-updated', {
        socketId: socket.id,
        userId: current.userId,
        audioEnabled: current.audioEnabled,
        videoEnabled: current.videoEnabled,
        screenSharing: current.screenSharing,
      });
    });

    socket.on('raise-hand', ({ meetingId, handRaised }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const room = rooms.get(normalizedId);
      if (!room || !room.has(socket.id)) return;

      const current = room.get(socket.id);
      current.handRaised = Boolean(handRaised);

      io.to(normalizedId).emit('participant-hand-updated', {
        socketId: socket.id,
        userId: current.userId,
        name: current.name,
        handRaised: current.handRaised,
      });
    });

    socket.on('recording-status', ({ meetingId, isRecording }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      if (!normalizedId) return;
      io.to(normalizedId).emit('recording-status-changed', {
        socketId: socket.id,
        participantName: socket.user.name,
        isRecording: Boolean(isRecording),
      });
    });

    // Real-time Chat
    socket.on('send-chat-message', async ({ meetingId, text }, ack) => {
      try {
        const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
        const trimmedText = typeof text === 'string' ? text.trim() : '';
        if (!normalizedId || !trimmedText) {
          if (ack) ack({ ok: false, error: 'Message cannot be empty' });
          return;
        }

        const message = await Message.create({
          meetingId: normalizedId,
          sender: socket.user._id,
          senderName: socket.user.name,
          senderAvatarColor: socket.user.avatarColor,
          text: trimmedText.slice(0, 2000),
          type: 'chat',
        });

        await Meeting.updateOne(
          { meetingId: normalizedId },
          { $inc: { messageCount: 1 } }
        );

        const payload = {
          id: message._id.toString(),
          meetingId: message.meetingId,
          senderId: message.sender.toString(),
          senderName: message.senderName,
          senderAvatarColor: message.senderAvatarColor,
          text: message.text,
          type: message.type,
          createdAt: message.createdAt,
        };

        io.to(normalizedId).emit('new-chat-message', payload);
        if (ack) ack({ ok: true, message: payload });
      } catch (err) {
        console.error('[Socket] send-chat-message error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to send message' });
      }
    });

    // Host Controls
    socket.on('host-mute-participant', async ({ meetingId, targetSocketId }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const meeting = await Meeting.findOne({ meetingId: normalizedId });
      if (!meeting || meeting.host.toString() !== socket.user._id.toString()) return;

      const room = rooms.get(normalizedId);
      if (!room || !room.has(targetSocketId)) return;
      const target = room.get(targetSocketId);
      target.audioEnabled = false;

      io.to(targetSocketId).emit('force-mute', { by: socket.user.name });
      io.to(normalizedId).emit('participant-media-updated', {
        socketId: targetSocketId,
        userId: target.userId,
        audioEnabled: false,
        videoEnabled: target.videoEnabled,
        screenSharing: target.screenSharing,
      });
    });

    socket.on('host-mute-all', async ({ meetingId }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const meeting = await Meeting.findOne({ meetingId: normalizedId });
      if (!meeting || meeting.host.toString() !== socket.user._id.toString()) return;

      const room = rooms.get(normalizedId);
      if (!room) return;

      for (const [peerSocketId, participant] of room.entries()) {
        if (peerSocketId !== socket.id) {
          participant.audioEnabled = false;
          io.to(peerSocketId).emit('force-mute', { by: socket.user.name });
          io.to(normalizedId).emit('participant-media-updated', {
            socketId: peerSocketId,
            userId: participant.userId,
            audioEnabled: false,
            videoEnabled: participant.videoEnabled,
            screenSharing: participant.screenSharing,
          });
        }
      }
    });

    socket.on('host-remove-participant', async ({ meetingId, targetSocketId }) => {
      const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
      const meeting = await Meeting.findOne({ meetingId: normalizedId });
      if (!meeting || meeting.host.toString() !== socket.user._id.toString()) return;

      const room = rooms.get(normalizedId);
      if (!room || !room.has(targetSocketId)) return;

      const target = room.get(targetSocketId);
      room.delete(targetSocketId);

      io.to(targetSocketId).emit('removed-from-meeting', {
        meetingId: normalizedId,
        removedBy: socket.user.name,
      });

      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(normalizedId);
        targetSocket.currentMeetingId = null;
      }

      io.to(normalizedId).emit('user-left', {
        socketId: targetSocketId,
        userId: target.userId,
        name: target.name,
      });
    });

    socket.on('host-end-meeting', async ({ meetingId }, ack) => {
      try {
        const normalizedId = normalizeMeetingId(meetingId || socket.currentMeetingId);
        const meeting = await Meeting.findOne({ meetingId: normalizedId });
        if (!meeting || meeting.host.toString() !== socket.user._id.toString()) {
          if (ack) ack({ ok: false, error: 'Only host can end the meeting' });
          return;
        }

        const now = new Date();
        meeting.status = 'ended';
        meeting.endedAt = now;
        meeting.durationSeconds = Math.max(
          1,
          Math.round((now.getTime() - new Date(meeting.startedAt).getTime()) / 1000)
        );
        meeting.participants.forEach((p) => {
          if (!p.leftAt) p.leftAt = now;
        });
        await meeting.save();

        io.to(normalizedId).emit('meeting-ended', {
          meetingId: normalizedId,
          endedBy: socket.user.name,
          endedAt: now,
        });

        rooms.delete(normalizedId);
        if (ack) ack({ ok: true });
      } catch (err) {
        console.error('[Socket] host-end-meeting error:', err.message);
        if (ack) ack({ ok: false, error: 'Failed to end meeting' });
      }
    });

    socket.on('leave-room', async () => {
      await cleanupSocketFromRooms(io, socket);
    });

    socket.on('disconnect', async () => {
      await cleanupSocketFromRooms(io, socket);
    });
  });
}

module.exports = { registerSocketHandlers };
