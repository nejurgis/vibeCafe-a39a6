// backend/scripts/bakeForNetlify.js
const fs = require('fs');
const path = require('path');
const database = require('../database');

async function bake() {
  console.log('🧑‍🍳 Baking database into Static JSON...');
  await database.init();

  // 1. Fetch EVERYTHING (Vilnius + Canggu + any other cities)
  // We want to bake all cities into one file (or separate if they get huge)
  const locations = ['vilnius', 'canggu'];
  let allRestaurants = [];

  for (const loc of locations) {
    console.log(`   📍 Extracting ${loc}...`);
    try {
      const cafes = await database.getAllRestaurants([], loc); // Fetch all, no filters

      // Add location tag to each record so frontend can filter
      cafes.forEach(c => c.city_id = loc);
      allRestaurants = [...allRestaurants, ...cafes];
      console.log(`      Found ${cafes.length} cafes`);
    } catch (error) {
      console.log(`      ⚠️  No data for ${loc} (skipping)`);
    }
  }

  // 2. Optimization: Minify the payload
  // We don't need 'created_at' or internal IDs in production
  const optimizedData = allRestaurants.map(r => ({
    id: r.place_id,      // Use place_id as ID
    n: r.name,           // Shorten keys to save bytes (good for mobile)
    lat: r.latitude,
    lng: r.longitude,
    r: r.rating,
    c: r.user_ratings_total,
    addr: r.address,
    w: r.google_maps_url,
    p: r.photos ? r.photos.slice(0, 3).map(p => p.photo_reference) : [], // Just 3 photos
    vibes: r.vibes ? r.vibes.map(v => ({
      t: v.vibe_tag,
      s: v.confidence_score,
      q: v.sample_quote // Include quote for popups
    })) : [], // Minified vibes
    score: r.vibe_score,
    class: r.classification,
    city: r.city_id,
    types: r.place_types // Place types
  }));

  // 3. Write to Frontend
  const outputPath = path.join(__dirname, '../../frontend/data.json');
  fs.writeFileSync(outputPath, JSON.stringify(optimizedData));

  console.log(`✅ Baked ${optimizedData.length} cafes to frontend/data.json`);
  console.log(`📦 File size: ${(fs.statSync(outputPath).size / 1024).toFixed(2)} KB`);

  // 4. Also bake vibe definitions for each city
  const vibeDefinitions = {};
  for (const loc of locations) {
    try {
      const vibesPath = path.join(__dirname, '../../data', `vibes_${loc}.json`);
      if (fs.existsSync(vibesPath)) {
        const vibesData = JSON.parse(fs.readFileSync(vibesPath, 'utf8'));
        vibeDefinitions[loc] = vibesData.map(v => ({
          tag: v.tag,
          label: v.label,
          color: v.color
        }));
      }
    } catch (error) {
      console.log(`      ⚠️  No vibe definitions for ${loc}`);
    }
  }

  const vibesOutputPath = path.join(__dirname, '../../frontend/vibes.json');
  fs.writeFileSync(vibesOutputPath, JSON.stringify(vibeDefinitions));
  console.log(`✅ Baked vibe definitions to frontend/vibes.json`);

  await database.close();
}

bake();
