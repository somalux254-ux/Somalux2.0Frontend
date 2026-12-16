import React, { useState } from 'react';
import { API_URL } from '../../../config';
import './EmailSender.css';

export const EmailSender = () => {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus(null);

    if (!to) {
      setStatus({ type: 'error', text: 'Please enter a recipient email.' });
      return;
    }

    try {
      setSending(true);
      const res = await fetch(`${API_URL}/api/utils/send-test-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, message }),
      });

      const contentType = res.headers.get('content-type') || '';
      let json = null;
      if (contentType.includes('application/json')) {
        json = await res.json();
      }

      if (!res.ok || !json?.ok) {
        const errorMsg = json?.error || `Request failed with status ${res.status} (${contentType || 'no content-type'})`;
        throw new Error(errorMsg);
      }

      setStatus({ type: 'success', text: 'Email sent successfully.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to send email.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="email-sender-page">
      <div className="email-sender-card">
        <h1>Manual Email Sender</h1>
        <p className="email-sender-description">
          Use this page to send a test email via the backend (Gmail / SMTP). Later we can
          hook this into subscriptions and other flows.
        </p>

        <form onSubmit={handleSubmit} className="email-sender-form">
          <div className="email-sender-field">
            <label>To (email)</label>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com"
              className="email-sender-control"
              required
            />
          </div>

          <div className="email-sender-field">
            <label>Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="SomaLux test email"
              className="email-sender-control"
            />
          </div>

          <div className="email-sender-field">
            <label>Message</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
              placeholder="Type the body of your email here..."
              className="email-sender-control email-sender-control--message"
            />
          </div>

          {status && (
            <div className={`email-sender-status email-sender-status--${status.type}`} role="status">
              {status.text}
            </div>
          )}

          <div className="email-sender-actions">
            <button type="submit" disabled={sending}>
              {sending ? 'Sending...' : 'Send Email'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
