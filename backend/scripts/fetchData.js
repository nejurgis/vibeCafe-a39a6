const database = require('../database');
const { GooglePlacesService } = require('../googlePlaces');
const { AIVibeAnalyzer } = require('../aiVibeAnalyzer'); // Import class, not singleton
const vibeAnalyzer = require('../vibeAnalyzer');
const locations = require('../locations.json');

async function fetchAndStoreData() {
  const location = process.env.LOCATION || 'canggu';

  // Load city configuration from locations.json
  const cityConfig = locations.find(l => l.id === location);

  // Initialize vibe analyzer with correct location
  const aiVibeAnalyzer = new AIVibeAnalyzer(location);

  if (!cityConfig) {
    console.error(`❌ Unknown location: ${location}`);
    console.log('Available locations:', locations.map(l => l.id).join(', '));
    process.exit(1);
  }

  console.log(`🌍 Starting data collection for ${cityConfig.name}...\n`);
  console.log(`📊 City Calibration:`);
  console.log(`   - Min Reviews: ${cityConfig.calibration.min_reviews}`);
  console.log(`   - Sweet Spot: ${cityConfig.calibration.sweet_spot_min}-${cityConfig.calibration.sweet_spot_max} reviews`);
  console.log(`   - Legend Threshold: ${cityConfig.calibration.legend_threshold}+ reviews`);
  console.log(`   - Tourist Trap: ${cityConfig.calibration.trap_threshold}+ reviews (if <4.5 rating)`);
  console.log(`   - Min Rating: ${cityConfig.calibration.min_rating}\n`);

  // Initialize GooglePlacesService with city config
  const googlePlaces = new GooglePlacesService(cityConfig);

  try {
    // Initialize database
    await database.init();

    // Check if we need to refresh data
    const isStale = await database.isDataStale();
    const restaurantCount = await database.getRestaurantCount();

    if (!isStale && restaurantCount > 0) {
      console.log(`✅ Data is fresh (${restaurantCount} cafes in database)`);
      console.log('Run with --force flag to refresh anyway: npm run fetch-data -- --force\n');

      const forceRefresh = process.argv.includes('--force');
      if (!forceRefresh) {
        await database.close();
        return;
      }

      console.log('🔄 Force refresh enabled, fetching new data...\n');
    }

    // Get existing restaurants from database to avoid re-fetching
    const existingPlaces = await database.getExistingPlaceIds(location);
    console.log(`📍 Found ${Object.keys(existingPlaces).length} existing places in database`);

    // Fetch restaurants with details from Google Places
    // Pass existing places map to skip fetching details for fresh restaurants
    const restaurants = await googlePlaces.fetchAllRestaurantsWithDetails(existingPlaces);

    if (restaurants.length === 0) {
      console.log('✅ All restaurants are up to date! No new data to fetch.');
      await database.close();
      return;
    }

    console.log(`\n📊 Processing ${restaurants.length} new/stale restaurants...\n`);

    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < restaurants.length; i++) {
      const restaurant = restaurants[i];

      try {
        console.log(`[${i + 1}/${restaurants.length}] Processing: ${restaurant.name}`);

        // Add location to restaurant object
        restaurant.location = location;

        // 🆕 CALCULATE CITY-CALIBRATED VIBE SCORE & CLASSIFICATION
        const qualityScore = vibeAnalyzer.calculateQualityScore(restaurant, cityConfig.calibration);
        const classification = vibeAnalyzer.classifyPlace(restaurant, cityConfig.calibration);

        restaurant.vibeScore = qualityScore;
        restaurant.classification = classification;

        console.log(`  📊 Score: ${qualityScore} | Classification: ${classification}`);

        // Insert restaurant into database
        const restaurantId = await database.insertRestaurant(restaurant);

        // Insert reviews
        if (restaurant.reviews && restaurant.reviews.length > 0) {
          for (const review of restaurant.reviews) {
            await database.insertReview(restaurantId, review);
          }

          // Analyze vibes from reviews using AI-powered analyzer
          // Pass place_types to help categorize correctly (e.g., coffee-specialty only for cafes)
          // Pass actual review count from Google (not just the 5 we fetched) for smart thresholding
          const vibes = await aiVibeAnalyzer.analyzeReviews(
            restaurant.reviews,
            restaurant.name,
            restaurant.place_types,
            restaurant.user_ratings_total
          );

          // 🛑 OPTION C: THE "SEARCH INFERENCE" APPROACH
          // If this cafe was found via Nomad search but has NO vibes from reviews,
          // inject a weak laptop-friendly signal (Google's search knows something we don't)
          if (restaurant.engines && restaurant.engines.includes('Nomad')) {
            const hasLaptopVibe = vibes.find(v => v.vibe_tag === 'laptop-friendly');

            // Only inject if cafe has ZERO vibes (truly silent reviews)
            // Don't override actual evidence
            if (vibes.length === 0 && !hasLaptopVibe) {
              console.log(`  ⚡ Injecting 'laptop-friendly' (weak signal: found via Nomad search)`);
              vibes.push({
                vibe_tag: 'laptop-friendly',
                confidence_score: 35, // Low confidence - inference, not evidence
                sample_quote: "Found via workspace-focused search (pending review confirmation)",
                highlight_keyword: 'laptop',
                all_quotes: []
              });
            }
          }

          console.log(`  Found ${vibes.length} vibes:`, vibes.map(v => `${v.vibe_tag} (${v.confidence_score}%)`).join(', '));

          // Delete old vibes (in case of re-analysis)
          await database.deleteVibes(restaurantId);

          // Insert vibes
          for (const vibe of vibes) {
            await database.insertVibe(restaurantId, vibe);
          }
        } else {
          console.log('  No reviews available');
        }

        // Insert photos
        if (restaurant.photos && restaurant.photos.length > 0) {
          for (const photo of restaurant.photos) {
            await database.insertPhoto(restaurantId, photo);
          }
          console.log(`  Added ${restaurant.photos.length} photos`);
        }

        successCount++;
      } catch (error) {
        console.error(`  ❌ Error processing ${restaurant.name}:`, error.message);
        errorCount++;
      }
    }

    console.log('\n' + '='.repeat(50));
    console.log('✅ Data collection complete!');
    console.log('='.repeat(50));
    console.log(`Successfully processed: ${successCount} restaurants`);
    console.log(`Errors: ${errorCount} restaurants`);
    console.log(`Total in database: ${await database.getRestaurantCount()} restaurants`);

    // Post-processing: Remove restaurants with weak vibe profiles
    console.log('\n📊 Analyzing vibe richness and curating final list...');

    const allRestaurants = await database.all(`
      SELECT r.id, r.name, r.rating,
             COUNT(v.id) as vibe_count,
             GROUP_CONCAT(v.vibe_tag) as vibe_tags
      FROM restaurants r
      LEFT JOIN vibes v ON r.id = v.restaurant_id
      GROUP BY r.id
      ORDER BY vibe_count DESC, r.rating DESC
    `);

    // Remove restaurants with no distinctive vibes, BUT keep high-rated ones
    // Exception: Keep places with 4.6+ rating even if vibes are missing
    // (they might be new/undiscovered or have short reviews)
    const restaurantsToRemove = allRestaurants
      .filter(r => r.vibe_count === 0 && r.rating < 4.6)
      .map(r => r.id);

    const highRatedNoVibes = allRestaurants.filter(r => r.vibe_count === 0 && r.rating >= 4.6);
    if (highRatedNoVibes.length > 0) {
      console.log(`\n⭐ Keeping ${highRatedNoVibes.length} high-rated places (4.6+) despite missing vibes`);
      console.log('   (These might be undiscovered gems with short reviews)');
    }

    if (restaurantsToRemove.length > 0) {
      console.log(`\n🧹 Removing ${restaurantsToRemove.length} restaurants with no distinctive vibes and <4.6 rating`);
      for (const id of restaurantsToRemove) {
        await database.run('DELETE FROM restaurants WHERE id = ?', [id]);
      }
    }

    const finalCount = await database.getRestaurantCount();
    const vibeDistribution = await database.all(`
      SELECT vibe_tag, COUNT(DISTINCT restaurant_id) as count
      FROM vibes
      GROUP BY vibe_tag
      ORDER BY count DESC
    `);

    console.log(`\n✨ Final curated list: ${finalCount} distinctive restaurants`);
    console.log('\n📈 Vibe distribution:');
    vibeDistribution.forEach(v => {
      console.log(`   ${v.vibe_tag}: ${v.count} restaurants`);
    });

    console.log('='.repeat(50) + '\n');

    await database.close();
  } catch (error) {
    console.error('\n❌ Fatal error:', error);
    await database.close();
    process.exit(1);
  }
}

// Run the script
if (require.main === module) {
  fetchAndStoreData().catch(error => {
    console.error('Unhandled error:', error);
    process.exit(1);
  });
}

module.exports = { fetchAndStoreData };
