# 🌍 VibeCafe City Switching Guide

This guide explains how to switch between cities and how the city-calibrated ranking system works.

## Quick Switch (Recommended)

Use the automated script to switch cities in one command:

```bash
./switch-city.sh canggu
```

This script automatically:
1. Updates frontend configuration (map center, zoom, title)
2. Updates backend API routes
3. Updates database default location
4. Fetches/refreshes data for the city
5. Cleans up temporary files

Then just restart the server:
```bash
npm start
```

## Available Cities

- `canggu` - Canggu, Bali (Indonesia)
- `vilnius` - Vilnius (Lithuania)
- `tokyo` - Tokyo (Japan)
- `lisbon` - Lisbon (Portugal)
- `chiang-mai` - Chiang Mai (Thailand)

## Manual Switch (Advanced)

If you prefer to switch manually or need to customize:

### 1. Update Frontend Configuration

**frontend/index.html** - Update page title:
```html
<title>VibeCafe - Find Your Perfect Spot in Vilnius</title>
```

**frontend/js/map.js** - Update map center and zoom:
```javascript
const MAP_CENTER = [54.6872, 25.2797];  // Vilnius coordinates
const ZOOM_LEVEL = 13;
```

**frontend/js/filters.js** - Update default text:
```javascript
resultCountElement.textContent = `${count} spots in Vilnius`;
```

**frontend/js/api.js** - Update analytics location:
```javascript
const location = 'vilnius';
```

### 2. Update Backend Configuration

**backend/routes/api.js** - Change vibe definitions:
```javascript
const vibeDefinitions = loadVibeDefinitions('vilnius');
```

**backend/database.js** - Update default location in queries:
```javascript
async getAllRestaurants(vibeFilters = [], location = 'vilnius') {
```

### 3. Fetch Data

```bash
LOCATION=vilnius npm run fetch-data
```

### 4. Restart Server

```bash
npm start
```

## City Calibration System

Each city has unique calibration settings in `backend/locations.json`:

### Canggu (Tourist Hotspot)
```json
{
  "calibration": {
    "min_reviews": 50,
    "sweet_spot_min": 200,
    "sweet_spot_max": 1000,
    "legend_threshold": 2000,
    "trap_threshold": 3000,
    "min_rating": 4.1
  }
}
```

### Vilnius (Smaller City)
```json
{
  "calibration": {
    "min_reviews": 30,
    "sweet_spot_min": 60,
    "sweet_spot_max": 300,
    "legend_threshold": 600,
    "trap_threshold": 1200,
    "min_rating": 4.2
  }
}
```

## How Ranking Works

The system classifies cafes into categories based on city-specific thresholds:

### Classifications

1. **Hidden Gem** 💎
   - Reviews within sweet spot range
   - High rating (4.5+)
   - Example Canggu: 200-1000 reviews
   - Example Vilnius: 60-300 reviews

2. **Community Favorite** ⭐
   - Reviews above sweet spot, below legend threshold
   - Well-established locals' choice
   - Example Canggu: 1000-2000 reviews
   - Example Vilnius: 300-600 reviews

3. **Legend** 🏆
   - Reviews above legend threshold
   - Exceptional rating (4.6+)
   - Example Canggu: 2000+ reviews
   - Example Vilnius: 600+ reviews

4. **Tourist Trap** ⚠️
   - Very high reviews but mediocre rating (<4.5)
   - Example Canggu: 3000+ reviews
   - Example Vilnius: 1200+ reviews

### Vibe Score Calculation

The `vibe_score` is calculated using:

```javascript
// Base score: exponential rating curve
let score = Math.pow(rating, 3);

// Adjust based on review count relative to city size
if (reviewCount > legend_threshold && rating >= 4.6) {
  score *= 1.3;  // Legend boost
} else if (reviewCount >= sweet_spot_min && reviewCount <= sweet_spot_max) {
  score *= 1.4;  // Hidden gem boost
}
```

## Multi-City Database

All cities coexist in one database (`data/restaurants.db`):

```sql
-- Each restaurant has a location column
SELECT name, location, vibe_score, classification
FROM restaurants
WHERE location = 'canggu';
```

Current database:
- **Canggu:** 35 cafes
- **Vilnius:** 34 cafes
- **Total:** 69 cafes

## Adding a New City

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

2. Create vibe definitions in `data/vibes_berlin.json` (copy from existing city)

3. Fetch data:
```bash
LOCATION=berlin npm run fetch-data
```

4. Switch to it:
```bash
./switch-city.sh berlin
```

## Testing the Switch

After switching cities, verify:

1. **Map opens on correct location**
   - Check map center coordinates match city

2. **Correct number of cafes**
   ```bash
   curl http://localhost:3000/api/restaurants | jq '.count'
   ```

3. **Vibe tags match city**
   ```bash
   curl http://localhost:3000/api/vibes | jq '.data'
   ```

4. **Classifications are city-calibrated**
   ```bash
   curl http://localhost:3000/api/restaurants | jq '.data[] | select(.classification == "legend")'
   ```

## Troubleshooting

### City switch doesn't work
- Restart server after switching: `npm start`
- Clear browser cache (Cmd+Shift+R)
- Check console for errors

### Wrong cafes showing
- Verify `backend/routes/api.js` has correct location
- Check `backend/database.js` default location parameter
- Re-run fetch: `LOCATION=<city> npm run fetch-data --force`

### Map doesn't center correctly
- Verify `frontend/js/map.js` MAP_CENTER coordinates
- Check `backend/locations.json` has correct lat/lng
- Clear browser cache

## Development Workflow

When working on multiple cities:

```bash
# Canggu for testing (high volume)
./switch-city.sh canggu

# Vilnius for calibration testing (smaller city)
./switch-city.sh vilnius

# Always commit locations.json changes
git add backend/locations.json data/vibes_*.json
git commit -m "Add new city calibration"
```
