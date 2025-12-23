const axios = require('axios');
const vibeAnalyzer = require('./vibeAnalyzer');
require('dotenv').config();

// 🕵️ DUAL-ENGINE SEARCH: Find both "Cool" places and "Nomad" workspaces

// ENGINE 1: The "Cool" Hunter (Quality & Vibes)
// These keywords find specialty places that care about their craft
const COOL_SIGNALS = [
  'specialty coffee',
  'roastery',
  'third wave coffee',
  'micro bakery',
  'artisan bakery',
  'brew bar',
  'pour over coffee',
  'single origin'
];

// ENGINE 2: The "Nomad" Hunter (Utility & Workspace)
// These keywords find laptop-friendly places where you can work
const NOMAD_SIGNALS = [
  'laptop friendly cafe',
  'cafe with wifi',
  'coworking cafe',
  'study cafe',
  'work cafe',
  'remote work cafe'
];

class GooglePlacesService {
  constructor(cityConfig = null) {
    this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
    this.cityConfig = cityConfig;

    if (!this.apiKey || this.apiKey === 'your_api_key_here') {
      console.warn('⚠️  Warning: Google Places API key not configured. Please update .env file.');
    }
  }

  // Set city configuration (can be called after construction)
  setCityConfig(cityConfig) {
    this.cityConfig = cityConfig;
  }

  // Get location center and radius from config or use defaults
  getLocationParams() {
    if (this.cityConfig) {
      return {
        center: this.cityConfig.center,
        radius: this.cityConfig.search_radius
      };
    }
    // Fallback to Canggu defaults
    return {
      center: { lat: -8.6481, lng: 115.1372 },
      radius: 3000
    };
  }

  // Get calibration settings from config or use defaults
  getCalibration() {
    if (this.cityConfig && this.cityConfig.calibration) {
      return this.cityConfig.calibration;
    }
    // Fallback to Canggu defaults
    return {
      min_reviews: 50,
      legend_threshold: 2000,
      trap_threshold: 3000,
      sweet_spot_min: 200,
      sweet_spot_max: 1000,
      min_rating: 4.1
    };
  }

  // Helper function for Dual-Engine Search
  // Handles both "Cool" and "Nomad" searches with different filtering rules
  async fetchAndFilter(keyword, engineType, resultsMap) {
    try {
      console.log(`   [${engineType}] Searching: "${keyword}"...`);

      const locationParams = this.getLocationParams();
      const calibration = this.getCalibration();

      const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json`;
      const response = await axios.get(url, {
        params: {
          location: `${locationParams.center.lat},${locationParams.center.lng}`,
          radius: locationParams.radius,
          type: 'cafe',
          keyword: keyword,
          language: 'en', // Force English reviews for keyword matching
          key: this.apiKey
        }
      });

      if (response.data.status === 'REQUEST_DENIED') {
        throw new Error(`API Error: ${response.data.error_message || 'Request denied'}`);
      }

      const results = response.data.results || [];
      console.log(`     Found ${results.length} spots.`);

      for (const place of results) {
        // DUAL FILTERING LOGIC (Now city-calibrated!)

        // 1. Generic Quality Floor (City-specific minimum rating)
        if (place.rating < calibration.min_rating) {
          continue;
        }

        // 2. Chain Filter (City-calibrated thresholds)
        // Cool: Use trap_threshold (avoid chains)
        // Nomad: 15% more lenient for popular coworking spots
        const coolMaxReviews = calibration.trap_threshold;
        const nomadMaxReviews = Math.round(calibration.trap_threshold * 1.15);

        if (engineType === 'Cool' && place.user_ratings_total > coolMaxReviews) {
          continue;
        }
        if (engineType === 'Nomad' && place.user_ratings_total > nomadMaxReviews) {
          continue;
        }

        // 3. Save to map (automatically deduplicates by place_id)
        // Track which engine(s) found this place (for search-inference vibes later)
        if (!resultsMap.has(place.place_id)) {
          place.engines = [engineType]; // First time seeing this place
          resultsMap.set(place.place_id, place);
        } else {
          // Place already found by another engine - add this engine to the list
          const existingPlace = resultsMap.get(place.place_id);
          if (!existingPlace.engines.includes(engineType)) {
            existingPlace.engines.push(engineType);
          }
        }
      }

      // Respect API rate limits
      await this.delay(300);

    } catch (error) {
      console.error(`    ❌ Error in ${engineType} search for "${keyword}":`, error.message);
    }
  }

  // Fetch paginated results from Google Places API
  async fetchAllPages(initialUrl, maxPages = 3) {
    let allResults = [];
    let nextPageToken = null;
    let pageCount = 0;

    // Fetch first page
    const firstResponse = await axios.get(initialUrl);
    if (firstResponse.data.status === 'REQUEST_DENIED') {
      throw new Error(`API Error: ${firstResponse.data.error_message || 'Request denied. Please check your API key and enable the Places API in Google Cloud Console.'}`);
    }

    allResults.push(...(firstResponse.data.results || []));
    nextPageToken = firstResponse.data.next_page_token;
    pageCount++;

    // Fetch additional pages if available
    while (nextPageToken && pageCount < maxPages) {
      // Google requires a short delay before using the next_page_token
      await this.delay(2000);

      const pageUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?pagetoken=${nextPageToken}&key=${this.apiKey}`;
      const pageResponse = await axios.get(pageUrl);

      if (pageResponse.data.status === 'OK') {
        allResults.push(...(pageResponse.data.results || []));
        nextPageToken = pageResponse.data.next_page_token;
        pageCount++;
      } else {
        break;
      }
    }

    return allResults;
  }

