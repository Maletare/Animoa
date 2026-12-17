(() => {
  'use strict';

  const SESSION_KEY = 'animoa_funnel_session_v1';
  const TRACKED_KEY_PREFIX = 'animoa_funnel_tracked_v1:';
  const TEST_KEY = 'animoa_stats_test_v1';
  const CAMPAIGN_KEY = 'animoa_stats_campaign_v1';
  const CAMPAIGN_FIELDS = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
  let testMode = false;
  try {
    testMode = localStorage.getItem(TEST_KEY) === '1';
    const url = new URL(location.href);
    if (['0','1'].includes(url.searchParams.get('animoa_test'))) {
      testMode = url.searchParams.get('animoa_test') === '1';
      if (testMode) localStorage.setItem(TEST_KEY, '1');
      else localStorage.removeItem(TEST_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(CAMPAIGN_KEY);
      url.searchParams.delete('animoa_test');
      history.replaceState(history.state, document.title, url.pathname + url.search + url.hash);
    }
  } catch {}
  const isExcluded = () => testMode || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  function captureCampaign() {
    try {
      const params = new URLSearchParams(location.search);
      const incoming = {};
      for (const key of CAMPAIGN_FIELDS) {
        const value = params.get(key);
        if (value && /^[a-zA-Z0-9_.-]{1,80}$/.test(value)) incoming[key] = value;
      }
      if (incoming.utm_source && !isExcluded()) sessionStorage.setItem(CAMPAIGN_KEY, JSON.stringify(incoming));
      const stored = JSON.parse(sessionStorage.getItem(CAMPAIGN_KEY) || '{}');
      return Object.fromEntries(CAMPAIGN_FIELDS.filter(k => typeof stored[k] === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(stored[k])).map(k => [k, stored[k]]));
    } catch { return {}; }
  }
  const campaign = captureCampaign();
  let checkedUser = '', internalCheck = null;
  async function checkInternal() {
    const id = currentUser()?.id;
    if (!id || !client() || isExcluded()) return isExcluded();
    if (checkedUser === id && internalCheck) return internalCheck;
    checkedUser = id;
    internalCheck = (async () => {
      try {
        const {data,error} = await client().rpc('mark_animoa_internal_session', {p_session_id: sessionId()});
        if (!error && data === true) {
          testMode = true;
          try { localStorage.setItem(TEST_KEY, '1'); sessionStorage.removeItem(CAMPAIGN_KEY); } catch {}
          return true;
        }
      } catch {}
      return false;
    })();
    return internalCheck;
  }
  const ALLOWED = new Set(['landing_view', 'signup_click', 'signup_success', 'first_pet_created']);

  function randomId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }

  function sessionId() {
    try {
      let value = sessionStorage.getItem(SESSION_KEY);
      if (!value) {
        value = randomId();
        sessionStorage.setItem(SESSION_KEY, value);
      }
      return value;
    } catch {
      return randomId();
    }
  }

  function client() {
    return window.AnimoaAuth?.getClient?.() || null;
  }

  function currentUser() {
    return window.AnimoaAuth?.getUser?.() || null;
  }

  function onceKey(eventName) {
    const userId = currentUser()?.id || 'anonymous';
    if (eventName === 'signup_success' || eventName === 'first_pet_created') return `${TRACKED_KEY_PREFIX}${eventName}:${userId}`;
    return `${TRACKED_KEY_PREFIX}${eventName}:${sessionId()}`;
  }

  function alreadyTracked(eventName) {
    try { return sessionStorage.getItem(onceKey(eventName)) === '1' || localStorage.getItem(onceKey(eventName)) === '1'; }
    catch { return false; }
  }

  function rememberTracked(eventName) {
    try {
      if (eventName === 'signup_success' || eventName === 'first_pet_created') localStorage.setItem(onceKey(eventName), '1');
      else sessionStorage.setItem(onceKey(eventName), '1');
    } catch {}
  }

  function campaignMetadata(extra = {}) {
    const metadata = { ...extra, ...campaign };
    metadata.device = window.matchMedia?.('(max-width: 760px)')?.matches ? 'mobile' : 'desktop';
    return metadata;
  }

  async function track(eventName, metadata = {}) {
    if (isExcluded() || !ALLOWED.has(eventName) || alreadyTracked(eventName)) return false;
    const supabase = client();
    if (!supabase || window.AnimoaAuth?.isLocalPreview?.()) return false;

    if (currentUser() && await checkInternal()) return false;
    try {
      let referrer = null; try { const u = new URL(document.referrer); if (['http:','https:'].includes(u.protocol)) referrer = u.origin; } catch {}
      const { error } = await supabase.rpc('track_animoa_funnel_event', {
        p_event_name: eventName,
        p_session_id: sessionId(),
        p_path: (location.pathname || '/').slice(0, 500),
        p_referrer: referrer,
        p_metadata: campaignMetadata(metadata)
      });
      if (error) throw error;
      rememberTracked(eventName);
      return true;
    } catch (error) {
      // Le suivi ne doit jamais bloquer l'inscription ni l'utilisation d'Animoa.
      console.debug('Suivi du parcours Animoa indisponible', error?.message || error);
      return false;
    }
  }

  window.AnimoaFunnel = Object.freeze({ track, sessionId, isExcluded, checkInternal });
})();
