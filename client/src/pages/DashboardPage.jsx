import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Video,
  PlusCircle,
  LogIn,
  Clock,
  Users,
  Calendar,
  Copy,
  ArrowRight,
  History,
  Sparkles,
} from 'lucide-react';
import SidebarLayout from '../components/SidebarLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { meetingAPI, userAPI, extractMeetingIdFromInput } from '../services/api';

export default function DashboardPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [joinInput, setJoinInput] = useState('');
  const [recentMeetings, setRecentMeetings] = useState([]);
  const [stats, setStats] = useState({ meetingsHosted: 0, meetingsJoined: 0, totalMinutes: 0 });
  const [creatingInstant, setCreatingInstant] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const [profileRes, historyRes] = await Promise.all([
          userAPI.getProfile(),
          meetingAPI.getHistory(),
        ]);
        if (!active) return;
        setStats(profileRes.data.stats);
        setRecentMeetings((historyRes.data.meetings || []).slice(0, 5));
      } catch {
        // Non-blocking
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const handleInstantMeeting = async () => {
    setCreatingInstant(true);
    try {
      const { data } = await meetingAPI.create({
        title: `${user?.name}'s Instant Meeting`,
        startImmediately: true,
      });
      addToast('Instant meeting room created!', 'success');
      navigate(`/meeting/${data.meeting.meetingId}`);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to start instant meeting.', 'error');
    } finally {
      setCreatingInstant(false);
    }
  };

  const handleQuickJoin = (e) => {
    e.preventDefault();
    const id = extractMeetingIdFromInput(joinInput);
    if (!id) {
      addToast('Please enter a valid Meeting ID or link.', 'error');
      return;
    }
    navigate(`/join/${id}`);
  };

  const copyLink = async (meetingId) => {
    const link = `${window.location.origin}/join/${meetingId}`;
    try {
      await navigator.clipboard.writeText(link);
      addToast('Invite link copied to clipboard!', 'success');
    } catch {
      addToast(`Invite link: ${link}`, 'info');
    }
  };

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <SidebarLayout>
      <div className="card welcome-banner">
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#c4b5fd',
              marginBottom: 8,
            }}
          >
            <Sparkles size={14} />
            <span>{todayFormatted}</span>
          </div>
          <h1 style={{ fontSize: 'clamp(1.55rem, 2.6vw, 2rem)', marginBottom: 4 }}>
            Welcome back, <span className="hero-gradient">{user?.name?.split(' ')[0]}</span>
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            Launch a new HD video conference or join an ongoing session in one click.
          </p>
        </div>

        <Link to="/create-meeting" className="btn btn-primary">
          <PlusCircle size={18} />
          Schedule / Create Meeting
        </Link>
      </div>

      <div className="action-cards-grid">
        <div className="card action-card action-card-primary">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <Video size={24} />
              <h2 style={{ fontSize: '1.3rem' }}>Create Meeting</h2>
            </div>
            <p style={{ fontSize: '0.94rem' }}>
              Start an instant WebRTC video room with a unique Meeting ID and shareable invite link.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={handleInstantMeeting}
              disabled={creatingInstant}
              className="btn btn-white-glass"
            >
              <Video size={17} />
              {creatingInstant ? 'Creating...' : 'Start Instant Meeting'}
            </button>
            <Link to="/create-meeting" className="btn btn-translucent">
              Custom Options
            </Link>
          </div>
        </div>

        <div className="card action-card">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <LogIn size={24} color="#a78bfa" />
              <h2 style={{ fontSize: '1.3rem' }}>Join Meeting</h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem' }}>
              Paste a Meeting ID (e.g. abc-defg-hij) or full invite URL to enter the lobby.
            </p>
          </div>

          <form onSubmit={handleQuickJoin} style={{ display: 'flex', gap: 10 }}>
            <input
              type="text"
              className="form-input"
              placeholder="Meeting ID or invite link"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              Join
              <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </div>

      <div className="stats-grid">
        <div className="card stat-card">
          <div
            className="stat-icon"
            style={{
              background: 'rgba(99, 102, 241, 0.16)',
              border: '1px solid rgba(129, 140, 248, 0.28)',
              color: '#a5b4fc',
            }}
          >
            <Video size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.meetingsHosted}</div>
            <div className="stat-label">Meetings Hosted</div>
          </div>
        </div>

        <div className="card stat-card">
          <div
            className="stat-icon"
            style={{
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.28)',
              color: '#7dd3fc',
            }}
          >
            <Users size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.meetingsJoined}</div>
            <div className="stat-label">Meetings Joined</div>
          </div>
        </div>

        <div className="card stat-card">
          <div
            className="stat-icon"
            style={{
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              color: '#6ee7b7',
            }}
          >
            <Clock size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.totalMinutes} min</div>
            <div className="stat-label">Total Conferencing Time</div>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 14,
        }}
      >
        <h2 style={{ fontSize: '1.2rem' }}>Recent Meetings</h2>
        <Link to="/history" className="btn btn-ghost btn-sm">
          <History size={16} />
          View Full History
        </Link>
      </div>

      {loading ? (
        <div className="card" style={{ padding: 34, textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading recent meetings...
        </div>
      ) : recentMeetings.length === 0 ? (
        <div className="card" style={{ padding: 38, textAlign: 'center' }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
            You haven&apos;t hosted or joined any meetings yet.
          </p>
          <Link to="/create-meeting" className="btn btn-primary btn-sm">
            Create Your First Meeting
          </Link>
        </div>
      ) : (
        <div className="meeting-list">
          {recentMeetings.map((m) => (
            <div key={m.id} className="card meeting-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.02rem', color: 'var(--text-main)' }}>{m.title}</strong>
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
                    <Users size={14} />
                    {m.participantCount} participant{m.participantCount === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => copyLink(m.meetingId)}
                  className="btn btn-secondary btn-sm"
                >
                  <Copy size={14} />
                  Copy Link
                </button>
                {m.status !== 'ended' && (
                  <Link to={`/join/${m.meetingId}`} className="btn btn-primary btn-sm">
                    Join Room
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </SidebarLayout>
  );
}