  // 🕵️ DUAL-ENGINE SEARCH - Find both "Cool" places and "Nomad" workspaces
  // This bypasses Google's popularity bias and finds actual specialty places + work-friendly cafes
  async searchRestaurants() {
    try {
      console.log('🚀 Starting DUAL-ENGINE Search (Cool + Nomad)...');

      const allPlaces = new Map(); // Use Map to deduplicate by place_id

      // --- ENGINE 1: NOMAD HUNT (Find the workspaces) ---
      console.log('\n💻 ENGINE 1: NOMAD HUNT (Laptop-friendly workspaces)');
      for (const keyword of NOMAD_SIGNALS) {
        await this.fetchAndFilter(keyword, 'Nomad', allPlaces);
      }

      // --- ENGINE 2: COOL HUNT (Find the specialty vibes) ---
      console.log('\n☕ ENGINE 2: COOL HUNT (Specialty coffee & craft)');
      for (const keyword of COOL_SIGNALS) {
        await this.fetchAndFilter(keyword, 'Cool', allPlaces);
      }

      console.log(`\n✅ Dual-Search complete. Found ${allPlaces.size} unique spots.`);
      const uniquePlaces = Array.from(allPlaces.values());

      console.log(`Total unique places: ${uniquePlaces.length}`);

      // Smart filtering: Only exclude if it's ONLY a restaurant/hotel, not if it's also a cafe
      const hardExcludeTypes = ['lodging', 'hotel', 'night_club'];
      const excludedNames = ['hotel', 'hostel', 'maxima', 'iki'];

      const calibration = this.getCalibration();

      const topPlaces = uniquePlaces
        .filter(place => {
          // Hard exclude: hotels, lodging, nightclubs
          const hasHardExclude = place.types?.some(type => hardExcludeTypes.includes(type));
          if (hasHardExclude) return false;

          // Soft exclude: Only exclude 'restaurant' if it's NOT also a cafe
          const isCafe = place.types?.includes('cafe');
          const isRestaurant = place.types?.includes('restaurant');
          if (isRestaurant && !isCafe) {
            return false; // Pure restaurant, not a cafe
          }

          // Exclude by name patterns
          const nameLower = place.name.toLowerCase();
          const hasExcludedName = excludedNames.some(word => nameLower.includes(word));
          if (hasExcludedName) return false;

          return true;
        })
        .map(place => {
          // Calculate "Quality Score" using city-calibrated thresholds
          const qualityScore = vibeAnalyzer.calculateQualityScore(place, calibration);
          place.vibeScore = qualityScore;
          return place;
        })
        .sort((a, b) => b.vibeScore - a.vibeScore)
        .slice(0, 35); // Get top 35 quality cafes (mix of hidden gems + community favorites)

      console.log(`After filtering: ${topPlaces.length} places remaining`);
      return topPlaces;
    } catch (error) {
      if (error.response?.data?.error_message) {
        console.error('Google Places API Error:', error.response.data.error_message);
      }
      console.error('Error searching restaurants:', error.message);
      throw error;
    }
  }

  // Remove duplicate places (same place_id)
  deduplicatePlaces(places) {
    const seen = new Set();
    return places.filter(place => {
      if (seen.has(place.place_id)) {
        return false;
      }
      seen.add(place.place_id);
      return true;
    });
  }

