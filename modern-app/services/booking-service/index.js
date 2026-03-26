const express = require('express');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const { BookingSchema } = require('../../models/schemas');

const app = express();
const PORT = process.env.BOOKING_SERVICE_PORT || 4003;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/modern_travel';

app.use(express.json({ limit: '10mb' }));

let Booking;
mongoose.connect(MONGO_URI).then(() => {
  Booking = mongoose.model('Booking', BookingSchema);
  console.log('📋 Booking Service connected to MongoDB');
}).catch(err => console.error('MongoDB connection error:', err));

// ─── HEALTH CHECK ─────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ service: 'booking-service', status: 'healthy', timestamp: new Date() }));

// ─── CREATE BOOKING (multi-room) ──────────────────────────────────
app.post('/api/v1/bookings', async (req, res) => {
  try {
    const bookingData = {
      ...req.body,
      bookingCode: req.body.bookingCode || `MBK-${uuidv4().substring(0, 8).toUpperCase()}`
    };

    // Calculate totals if hotel booking
    if (bookingData.hotel && bookingData.hotel.rooms) {
      const totalRoomAmount = bookingData.hotel.rooms.reduce((sum, r) => sum + (r.totalPrice || 0), 0);
      if (!bookingData.payment) {
        bookingData.payment = { totalAmount: totalRoomAmount, currency: 'INR', status: 'paid', transactions: [] };
      }
      bookingData.hotel.nights = Math.ceil(
        (new Date(bookingData.hotel.checkOut) - new Date(bookingData.hotel.checkIn)) / (1000 * 60 * 60 * 24)
      );
      bookingData.totalGuests = bookingData.hotel.rooms.reduce((sum, r) => sum + (r.numOccupants || 1), 0);
    }

    const booking = new Booking(bookingData);
    await booking.save();
    res.status(201).json({ success: true, data: booking });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Booking code already exists' });
    res.status(400).json({ error: err.message });
  }
});

