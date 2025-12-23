# VibeCafe Technical Reference

## Architecture Overview

### Flow: Request → Data → User

```
User visits http://localhost:3000
  ↓
Frontend (index.html) loads
  ↓
api.js fetches /api/restaurants
  ↓
routes/api.js queries database.js
  ↓
Returns JSON with restaurants + vibes
  ↓
map.js renders Leaflet map with markers
  ↓
filters.js manages vibe filter state
  ↓
User clicks Work mode → auto-selects 4 vibes
  ↓
Map updates to show only matching cafes
```

### Data Collection Flow

```
npm run fetch-data
  ↓
fetchData.js orchestrates:
  ↓
1. googlePlaces.js - Dual-Engine Search
   ├─ Nomad Engine: "laptop friendly cafe", "coworking cafe", etc.
   ├─ Cool Engine: "specialty coffee", "roastery", etc.
   ├─ Filters: rating >4.1, reviews <1000/2000
   ├─ Deduplicates by place_id
   └─ Returns top 25 cafes by Hidden Gem Score
  ↓
2. googlePlaces.js - Fetch Details
   ├─ Checks database for fresh data (skip if <7 days old)
   ├─ Calls Google Places Details API
   └─ Returns: reviews, photos, coordinates, etc.
  ↓
3. aiVibeAnalyzer.js - Extract Vibes
   ├─ Loads vibes from data/vibes_canggu.json
   ├─ Matches keywords in review text
   ├─ Applies exclude patterns to filter false positives
   ├─ Extracts quotes with highlighted keywords
   └─ Calculates confidence scores
  ↓
4. database.js - Store Everything
   ├─ Inserts/updates restaurant
   ├─ Stores reviews
   ├─ Stores vibes with quotes
   └─ Stores photo references
```

## Key Files Explained

### Backend

#### `backend/googlePlaces.js`
**Purpose:** Dual-engine search to find hidden gem cafes

**Key Functions:**
- `searchRestaurants()` - Runs dual-engine search with two keyword arrays
- `fetchAndFilter(keyword, engineType)` - Searches Google Places and applies filters
- `getPlaceDetails(placeId)` - Fetches full details including reviews
- `fetchAllRestaurantsWithDetails(existingPlaceMap)` - Orchestrates detail fetching with freshness check

**Important Constants:**
- `LOCATION_CENTER` - City coordinates (lat/lng)
- `SEARCH_RADIUS` - Search radius in meters (3000 = 3km)
- `COOL_SIGNALS` - Keywords for specialty coffee search
- `NOMAD_SIGNALS` - Keywords for workspace search

**Hidden Gem Score:**
```javascript
// Prefers 4.4+ rating with 50-500 reviews (sweet spot)
gemScore += ((rating - 4.4) / 0.6) * 60;  // Rating score
if (reviews >= 50 && reviews <= 500) gemScore += 30;  // Big bonus
```

#### `backend/aiVibeAnalyzer.js`
**Purpose:** Keyword-based vibe extraction with contextual filtering

**Key Functions:**
- `analyzeReviews(reviews, restaurantName, placeType)` - Main entry point
- `analyzeVibe(vibe, reviewTexts, restaurantName, reviews)` - Analyzes single vibe
- `findQuotes(reviews, keywords, excludePatterns)` - Extracts quotes with exclude logic

**Exclude Pattern Logic:**
```javascript
// Line 238-241
const shouldExclude = excludePatterns.some(pattern =>
  sentence.toLowerCase().includes(pattern.toLowerCase())
);
if (shouldExclude) continue; // Skip this quote
```

**Confidence Scoring:**
- Base: Keyword frequency per review
- Boost: +20 if ≥2 keyword matches
- Boost: +30 for positive context phrases
- Penalty: -20 for negative context phrases
- Minimum: 15% confidence to save
- Requires: ≥2 different quotes

#### `backend/database.js`
**Purpose:** SQLite wrapper with multi-city support

**Schema:**
```sql
restaurants (id, place_id, name, location, rating, latitude, longitude, ...)
reviews (id, restaurant_id, text, rating, author_name, time)
vibes (id, restaurant_id, vibe_tag, confidence_score, sample_quote, ...)
photos (id, restaurant_id, photo_reference, width, height)
```

