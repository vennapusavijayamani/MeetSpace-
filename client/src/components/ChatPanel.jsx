import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';

export default function ChatPanel({ messages, currentUserId, onSendMessage, onClose }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    const ok = await onSendMessage(trimmed);
    if (ok) {
      setText('');
    }
    setSending(false);
  };

  return (
    <aside className="room-drawer">
      <div className="drawer-header">
        <h3>In-Call Messages</h3>
        <button
          type="button"
          onClick={onClose}
          style={{ color: '#94a3b8' }}
          aria-label="Close chat"
        >
          <X size={18} />
        </button>
      </div>

      <div className="drawer-body">
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.88rem', marginTop: 32 }}>
            No messages yet. Say hello to everyone in the meeting!
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderId === currentUserId;
            return (
              <div key={msg.id} className={`chat-message ${isOwn ? 'own' : ''}`}>
                <div className="chat-message-meta">
                  <strong>{isOwn ? 'You' : msg.senderName}</strong>
                  <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div style={{ fontSize: '0.9rem', wordBreak: 'break-word', color: '#f1f5f9' }}>
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="chat-input-bar">
        <input
          type="text"
          placeholder="Send a message to everyone..."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!text.trim() || sending}
          aria-label="Send message"
        >
          <Send size={16} />
        </button>
      </form>
    </aside>
  );
}
