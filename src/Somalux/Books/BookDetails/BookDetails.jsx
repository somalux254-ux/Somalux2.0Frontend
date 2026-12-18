import React from 'react';
import { FiBookmark, FiX } from 'react-icons/fi';
import { AuthModal } from '../../../auth/AuthModal';
import SubscriptionModal from '../../Subscriptions/SubscriptionModal';
import { BookCoverImage } from '../BookCoverImage';
import './BookDetails.css';

export const BookDetails = ({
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
          <div className="modal-bodyBKP">
            <div className="details-cover-wrapperBKP">
              <BookCoverImage book={selectedBook} className="book-coverBKP details-book-coverBKP" loading="lazy" decoding="async" />
            </div>
            <p className="book-descBKP">{selectedBook.description}</p>
          </div>
          <div className="modal-actionsBKP">
            <div className="actions-primary-rowBKP">
              <button className={`read-book-actionBKP${openingBookId === selectedBook.id ? ' is-openingBKP' : ''}`} onClick={handleReadClick} disabled={openingBookId === selectedBook.id} aria-busy={openingBookId === selectedBook.id} title="Read this book">
                {openingBookId === selectedBook.id ? (
                  <>
                    <span className="read-opening-spinnerBKP" aria-hidden="true" />
                    <span>Opening</span>
                  </>
                ) : 'Read'}
              </button>
              <button onClick={() => toggleWishlist(selectedBook.id)} className={`mark-actionBKP ${wishlist.includes(selectedBook.id) ? 'activeBKP' : ''}`} title={wishlist.includes(selectedBook.id) ? 'Remove from wishlist' : 'Add to wishlist'} aria-label={wishlist.includes(selectedBook.id) ? 'Remove from wishlist' : 'Add to wishlist'}>
                <FiBookmark size={16} fill={wishlist.includes(selectedBook.id) ? '#6366f1' : 'none'} color={wishlist.includes(selectedBook.id) ? '#6366f1' : '#64748b'} />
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
