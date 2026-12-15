import { Shield, Lock, Unlock, VolumeX, PhoneOff, X } from 'lucide-react';

export default function HostControlsModal({
  isLocked,
  onToggleLock,
  onMuteAll,
  onEndMeeting,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Shield size={20} color="#a78bfa" />
            <h3>Host Controls</h3>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
            <X size={18} />
          </button>
        </div>

        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: 18 }}>
          Manage room access, participant microphones, or conclude the session for everyone.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: 'flex-start' }}
            onClick={onToggleLock}
          >
            {isLocked ? <Unlock size={17} /> : <Lock size={17} />}
            {isLocked ? 'Unlock Meeting (Allow New Joins)' : 'Lock Meeting (Block New Joins)'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onMuteAll();
              onClose();
            }}
          >
            <VolumeX size={17} />
            Mute All Participants
          </button>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '6px 0' }} />

          <button type="button" className="btn btn-danger" onClick={onEndMeeting}>
            <PhoneOff size={17} />
            End Meeting for Everyone
          </button>
        </div>
      </div>
    </div>
  );
}