  // Get detailed information for a place including reviews and photos
  async getPlaceDetails(placeId) {
    try {
      const fields = 'name,formatted_address,geometry,rating,price_level,reviews,url,user_ratings_total,photos,types';
      const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&language=en&key=${this.apiKey}`;

      const response = await axios.get(url);

      if (response.data.status === 'REQUEST_DENIED') {
        throw new Error(`API Error: ${response.data.error_message || 'Request denied'}`);
      }

      const place = response.data.result;

      if (!place) {
        throw new Error('Place not found');
      }

      // Process photos - get up to 9 photo references
      const photos = (place.photos || []).slice(0, 9).map(photo => ({
        photo_reference: photo.photo_reference,
        width: photo.width,
        height: photo.height,
        html_attributions: photo.html_attributions
      }));

      // Format place types to human-readable string
      const placeType = this.formatPlaceTypes(place.types);

      return {
        place_id: placeId,
        name: place.name,
        address: place.formatted_address,
        latitude: place.geometry.location.lat,
        longitude: place.geometry.location.lng,
        rating: place.rating,
        user_ratings_total: place.user_ratings_total,
        price_level: place.price_level,
        google_maps_url: place.url,
        place_types: placeType,
        photos: photos,
        reviews: (place.reviews || []).map(review => ({
          text: review.text,
          rating: review.rating,
          author_name: review.author_name,
          time: review.time
        }))
      };
    } catch (error) {
      if (error.response?.data?.error_message) {
        console.error('Google Places API Error:', error.response.data.error_message);
      }
      console.error(`Error getting details for place ${placeId}:`, error.message);
      throw error;
    }
  }

  // Format Google Places types to human-readable labels
  formatPlaceTypes(types) {
    if (!types || types.length === 0) return 'Restaurant';

    const typeMap = {
      'cafe': 'Cafe',
      'restaurant': 'Restaurant',
      'bar': 'Bar',
      'bakery': 'Bakery',
      'meal_takeaway': 'Takeaway',
      'meal_delivery': 'Delivery',
      'food': 'Food',
      'night_club': 'Night Club',
      'coffee_shop': 'Coffee Shop',
      'bubble_tea_store': 'Bubble Tea Store',
      'sandwich_shop': 'Sandwich Shop',
      'pizza_restaurant': 'Pizza Restaurant',
      'fast_food_restaurant': 'Fast Food'
    };

    // Find the first matching type
    for (const type of types) {
      if (typeMap[type]) {
        return typeMap[type];
      }
    }

    // Default to Restaurant if no specific type found
    return 'Restaurant';
  }

  // Get photo URL from photo reference
  getPhotoUrl(photoReference, maxWidth = 400) {
    return `https://maps.googleapis.com/maps/api/place/photo?maxwidth=${maxWidth}&photo_reference=${photoReference}&key=${this.apiKey}`;
  }

  // Get basic info from search results (without making additional API call)
  parseSearchResult(place) {
    return {
      place_id: place.place_id,
      name: place.name,
      address: place.vicinity || place.formatted_address,
      latitude: place.geometry.location.lat,
      longitude: place.geometry.location.lng,
      rating: place.rating,
      price_level: place.price_level,
      google_maps_url: `https://www.google.com/maps/place/?q=place_id:${place.place_id}`
    };
  }

  // Fetch restaurant with details (combines search result with detailed reviews)
  async fetchRestaurantWithDetails(place) {
    try {
      // Get detailed info including reviews
      const details = await this.getPlaceDetails(place.place_id);

      // Preserve the engines array from search results (needed for search inference)
      if (place.engines) {
        details.engines = place.engines;
      }

      // Add a small delay to avoid hitting rate limits
      await this.delay(200);

      return details;
    } catch (error) {
      console.error(`Failed to fetch details for ${place.name}:`, error.message);

      // Fallback to basic info from search result
      return {
        ...this.parseSearchResult(place),
        reviews: [],
        engines: place.engines || [] // Preserve engines even in fallback
      };
    }
  }

  // Helper to add delay between API calls
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Fetch all restaurants with details (use this for data collection)
  // Pass existingPlaceMap to skip fresh restaurants and save API calls
  async fetchAllRestaurantsWithDetails(existingPlaceMap = {}) {
    const places = await this.searchRestaurants();

    // Note: Signal Search already filtered for quality (4.4+ rating, <1500 reviews)
    // So we just need to check which ones are fresh in the database
    console.log(`\n📥 Signal Search found ${places.length} hidden gems to fetch details for...`);

    // Filter out places that are already fresh in database
    const placesToFetch = places.filter(place => {
      const existing = existingPlaceMap[place.place_id];
      return !existing || !existing.isFresh;
    });

    const skippedCount = places.length - placesToFetch.length;
    if (skippedCount > 0) {
      console.log(`💾 Skipping ${skippedCount} fresh restaurants (saves ${skippedCount} Google Places API detail calls)`);
    }

    const restaurantsWithDetails = [];

    console.log(`\nFetching detailed information for ${placesToFetch.length} places...`);

    for (let i = 0; i < placesToFetch.length; i++) {
      const place = placesToFetch[i];
      console.log(`[${i + 1}/${placesToFetch.length}] Fetching details for: ${place.name}`);

      try {
        const details = await this.fetchRestaurantWithDetails(place);
        restaurantsWithDetails.push(details);
      } catch (error) {
        console.error(`Error processing ${place.name}:`, error.message);
      }
    }

    console.log(`\nSuccessfully fetched details for ${restaurantsWithDetails.length} restaurants`);
    return restaurantsWithDetails;
  }
}

// Export the class for multi-city support + default instance for backward compatibility
module.exports = new GooglePlacesService();
module.exports.GooglePlacesService = GooglePlacesService;
