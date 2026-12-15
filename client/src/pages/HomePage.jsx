import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Video,
  Mic,
  MonitorUp,
  MessageSquare,
  ShieldCheck,
  Users,
  CircleDot,
  ArrowRight,
  Sparkles,
  PhoneOff,
  History,
  CheckCircle2,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { extractMeetingIdFromInput } from '../services/api';

const FEATURES = [
  {
    icon: Video,
    title: 'HD WebRTC Video & Audio',
    description:
      'Peer-to-peer WebRTC media streaming with instant microphone mute, camera toggle, and live status indicators.',
  },
  {
    icon: MonitorUp,
    title: 'Seamless Screen Sharing',
    description:
      'Present slides, code, or entire windows in real time with dynamic track switching and one-click stop sharing.',
  },
  {
    icon: MessageSquare,
    title: 'Real-Time In-Meeting Chat',
    description:
      'Collaborate through instant Socket.IO text messaging with sender names, timestamps, and persisted history.',
  },
  {
    icon: ShieldCheck,
    title: 'Host Moderation Controls',
    description:
      'Hosts can lock rooms, mute individuals or all participants, remove attendees, and end meetings for everyone.',
  },
  {
    icon: CircleDot,
    title: 'Browser Meeting Recording',
    description:
      'Record your live meeting video and mixed audio directly in the browser and download it as a WebM recording.',
  },
  {
    icon: History,
    title: 'MongoDB Meeting History',
    description:
      'Every session is logged with Meeting ID, host, participants, date, time, and duration for easy tracking.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Create a Room Instantly',
    description: 'Launch an instant meeting or set a custom title, agenda, and optional room passcode.',
  },
  {
    step: '02',
    title: 'Share Link or Meeting ID',
    description: 'Send the generated Meeting ID or one-click invite URL to teammates and classmates.',
  },
  {
    step: '03',
    title: 'Collaborate in Real Time',
    description: 'Connect via HD WebRTC video, share screens, chat live, and record key moments.',
  },
];

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [quickCode, setQuickCode] = useState('');

  const handleQuickJoin = (e) => {
    e.preventDefault();
    const id = extractMeetingIdFromInput(quickCode);
    if (!id) return;
    if (isAuthenticated) {
      navigate(`/join/${id}`);
    } else {
      navigate('/login', { state: { from: `/join/${id}` } });
    }
  };

  return (
    <div>
      <Navbar />

      <section className="hero-section">
        <div className="hero-orb-left" aria-hidden="true" />
        <div className="hero-orb-right" aria-hidden="true" />

        <div className="hero-inner">
          <div className="animate-fade-in">
            <div className="hero-pill">
              <Sparkles size={15} />
              <span>Real-Time WebRTC & Socket.IO Conferencing</span>
            </div>

            <h1 className="hero-title">
              Connect, Collaborate, and Meet{' '}
              <span className="hero-gradient">Without Friction.</span>
            </h1>

            <p className="hero-subtitle">
              MeetSpace delivers crystal-clear peer-to-peer video meetings, instant screen
              sharing, live chat, host controls, and session recording in one unified workspace.
            </p>

            <div className="hero-cta-row">
              <Link
                to={isAuthenticated ? '/create-meeting' : '/register'}
                className="btn btn-primary btn-lg"
              >
                <Video size={19} />
                {isAuthenticated ? 'Start New Meeting' : 'Create Free Account'}
              </Link>
              <Link
                to={isAuthenticated ? '/dashboard' : '/login'}
                className="btn btn-secondary btn-lg"
              >
                {isAuthenticated ? 'Go to Dashboard' : 'Sign In'}
                <ArrowRight size={18} />
              </Link>
            </div>

            <form onSubmit={handleQuickJoin} className="hero-quick-join">
              <input
                type="text"
                placeholder="Enter Meeting ID or paste invite link..."
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                aria-label="Meeting ID or Link"
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!quickCode.trim()}>
                Join Room
              </button>
            </form>

            <div className="hero-trust-row">
              <span className="hero-trust-item">
                <CheckCircle2 size={15} color="#60a5fa" />
                Peer-to-Peer WebRTC
              </span>
              <span className="hero-trust-item">
                <CheckCircle2 size={15} color="#a78bfa" />
                Live Socket.IO Chat
              </span>
              <span className="hero-trust-item">
                <CheckCircle2 size={15} color="#34d399" />
                Passcode & Host Controls
              </span>
            </div>
          </div>

          <div className="hero-mockup animate-fade-in">
            <div className="mockup-topbar">
              <span>Weekly Product Sync • ms-k4m-9p2x</span>
              <span className="mockup-live-badge">
                <span className="mockup-live-dot" />
                Live • 04:18
              </span>
            </div>

            <div className="mockup-grid">
              {[
                { name: 'Aarav Sharma (Host)', initials: 'AS', color: '#4f46e5', speaking: true },
                { name: 'Priya Nair', initials: 'PN', color: '#2563eb', speaking: false },
                { name: 'Rohan Verma', initials: 'RV', color: '#7c3aed', speaking: false },
                { name: 'Maya Chen', initials: 'MC', color: '#9333ea', speaking: false },
              ].map((person) => (
                <div key={person.name} className={`mockup-tile ${person.speaking ? 'speaking' : ''}`}>
                  <span
                    className="avatar"
                    style={{ width: 50, height: 50, backgroundColor: person.color, fontSize: '1rem' }}
                  >
                    {person.initials}
                  </span>
                  <span className="mockup-tile-name">{person.name}</span>
                </div>
              ))}
            </div>

            <div className="mockup-controls">
              <span className="mockup-btn">
                <Mic size={16} />
              </span>
              <span className="mockup-btn">
                <Video size={16} />
              </span>
              <span className="mockup-btn">
                <MonitorUp size={16} />
              </span>
              <span className="mockup-btn">
                <Users size={16} />
              </span>
              <span className="mockup-btn">
                <MessageSquare size={16} />
              </span>
              <span className="mockup-btn mockup-btn-red">
                <PhoneOff size={16} />
              </span>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="section">
        <div className="section-header">
          <span className="section-kicker">Platform Capabilities</span>
          <h2>Built for Modern Remote Collaboration</h2>
          <p>
            Every essential video conferencing capability engineered with React, Node.js,
            MongoDB, Socket.IO, and WebRTC.
          </p>
        </div>

        <div className="features-grid">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="card feature-card">
                <div className="feature-icon">
                  <Icon size={22} />
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section id="how-it-works" className="section" style={{ paddingTop: 12 }}>
        <div className="section-header" style={{ marginBottom: 36 }}>
          <span className="section-kicker">Simple Workflow</span>
          <h2>Start Collaborating in Three Steps</h2>
          <p>Go from sign-in to a live multi-participant video conference in seconds.</p>
        </div>

        <div className="steps-grid">
          {STEPS.map((item) => (
            <div key={item.step} className="card step-card">
              <div className="step-number">{item.step}</div>
              <h3 style={{ fontSize: '1.08rem', marginBottom: 8 }}>{item.title}</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                {item.description}
              </p>
            </div>
          ))}
        </div>

        <div className="card cta-banner">
          <div style={{ maxWidth: 620 }}>
            <h2 style={{ color: '#fff', fontSize: '1.85rem', marginBottom: 8 }}>
              Ready to launch your next meeting?
            </h2>
            <p style={{ color: 'var(--text-secondary)' }}>
              Create an instant meeting room in seconds, share the Meeting ID or invite link,
              and collaborate securely with your team.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <Link to={isAuthenticated ? '/create-meeting' : '/register'} className="btn btn-primary btn-lg">
              {isAuthenticated ? 'Create a Meeting' : 'Get Started Free'}
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="footer">
        <p>
          MeetSpace – High-Quality Video Conferencing Solution • Built with React, Node.js,
          Express, MongoDB, Socket.IO & WebRTC
        </p>
      </footer>
    </div>
  );
}
