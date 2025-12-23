// API client for VibeCafe backend
window.VibeAPI = (function() {
  // Detect environment
  const IS_PRODUCTION = window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
  const API_BASE_URL = IS_PRODUCTION ? '' : window.location.origin + '/api';
  const CURRENT_CITY = 'vilnius'; // TODO: Make dynamic when multi-city selector is live

  // Cache for static data in production
  let cachedData = null;
  let cachedVibes = null;

  // Helper: Load static JSON in production
  async function loadStaticData() {
    if (cachedData) return cachedData;

    try {
      const response = await fetch('/data.json');
      cachedData = await response.json();
      return cachedData;
    } catch (error) {
      console.error('Failed to load static data:', error);
      return [];
    }
  }

  // Helper: Load vibe definitions in production
  async function loadVibeDefinitions() {
    if (cachedVibes) return cachedVibes;

    try {
      const response = await fetch('/vibes.json');
      const allVibes = await response.json();
      cachedVibes = allVibes[CURRENT_CITY] || [];
      return cachedVibes;
    } catch (error) {
      console.error('Failed to load vibes:', error);
      return [];
    }
  }

  // Helper: Un-minify restaurant data
  function unminify(r) {
    return {
      place_id: r.id,
      name: r.n,
      latitude: r.lat,
      longitude: r.lng,
      rating: r.r,
      user_ratings_total: r.c,
      address: r.addr,
      google_maps_url: r.w,
      photos: r.p ? r.p.map(photo_reference => ({ photo_reference })) : [],
      vibes: r.vibes ? r.vibes.map(v => ({
        vibe_tag: v.t,
        confidence_score: v.s,
        sample_quote: v.q
      })) : [],
      vibe_score: r.score,
      classification: r.class,
      place_types: r.types
    };
  }

  // Fetch all restaurants with optional vibe filters
  async function getRestaurants(vibeFilters = []) {
    try {
      // 🚀 PRODUCTION MODE: Fetch Static JSON
      if (IS_PRODUCTION) {
        const allData = await loadStaticData();

        // Client-side Filtering
        // 1. Filter by Current City
        let filtered = allData.filter(r => r.city === CURRENT_CITY);

        // 2. Filter by Vibes (OR logic - match ANY selected vibe)
        if (vibeFilters.length > 0) {
          filtered = filtered.filter(r => {
            const cafeVibes = r.vibes.map(v => v.t);
            // Check if ANY selected vibe exists in this cafe
            return vibeFilters.some(v => cafeVibes.includes(v));
          });
        }

        // Un-minify data (restore readable keys for map.js)
        return filtered.map(unminify);
      }

      // 🛠️ DEV MODE: Use Node Server
      let url = `${API_BASE_URL}/restaurants`;

      if (vibeFilters.length > 0) {
        url += `?vibes=${vibeFilters.join(',')}`;
      }

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch restaurants');
      }

      return data.data;
    } catch (error) {
      console.error('Error fetching restaurants:', error);
      throw error;
    }
  }

  // Fetch single restaurant details
  async function getRestaurant(id) {
    try {
      // 🚀 PRODUCTION MODE
      if (IS_PRODUCTION) {
        const allData = await loadStaticData();
        const restaurant = allData.find(r => r.id === id);
        return restaurant ? unminify(restaurant) : null;
      }

      // 🛠️ DEV MODE
      const response = await fetch(`${API_BASE_URL}/restaurant/${id}`);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch restaurant');
      }

      return data.data;
    } catch (error) {
      console.error('Error fetching restaurant:', error);
      throw error;
    }
  }

  // Fetch all available vibe categories
  async function getVibeCategories() {
    try {
      // 🚀 PRODUCTION MODE
      if (IS_PRODUCTION) {
        const vibes = await loadVibeDefinitions();
        return vibes;
      }

      // 🛠️ DEV MODE
      const response = await fetch(`${API_BASE_URL}/vibes`);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch vibe categories');
      }

      return data.data;
    } catch (error) {
      console.error('Error fetching vibe categories:', error);
      throw error;
    }
  }

  // Fetch database statistics
  async function getStats() {
    try {
      // 🚀 PRODUCTION MODE
      if (IS_PRODUCTION) {
        const allData = await loadStaticData();
        const cityData = allData.filter(r => r.city === CURRENT_CITY);
        return {
          restaurant_count: cityData.length,
          location: CURRENT_CITY,
          data_stale: false
        };
      }

      // 🛠️ DEV MODE
      const response = await fetch(`${API_BASE_URL}/stats`);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch stats');
      }

      return data.data;
    } catch (error) {
      console.error('Error fetching stats:', error);
      throw error;
    }
  }

  // 🍷 Track user interactions (analytics)
  // This tracks "intent" - clicks on buy wine, google maps links, etc.
  async function trackInteraction(type, metadata = {}) {
    try {
      const location = CURRENT_CITY;

      // 🚀 PRODUCTION MODE: Use Netlify Function
      if (IS_PRODUCTION) {
        await fetch('/.netlify/functions/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, location, metadata })
        });
        return;
      }

      // 🛠️ DEV MODE: Use Node Server
      await fetch(`${API_BASE_URL}/track-interaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, location, metadata })
      });
    } catch (error) {
      // Fail silently - don't block user experience for analytics
      console.log('Analytics error:', error);
    }
  }

  // Public API
  return {
    getRestaurants,
    getRestaurant,
    getVibeCategories,
    getStats,
    trackInteraction
  };
})();
