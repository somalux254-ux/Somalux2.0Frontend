import React from 'react';
import { FiCheck, FiX, FiClock } from 'react-icons/fi';

const SubmissionsList = ({ items, loading, type, busy, onSelect, onApprove, onReject }) => {
  const fmt = (d) => d ? new Date(d).toLocaleString() : '—';

  if (loading) {
    return <div className="submissions-list-message">Loading…</div>;
  }

  if (items.length === 0) {
    return <div className="submissions-list-message">No submissions.</div>;
  }

  return (
    <div className="submissions-list">
      {items.map((sub) => (
        <div
          key={sub.id}
          className="submissions-list-item"
          onClick={() => onSelect(sub)}
        >
          <div className="submissions-list-item__header">
            <div className="submissions-list-item__copy">
              <div className="submissions-list-item__title">
                {type === 'universities' ? (sub.name || 'Untitled') : (sub.title || 'Untitled')}
              </div>
              {type === 'books' ? (
                <div className="submissions-list-item__meta">
                  {sub.author || 'Unknown'} {sub.isbn ? `• ISBN: ${sub.isbn}` : ''}
                </div>
              ) : type === 'universities' ? (
                <div className="submissions-list-item__meta">
                  {sub.location || 'Unknown location'} {sub.website_url ? `• Has website` : ''}
                </div>
              ) : (
                <div className="submissions-list-item__meta">
                  {sub.faculty || 'Unknown faculty'} {sub.unit_code ? `• ${sub.unit_code}` : ''} {sub.unit_name ? `• ${sub.unit_name}` : ''}
                </div>
              )}
              <div className="submissions-list-item__uploader">
                👤 {sub.uploader_name ? `${sub.uploader_name} (${sub.uploader_email || 'No email'})` : sub.uploader_email || 'Unknown user'}
              </div>
              <div className="submissions-list-item__date">
                {fmt(sub.created_at)} • {sub.status}
              </div>
            </div>
            <div className="submissions-list-item__actions">
              {sub.status === 'pending' ? (
                <>
                  <button
                    className="submission-action submission-action--approve"
                    disabled={!!busy[sub.id]}
                    onClick={(e) => { e.stopPropagation(); onApprove(sub.id); }}
                  >
                    <FiCheck /> Approve
                  </button>
                  <button
                    className="submission-action submission-action--reject"
                    disabled={!!busy[sub.id]}
                    onClick={(e) => { e.stopPropagation(); onReject(sub.id); }}
                  >
                    <FiX /> Reject
                  </button>
                </>
              ) : (
                <div className="submissions-list-item__reviewed">
                  <FiClock /> Reviewed
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default SubmissionsList;