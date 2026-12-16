import React from 'react';
import { FiPause, FiPlay, FiX } from 'react-icons/fi';

const SimpleScrollFloatingAudioPlayer = ({
  title,
  audioPageIndex,
  isAudioPlaying,
  isPaused,
  onToggleAudio,
  onClose,
}) => {
  if (!isAudioPlaying && !isPaused) return null;

  return (
    <div className="ssr-floating-audio-player" role="region" aria-label={`Reading ${title}`}>
      <div className="ssr-floating-audio-info">
        <img className="ssr-floating-audio-icon" src="/Som96.png" alt="" aria-hidden="true" />
        <div className="ssr-floating-audio-copy">
          <span className="ssr-floating-audio-title">{title}</span>
          <span className="ssr-floating-audio-page">
            {isAudioPlaying ? 'Reading' : 'Paused'} · Page {audioPageIndex}
          </span>
        </div>
      </div>
      <button
        type="button"
        className="ssr-floating-audio-action"
        onClick={onToggleAudio}
        aria-label={isAudioPlaying ? 'Pause reading' : 'Resume reading'}
        title={isAudioPlaying ? 'Pause reading' : 'Resume reading'}
      >
        {isAudioPlaying ? <FiPause size={17} /> : <FiPlay size={17} />}
      </button>
      <button
        type="button"
        className="ssr-floating-audio-close"
        aria-label="Close reading"
        title="Close reading"
        onClick={onClose}
      >
        <FiX size={18} />
      </button>
    </div>
  );
};

export default SimpleScrollFloatingAudioPlayer;