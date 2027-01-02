// SomaLux.js
import React from 'react';
import { HashRouter as Router, Route, Routes, Navigate, useLocation, useNavigate } from "react-router-dom";
import { lazy, Suspense } from 'react';
import { FeatureFlagsProvider } from "./Somalux/Services/FeatureFlagsContext";
import { NotificationProvider } from './Somalux/Services/NotificationContext';
import { ReaderAudioProvider } from './Somalux/Services/ReaderAudioContext';

import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const BookManagement = lazy(() => import('./Somalux/Home/Home').then(({ BookManagement: component }) => ({ default: component })));
const ProfilePage = lazy(() => import('./Somalux/UserProfile/Profile').then(({ ProfilePage: component }) => ({ default: component })));
const BooksAdmin = lazy(() => import('./Somalux/Admin/Admin').then(({ BooksAdmin: component }) => ({ default: component })));
const SettingsPage = lazy(() => import('./Somalux/Settings/SettingsPage'));
const EmailSender = lazy(() => import('./Somalux/Admin/Email/EmailSender').then(({ EmailSender: component }) => ({ default: component })));

const RouteLoadingShell = () => <div className="startup-shell" role="status" aria-label="Loading Somalux"><span className="startup-shell__name">Somalux</span><span className="startup-shell__progress" /></div>;

function SomaLuxRoutes() {
    const location = useLocation();
    const backgroundLocation = location.state?.backgroundLocation;

    return (
        <>
        <Suspense fallback={<RouteLoadingShell />}>
        <Routes location={backgroundLocation || location}>
            <Route path="/" element={<Navigate to="/BookManagement" replace />} />
            <Route path="/BookManagement/pastpapers" element={<Navigate to="/BookManagement" replace />} />
            <Route path="/BookManagement" element={<BookManagement />} />
            <Route path="/BookManagement/:tab" element={<BookManagement />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={
                <NotificationProvider>
                    <SettingsPage
                        onBack={() => window.history.back()}
                        onLogout={async () => {
                            const [{ supabase }, { signOutCompletely }] = await Promise.all([
                                import('./Somalux/Books/supabaseClient'),
                                import('./auth/sessionManager'),
                            ]);
                            await signOutCompletely(supabase);
                        }}
                    />
                </NotificationProvider>
            } />
            <Route path="/books/admin/*" element={<BooksAdmin />} />
            <Route path="/past-papers/admin" element={<Navigate to="/books/admin/content?tab=pastpapers" replace />} />
            <Route path="/admin/email" element={<EmailSender />} />
        </Routes>

        {backgroundLocation && (
            <Routes>
                <Route path="/profile" element={<ProfilePage />} />
            </Routes>
        )}
        </Suspense>
        </>
    );
}

export function SomaLux() {
    return (
        <FeatureFlagsProvider>
            <div className="SomaLux">
                {/* Global Toasts */}
                <ToastContainer
                    position="top-right"
                    autoClose={4000}
                    hideProgressBar={false}
                    closeButton={false}
                    pauseOnHover
                />

                <ReaderAudioProvider>
                    <Router>
                        <SomaLuxRoutes />
                    </Router>
                </ReaderAudioProvider>
            </div>
        </FeatureFlagsProvider>
    );
}
