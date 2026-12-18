import React, { useState } from 'react';
import { FiCheck, FiX, FiClock, FiBell, FiEye } from 'react-icons/fi';
import SimpleScrollReader from '../../Reader/SimpleScrollReader/SimpleScrollReader';

const SubmissionDetailModal = ({ submission, type, busy, onClose, onApprove, onReject }) => {
  const fmt = (d) => d ? new Date(d).toLocaleString() : '—';
  const [showReader, setShowReader] = useState(false);

  // Helper function to convert file path to full public URL
  const getPublicUrl = (fileUrl) => {
    if (!fileUrl) return null;
    
    // If it's already a full URL, return as-is
    if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
      return fileUrl;
    }
    
    // Otherwise, construct full Supabase public URL
    const bucket = type === 'past_papers' ? 'past-papers' : 'elib-books';
    const supabaseUrl = 'https://qvlcgnegumsuibxuguat.supabase.co';
    return `${supabaseUrl}/storage/v1/object/public/${bucket}/${fileUrl}`;
  };

  return (
    <div
      className="submission-detail-overlay"
      onClick={onClose}
    >
      <div
        className="submission-detail-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="submission-detail-header">
          <h2 className="submission-detail-title">
            <FiBell /> Review {type === 'books' ? 'Book' : type === 'universities' ? 'University' : 'Past Paper'} Submission
          </h2>
          <button className="submission-detail-close" onClick={onClose} aria-label="Close review">×</button>
        </div>

        <div className="submission-detail-body">
          {/* Uploader Information Section */}
          <div className="submission-uploader-card">
            <div className="submission-detail-label submission-detail-label--accent">
              UPLOADER
            </div>
            <div className="submission-uploader-name">
              {submission.uploader_name || submission.uploader_email || (submission.uploaded_by ? String(submission.uploaded_by) : 'Unknown')}
            </div>
            {submission.uploader_email && submission.uploader_email !== submission.uploader_name && (
              <div className="submission-uploader-email">
                {submission.uploader_email}
              </div>
            )}
            {!submission.uploader_email && submission.uploaded_by && String(submission.uploaded_by).includes('@') && (
              <div className="submission-uploader-email">
                {String(submission.uploaded_by)}
              </div>
            )}
          </div>

          {type === 'books' ? (
            <>
              {submission.cover_url && (
                <div className="submission-cover-wrap submission-cover-wrap--book">
                  <img
                    src={submission.cover_url}
                    alt={submission.title || 'Cover'}
                    className="submission-cover"
                  />
                </div>
              )}
              <div>
                <h3 className="submission-content-title submission-content-title--book">
                  {submission.title || 'Untitled'}
                </h3>
                <div className="submission-content-meta submission-content-meta--book">
                  <strong>{submission.author || 'Unknown author'}</strong>
                  {submission.isbn && <> • ISBN: {submission.isbn}</>}
                </div>
                {submission.description && (
                  <div className="submission-description">
                    <strong className="submission-description-label">Description:</strong><br />
                    {submission.description}
                  </div>
                )}
                
                {/* Details Grid */}
                <div className="submission-details-grid">
                  {submission.author && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">AUTHOR</div>
                      <div className="submission-detail-value">{submission.author}</div>
                    </div>
                  )}
                  {submission.year && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">YEAR</div>
                      <div className="submission-detail-value">{submission.year}</div>
                    </div>
                  )}
                  {submission.publisher && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">PUBLISHER</div>
                      <div className="submission-detail-value">{submission.publisher}</div>
                    </div>
                  )}
                  {submission.pages && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">PAGES</div>
                      <div className="submission-detail-value">{submission.pages}</div>
                    </div>
                  )}
                  {submission.language && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">LANGUAGE</div>
                      <div className="submission-detail-value">{submission.language}</div>
                    </div>
                  )}
                  {submission.isbn && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">ISBN</div>
                      <div className="submission-detail-value submission-detail-value--breakable">{submission.isbn}</div>
                    </div>
                  )}
                </div>

                {/* Submission Info */}
                <div className="submission-info-card">
                  <div className="submission-info-title">SUBMISSION INFO</div>
                  <div className="submission-info-content">
                    <div>Uploaded: {fmt(submission.created_at)}</div>
                    <div>Status: <span className={`submission-status submission-status--${submission.status}`}>{submission.status.toUpperCase()}</span></div>
                    {submission.rejection_reason && (
                      <div className="submission-rejection-reason">Rejection Reason: {submission.rejection_reason}</div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : type === 'universities' ? (
            <>
              {submission.cover_image_url && (
                <div className="submission-cover-wrap submission-cover-wrap--university">
                  <img
                    src={submission.cover_image_url}
                    alt={submission.name || 'Cover'}
                    className="submission-cover"
                  />
                </div>
              )}
              <div>
                <h3 className="submission-content-title">
                  {submission.name || 'Untitled'}
                </h3>
                <div className="submission-content-meta">
                  <strong>{submission.location || 'Unknown location'}</strong>
                </div>

                {submission.description && (
                  <div className="submission-description">
                    <strong className="submission-description-label">Description:</strong><br />
                    {submission.description}
                  </div>
                )}

                {/* Details Grid for Universities */}
                <div className="submission-details-grid">
                  {submission.location && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">LOCATION</div>
                      <div className="submission-detail-value">{submission.location}</div>
                    </div>
                  )}
                  {submission.established && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">ESTABLISHED</div>
                      <div className="submission-detail-value">{submission.established}</div>
                    </div>
                  )}
                  {submission.website_url && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">WEBSITE</div>
                      <a className="submission-detail-link" href={submission.website_url} target="_blank" rel="noopener noreferrer">
                        Visit
                      </a>
                    </div>
                  )}
                  {submission.student_count && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">STUDENT COUNT</div>
                      <div className="submission-detail-value">{submission.student_count.toLocaleString()}</div>
                    </div>
                  )}
                </div>

                {/* Submission Info */}
                <div className="submission-info-card">
                  <div className="submission-info-title">SUBMISSION INFO</div>
                  <div className="submission-info-content">
                    <div>Submitted: {fmt(submission.created_at)}</div>
                    <div>Status: <span className={`submission-status submission-status--${submission.status}`}>{submission.status.toUpperCase()}</span></div>
                    {submission.rejection_reason && (
                      <div className="submission-rejection-reason">Rejection Reason: {submission.rejection_reason}</div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <h3 className="submission-content-title">
                  {submission.unit_code ? `${submission.unit_code} — ` : ''}{submission.unit_name || 'Untitled'}
                </h3>
                <div className="submission-content-meta">
                  <strong>{submission.faculty || 'Unknown faculty'}</strong>
                  {submission.year && <> • {submission.year}</>}
                  {submission.semester && <> • Sem {submission.semester}</>}
                  {submission.exam_type && <> • {submission.exam_type}</>}
                </div>

                {/* Details Grid for Past Papers */}
                <div className="submission-details-grid">
                  {submission.unit_code && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">UNIT CODE</div>
                      <div className="submission-detail-value">{submission.unit_code}</div>
                    </div>
                  )}
                  {submission.faculty && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">FACULTY</div>
                      <div className="submission-detail-value">{submission.faculty}</div>
                    </div>
                  )}
                  {submission.year && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">YEAR</div>
                      <div className="submission-detail-value">{submission.year}</div>
                    </div>
                  )}
                  {submission.semester && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">SEMESTER</div>
                      <div className="submission-detail-value">{submission.semester}</div>
                    </div>
                  )}
                  {submission.exam_type && (
                    <div className="submission-detail-field">
                      <div className="submission-detail-label">EXAM TYPE</div>
                      <div className="submission-detail-value">{submission.exam_type}</div>
                    </div>
                  )}
                </div>

                {/* Submission Info */}
                <div className="submission-info-card">
                  <div className="submission-info-title">SUBMISSION INFO</div>
                  <div className="submission-info-content">
                    <div>Uploaded: {fmt(submission.created_at)}</div>
                    <div>Status: <span className={`submission-status submission-status--${submission.status}`}>{submission.status.toUpperCase()}</span></div>
                    {submission.rejection_reason && (
                      <div className="submission-rejection-reason">Rejection Reason: {submission.rejection_reason}</div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="submission-detail-footer">
          {submission.status === 'pending' ? (
            <>
              {(type === 'books' || type === 'past_papers') && submission.file_url && (
                <button
                  className="submission-action submission-action--read"
                  onClick={() => setShowReader(true)}
                >
                  <FiEye /> Read
                </button>
              )}
              <button
                className="submission-action submission-action--approve"
                disabled={!!busy[submission.id]}
                onClick={() => onApprove(submission.id)}
              >
                <FiCheck /> Approve
              </button>
              <button
                className="submission-action submission-action--reject"
                disabled={!!busy[submission.id]}
                onClick={() => onReject(submission.id)}
              >
                <FiX /> Reject
              </button>
            </>
          ) : (
            <div className="submission-detail-reviewed">
              <FiClock /> Already reviewed
            </div>
          )}
        </div>

        {showReader && submission.file_url && (
          <SimpleScrollReader
            src={getPublicUrl(submission.file_url)}
            title={submission.title || 'Document'}
            author={submission.author || 'Unknown'}
            sampleText={submission.description || ''}
            onClose={() => setShowReader(false)}
          />
        )}
      </div>
    </div>
  );
};

export default SubmissionDetailModal;