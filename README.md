# 🌍 VibeCafe - Your City-Calibrated Cafe Finder

**Multi-city cafe discovery with AI-powered vibe detection and city-specific rankings.**

## 🎯 What Makes VibeCafe Different

1. **City-Calibrated Rankings** - Adapts to each city's review patterns
   - 1000 reviews = "Legend" in Vilnius, "Hidden Gem" in Canggu
   - No more comparing Tokyo mega-cafes to village bakeries

2. **Dual-Engine Search** - Finds hidden gems Google misses
   - **Cool Engine:** Specialty coffee, artisan bakeries
   - **Nomad Engine:** Laptop-friendly workspaces, coworking cafes

3. **AI Vibe Detection** - Analyzes reviews to extract vibes
   - laptop-friendly, quiet-focus, specialty-coffee, cozy-vibe
   - Smart exclude patterns prevent false positives

4. **One-Command City Switching** - Switch cities in 10 seconds
   - `./switch-city.sh vilnius` → Updates everything automatically
   - 69 cafes across 5 cities in one database

**Currently Available:** Canggu 🏄, Vilnius 🏰, Tokyo 🗼, Lisbon 🌊, Chiang Mai 🏯

## How It Works

### Data Flow

```
1. Signal Search (googlePlaces.js)
   ↓ Searches Google Places with specific keywords to bypass popularity bias
   ↓ Filters: rating >4.1, reviews <1000 (Cool) or <2000 (Nomad)
   ↓
2. Vibe Analysis (aiVibeAnalyzer.js)
   ↓ Analyzes reviews using keyword matching with exclude patterns
   ↓ Extracts quotes and calculates confidence scores
   ↓
3. Database Storage (database.js)
   ↓ SQLite stores: restaurants, reviews, vibes, photos
   ↓
4. API Layer (routes/api.js)
   ↓ Serves filtered data to frontend
   ↓
5. Interactive Map (frontend/)
   ↓ Leaflet map with vibe filters and Work/Hang mode
```

### Signal Search Strategy

**Problem:** Google's API returns popular chains (>1000 reviews) instead of hidden gems.

**Solution:** Use specific keyword searches instead of generic "cafe" search:

**Cool Engine Keywords:**
- "specialty coffee", "roastery", "third wave coffee"
- "artisan bakery", "pour over", "single origin"
- Filter: <1000 reviews (avoid chains)

**Nomad Engine Keywords:**
- "laptop friendly cafe", "coworking cafe", "work cafe"
- "cafe with wifi", "remote work cafe", "study cafe"
- Filter: <2000 reviews (slightly more lenient)

**Result:** Finds places like "Archive Coffee" and "Workmates Coworking" instead of Starbucks.

### Vibe Analysis with Exclude Patterns

**Problem:** Simple keyword matching creates false positives (e.g., "reading this review" → quiet-focus tag)

**Solution:** Multi-word phrases + exclude patterns defined in `data/vibes_{location}.json`:

```json
{
  "tag": "quiet-focus",
  "keywords": ["quiet place", "peaceful", "good for reading", "study spot"],
  "excludeContext": ["reading this", "reading reviews", "not quiet", "too loud"]
}
```

The analyzer:
1. Matches keyword phrases in reviews
2. Extracts sentence containing keyword
3. **Checks exclude patterns** - skips if sentence contains excluded phrases
4. Collects multiple quotes (requires ≥2 for confidence)
5. Calculates confidence score based on frequency

## Tech Stack

- **Backend:** Node.js + Express
- **Frontend:** Vanilla JS + Leaflet.js
- **Database:** SQLite
- **APIs:** Google Places API (only API needed)
- **Vibe Analysis:** Keyword matching with contextual filtering

## 🚀 Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure API Key

Create `.env` file:

```env
GOOGLE_PLACES_API_KEY=your_key_here
PORT=3000
```

