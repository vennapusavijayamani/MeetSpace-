import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MessageSquare,
  Users,
  PhoneOff,
  Copy,
  Shield,
  Hand,
  CircleDot,
  Square,
  Lock,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI } from '../services/api';
import { useWebRTC } from '../hooks/useWebRTC';
import { useRecorder } from '../hooks/useRecorder';
import VideoTile from '../components/VideoTile';
import ChatPanel from '../components/ChatPanel';
import ParticipantsPanel from '../components/ParticipantsPanel';
import HostControlsModal from '../components/HostControlsModal';

function formatClock(totalSeconds) {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function MeetingRoomPage() {
  const { meetingId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();

  const initialAudioEnabled = location.state?.initialAudioEnabled ?? true;
  const initialVideoEnabled = location.state?.initialVideoEnabled ?? true;
  const initialPasscode = location.state?.passcode || '';

  const [meeting, setMeeting] = useState(null);
  const [authorized, setAuthorized] = useState(false);
  const [passcodePrompt, setPasscodePrompt] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState(initialPasscode);
  const [joinError, setJoinError] = useState('');
  const [loadingRoom, setLoadingRoom] = useState(true);

  const [activeDrawer, setActiveDrawer] = useState(null); // 'chat' | 'participants' | null
  const [unreadCount, setUnreadCount] = useState(0);
  const [pinnedId, setPinnedId] = useState(null);
  const [showHostModal, setShowHostModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const stageRef = useRef(null);
  const lastSeenMsgCountRef = useRef(0);

  const attemptJoinMeeting = useCallback(
    async (code = '') => {
      setLoadingRoom(true);
      setJoinError('');
      try {
        const { data } = await meetingAPI.join(meetingId, code);
        setMeeting(data.meeting);
        setAuthorized(true);
        setPasscodePrompt(false);
      } catch (err) {
        const msg = err.response?.data?.message || 'Unable to join meeting.';
        if (err.response?.data?.passcodeRequired) {
          setPasscodePrompt(true);
        }
        setJoinError(msg);
      } finally {
        setLoadingRoom(false);
      }
    },
    [meetingId]
  );

  useEffect(() => {
    attemptJoinMeeting(initialPasscode);
  }, [attemptJoinMeeting, initialPasscode]);

  useEffect(() => {
    if (!authorized) return undefined;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [authorized]);

  const handleMeetingEnded = useCallback(
    (endedBy) => {
      addToast(`Meeting was ended by ${endedBy || 'the host'}.`, 'info');
      navigate('/history', { replace: true });
    },
    [addToast, navigate]
  );

  const handleRemoved = useCallback(
    (removedBy) => {
      addToast(`You were removed from the meeting by ${removedBy || 'the host'}.`, 'error');
      navigate('/dashboard', { replace: true });
    },
    [addToast, navigate]
  );

  const rtc = useWebRTC({
    meetingId: authorized ? meetingId : null,
    user: authorized ? user : null,
    initialAudioEnabled,
    initialVideoEnabled,
    onToast: addToast,
    onMeetingEnded: handleMeetingEnded,
    onRemoved: handleRemoved,
  });

  const recorder = useRecorder({
    meetingId,
    stageRef,
    localStream: rtc.localStream,
    remoteStreams: rtc.remoteStreams,
    onStatusChange: rtc.notifyRecordingStatus,
    onToast: addToast,
  });

  // Track unread chat count when chat drawer is closed
  useEffect(() => {
    if (activeDrawer === 'chat') {
      setUnreadCount(0);
      lastSeenMsgCountRef.current = rtc.messages.length;
    } else if (rtc.messages.length > lastSeenMsgCountRef.current) {
      setUnreadCount((prev) => prev + (rtc.messages.length - lastSeenMsgCountRef.current));
      lastSeenMsgCountRef.current = rtc.messages.length;
    }
  }, [rtc.messages.length, activeDrawer]);

  const handleCopyInvite = async () => {
    const link = `${window.location.origin}/join/${meetingId}`;
    try {
      await navigator.clipboard.writeText(link);
      addToast('Meeting invite link copied!', 'success');
    } catch {
      addToast(link, 'info');
    }
  };

  const handleLeaveOnly = async () => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    }
    try {
      await meetingAPI.leave(meetingId);
    } catch {
      // Non-blocking
    }
    navigate('/dashboard', { replace: true });
  };

  const handleEndForAll = async () => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    }
    const ok = await rtc.hostEndMeeting();
    if (!ok) {
      try {
        await meetingAPI.end(meetingId);
      } catch {
        // Fallback
      }
    }
    addToast('Meeting ended for all participants.', 'success');
    navigate('/history', { replace: true });
  };

  if (loadingRoom) {
    return (
      <div className="page-loader" style={{ background: 'var(--room-bg)', color: '#fff' }}>
        <div className="spinner" />
        <p>Connecting to MeetSpace room...</p>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="auth-page" style={{ minHeight: '100vh', background: 'var(--room-bg)' }}>
        <div className="card auth-card">
          <h2 style={{ marginBottom: 8 }}>
            {passcodePrompt ? 'Passcode Required' : 'Cannot Join Meeting'}
          </h2>
          {joinError && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{joinError}</span>
            </div>
          )}

          {passcodePrompt ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                attemptJoinMeeting(passcodeInput);
              }}
            >
              <div className="form-group">
                <label htmlFor="room-passcode" className="form-label">
                  Enter Meeting Passcode
                </label>
                <input
                  id="room-passcode"
                  type="password"
                  className="form-input"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                  Enter Room
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate('/dashboard')}
                >
                  Back
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => navigate('/dashboard')}
            >
              Return to Dashboard
            </button>
          )}
        </div>
      </div>
    );
  }

  const selfTile = {
    socketId: rtc.selfSocketId || 'self',
    userId: user?.id,
    name: user?.name || 'You',
    avatarColor: user?.avatarColor,
    role: rtc.isHost ? 'host' : 'participant',
    audioEnabled: rtc.audioEnabled,
    videoEnabled: rtc.videoEnabled,
    screenSharing: rtc.screenSharing,
    handRaised: rtc.handRaised,
    stream: rtc.screenSharing && rtc.displayStream ? rtc.displayStream : rtc.localStream,
    isLocal: true,
    isSelf: true,
  };

  const remoteTiles = rtc.participants.map((p) => ({
    ...p,
    stream: rtc.remoteStreams[p.socketId] || null,
    isLocal: false,
    isSelf: false,
  }));

  const allTiles = [selfTile, ...remoteTiles];
  const screenSharer = allTiles.find((t) => t.screenSharing);
  const spotlightId = pinnedId || screenSharer?.socketId || null;
  const visibleTiles = spotlightId
    ? allTiles.filter((t) => t.socketId === spotlightId)
    : allTiles;

  return (
    <div className="meeting-room">
      <header className="room-header">
        <div className="room-title-group">
          <span
            className="brand-icon"
            style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }}
          >
            <Video size={16} />
          </span>
          <h2>{meeting?.title || 'MeetSpace Conference'}</h2>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="room-id-chip"
            title="Copy invite link"
          >
            <span>{meetingId}</span>
            <Copy size={13} />
          </button>
          {rtc.isLocked && (
            <span className="room-id-chip" style={{ color: '#fcd34d' }}>
              <Lock size={13} />
              Locked
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {(recorder.isRecording || rtc.remoteRecordingBy) && (
            <div className="recording-banner">
              <span className="recording-dot" />
              <span>
                {recorder.isRecording
                  ? `REC ${formatClock(recorder.recordingSeconds)}`
                  : `${rtc.remoteRecordingBy} is recording`}
              </span>
            </div>
          )}
          <span className="room-id-chip">
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#10b981',
                boxShadow: '0 0 8px #10b981',
              }}
            />
            {formatClock(elapsedSeconds)}
          </span>
        </div>
      </header>

      <div className="room-body">
        <div className="room-stage" ref={stageRef}>
          {rtc.mediaError && (
            <div
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                background: 'rgba(14, 165, 233, 0.16)',
                color: '#bae6fd',
                fontSize: '0.84rem',
              }}
            >
              {rtc.mediaError}
            </div>
          )}

          <div className={`video-grid ${spotlightId ? 'has-spotlight' : ''}`}>
            {visibleTiles.map((tile) => (
              <VideoTile
                key={tile.socketId}
                name={tile.name}
                avatarColor={tile.avatarColor}
                stream={tile.stream}
                isLocal={tile.isLocal}
                isHost={tile.role === 'host'}
                audioEnabled={tile.audioEnabled}
                videoEnabled={tile.videoEnabled}
                screenSharing={tile.screenSharing}
                handRaised={tile.handRaised}
                isPinned={pinnedId === tile.socketId}
                onTogglePin={
                  allTiles.length > 1
                    ? () =>
                        setPinnedId((prev) => (prev === tile.socketId ? null : tile.socketId))
                    : undefined
                }
              />
            ))}
          </div>

          {spotlightId && allTiles.length > 1 && (
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
              {allTiles
                .filter((t) => t.socketId !== spotlightId)
                .map((thumb) => (
                  <button
                    key={thumb.socketId}
                    type="button"
                    onClick={() => setPinnedId(thumb.socketId)}
                    className="room-id-chip"
                  >
                    {thumb.name} {thumb.isLocal ? '(You)' : ''}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setPinnedId(null)}
                className="room-id-chip"
                style={{ background: 'rgba(79,70,229,0.3)' }}
              >
                Show Grid
              </button>
            </div>
          )}
        </div>

        {activeDrawer === 'chat' && (
          <ChatPanel
            messages={rtc.messages}
            currentUserId={user?.id}
            onSendMessage={rtc.sendChatMessage}
            onClose={() => setActiveDrawer(null)}
          />
        )}

        {activeDrawer === 'participants' && (
          <ParticipantsPanel
            selfParticipant={selfTile}
            participants={rtc.participants}
            isHost={rtc.isHost}
            isLocked={rtc.isLocked}
            onMuteParticipant={rtc.hostMuteParticipant}
            onMuteAll={rtc.hostMuteAll}
            onRemoveParticipant={rtc.hostRemoveParticipant}
            onToggleLock={rtc.hostToggleLock}
            onClose={() => setActiveDrawer(null)}
          />
        )}
      </div>

      <footer className="room-controls">
        <div className="controls-center">
          <button
            type="button"
            onClick={rtc.toggleAudio}
            className={`ctrl-btn ${rtc.audioEnabled ? '' : 'off'}`}
            title={rtc.audioEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            aria-label={rtc.audioEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
          >
            {rtc.audioEnabled ? <Mic size={20} /> : <MicOff size={20} />}
          </button>

          <button
            type="button"
            onClick={rtc.toggleVideo}
            className={`ctrl-btn ${rtc.videoEnabled ? '' : 'off'}`}
            title={rtc.videoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
            aria-label={rtc.videoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
          >
            {rtc.videoEnabled ? <Video size={20} /> : <VideoOff size={20} />}
          </button>

          <button
            type="button"
            onClick={rtc.toggleScreenShare}
            className={`ctrl-btn ${rtc.screenSharing ? 'active' : ''}`}
            title={rtc.screenSharing ? 'Stop Screen Sharing' : 'Share Screen'}
            aria-label={rtc.screenSharing ? 'Stop Screen Sharing' : 'Share Screen'}
          >
            <MonitorUp size={20} />
          </button>

          <button
            type="button"
            onClick={rtc.toggleRaiseHand}
            className={`ctrl-btn ${rtc.handRaised ? 'active' : ''}`}
            title={rtc.handRaised ? 'Lower Hand' : 'Raise Hand'}
            aria-label={rtc.handRaised ? 'Lower Hand' : 'Raise Hand'}
          >
            <Hand size={20} />
          </button>

          <button
            type="button"
            onClick={recorder.toggleRecording}
            className={`ctrl-btn ${recorder.isRecording ? 'recording' : ''}`}
            title={recorder.isRecording ? 'Stop Recording' : 'Record Meeting'}
            aria-label={recorder.isRecording ? 'Stop Recording' : 'Record Meeting'}
          >
            {recorder.isRecording ? <Square size={18} /> : <CircleDot size={20} />}
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveDrawer((prev) => (prev === 'participants' ? null : 'participants'))
            }
            className={`ctrl-btn ${activeDrawer === 'participants' ? 'active' : ''}`}
            title="Participants"
            aria-label="Participants"
          >
            <Users size={20} />
            <span className="ctrl-badge">{allTiles.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer((prev) => (prev === 'chat' ? null : 'chat'))}
            className={`ctrl-btn ${activeDrawer === 'chat' ? 'active' : ''}`}
            title="Meeting Chat"
            aria-label="Meeting Chat"
          >
            <MessageSquare size={20} />
            {unreadCount > 0 && <span className="ctrl-badge">{unreadCount}</span>}
          </button>

          {rtc.isHost && (
            <button
              type="button"
              onClick={() => setShowHostModal(true)}
              className="ctrl-btn"
              title="Host Controls"
              aria-label="Host Controls"
            >
              <Shield size={20} />
            </button>
          )}

          <button
            type="button"
            onClick={() => (rtc.isHost ? setShowLeaveModal(true) : handleLeaveOnly())}
            className="ctrl-btn off ctrl-btn-pill"
            title="Leave or End Meeting"
          >
            <PhoneOff size={18} />
            <span>{rtc.isHost ? 'End / Leave' : 'Leave'}</span>
          </button>
        </div>
      </footer>

      {showHostModal && (
        <HostControlsModal
          isLocked={rtc.isLocked}
          onToggleLock={rtc.hostToggleLock}
          onMuteAll={rtc.hostMuteAll}
          onEndMeeting={handleEndForAll}
          onClose={() => setShowHostModal(false)}
        />
      )}

      {showLeaveModal && (
        <div className="modal-backdrop" onClick={() => setShowLeaveModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 8 }}>Leave or End Meeting?</h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: 20 }}>
              As the host, you can leave the call while keeping it open for others, or end the
              meeting for everyone.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="btn btn-danger" onClick={handleEndForAll}>
                End Meeting for Everyone
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleLeaveOnly}>
                Leave Meeting Only
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowLeaveModal(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
