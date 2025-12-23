const database = require('../database');
const { AIVibeAnalyzer } = require('../aiVibeAnalyzer');

async function reanalyzeAllVibes() {
  const location = process.env.LOCATION || 'canggu';
  console.log(`🔄 Re-analyzing vibes for all restaurants in ${location}...\n`);

  try {
    await database.init();

    // Get all restaurants
    const restaurants = await database.all(`
      SELECT r.* FROM restaurants r WHERE r.location = ?
    `, [location]);

    console.log(`Found ${restaurants.length} restaurants to re-analyze\n`);

    // Initialize vibe analyzer for this location
    const vibeAnalyzer = new AIVibeAnalyzer(location);

    let updatedCount = 0;

    for (let i = 0; i < restaurants.length; i++) {
      const restaurant = restaurants[i];

      try {
        console.log(`[${i + 1}/${restaurants.length}] ${restaurant.name}`);

        // Get reviews for this restaurant
        const reviews = await database.all(
          'SELECT * FROM reviews WHERE restaurant_id = ?',
          [restaurant.id]
        );

        if (reviews.length === 0) {
          console.log(`  No reviews - skipping`);
          continue;
        }

        // Analyze vibes
        // Pass actual review count from Google (not just the 5 we fetched) for smart thresholding
        const vibes = await vibeAnalyzer.analyzeReviews(
          reviews,
          restaurant.name,
          restaurant.place_types,
          restaurant.user_ratings_total
        );

        // Delete old vibes
        await database.deleteVibes(restaurant.id);

        // Insert new vibes
        for (const vibe of vibes) {
          await database.insertVibe(restaurant.id, vibe);
        }

        console.log(`  Found ${vibes.length} vibes:`, vibes.map(v => `${v.vibe_tag} (${v.confidence_score}%)`).join(', ') || 'none');
        updatedCount++;
      } catch (error) {
        console.error(`  ❌ Error: ${error.message}`);
      }
    }

    console.log(`\n✅ Re-analysis complete! Updated ${updatedCount} restaurants`);

    // Show vibe distribution
    const vibeDistribution = await database.all(`
      SELECT vibe_tag, COUNT(DISTINCT restaurant_id) as count
      FROM vibes
      GROUP BY vibe_tag
      ORDER BY count DESC
    `);

    console.log('\n📈 New vibe distribution:');
    vibeDistribution.forEach(v => {
      console.log(`   ${v.vibe_tag}: ${v.count} restaurants`);
    });

    await database.close();
  } catch (error) {
    console.error('\n❌ Fatal error:', error);
    await database.close();
    process.exit(1);
  }
}

// Run the script
if (require.main === module) {
  reanalyzeAllVibes().catch(error => {
    console.error('Unhandled error:', error);
    process.exit(1);
  });
}

module.exports = { reanalyzeAllVibes };
