#!/bin/bash

# VibeCafe City Switcher
# Usage: ./switch-city.sh <city-name>
# Example: ./switch-city.sh canggu

set -e

CITY=$1

if [ -z "$CITY" ]; then
  echo "❌ Error: Please specify a city name"
  echo ""
  echo "Usage: ./switch-city.sh <city-name>"
  echo ""
  echo "Available cities:"
  echo "  - canggu"
  echo "  - vilnius"
  echo "  - tokyo"
  echo "  - lisbon"
  echo "  - chiang-mai"
  exit 1
fi

echo "🌍 Switching to: $CITY"
echo "================================"
echo ""

# Step 1: Update frontend configuration
echo "📝 [1/4] Updating frontend..."
case $CITY in
  canggu)
    CITY_DISPLAY="Canggu, Bali"
    ;;
  vilnius)
    CITY_DISPLAY="Vilnius"
    ;;
  tokyo)
    CITY_DISPLAY="Tokyo"
    ;;
  lisbon)
    CITY_DISPLAY="Lisbon"
    ;;
  chiang-mai)
    CITY_DISPLAY="Chiang Mai"
    ;;
  *)
    echo "❌ Unknown city: $CITY"
    exit 1
    ;;
esac

# Update title
sed -i.bak "s/<title>VibeCafe - Find Your Perfect Spot in .*<\/title>/<title>VibeCafe - Find Your Perfect Spot in $CITY_DISPLAY<\/title>/" frontend/index.html

# Update result count default
sed -i.bak "s/spots in .*/spots in $CITY_DISPLAY\`/" frontend/js/filters.js

# Update analytics location
sed -i.bak "s/const location = '.*'; \/\/ TODO/const location = '$CITY'; \/\/ TODO/" frontend/js/api.js

# Update backend API
sed -i.bak "s/loadVibeDefinitions('.*')/loadVibeDefinitions('$CITY')/" backend/routes/api.js

# Update map center from locations.json
MAP_CENTER=$(node -e "const locations = require('./backend/locations.json'); const city = locations.find(l => l.id === '$CITY'); console.log(JSON.stringify([city.center.lat, city.center.lng]))")
ZOOM=$(node -e "const locations = require('./backend/locations.json'); const city = locations.find(l => l.id === '$CITY'); console.log(city.zoom)")

# Update map.js
sed -i.bak "s/const MAP_CENTER = \[.*\];/const MAP_CENTER = $MAP_CENTER;/" frontend/js/map.js
sed -i.bak "s/const ZOOM_LEVEL = [0-9]*;/const ZOOM_LEVEL = $ZOOM;/" frontend/js/map.js

echo "✅ Frontend updated"
echo ""

# Step 2: Update database queries
echo "📝 [2/4] Updating database defaults..."
sed -i.bak "s/location = '.*'/location = '$CITY'/" backend/database.js

echo "✅ Database defaults updated"
echo ""

# Step 3: Fetch/refresh data for the city
echo "📥 [3/4] Fetching data for $CITY..."
LOCATION=$CITY npm run fetch-data

echo "✅ Data fetched"
echo ""

# Step 4: Cleanup backup files
echo "🧹 [4/4] Cleaning up..."
rm -f frontend/index.html.bak
rm -f frontend/js/filters.js.bak
rm -f frontend/js/api.js.bak
rm -f frontend/js/map.js.bak
rm -f backend/routes/api.js.bak
rm -f backend/database.js.bak

echo "✅ Cleanup complete"
echo ""

echo "================================"
echo "✨ Successfully switched to $CITY_DISPLAY!"
echo ""
echo "Next steps:"
echo "  1. Restart the server: npm start"
echo "  2. Open http://localhost:3000"
echo ""
