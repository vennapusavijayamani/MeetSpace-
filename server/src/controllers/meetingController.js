const Meeting = require('../models/Meeting');
const Message = require('../models/Message');
const { generateMeetingId, normalizeMeetingId } = require('../utils/generateMeetingId');

function sanitizeMeeting(meeting, currentUserId) {
  const hostId = meeting.host?._id ? meeting.host._id.toString() : meeting.host.toString();
  const isHost = currentUserId ? hostId === currentUserId.toString() : false;

  return {
    id: meeting._id.toString(),
    meetingId: meeting.meetingId,
    title: meeting.title,
    description: meeting.description,
    hostId,
    hostName: meeting.hostName,
    isHost,
    hasPasscode: Boolean(meeting.passcode),
    isLocked: meeting.isLocked,
    status: meeting.status,
    participants: meeting.participants,
    participantCount: meeting.participants.length,
    startedAt: meeting.startedAt,
    endedAt: meeting.endedAt,
    durationSeconds: meeting.durationSeconds,
    messageCount: meeting.messageCount,
    createdAt: meeting.createdAt,
  };
}

exports.createMeeting = async (req, res, next) => {
  try {
    const { title, description, passcode, startImmediately = true } = req.body;

    const cleanTitle = title && title.trim() ? title.trim() : `${req.user.name}'s Meeting`;
    if (cleanTitle.length > 120) {
      return res.status(400).json({ message: 'Meeting title cannot exceed 120 characters.' });
    }

    let meetingId = generateMeetingId();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      // Ensure generated meeting ID is unique
      const collision = await Meeting.findOne({ meetingId }).select('_id');
      if (!collision) break;
      meetingId = generateMeetingId();
    }

    const now = new Date();
    const meeting = await Meeting.create({
      meetingId,
      title: cleanTitle,
      description: description ? description.trim().slice(0, 500) : '',
      host: req.user._id,
      hostName: req.user.name,
      passcode: passcode ? passcode.trim().slice(0, 32) : '',
      status: startImmediately ? 'active' : 'scheduled',
      startedAt: now,
      participants: [
        {
          user: req.user._id,
          name: req.user.name,
          email: req.user.email,
          role: 'host',
          joinedAt: now,
        },
      ],
    });

    const clientBaseUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
    const shareLink = `${clientBaseUrl}/join/${meeting.meetingId}`;

    return res.status(201).json({
      message: 'Meeting created successfully.',
      meeting: sanitizeMeeting(meeting, req.user._id),
      shareLink,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMeetingById = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    if (!normalizedId) {
      return res.status(400).json({ message: 'Invalid meeting ID.' });
    }

    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found. Please check the Meeting ID or link.' });
    }

    return res.json({
      meeting: sanitizeMeeting(meeting, req.user._id),
    });
  } catch (err) {
    return next(err);
  }
};

exports.joinMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const { passcode = '' } = req.body || {};

    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found. Please check the Meeting ID or link.' });
    }

    if (meeting.status === 'ended') {
      return res.status(410).json({ message: 'This meeting has already ended.' });
    }

    const isHost = meeting.host.toString() === req.user._id.toString();
    if (meeting.isLocked && !isHost) {
      return res.status(403).json({ message: 'This meeting is locked by the host.' });
    }

    if (meeting.passcode && !isHost && meeting.passcode !== String(passcode).trim()) {
      return res.status(403).json({ message: 'Incorrect meeting passcode.', passcodeRequired: true });
    }

    const now = new Date();
    if (meeting.status === 'scheduled') {
      meeting.status = 'active';
      meeting.startedAt = now;
    }

    const existingParticipant = meeting.participants.find(
      (p) => p.user.toString() === req.user._id.toString()
    );
    if (existingParticipant) {
      existingParticipant.leftAt = null;
      existingParticipant.name = req.user.name;
    } else {
      meeting.participants.push({
        user: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: isHost ? 'host' : 'participant',
        joinedAt: now,
      });
    }

    await meeting.save();

    const messages = await Message.find({ meetingId: normalizedId })
      .sort({ createdAt: 1 })
      .limit(200);

    return res.json({
      message: 'Joined meeting successfully.',
      meeting: sanitizeMeeting(meeting, req.user._id),
      messages: messages.map((m) => ({
        id: m._id.toString(),
        meetingId: m.meetingId,
        senderId: m.sender.toString(),
        senderName: m.senderName,
        senderAvatarColor: m.senderAvatarColor,
        text: m.text,
        type: m.type,
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
};

exports.leaveMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    const participant = meeting.participants.find(
      (p) => p.user.toString() === req.user._id.toString()
    );
    if (participant) {
      participant.leftAt = new Date();
      await meeting.save();
    }

    return res.json({ message: 'Left meeting successfully.' });
  } catch (err) {
    return next(err);
  }
};

exports.endMeeting = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the meeting host can end the meeting for everyone.' });
    }

    const now = new Date();
    if (meeting.status !== 'ended') {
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
    }

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('meeting-ended', {
        meetingId: normalizedId,
        endedBy: req.user.name,
        endedAt: meeting.endedAt,
      });
    }

    return res.json({
      message: 'Meeting ended for all participants.',
      meeting: sanitizeMeeting(meeting, req.user._id),
    });
  } catch (err) {
    return next(err);
  }
};

exports.toggleLock = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const meeting = await Meeting.findOne({ meetingId: normalizedId });
    if (!meeting) {
      return res.status(404).json({ message: 'Meeting not found.' });
    }

    if (meeting.host.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the host can lock or unlock the meeting.' });
    }

    meeting.isLocked = !meeting.isLocked;
    await meeting.save();

    const io = req.app.get('io');
    if (io) {
      io.to(normalizedId).emit('meeting-lock-changed', {
        meetingId: normalizedId,
        isLocked: meeting.isLocked,
      });
    }

    return res.json({
      message: meeting.isLocked ? 'Meeting locked.' : 'Meeting unlocked.',
      isLocked: meeting.isLocked,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMeetingHistory = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { search = '', role = 'all', status = 'all' } = req.query;

    const filter = {};
    if (role === 'hosted') {
      filter.host = userId;
    } else if (role === 'joined') {
      filter['participants.user'] = userId;
      filter.host = { $ne: userId };
    } else {
      filter.$or = [{ host: userId }, { 'participants.user': userId }];
    }

    if (status && status !== 'all' && ['scheduled', 'active', 'ended'].includes(status)) {
      filter.status = status;
    }

    if (search && search.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [
        {
          $or: [{ title: regex }, { meetingId: regex }, { hostName: regex }],
        },
      ];
    }

    const meetings = await Meeting.find(filter).sort({ startedAt: -1, createdAt: -1 }).limit(100);

    return res.json({
      meetings: meetings.map((m) => sanitizeMeeting(m, userId)),
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMeetingMessages = async (req, res, next) => {
  try {
    const normalizedId = normalizeMeetingId(req.params.meetingId);
    const messages = await Message.find({ meetingId: normalizedId }).sort({ createdAt: 1 }).limit(200);
    return res.json({
      messages: messages.map((m) => ({
        id: m._id.toString(),
        meetingId: m.meetingId,
        senderId: m.sender.toString(),
        senderName: m.senderName,
        senderAvatarColor: m.senderAvatarColor,
        text: m.text,
        type: m.type,
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
};
