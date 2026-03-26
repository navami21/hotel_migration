const express = require('express');
const mongoose = require('mongoose');
const { GuestSchema } = require('../../models/schemas');

const app = express();
const PORT = process.env.GUEST_SERVICE_PORT || 4002;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/modern_travel';

app.use(express.json());

let Guest;
mongoose.connect(MONGO_URI).then(() => {
  Guest = mongoose.model('Guest', GuestSchema);
  console.log('👤 Guest Service connected to MongoDB');
}).catch(err => console.error('MongoDB connection error:', err));

// ─── HEALTH CHECK ─────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ service: 'guest-service', status: 'healthy', timestamp: new Date() }));

// ─── CREATE GUEST ─────────────────────────────────────────────────
app.post('/api/v1/guests', async (req, res) => {
  try {
    const guest = new Guest(req.body);
    await guest.save();
    res.status(201).json({ success: true, data: guest });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Guest with this code already exists' });
    res.status(400).json({ error: err.message });
  }
});

// ─── GET ALL GUESTS ───────────────────────────────────────────────
app.get('/api/v1/guests', async (req, res) => {
  try {
    const { familyId, search, nationality, page = 1, limit = 20 } = req.query;
    const filter = { isActive: true };

    if (familyId) filter['family.familyId'] = familyId;
    if (nationality) filter['profile.nationality'] = new RegExp(nationality, 'i');
    if (search) filter.$or = [
      { 'profile.firstName': new RegExp(search, 'i') },
      { 'profile.lastName': new RegExp(search, 'i') },
      { 'profile.email': new RegExp(search, 'i') }
    ];

    const skip = (Number(page) - 1) * Number(limit);
    const [data, total] = await Promise.all([
      Guest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      Guest.countDocuments(filter)
    ]);

    res.json({ success: true, data, total, page: Number(page), limit: Number(limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET GUEST BY CODE ────────────────────────────────────────────
app.get('/api/v1/guests/:guestCode', async (req, res) => {
  try {
    const guest = await Guest.findOne({ guestCode: req.params.guestCode });
    if (!guest) return res.status(404).json({ error: 'Guest not found' });
    res.json({ success: true, data: guest });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── UPDATE GUEST ─────────────────────────────────────────────────
app.put('/api/v1/guests/:guestCode', async (req, res) => {
  try {
    const guest = await Guest.findOneAndUpdate(
      { guestCode: req.params.guestCode },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!guest) return res.status(404).json({ error: 'Guest not found' });
    res.json({ success: true, data: guest });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── DELETE GUEST (soft) ──────────────────────────────────────────
app.delete('/api/v1/guests/:guestCode', async (req, res) => {
  try {
    const guest = await Guest.findOneAndUpdate(
      { guestCode: req.params.guestCode },
      { $set: { isActive: false } },
      { new: true }
    );
    if (!guest) return res.status(404).json({ error: 'Guest not found' });
    res.json({ success: true, message: 'Guest deactivated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── GET FAMILY MEMBERS ───────────────────────────────────────────
app.get('/api/v1/guests/family/:familyId', async (req, res) => {
  try {
    const members = await Guest.find({ 'family.familyId': req.params.familyId, isActive: true })
      .sort({ 'profile.dateOfBirth': 1 });
    res.json({ success: true, data: members, familyId: req.params.familyId, count: members.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── BULK UPSERT (for migration) ─────────────────────────────────
app.post('/api/v1/guests/bulk', async (req, res) => {
  try {
    const { guests } = req.body;
    const results = [];
    for (const guestData of guests) {
      const result = await Guest.findOneAndUpdate(
        { guestCode: guestData.guestCode },
        { $set: guestData },
        { upsert: true, new: true, runValidators: true }
      );
      results.push({ guestCode: result.guestCode, status: 'upserted' });
    }
    res.json({ success: true, data: results, count: results.length });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── STATS ────────────────────────────────────────────────────────
app.get('/api/v1/guests/stats/summary', async (req, res) => {
  try {
    const [total, families, nationalities] = await Promise.all([
      Guest.countDocuments({ isActive: true }),
      Guest.distinct('family.familyId', { 'family.familyId': { $ne: null }, isActive: true }),
      Guest.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: '$profile.nationality', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ])
    ]);
    res.json({ success: true, data: { totalGuests: total, totalFamilies: families.length, nationalities } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n👤 Guest Microservice running on port ${PORT}`);
  console.log(`   API: http://localhost:${PORT}/api/v1/guests\n`);
});

module.exports = app;
