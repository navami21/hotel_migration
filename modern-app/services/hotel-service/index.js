const express = require('express');
const mongoose = require('mongoose');
const { HotelSchema } = require('../../models/schemas');

const app = express();
const PORT = process.env.HOTEL_SERVICE_PORT || 4001;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/modern_travel';

app.use(express.json());

// ─── Database Connection ──────────────────────────────────────────
const Hotel = mongoose.model('Hotel', HotelSchema);

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log('🏨 Hotel Service connected to MongoDB');
  })
  .catch(err => console.error('MongoDB connection error:', err));


// ─── HEALTH CHECK ─────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ service: 'hotel-service', status: 'healthy', timestamp: new Date() }));

// ─── CREATE HOTEL ─────────────────────────────────────────────────
app.post('/api/v1/hotels', async (req, res) => {
  try {
    console.log("Incoming hotel:", req.body); 

    const hotelData = {
      ...req.body,
      isActive: true // ensure required field
    };

    const hotel = new Hotel(hotelData);
    await hotel.save();

    res.status(201).json({ success: true, data: hotel });

  } catch (err) {
    console.error("Create hotel error:", err.message);
    res.status(200).json({ success: false, error: err.message }); 
    // ⚠️ IMPORTANT: don't throw 400 → prevents crash loop
  }
});

// ─── GET ALL HOTELS (with filters) ───────────────────────────────
app.get('/api/v1/hotels', async (req, res) => {
  try {
    const { city, country, minStars, maxPrice, amenity, type, page = 1, limit = 20, search } = req.query;
    const filter = { };

    if (city) filter['location.city'] = new RegExp(city, 'i');
    if (country) filter['location.country'] = new RegExp(country, 'i');
    if (minStars) filter.starRating = { $gte: Number(minStars) };
    if (maxPrice) filter['roomTypes.pricing.basePrice'] = { $lte: Number(maxPrice) };
    if (amenity) filter.amenities = { $in: [amenity] };
    if (type) filter.type = type;
    if (search) filter.$or = [
      { name: new RegExp(search, 'i') },
      { 'location.city': new RegExp(search, 'i') }
    ];

    const skip = (Number(page) - 1) * Number(limit);
    const [data, total] = await Promise.all([
      Hotel.find(filter).sort({ starRating: -1 }).skip(skip).limit(Number(limit)),
      Hotel.countDocuments(filter)
    ]);

    res.json({ success: true, data, total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET HOTEL BY CODE ────────────────────────────────────────────
app.get('/api/v1/hotels/:hotelCode', async (req, res) => {
  try {
    const hotel = await Hotel.findOne({ hotelCode: req.params.hotelCode });
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    res.json({ success: true, data: hotel });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── UPDATE HOTEL ─────────────────────────────────────────────────
app.put('/api/v1/hotels/:hotelCode', async (req, res) => {
  try {
    const hotel = await Hotel.findOneAndUpdate(
      { hotelCode: req.params.hotelCode },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    res.json({ success: true, data: hotel });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── DELETE HOTEL (soft delete) ───────────────────────────────────
app.delete('/api/v1/hotels/:hotelCode', async (req, res) => {
  try {
    const hotel = await Hotel.findOneAndUpdate(
      { hotelCode: req.params.hotelCode },
      { $set: { isActive: false } },
      { new: true }
    );
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    res.json({ success: true, message: 'Hotel deactivated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET ROOM TYPES FOR A HOTEL ───────────────────────────────────
app.get('/api/v1/hotels/:hotelCode/rooms', async (req, res) => {
  try {
    const hotel = await Hotel.findOne({ hotelCode: req.params.hotelCode }, 'roomTypes hotelCode name');
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    res.json({ success: true, data: hotel.roomTypes, hotel: { code: hotel.hotelCode, name: hotel.name } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── ADD ROOM TYPE ────────────────────────────────────────────────
app.post('/api/v1/hotels/:hotelCode/rooms', async (req, res) => {
  try {
    const hotel = await Hotel.findOne({ hotelCode: req.params.hotelCode });
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    hotel.roomTypes.push(req.body);
    await hotel.save();
    res.status(201).json({ success: true, data: hotel.roomTypes });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── SEARCH AVAILABILITY (simplified) ────────────────────────────
app.post('/api/v1/hotels/search/availability', async (req, res) => {
  try {
    const { city, checkIn, checkOut, rooms = 1, guests = 2 } = req.body;
    const filter = { isActive: true };
    if (city) filter['location.city'] = new RegExp(city, 'i');

    const hotels = await Hotel.find(filter).sort({ starRating: -1 }).limit(20);
    const results = hotels.map(h => ({
      hotelCode: h.hotelCode,
      name: h.name,
      starRating: h.starRating,
      city: h.location.city,
      availableRooms: h.roomTypes.filter(rt => rt.maxOccupancy >= guests / rooms).map(rt => ({
        roomTypeCode: rt.roomTypeCode,
        name: rt.name,
        maxOccupancy: rt.maxOccupancy,
        pricePerNight: rt.pricing.basePrice,
        available: rt.totalInventory // simplified - real system would check against bookings
      }))
    }));

    res.json({ success: true, data: results, searchCriteria: { city, checkIn, checkOut, rooms, guests } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/v1/hotels/bulk', async (req, res) => {
  try {
    // ✅ handle both formats
    const hotels = req.body.hotels || req.body;

    if (!Array.isArray(hotels)) {
      return res.status(400).json({ error: 'Invalid payload format' });
    }
if (!Hotel) {
  return res.status(500).json({ error: "Model not initialized" });
}
    const operations = hotels.map(hotelData => ({
      updateOne: {
        filter: { hotelCode: hotelData.hotelCode },
        update: { $set: hotelData },
        upsert: true
      }
    }));

    await Hotel.bulkWrite(operations); // 🚀 FAST

   res.json({
  success: true,
  data: hotels.map(h => ({
    hotelCode: h.hotelCode,
    status: 'upserted'
  }))
});
  } catch (err) {
    console.error("Bulk error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🏨 Hotel Microservice running on port ${PORT}`);
  console.log(`   API: http://localhost:${PORT}/api/v1/hotels\n`);
});

module.exports = app;
