import React from 'react';
import { FiBook, FiBookmark, FiX } from 'react-icons/fi';
import { AuthModal } from '../../auth/AuthModal';
import SubscriptionModal from '../Subscriptions/SubscriptionModal';
import { BookCoverImage } from './BookCoverImage';
import './BookDetailsModal.css';

export const BookDetailsModal = ({
  selectedBook,
  closeDetails,
  wishlist,
  toggleWishlist,
  handleReadClick,
  openingBookId,
  showAuthModal,
  setShowAuthModal,
  authAction,
  showSubscriptionModal,
  setShowSubscriptionModal,
  user,
}) => {
  return (
    <>
      {selectedBook && (
      <div className="modal-overlayBKP" onClick={closeDetails}>
        <div className="modal-contentBKP" onClick={(event) => event.stopPropagation()}>
          <button className="close-buttonBKP" onClick={closeDetails}><FiX size={24} /></button>
          <div className="modal-headerBKP"><h2>{selectedBook.title}</h2><p>by {selectedBook.author}</p></div>
          <div className="modal-bodyBKP" style={{ paddingTop: '0', paddingLeft: '0', paddingRight: '0' }}>
            <div className="details-cover-wrapperBKP" style={{ display: 'block', paddingTop: '0.2rem' }}>
              <BookCoverImage book={selectedBook} className="book-coverBKP details-book-coverBKP" loading="lazy" decoding="async" style={{ maxWidth: '600px', width: '100%', height: '500px', objectFit: 'contain', display: 'block' }} />
            </div>
            <p className="book-descBKP" style={{ margin: '0 1.5rem' }}>{selectedBook.description}</p>
          </div>
          <div className="modal-actionsBKP">
            <div className="actions-primary-rowBKP">
              <button onClick={() => toggleWishlist(selectedBook.id)} className={`btn-readBKP btn-action-primaryBKP ${wishlist.includes(selectedBook.id) ? 'activeBKP' : ''}`} title={wishlist.includes(selectedBook.id) ? 'Remove from wishlist' : 'Add to wishlist'}>
                <FiBookmark size={16} fill={wishlist.includes(selectedBook.id) ? '#6366f1' : 'none'} color={wishlist.includes(selectedBook.id) ? '#6366f1' : '#64748b'} /> Mark
              </button>
              <button className="btn-readBKP btn-action-primaryBKP read-book-actionBKP" onClick={handleReadClick} disabled={openingBookId === selectedBook.id} aria-busy={openingBookId === selectedBook.id} title="Read this book">
                <FiBook size={16} /> {openingBookId === selectedBook.id ? 'Opening...' : 'Read'}
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
      <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} onSuccess={() => setShowAuthModal(false)} action={authAction} />
      <SubscriptionModal isOpen={showSubscriptionModal} onClose={() => setShowSubscriptionModal(false)} user={user} product="books" onSubscribed={() => setShowSubscriptionModal(false)} />
    </>
  );
};
