// Supabase project for the private listening room (listen.html, admin.html).
// Both values are public by design: the anon/publishable key can only call the
// `room` function and log in. Row level security keeps the tables private.
// NEVER put the service_role / secret key here.
window.OCOMPOS_SUPABASE = {
  url: '',      // e.g. 'https://abcdefghijklmnop.supabase.co'
  anonKey: ''   // Project Settings → API → anon public key (or sb_publishable_…)
};