**Key Functions:**
- `getExistingPlaceIds(location)` - Returns map of place_id → {isFresh, lastUpdated}
- `insertRestaurant(restaurant)` - Upserts restaurant (updates if exists)
- `getDistinctVibes()` - Returns vibes with ≥1 restaurant (for filter UI)
- `isDataStale()` - Checks if any data >7 days old

#### `backend/routes/api.js`
**Purpose:** REST API endpoints

**Endpoints:**
- `GET /api/restaurants?vibes=laptop-friendly,quiet` - Filtered restaurant list (AND logic)
- `GET /api/restaurant/:id` - Single restaurant with all vibes and photos
- `GET /api/vibes` - All vibe tags (only ones with ≥1 restaurant)
- `GET /api/stats` - Database stats (total restaurants, vibe distribution)
- `POST /api/track-interaction` - Analytics (logs to console with emoji)

**Filtering Logic:**
```javascript
// AND logic: Restaurant must have ALL requested vibes
const restaurantVibes = new Set(row.vibe_tags.split(','));
const hasAllVibes = vibeFilters.every(v => restaurantVibes.has(v));
```

### Frontend

#### `frontend/js/map.js`
**Purpose:** Leaflet map rendering and marker management

**Key Functions:**
- `init()` - Loads data and initializes map
- `loadRestaurants(vibeFilters)` - Fetches and displays filtered cafes
- `createMarker(restaurant)` - Creates color-coded marker with popup
- `openPopup(restaurant)` - Shows cafe details with photo carousel

**Marker Colors:**
```javascript
// Uses vibe color from first vibe (highest confidence)
const primaryVibe = restaurant.vibes[0];
markerColor = primaryVibe.color;
```

#### `frontend/js/filters.js`
**Purpose:** Vibe filter state management

**Key Functions:**
- `init()` - Loads vibes from API and renders filter buttons
- `selectVibes(vibeTags)` - Programmatically selects vibes (for Work mode)
- `clearAllFilters()` - Resets to Hang mode

**State Management:**
```javascript
const activeFilters = new Set(); // Currently selected vibe tags
// Updates map when filters change via window.VibeMap.loadRestaurants()
```

#### `frontend/js/api.js`
**Purpose:** API client wrapper

**Key Functions:**
- `getRestaurants(vibeFilters)` - GET /api/restaurants with optional filters
- `getVibeCategories()` - GET /api/vibes
- `trackInteraction(type, metadata)` - POST /api/track-interaction (silent fail)

### Data Files

#### `data/vibes_canggu.json`
**Purpose:** Canggu-specific vibe definitions

**Structure:**
```json
{
  "tag": "laptop-friendly",           // Unique identifier
  "label": "Laptop Warrior",          // Display name
  "color": "#4169E1",                 // Hex color for UI
  "keywords": [...],                  // Multi-word phrases to match
  "excludeContext": [...]             // Patterns to exclude (false positives)
}
```

**Best Practices:**
- Use multi-word phrases: "quiet place" not "quiet"
- Add negative patterns: "not quiet", "too loud"
- Add context excludes: "reading this", "reading reviews"
- Use location-specific vibes: "beach-vibes" for Canggu, "pastry-heaven" for Vilnius

## Environment Variables

```env
GOOGLE_PLACES_API_KEY=your_key_here   # Required: Google Places API
PORT=3000                              # Optional: Server port (default 3000)
LOCATION=canggu                        # Optional: Location slug for analytics
```

## Database Tables

### restaurants
- `id` INTEGER PRIMARY KEY
- `place_id` TEXT UNIQUE - Google Place ID
- `name` TEXT - Cafe name
- `location` TEXT - City slug (e.g., 'canggu')
- `rating` REAL - Google rating (1-5)
- `latitude` REAL - Coordinates
- `longitude` REAL - Coordinates
- `address` TEXT - Full address
- `google_maps_url` TEXT - Google Maps link
- `user_ratings_total` INTEGER - Review count
- `price_level` INTEGER - Price (1-4)
- `place_types` TEXT - Place category
- `last_updated` TEXT - ISO timestamp

### reviews
- `id` INTEGER PRIMARY KEY
- `restaurant_id` INTEGER - FK to restaurants
- `text` TEXT - Full review text
- `rating` REAL - Review rating (1-5)
- `author_name` TEXT - Reviewer name
- `time` INTEGER - Unix timestamp