// ─── GET ALL BOOKINGS ─────────────────────────────────────────────
app.get('/api/v1/bookings', async (req, res) => {
  try {
    const {
      status, bookingType, familyId, guestCode, hotelCode,
      checkInFrom, checkInTo, migratedOnly,
      page = 1, limit = 20, sort = '-createdAt'
    } = req.query;

    const filter = {};
    if (status) filter.status = status;
    if (bookingType) filter.bookingType = bookingType;
    if (familyId) filter.familyId = familyId;
    if (guestCode) filter['primaryGuest.guestCode'] = guestCode;
    if (hotelCode) filter['hotel.hotelCode'] = hotelCode;
    if (checkInFrom) filter['hotel.checkIn'] = { $gte: new Date(checkInFrom) };
    if (checkInTo) filter['hotel.checkOut'] = { ...filter['hotel.checkOut'], $lte: new Date(checkInTo) };
    if (migratedOnly === 'true') filter['migration.migratedFrom'] = { $exists: true };

    const skip = (Number(page) - 1) * Number(limit);
    const [data, total] = await Promise.all([
      Booking.find(filter).sort(sort).skip(skip).limit(Number(limit)),
      Booking.countDocuments(filter)
    ]);

    res.json({ success: true, data, total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET BOOKING BY CODE ──────────────────────────────────────────
app.get('/api/v1/bookings/:bookingCode', async (req, res) => {
  try {
    const booking = await Booking.findOne({ bookingCode: req.params.bookingCode });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    res.json({ success: true, data: booking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── UPDATE BOOKING ───────────────────────────────────────────────
app.put('/api/v1/bookings/:bookingCode', async (req, res) => {
  try {
    const booking = await Booking.findOneAndUpdate(
      { bookingCode: req.params.bookingCode },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    res.json({ success: true, data: booking });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── UPDATE STATUS ────────────────────────────────────────────────
app.patch('/api/v1/bookings/:bookingCode/status', async (req, res) => {
  try {
    const { status } = req.body;
    const booking = await Booking.findOneAndUpdate(
      { bookingCode: req.params.bookingCode },
      { $set: { status } },
      { new: true }
    );
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    res.json({ success: true, data: booking });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── ADD ROOM TO BOOKING ──────────────────────────────────────────
app.post('/api/v1/bookings/:bookingCode/rooms', async (req, res) => {
  try {
    const booking = await Booking.findOne({ bookingCode: req.params.bookingCode });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    booking.hotel.rooms.push(req.body);
    booking.payment.totalAmount = booking.hotel.rooms.reduce((sum, r) => sum + (r.totalPrice || 0), 0);
    booking.totalGuests = booking.hotel.rooms.reduce((sum, r) => sum + (r.numOccupants || 1), 0);
    await booking.save();

    res.json({ success: true, data: booking });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── CANCEL BOOKING ───────────────────────────────────────────────
app.delete('/api/v1/bookings/:bookingCode', async (req, res) => {
  try {
    const booking = await Booking.findOneAndUpdate(
      { bookingCode: req.params.bookingCode },
      { $set: { status: 'cancelled', 'payment.status': 'refunded' } },
      { new: true }
    );
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    res.json({ success: true, data: booking, message: 'Booking cancelled' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET BOOKINGS BY FAMILY ───────────────────────────────────────
app.get('/api/v1/bookings/family/:familyId', async (req, res) => {
  try {
    const bookings = await Booking.find({ familyId: req.params.familyId }).sort({ 'hotel.checkIn': 1 });
    res.json({ success: true, data: bookings, familyId: req.params.familyId, count: bookings.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET GUEST BOOKING HISTORY ────────────────────────────────────
app.get('/api/v1/bookings/guest/:guestCode', async (req, res) => {
  try {
    const bookings = await Booking.find({
      $or: [
        { 'primaryGuest.guestCode': req.params.guestCode },
        { 'hotel.rooms.guestCode': req.params.guestCode }
      ]
    }).sort({ 'hotel.checkIn': -1 });
    res.json({ success: true, data: bookings, count: bookings.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── MIGRATION ENDPOINT: Bulk create consolidated bookings ───────
app.post('/api/v1/bookings/migrate/bulk', async (req, res) => {
  try {
    const { bookings: bookingDocs, mode = 'api' } = req.body;
    const results = { created: 0, failed: 0, errors: [] };

    for (const doc of bookingDocs) {
      try {
        doc.migration = {
          ...doc.migration,
          migratedFrom: 'legacy_hotel_system',
          migratedAt: new Date(),
          migrationMode: mode
        };
        const booking = new Booking(doc);
        await booking.save();
        results.created++;
      } catch (err) {
        results.failed++;
        results.errors.push({ bookingCode: doc.bookingCode, error: err.message });
      }
    }

    res.json({ success: true, data: results });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── STATS / DASHBOARD ───────────────────────────────────────────
app.get('/api/v1/bookings/stats/summary', async (req, res) => {
  try {
    const [total, byStatus, byType, totalRevenue, migrated, multiRoom] = await Promise.all([
      Booking.countDocuments(),
      Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Booking.aggregate([{ $group: { _id: '$bookingType', count: { $sum: 1 } } }]),
      Booking.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$payment.totalAmount' } } }
      ]),
      Booking.countDocuments({ 'migration.migratedFrom': { $exists: true } }),
      Booking.aggregate([
        { $match: { bookingType: 'hotel' } },
        { $project: { roomCount: { $size: '$hotel.rooms' } } },
        { $match: { roomCount: { $gt: 1 } } },
        { $count: 'multiRoom' }
      ])
    ]);

    res.json({
      success: true,
      data: {
        totalBookings: total,
        byStatus: Object.fromEntries(byStatus.map(s => [s._id, s.count])),
        byType: Object.fromEntries(byType.map(t => [t._id, t.count])),
        totalRevenue: totalRevenue[0]?.total || 0,
        migratedBookings: migrated,
        multiRoomBookings: multiRoom[0]?.multiRoom || 0
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n📋 Booking Microservice running on port ${PORT}`);
  console.log(`   API: http://localhost:${PORT}/api/v1/bookings\n`);
});

module.exports = app;
