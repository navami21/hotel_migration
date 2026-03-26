const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const cors = require('cors');
const path = require('path');
const app = express();

const PORT = process.env.GATEWAY_PORT || 5000;

// Service registry
const SERVICES = {
  hotels: process.env.HOTEL_SERVICE_URL || 'http://localhost:4001',
  guests: process.env.GUEST_SERVICE_URL || 'http://localhost:4002',
  bookings: process.env.BOOKING_SERVICE_URL || 'http://localhost:4003'
};

app.use(cors());

// ─── REQUEST LOGGING ──────────────────────────────────────────────
app.use('/api', (req, res, next) => {
  console.log(`[GATEWAY] ${req.method} ${req.originalUrl} → routing...`);
  next();
});

// ─── SERVICE HEALTH AGGREGATION ───────────────────────────────────
app.get('/api/health', async (req, res) => {
  const checks = {};
  for (const [name, url] of Object.entries(SERVICES)) {
    try {
      const resp = await fetch(`${url}/health`);
      checks[name] = resp.ok ? 'healthy' : 'unhealthy';
    } catch {
      checks[name] = 'down';
    }
  }
  res.json({ gateway: 'healthy', services: checks, timestamp: new Date() });
});

// ─── PROXY ROUTES TO MICROSERVICES ────────────────────────────────
// Hotel Service
app.use('/api/v1/hotels', createProxyMiddleware({
  target: SERVICES.hotels,
  changeOrigin: true,
  pathRewrite: { '^/api/v1/hotels': '/api/v1/hotels' },
  onError: (err, req, res) => {
    console.error(`[GATEWAY] Hotel service error: ${err.message}`);
    res.status(503).json({ error: 'Hotel service unavailable', service: 'hotels' });
  }
}));

// Guest Service
app.use('/api/v1/guests', createProxyMiddleware({
  target: SERVICES.guests,
  changeOrigin: true,
  pathRewrite: { '^/api/v1/guests': '/api/v1/guests' },
  onError: (err, req, res) => {
    console.error(`[GATEWAY] Guest service error: ${err.message}`);
    res.status(503).json({ error: 'Guest service unavailable', service: 'guests' });
  }
}));

// Booking Service
app.use('/api/v1/bookings', createProxyMiddleware({
  target: SERVICES.bookings,
  changeOrigin: true,
  pathRewrite: {
    '^/api/v1/bookings': '/api/v1/bookings'
  },
  logLevel: 'debug', // 👈 add this
  onProxyReq: (proxyReq, req, res) => {
    console.log('➡️ Forwarding to Booking Service:', req.originalUrl);
  },
  onError: (err, req, res) => {
    console.error(`[GATEWAY] Booking service error: ${err.message}`);
    res.status(503).json({ error: 'Booking service unavailable' });
  }
}));



// ─── API DOCUMENTATION ────────────────────────────────────────────
app.get('/api/docs', (req, res) => {
  res.json({
    title: 'Modern Travel Booking API',
    version: 'v1',
    gateway: `http://localhost:${PORT}`,
    services: {
      hotels: {
        base: '/api/v1/hotels',
        endpoints: [
          'GET    /api/v1/hotels                    - List hotels (query: city, country, minStars, maxPrice, search, page, limit)',
          'GET    /api/v1/hotels/:hotelCode         - Get hotel details',
          'POST   /api/v1/hotels                    - Create hotel',
          'PUT    /api/v1/hotels/:hotelCode         - Update hotel',
          'DELETE /api/v1/hotels/:hotelCode         - Deactivate hotel',
          'GET    /api/v1/hotels/:hotelCode/rooms   - Get room types',
          'POST   /api/v1/hotels/:hotelCode/rooms   - Add room type',
          'POST   /api/v1/hotels/search/availability - Search availability',
          'POST   /api/v1/hotels/bulk               - Bulk upsert (migration)'
        ]
      },
      guests: {
        base: '/api/v1/guests',
        endpoints: [
          'GET    /api/v1/guests                    - List guests (query: familyId, search, nationality, page, limit)',
          'GET    /api/v1/guests/:guestCode         - Get guest profile',
          'POST   /api/v1/guests                    - Create guest',
          'PUT    /api/v1/guests/:guestCode         - Update guest',
          'DELETE /api/v1/guests/:guestCode         - Deactivate guest',
          'GET    /api/v1/guests/family/:familyId   - Get family members',
          'POST   /api/v1/guests/bulk               - Bulk upsert (migration)',
          'GET    /api/v1/guests/stats/summary      - Guest statistics'
        ]
      },
      bookings: {
        base: '/api/v1/bookings',
        endpoints: [
          'GET    /api/v1/bookings                  - List bookings (query: status, bookingType, familyId, guestCode, page, limit)',
          'GET    /api/v1/bookings/:bookingCode     - Get booking details',
          'POST   /api/v1/bookings                  - Create multi-room booking',
          'PUT    /api/v1/bookings/:bookingCode     - Update booking',
          'PATCH  /api/v1/bookings/:bookingCode/status - Update status',
          'POST   /api/v1/bookings/:bookingCode/rooms  - Add room to booking',
          'DELETE /api/v1/bookings/:bookingCode     - Cancel booking',
          'GET    /api/v1/bookings/family/:familyId - Get family bookings',
          'GET    /api/v1/bookings/guest/:guestCode - Get guest history',
          'POST   /api/v1/bookings/migrate/bulk     - Bulk migration endpoint',
          'GET    /api/v1/bookings/stats/summary    - Booking statistics'
        ]
      }
    }
  });
});


app.listen(PORT, () => {
  console.log(`\n🌐 ═══════════════════════════════════════════════════`);
  console.log(`   Modern Travel Booking - API Gateway`);
  console.log(`   ─────────────────────────────────────────────────`);
  console.log(`   Gateway:  http://localhost:${PORT}`);
  console.log(`   API Docs: http://localhost:${PORT}/api/docs`);
  console.log(`   Health:   http://localhost:${PORT}/api/health`);
  console.log(`   ─────────────────────────────────────────────────`);
  console.log(`   Hotels Service:   ${SERVICES.hotels}`);
  console.log(`   Guests Service:   ${SERVICES.guests}`);
  console.log(`   Bookings Service: ${SERVICES.bookings}`);
  console.log(`═══════════════════════════════════════════════════\n`);
});
// ─── SERVE REACT FRONTEND ─────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

module.exports = app;
