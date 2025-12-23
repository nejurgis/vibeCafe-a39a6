const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, '../data/restaurants.db');

class Database {
  constructor() {
    this.db = null;
  }

  // Initialize database connection and create tables
  async init() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(dbPath, (err) => {
        if (err) {
          console.error('Error opening database:', err);
          reject(err);
          return;
        }
        console.log('Connected to SQLite database');
        this.createTables()
          .then(resolve)
          .catch(reject);
      });
    });
  }

  // Create database tables
  async createTables() {
    const tables = [
      // Restaurants table
      `CREATE TABLE IF NOT EXISTS restaurants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        place_id TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT 'vilnius',
        name TEXT NOT NULL,
        address TEXT,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        rating REAL,
        user_ratings_total INTEGER,
        price_level INTEGER,
        google_maps_url TEXT,
        place_types TEXT,

        -- 🆕 CITY-CALIBRATED RANKING COLUMNS
        vibe_score INTEGER DEFAULT 0,
        classification TEXT DEFAULT 'standard',

        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(place_id, location)
      )`,

      // Vibes table
      `CREATE TABLE IF NOT EXISTS vibes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        restaurant_id INTEGER NOT NULL,
        vibe_tag TEXT NOT NULL,
        confidence_score INTEGER NOT NULL,
        sample_quote TEXT,
        highlight_keyword TEXT,
        all_quotes TEXT,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      )`,

      // Reviews table
      `CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        restaurant_id INTEGER NOT NULL,
        text TEXT NOT NULL,
        rating INTEGER,
        author_name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      )`,

      // Photos table
      `CREATE TABLE IF NOT EXISTS photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        restaurant_id INTEGER NOT NULL,
        photo_reference TEXT NOT NULL,
        width INTEGER,
        height INTEGER,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      )`
    ];

    for (const tableQuery of tables) {
      await this.run(tableQuery);
    }

    console.log('Database tables created successfully');
  }

  // Helper method to run a query
  run(query, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(query, params, function(err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  }

  // Helper method to get a single row
  get(query, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(query, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  }

  // Helper method to get all rows
  all(query, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(query, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  // Insert a restaurant
  async insertRestaurant(restaurant) {
    const query = `
      INSERT INTO restaurants (
        place_id, location, name, address, latitude, longitude,
        rating, user_ratings_total, price_level, google_maps_url, place_types,
        vibe_score, classification
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(place_id, location) DO UPDATE SET
        name = excluded.name,
        address = excluded.address,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        rating = excluded.rating,
        user_ratings_total = excluded.user_ratings_total,
        price_level = excluded.price_level,
        google_maps_url = excluded.google_maps_url,
        place_types = excluded.place_types,
        vibe_score = excluded.vibe_score,
        classification = excluded.classification,
        updated_at = CURRENT_TIMESTAMP
    `;

    const params = [
      restaurant.place_id,
      restaurant.location || 'vilnius',
      restaurant.name,
      restaurant.address,
      restaurant.latitude,
      restaurant.longitude,
      restaurant.rating,
      restaurant.user_ratings_total,
      restaurant.price_level,
      restaurant.google_maps_url,
      restaurant.place_types || null,
      restaurant.vibeScore || 0,
      restaurant.classification || 'standard'
    ];

    const result = await this.run(query, params);

    // Get the restaurant ID (either newly inserted or existing)
    const row = await this.get('SELECT id FROM restaurants WHERE place_id = ? AND location = ?', [restaurant.place_id, restaurant.location || 'vilnius']);
    return row.id;
  }

  // Insert a review
  async insertReview(restaurantId, review) {
    const query = `
      INSERT INTO reviews (restaurant_id, text, rating, author_name)
      VALUES (?, ?, ?, ?)
    `;

    const params = [
      restaurantId,
      review.text,
      review.rating,
      review.author_name
    ];

    return await this.run(query, params);
  }

  // Insert a photo
  async insertPhoto(restaurantId, photo) {
    const query = `
      INSERT INTO photos (restaurant_id, photo_reference, width, height)
      VALUES (?, ?, ?, ?)
    `;

    const params = [
      restaurantId,
      photo.photo_reference,
      photo.width,
      photo.height
    ];

    return await this.run(query, params);
  }

  // Insert a vibe
  async insertVibe(restaurantId, vibe) {
    const query = `
      INSERT INTO vibes (restaurant_id, vibe_tag, confidence_score, sample_quote, highlight_keyword, all_quotes)
      VALUES (?, ?, ?, ?, ?, ?)
    `;

    const params = [
      restaurantId,
      vibe.vibe_tag,
      vibe.confidence_score,
      vibe.sample_quote,
      vibe.highlight_keyword || null,
      JSON.stringify(vibe.all_quotes || [])
    ];

    return await this.run(query, params);
  }

  // Delete existing vibes for a restaurant (before re-analyzing)
  async deleteVibes(restaurantId) {
    const query = 'DELETE FROM vibes WHERE restaurant_id = ?';
    return await this.run(query, [restaurantId]);
  }

  // Get all restaurants with their vibes
  async getAllRestaurants(vibeFilters = [], location = 'canggu') {
    let query = `
      SELECT DISTINCT
        r.id, r.place_id, r.name, r.address, r.latitude, r.longitude,
        r.rating, r.user_ratings_total, r.price_level, r.google_maps_url,
        r.vibe_score, r.classification
      FROM restaurants r
      WHERE r.location = ?
    `;

    const params = [location];

    if (vibeFilters.length > 0) {
      // Use OR logic: restaurant must have ANY of the selected vibes
      // This allows Work mode to show cafes with laptop-friendly OR quiet-focus OR specialty-coffee
      query += `
        AND r.id IN (
          SELECT DISTINCT restaurant_id
          FROM vibes
          WHERE vibe_tag IN (${vibeFilters.map(() => '?').join(',')})
        )
      `;
      params.push(...vibeFilters);
    }

    query += ' ORDER BY r.rating DESC';

    const restaurants = await this.all(query, params);

    // Get vibes for each restaurant
    for (const restaurant of restaurants) {
      restaurant.vibes = await this.getVibesByRestaurant(restaurant.id);
    }

    return restaurants;
  }

  // Get a single restaurant by ID with all details
  async getRestaurantById(id) {
    const restaurant = await this.get('SELECT * FROM restaurants WHERE id = ?', [id]);

    if (!restaurant) {
      return null;
    }

    // Get vibes
    restaurant.vibes = await this.getVibesByRestaurant(id);

    // Get reviews
    restaurant.reviews = await this.all(
      'SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY rating DESC',
      [id]
    );

    // Get photos
    restaurant.photos = await this.all(
      'SELECT * FROM photos WHERE restaurant_id = ?',
      [id]
    );

    return restaurant;
  }

  // Get vibes for a restaurant
  async getVibesByRestaurant(restaurantId) {
    const vibes = await this.all(
      'SELECT vibe_tag, confidence_score, sample_quote, highlight_keyword, all_quotes FROM vibes WHERE restaurant_id = ? ORDER BY confidence_score DESC',
      [restaurantId]
    );

    // Parse all_quotes JSON for each vibe
    return vibes.map(vibe => ({
      ...vibe,
      all_quotes: vibe.all_quotes ? JSON.parse(vibe.all_quotes) : []
    }));
  }

  // Get count of restaurants
  async getRestaurantCount() {
    const result = await this.get('SELECT COUNT(*) as count FROM restaurants');
    return result.count;
  }

  // Check if data is stale (older than 7 days)
  async isDataStale() {
    const result = await this.get(`
      SELECT MAX(updated_at) as last_update FROM restaurants
    `);

    if (!result.last_update) {
      return true; // No data exists
    }

    const lastUpdate = new Date(result.last_update);
    const now = new Date();
    const daysDiff = (now - lastUpdate) / (1000 * 60 * 60 * 24);

    return daysDiff > 7;
  }

  // Check if a specific restaurant exists and is fresh (updated within 7 days)
  async isRestaurantFresh(placeId, location = 'canggu') {
    const result = await this.get(
      'SELECT updated_at FROM restaurants WHERE place_id = ? AND location = ?',
      [placeId, location]
    );

    if (!result) {
      return false; // Restaurant doesn't exist
    }

    const lastUpdate = new Date(result.updated_at);
    const now = new Date();
    const daysDiff = (now - lastUpdate) / (1000 * 60 * 60 * 24);

    return daysDiff <= 7; // Fresh if updated within 7 days
  }

  // Get list of existing place IDs in database
  async getExistingPlaceIds(location = 'canggu') {
    const results = await this.all(
      'SELECT place_id, updated_at FROM restaurants WHERE location = ?',
      [location]
    );

    const placeMap = {};
    results.forEach(row => {
      const lastUpdate = new Date(row.updated_at);
      const now = new Date();
      const daysDiff = (now - lastUpdate) / (1000 * 60 * 60 * 24);

      placeMap[row.place_id] = {
        isFresh: daysDiff <= 7
      };
    });

    return placeMap;
  }

  // Get distinct vibe tags that exist in the database (only vibes with at least 1 restaurant)
  async getDistinctVibes(location = 'canggu') {
    const result = await this.all(`
      SELECT v.vibe_tag, COUNT(DISTINCT v.restaurant_id) as restaurant_count
      FROM vibes v
      JOIN restaurants r ON v.restaurant_id = r.id
      WHERE r.location = ?
      GROUP BY v.vibe_tag
      HAVING restaurant_count >= 1
      ORDER BY restaurant_count DESC
    `, [location]);
    return result.map(row => row.vibe_tag);
  }

  // Close database connection
  close() {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) {
          reject(err);
        } else {
          console.log('Database connection closed');
          resolve();
        }
      });
    });
  }
}

// Export a singleton instance
const database = new Database();
module.exports = database;
