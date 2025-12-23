const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const database = require('./database');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Serve static files from frontend directory
app.use(express.static(path.join(__dirname, '../frontend')));

// API routes
app.use('/api', apiRoutes);

// Serve index.html for root path
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error'
  });
});

// Initialize database and start server
async function startServer() {
  try {
    // Initialize database
    await database.init();
    console.log('✅ Database initialized');

    // Check if data exists
    const restaurantCount = await database.getRestaurantCount();

    if (restaurantCount === 0) {
      console.log('\n⚠️  No restaurant data found in database');
      console.log('📝 Please run: npm run fetch-data');
      console.log('   This will fetch restaurants from Google Places API\n');
    } else {
      console.log(`✅ Database contains ${restaurantCount} restaurants`);

      const isStale = await database.isDataStale();
      if (isStale) {
        console.log('⚠️  Data is older than 7 days. Consider refreshing: npm run fetch-data');
      }
    }

    // Start server
    app.listen(PORT, () => {
      console.log('\n' + '='.repeat(50));
      console.log(`🚀 VibeCafe server running!`);
      console.log('='.repeat(50));
      console.log(`📍 Local:    http://localhost:${PORT}`);
      console.log(`📊 API:      http://localhost:${PORT}/api/restaurants`);
      console.log('='.repeat(50) + '\n');
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down server...');
  await database.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down server...');
  await database.close();
  process.exit(0);
});

// Start the server
startServer();
