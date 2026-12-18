import React from 'react';
import { motion } from 'framer-motion';
import { FiX } from 'react-icons/fi';
import './BookPanelStatusOverlays.css';

const modalStyles = {
  overlay: { position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.6)', zIndex: 1100 },
  modal: { width: 360, background: '#0b1220', color: '#e6eef7', padding: 20, borderRadius: 8, boxShadow: '0 8px 30px rgba(0,0,0,0.6)', textAlign: 'center' },
  title: { margin: 0, marginBottom: 8 },
  description: { margin: 0, marginBottom: 18, color: '#9ca3af' },
  buttonGroup: { display: 'flex', gap: 8, justifyContent: 'center' },
};

export const BookPanelStatusOverlays = ({
  showNetworkModal,
  setShowNetworkModal,
  setLoading,
  fetchAll,
  networkRetryPage,
  welcomeMessage,
  setWelcomeMessage,
  isMounted,
}) => (
  <>
    {showNetworkModal && (
      <div style={modalStyles.overlay}>
        <div style={modalStyles.modal}>
          <h3 style={modalStyles.title}>Please check your network</h3>
          <p style={modalStyles.description}>Unable to connect. Please verify your internet connection and try again.</p>
          <div style={modalStyles.buttonGroup}>
            <button className="btn" onClick={() => setShowNetworkModal(false)}>Close</button>
            <button className="btn" onClick={() => { setShowNetworkModal(false); setLoading(true); fetchAll(true, networkRetryPage); }}>Retry</button>
          </div>
        </div>
      </div>
    )}

    {welcomeMessage && (
      <motion.div initial={isMounted ? { opacity: 0, y: -12 } : false} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        <div className="welcome-contentBKP">
          <h3>Welcome to the Book Library!</h3>
          <p>Discover your next favorite read</p>
          <button className="close-welcomeBKP" onClick={() => setWelcomeMessage(false)}><FiX size={18} /></button>
        </div>
      </motion.div>
    )}
  </>
);
