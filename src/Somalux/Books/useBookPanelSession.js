import { useEffect, useState } from 'react';
import { initializeSession, setupAuthListener } from '../../auth/sessionManager';
import { supabase } from './supabaseClient';

export const useBookPanelSession = () => {
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);

  useEffect(() => {
    const fetchUserWithRole = async session => {
      if (!session?.user) {
        setUser(null);
        setLoadingUser(false);
        return;
      }

      try {
        setLoadingUser(true);
        const adminEmails = ['campuslives254@gmail.com', 'paltechsomalux@gmail.com', 'eliblearning@gmail.com']
          .map(email => String(email).trim().toLowerCase());
        const userEmail = String(session.user.email || '').trim().toLowerCase();
        const fallbackRole = adminEmails.includes(userEmail) ? 'admin' : 'user';
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('id, email, created_at, last_active_at, subscription_tier, role, display_name, full_name, avatar_url')
          .eq('id', session.user.id)
          .maybeSingle();

        const profileWithFallback = profile || {
          id: session.user.id,
          email: session.user.email,
          role: fallbackRole,
          subscription_tier: 'basic',
          full_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
          display_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
          avatar_url: session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || null,
        };

        if (!profile && !error) {
          supabase
            .from('profiles')
            .upsert({
              id: session.user.id,
              email: session.user.email,
              role: fallbackRole,
              subscription_tier: 'basic',
              full_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
              display_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User',
              avatar_url: session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || null,
              is_active: true,
              last_active_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }, { onConflict: 'id' })
            .then(() => undefined, () => undefined);
        }

        const finalRole = String(profileWithFallback?.role || fallbackRole || 'user').trim().toLowerCase();
        const finalAvatar = profileWithFallback?.avatar_url || session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || null;
        const finalDisplayName = profileWithFallback?.full_name || profileWithFallback?.display_name || session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User';

        if (adminEmails.includes(userEmail) && finalRole !== 'admin') {
          await supabase
            .from('profiles')
            .update({ role: 'admin', updated_at: new Date().toISOString() })
            .eq('id', session.user.id);
        }

        setUser({
          ...session.user,
          role: finalRole,
          subscription_tier: profileWithFallback?.subscription_tier || 'basic',
          display_name: finalDisplayName,
          avatar_url: finalAvatar,
          avatar: finalAvatar,
          email: session.user.email,
        });
      } catch {
        setUser({ ...session.user, role: 'viewer' });
      } finally {
        setLoadingUser(false);
      }
    };

    (async () => {
      try {
        const cachedSession = await initializeSession(supabase);
        if (cachedSession) fetchUserWithRole(cachedSession);
        else setLoadingUser(false);
      } catch {
        setLoadingUser(false);
      }
    })();

    const subscription = setupAuthListener(supabase, (_event, session) => {
      fetchUserWithRole(session);
    });

    return () => {
      if (subscription?.unsubscribe && typeof subscription.unsubscribe === 'function') {
        try { subscription.unsubscribe(); } catch {}
      }
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return undefined;

    const profileSubscription = supabase
      .channel(`public:profiles:id=eq.${user.id}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${user.id}`,
      }, payload => {
        if (payload.new?.role) {
          setUser(previous => ({
            ...previous,
            role: payload.new.role,
            subscription_tier: payload.new.subscription_tier || previous?.subscription_tier,
          }));
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(profileSubscription); };
  }, [user?.id]);

  return { user, loadingUser };
};
