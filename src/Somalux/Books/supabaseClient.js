import { createClient } from '@supabase/supabase-js';

const fallbackUrl = 'https://qvlcgnegumsuibxuguat.supabase.co';
const fallbackKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF2bGNnbmVndW1zdWlieHVndWF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzMzM5NzMsImV4cCI6MjEwNzkwOTk3M30.-5xofuB4mOwCesNQOGTigaiD_gSv9SXAJ6EmE-vLdiw';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL || fallbackUrl;
const supabaseKey = process.env.REACT_APP_SUPABASE_ANON_KEY || fallbackKey;


export const supabase = createClient(String(supabaseUrl), String(supabaseKey), {
  auth: {
    // Enable session persistence - keep user logged in across page reloads
    persistSession: true,
    // Store session in localStorage (survives page refresh)
    storage: window.localStorage,
    // Auto-refresh session if it expires
    autoRefreshToken: true,
    // Detect session changes across tabs
    detectSessionInUrl: true,
    // Keep-alive interval (ms) - refresh token before expiry
    keepAliveInterval: 60000, // 60 seconds
  },
});