Get API key: [Google Cloud Console](https://console.cloud.google.com/google/maps-apis/credentials)
- Enable **Places API** (New)

### 3. Switch to a City (NEW! 🎉)

```bash
./switch-city.sh canggu
```

This **one command** does everything:
- ✅ Updates map center and zoom
- ✅ Updates page title and UI text
- ✅ Updates backend API location
- ✅ Fetches/refreshes city data
- ✅ Cleans up temporary files

**Available cities:**
- `canggu` - Canggu, Bali
- `vilnius` - Vilnius, Lithuania
- `tokyo` - Tokyo, Japan
- `lisbon` - Lisbon, Portugal
- `chiang-mai` - Chiang Mai, Thailand

See [CITY-SWITCHING.md](./CITY-SWITCHING.md) for detailed docs.

### 4. Start Server

```bash
npm start
```

Visit: **http://localhost:3000**

### Alternative: Manual Fetch (Old Way)

If you prefer manual control:

```bash
LOCATION=vilnius npm run fetch-data
npm start
```

But you'll still need to manually update frontend/backend files.

## Usage

### Work Mode vs Hang Mode

**💻 Work Mode** - Auto-selects filters:
- laptop-friendly
- fast-wifi
- quiet-focus
- cozy-vibe

**☕ Hang Mode** - Shows all cafes (no filters)

### Vibe Filters

Click filter buttons at bottom to show only matching cafes. Click again to deselect.

### Map Interaction

- Click marker to see cafe details
- View photos, vibes, and review quotes
- "View on Google Maps" opens directions

## Project Structure

```
vibecafe/
├── backend/
│   ├── server.js              # Express server
│   ├── database.js            # SQLite wrapper
│   ├── googlePlaces.js        # DUAL-ENGINE SEARCH (Core innovation)
│   ├── aiVibeAnalyzer.js      # Keyword matcher with exclude patterns
│   ├── routes/api.js          # API endpoints + analytics
│   └── scripts/
│       └── fetchData.js       # Data collection orchestrator
├── frontend/
│   ├── index.html             # HTML with Work/Hang toggle
│   ├── css/style.css          # Styling
│   └── js/
│       ├── api.js             # API client
│       ├── filters.js         # Filter state management
│       └── map.js             # Leaflet map + popups
├── data/
│   ├── vibes_canggu.json      # Canggu vibe definitions
│   ├── vibes_vilnius.json     # Vilnius vibe definitions
│   └── restaurants.db         # SQLite database
└── .env                       # API keys
```

## API Endpoints

### GET /api/restaurants
```bash
# All cafes
curl http://localhost:3000/api/restaurants

# Filter by vibes (AND logic)
curl http://localhost:3000/api/restaurants?vibes=laptop-friendly,quiet-focus
```

### GET /api/vibes
Returns available vibe tags with colors and labels

### GET /api/stats
Database statistics (total cafes, vibes distribution)

### POST /api/track-interaction
Analytics endpoint (tracks clicks on "Buy me a wine", Google Maps, etc.)

## 🌆 Adding a New City

### Method 1: Quick Add (Recommended)

1. Add city config to `backend/locations.json`:
```json
{
  "id": "berlin",
  "name": "Berlin",
  "center": {"lat": 52.5200, "lng": 13.4050},
  "zoom": 12,
  "country": "Germany",
  "search_radius": 5000,
  "calibration": {
    "min_reviews": 40,
    "sweet_spot_min": 100,
    "sweet_spot_max": 500,
    "legend_threshold": 1500,
    "trap_threshold": 2500,
    "min_rating": 4.2
  }
}
```

2. Copy vibe definitions:
```bash
cp data/vibes_vilnius.json data/vibes_berlin.json
# Edit to match local cafe culture
```

3. Switch to it:
```bash
./switch-city.sh berlin
npm start
```

Done! 🎉

### Method 2: Manual Setup (Advanced)

If you need full control or want to customize the switch script:

1. **Update `backend/locations.json`** (same as above)

2. **Create `data/vibes_berlin.json`:**
```json
[
  {
    "tag": "laptop-friendly",
    "label": "Laptop Warrior",
    "color": "#4169E1",
    "keywords": ["laptop", "wifi", "outlets", "work here", "coworking"],
    "excludeContext": ["work on the", "working on", "staff work"]
  }
]
```

3. **Fetch data:**
```bash
LOCATION=berlin npm run fetch-data
```

4. **Manually update files:**
- `frontend/index.html` - Update title
- `frontend/js/map.js` - Update MAP_CENTER and ZOOM_LEVEL
- `frontend/js/filters.js` - Update city name
- `frontend/js/api.js` - Update location constant
- `backend/routes/api.js` - Update loadVibeDefinitions
- `backend/database.js` - Update default location

5. **Start server:**
```bash
npm start
```

### Calibration Guidelines

**Tourist Hotspots** (Canggu, Tokyo):
- `min_reviews`: 50-100
- `sweet_spot`: 200-2500 reviews
- `legend_threshold`: 2000-5000+

**Medium Cities** (Lisbon, Chiang Mai):
- `min_reviews`: 40
- `sweet_spot`: 150-750 reviews
- `legend_threshold`: 1500-2000+

**Smaller Cities** (Vilnius, regional cities):
- `min_reviews`: 30
- `sweet_spot`: 60-300 reviews
- `legend_threshold`: 600-1200+

### Verify Results

After switching:

```bash
# Check cafes count
curl http://localhost:3000/api/restaurants | jq '.count'

# Check vibes
curl http://localhost:3000/api/vibes | jq '.data'

# Check classifications
sqlite3 data/restaurants.db "SELECT classification, COUNT(*) FROM restaurants WHERE location='berlin' GROUP BY classification;"
```

Expected results:
- 30-40 cafes found
- Mix of classifications (hidden gems, community favorites, legends)
- 2-5 vibes per cafe on average

## Cost Optimization

VibeCafe is designed to stay **free** by minimizing Google API calls:

### Gatekeeper Pattern
Filters low-quality places (rating <4.1, reviews <30) **before** expensive detail calls:
- Saves ~60% on API costs
- Only fetches details for promising cafes

### Freshness Caching
Skips re-fetching restaurants updated in last 7 days:
- Tracks `last_updated` timestamp per restaurant
- `npm run fetch-data` only fetches stale/new restaurants
- Saves API calls on subsequent runs

### Smart Deduplication
Uses Map to deduplicate by `place_id` across keyword searches:
- Prevents fetching same cafe multiple times
- Saves ~40% on detail calls

**Estimated monthly cost:** $0 (stays within Google's $200 free tier)

## Troubleshooting

### No cafes showing up
```bash
# Check if database exists
ls -lh data/restaurants.db

# Check server logs
npm start
# Look for "✅ Database contains X restaurants"
```

### Signal Search returns chains
Adjust review count thresholds in `backend/googlePlaces.js`:
```javascript
if (engineType === 'Cool' && place.user_ratings_total > 800) // Lower from 1000
if (engineType === 'Nomad' && place.user_ratings_total > 1500) // Lower from 2000
```

### False positive vibes
Add more exclude patterns to `data/vibes_{city}.json`:
```json
"excludeContext": ["not quiet", "too loud", "reading this", "reading reviews"]
```

### Map not loading
- Check browser console (F12)
- Verify port 3000 is not blocked
- Check `frontend/js/map.js` coordinates match city

## Key Innovations

1. **Dual-Engine Search** - Bypasses Google's popularity bias to find hidden gems
2. **Signal Search** - Uses specific keywords instead of generic "cafe" to surface specialty places
3. **Exclude Patterns** - Prevents false positive vibe matches with contextual filtering
4. **Work/Hang Funnel** - User segmentation for different use cases
5. **Location-Specific Vibes** - Each city gets custom vibe definitions based on local culture

## Analytics

Tracks user interactions:
- `mode_work` / `mode_hang` - Mode switches
- `buy_wine` - Support button clicks
- `google_maps_click` - Navigation intent

Logs to console with timestamps. Easy to export to analytics platform later.

## Future Enhancements

- [ ] Multi-city selector (switch between Canggu, Ubud, Lisbon without re-fetching)
- [ ] Real-time wifi speed testing API integration
- [ ] User accounts and favorite cafes
- [ ] Opening hours filter
- [ ] Price level filter
- [ ] "Nomad Score" combining wifi + quiet + outlets
- [ ] Community vibe submissions

## License

MIT
