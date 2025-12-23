const express = require('express');
const database = require('../database');
const googlePlaces = require('../googlePlaces');
const { fetchAndStoreData } = require('../scripts/fetchData');
const fs = require('fs');
const path = require('path');

const router = express.Router();

// Load vibe definitions from location-specific JSON file
function loadVibeDefinitions(location = 'canggu') {
  const vibesPath = path.join(__dirname, '../../data', `vibes_${location}.json`);
  try {
    const vibesData = JSON.parse(fs.readFileSync(vibesPath, 'utf8'));
    // Create map of tag -> {tag, label, color}
    const vibeMap = {};
    vibesData.forEach(vibe => {
      vibeMap[vibe.tag] = {
        tag: vibe.tag,
        label: vibe.label,
        color: vibe.color
      };
    });
    return vibeMap;
  } catch (error) {
    console.error(`Failed to load vibes for ${location}:`, error.message);
    return {};
  }
}

const vibeDefinitions = loadVibeDefinitions('vilnius');

// GET /api/restaurants - Get all restaurants with optional vibe filtering
router.get('/restaurants', async (req, res) => {
  try {
    // Parse vibe filters from query params
    // Example: /api/restaurants?vibes=laptop-friendly,romantic
    const vibesParam = req.query.vibes;
    let vibeFilters = [];

    if (vibesParam) {
      vibeFilters = vibesParam.split(',').map(v => v.trim());
    }

    const restaurants = await database.getAllRestaurants(vibeFilters, 'vilnius');

    res.json({
      success: true,
      count: restaurants.length,
      filters: vibeFilters,
      data: restaurants
    });
  } catch (error) {
    console.error('Error fetching restaurants:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch restaurants'
    });
  }
});

// GET /api/restaurant/:id - Get single restaurant with full details
router.get('/restaurant/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);

    if (isNaN(id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid restaurant ID'
      });
    }

    const restaurant = await database.getRestaurantById(id);

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        error: 'Restaurant not found'
      });
    }

    // Add photo URLs
    if (restaurant.photos) {
      restaurant.photos = restaurant.photos.map(photo => ({
        ...photo,
        url: googlePlaces.getPhotoUrl(photo.photo_reference, 400)
      }));
    }

    res.json({
      success: true,
      data: restaurant
    });
  } catch (error) {
    console.error('Error fetching restaurant:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch restaurant details'
    });
  }
});

// GET /api/vibes - Get all available vibe categories (only those that exist in DB)
router.get('/vibes', async (req, res) => {
  try {
    // Get distinct vibe tags that exist in the database
    const existingVibes = await database.getDistinctVibes('vilnius');
    const vibeInfo = existingVibes.map(tag => vibeDefinitions[tag]).filter(v => v !== undefined);

    res.json({
      success: true,
      count: vibeInfo.length,
      data: vibeInfo
    });
  } catch (error) {
    console.error('Error fetching vibes:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch vibe categories'
    });
  }
});

// GET /api/stats - Get database statistics
router.get('/stats', async (req, res) => {
  try {
    const count = await database.getRestaurantCount();
    const isStale = await database.isDataStale();

    res.json({
      success: true,
      data: {
        restaurant_count: count,
        data_stale: isStale
      }
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch statistics'
    });
  }
});

// POST /api/refresh - Trigger data refresh (admin endpoint)
router.post('/refresh', async (req, res) => {
  try {
    // Check for simple auth token (optional for MVP)
    const authToken = req.headers['x-refresh-token'];
    const expectedToken = process.env.REFRESH_TOKEN;

    if (expectedToken && authToken !== expectedToken) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized'
      });
    }

    // Start refresh in background
    fetchAndStoreData().catch(error => {
      console.error('Background refresh error:', error);
    });

    res.json({
      success: true,
      message: 'Data refresh started in background'
    });
  } catch (error) {
    console.error('Error triggering refresh:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to trigger data refresh'
    });
  }
});

// 🍷 POST /api/track-interaction - Analytics endpoint (Track user engagement)
// This tracks "intent" - how many people clicked buy wine, opened Google Maps, etc.
router.post('/track-interaction', async (req, res) => {
  try {
    const { type, location, metadata } = req.body;

    if (!type) {
      return res.status(400).json({
        success: false,
        error: 'Missing interaction type'
      });
    }

    // Log the interaction (in production, save to analytics DB or service)
    const timestamp = new Date().toISOString();
    const interactionData = {
      type,
      location: location || 'unknown',
      metadata: metadata || {},
      timestamp,
      ip: req.ip,
      userAgent: req.get('user-agent')
    };

    // The sound of success!
    const timeStr = new Date().toLocaleTimeString();
    if (type === 'buy_wine') {
      console.log(`\n🍷 [${timeStr}] CHA-CHING! User clicked '${type}' in ${location || 'unknown'}`);
    } else {
      console.log(`🍷 [${timeStr}] INTERACTION: ${type} | Location: ${location || 'unknown'}`);
    }

    // TODO: In production, save to database/analytics service
    // await database.logInteraction(interactionData);

    res.json({
      success: true,
      message: 'Interaction tracked'
    });
  } catch (error) {
    // Don't fail on analytics errors - fail silently
    console.error('Analytics error:', error);
    res.json({ success: true }); // Return success anyway
  }
});

module.exports = router;