### vibes
- `id` INTEGER PRIMARY KEY
- `restaurant_id` INTEGER - FK to restaurants
- `vibe_tag` TEXT - Vibe identifier
- `confidence_score` INTEGER - 0-100 confidence
- `sample_quote` TEXT - Representative quote
- `highlight_keyword` TEXT - Keyword to highlight
- `all_quotes` TEXT - JSON array of all quotes

### photos
- `id` INTEGER PRIMARY KEY
- `restaurant_id` INTEGER - FK to restaurants
- `photo_reference` TEXT - Google photo reference
- `width` INTEGER - Photo width
- `height` INTEGER - Photo height
- `html_attributions` TEXT - Photo credits

## Common Tasks

### Update location coordinates
```javascript
// backend/googlePlaces.js
const LOCATION_CENTER = { lat: -8.6481, lng: 115.1372 };

// frontend/js/map.js
const MAP_CENTER = [-8.6481, 115.1372];

// frontend/js/api.js
const location = 'canggu';
```

### Adjust search sensitivity
```javascript
// backend/googlePlaces.js - Line 82-86
if (engineType === 'Cool' && place.user_ratings_total > 1000) continue;
if (engineType === 'Nomad' && place.user_ratings_total > 2000) continue;

// Lower numbers = stricter (fewer chains)
// Higher numbers = more lenient (includes popular spots)
```

### Add new vibe
```json
// data/vibes_canggu.json
{
  "tag": "pet-friendly",
  "label": "Pet Friendly",
  "color": "#FF6347",
  "keywords": ["dog friendly", "pet friendly", "bring dog", "dogs allowed"],
  "excludeContext": ["no dogs", "no pets"]
}
```

Then run: `npm run fetch-data -- --force`

### Fix false positive vibes
1. Find problematic review quote in database
2. Identify false positive pattern (e.g., "reading this")
3. Add to `excludeContext` in `data/vibes_{city}.json`
4. Re-run: `npm run fetch-data -- --force`

### Change Work mode filters
```javascript
// frontend/index.html - Line 127
const workVibes = ['laptop-friendly', 'fast-wifi', 'quiet-focus', 'cozy-vibe'];
```

## Performance Notes

- **Cold start:** ~5 min to fetch 25 cafes (Google API rate limits)
- **Subsequent runs:** ~30 sec (only fetches stale/new cafes)
- **Page load:** <1 sec (data cached in SQLite)
- **Filter toggle:** Instant (client-side filtering)

## Cost Analysis

**Google Places API pricing:**
- Nearby Search: $32 per 1000 requests
- Place Details: $17 per 1000 requests
- Photo: Free (returned as reference, not URL)

**VibeCafe data collection (25 cafes):**
- ~12 Nearby Search calls (dual-engine × keywords): $0.38
- ~10 Place Details calls (with freshness caching): $0.17
- **Total:** ~$0.55 per data refresh
- **Monthly:** ~$2.20 (weekly refresh)

**Stays FREE** with Google's $200/month credit.

## Troubleshooting Commands

```bash
# Check database contents
sqlite3 data/restaurants.db "SELECT COUNT(*) FROM restaurants"
sqlite3 data/restaurants.db "SELECT vibe_tag, COUNT(*) FROM vibes GROUP BY vibe_tag"

# Force full refresh
rm data/restaurants.db
npm run fetch-data

# Test API endpoints
curl http://localhost:3000/api/restaurants | jq
curl http://localhost:3000/api/vibes | jq
curl http://localhost:3000/api/stats | jq
```

## Security Notes

- No authentication (MVP)
- API keys in `.env` (not committed)
- SQLite file-based (no remote DB)
- No user data stored
- Analytics logs only to console

## Deployment Considerations

**Frontend (static):**
- Vercel, Netlify, GitHub Pages
- Just HTML/CSS/JS - no build step

**Backend (Node.js):**
- Railway, Render, Fly.io
- Requires SQLite support
- Set `GOOGLE_PLACES_API_KEY` env var

**Database:**
- SQLite file in `data/` directory
- Persists on platforms with volume storage
- Consider PostgreSQL for production

**Recommendation:** Railway (supports SQLite volumes, easy deployment)
