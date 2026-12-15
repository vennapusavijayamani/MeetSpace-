import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Calendar,
  Clock,
  Users,
  MessageSquare,
  Copy,
  Eye,
  X,
  PlusCircle,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useToast } from '../components/Toast';
import { meetingAPI } from '../services/api';

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '< 1 min';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

export default function HistoryPage() {
  const { addToast } = useToast();
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedMeeting, setSelectedMeeting] = useState(null);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await meetingAPI.getHistory({
        search,
        role: roleFilter,
        status: statusFilter,
      });
      setMeetings(data.meetings || []);
    } catch {
      addToast('Failed to load meeting history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, addToast]);

  useEffect(() => {
    const timer = setTimeout(fetchHistory, 220);
    return () => clearTimeout(timer);
  }, [fetchHistory]);

  const copyMeetingId = async (meetingId) => {
    try {
      await navigator.clipboard.writeText(meetingId);
      addToast(`Copied Meeting ID: ${meetingId}`, 'success');
    } catch {
      addToast(`Meeting ID: ${meetingId}`, 'info');
    }
  };

  return (
    <SidebarLayout>
      <div className="page-header">
        <div>
          <h1>Meeting History</h1>
          <p>Review past and active conferences stored in MongoDB.</p>
        </div>
        <Link to="/create-meeting" className="btn btn-primary btn-sm">
          <PlusCircle size={16} />
          New Meeting
        </Link>
      </div>

      <div
        className="card"
        style={{
          padding: 16,
          marginBottom: 20,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: 38 }}
            placeholder="Search by meeting title, ID, or host..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 150 }}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="all">All Roles</option>
          <option value="hosted">Hosted by Me</option>
          <option value="joined">Joined by Me</option>
        </select>

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 150 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="ended">Ended</option>
        </select>
      </div>

      {loading ? (
        <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading meeting records...
        </div>
      ) : meetings.length === 0 ? (
        <div className="card" style={{ padding: 40, textAlign: 'center' }}>
          <p style={{ color: 'var(--text-secondary)' }}>
            No meetings match your current filter.
          </p>
        </div>
      ) : (
        <div className="meeting-list">
          {meetings.map((m) => (
            <div key={m.id} className="card meeting-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.05rem', color: 'var(--text-main)' }}>{m.title}</strong>
                  <span className={`badge ${m.status === 'active' ? 'badge-active' : 'badge-ended'}`}>
                    {m.status === 'active' ? 'Active' : 'Ended'}
                  </span>
                  {m.isHost && <span className="badge badge-host">Host</span>}
                </div>

                <div className="meeting-row-meta">
                  <span className="meeting-code-pill">{m.meetingId}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Calendar size={14} />
                    {new Date(m.startedAt || m.createdAt).toLocaleString()}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={14} />
                    {m.status === 'ended' ? formatDuration(m.durationSeconds) : 'Ongoing'}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Users size={14} />
                    {m.participantCount} participants
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <MessageSquare size={14} />
                    {m.messageCount || 0} messages
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => copyMeetingId(m.meetingId)}
                >
                  <Copy size={14} />
                  Copy ID
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedMeeting(m)}
                >
                  <Eye size={14} />
                  Details
                </button>
                {m.status !== 'ended' && (
                  <Link to={`/join/${m.meetingId}`} className="btn btn-primary btn-sm">
                    Rejoin
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedMeeting && (
        <div className="modal-backdrop" onClick={() => setSelectedMeeting(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3>{selectedMeeting.title}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedMeeting(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                fontSize: '0.9rem',
                color: 'var(--text-secondary)',
                marginBottom: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div><strong>Meeting ID:</strong> <span className="meeting-code-pill">{selectedMeeting.meetingId}</span></div>
              <div><strong>Host:</strong> {selectedMeeting.hostName}</div>
              <div><strong>Started:</strong> {new Date(selectedMeeting.startedAt).toLocaleString()}</div>
              {selectedMeeting.endedAt && (
                <div><strong>Ended:</strong> {new Date(selectedMeeting.endedAt).toLocaleString()}</div>
              )}
              <div>
                <strong>Duration:</strong>{' '}
                {selectedMeeting.status === 'ended'
                  ? formatDuration(selectedMeeting.durationSeconds)
                  : 'In progress'}
              </div>
            </div>

            <h4 style={{ fontSize: '0.95rem', marginBottom: 10 }}>
              Participants ({selectedMeeting.participants?.length || 0})
            </h4>
            <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(selectedMeeting.participants || []).map((p, idx) => (
                <div
                  key={`${p.user}-${idx}`}
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'rgba(30, 41, 75, 0.58)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.85rem',
                  }}
                >
                  <span>
                    <strong>{p.name}</strong> ({p.role})
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {new Date(p.joinedAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </SidebarLayout>
  );
}
