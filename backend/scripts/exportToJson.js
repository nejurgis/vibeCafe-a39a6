const database = require('../database');
const fs = require('fs');
const path = require('path');

/**
 * Export database to static JSON files for Netlify deployment
 * Creates public/data/ directory with restaurant and vibe data
 */
async function exportToJson() {
  const location = process.env.LOCATION || 'vilnius';
  console.log(`📦 Exporting ${location} data to static JSON...\n`);

  try {
    await database.init();

    // Get all restaurants with vibes
    const restaurants = await database.getAllRestaurants([], location);

    // Get distinct vibes
    const vibesList = await database.getDistinctVibes(location);

    // Load vibe definitions
    const vibesPath = path.join(__dirname, '../../data', `vibes_${location}.json`);
    const vibesData = JSON.parse(fs.readFileSync(vibesPath, 'utf8'));

    // Map vibe tags to definitions
    const vibeDefinitions = vibesList.map(tag => {
      const vibe = vibesData.find(v => v.tag === tag);
      return vibe ? {
        tag: vibe.tag,
        label: vibe.label,
        color: vibe.color
      } : null;
    }).filter(v => v !== null);

    // Create public/data directory
    const publicDataDir = path.join(__dirname, '../../public/data');
    if (!fs.existsSync(publicDataDir)) {
      fs.mkdirSync(publicDataDir, { recursive: true });
    }

    // Export restaurants
    const restaurantsFile = path.join(publicDataDir, 'restaurants.json');
    fs.writeFileSync(restaurantsFile, JSON.stringify({
      success: true,
      count: restaurants.length,
      location: location,
      data: restaurants
    }, null, 2));

    // Export vibes
    const vibesFile = path.join(publicDataDir, 'vibes.json');
    fs.writeFileSync(vibesFile, JSON.stringify({
      success: true,
      count: vibeDefinitions.length,
      data: vibeDefinitions
    }, null, 2));

    // Export stats
    const statsFile = path.join(publicDataDir, 'stats.json');
    fs.writeFileSync(statsFile, JSON.stringify({
      success: true,
      data: {
        restaurant_count: restaurants.length,
        location: location,
        data_stale: false,
        last_updated: new Date().toISOString()
      }
    }, null, 2));

    console.log(`✅ Exported ${restaurants.length} restaurants to ${restaurantsFile}`);
    console.log(`✅ Exported ${vibeDefinitions.length} vibes to ${vibesFile}`);
    console.log(`✅ Exported stats to ${statsFile}`);

    console.log(`\n📊 Vibe distribution:`);
    vibeDefinitions.forEach(vibe => {
      const count = restaurants.filter(r =>
        r.vibes && r.vibes.some(v => v.vibe_tag === vibe.tag)
      ).length;
      console.log(`   ${vibe.tag}: ${count} cafes`);
    });

  } catch (error) {
    console.error('Export failed:', error);
    process.exit(1);
  } finally {
    await database.close();
  }
}

exportToJson();
