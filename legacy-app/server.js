const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');
const dbConfig = require('./db-config');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── MySQL Connection Pool ────────────────────────────────────────
let pool;

async function initDB() {
  pool = mysql.createPool(dbConfig);
  // Test connection
  const conn = await pool.getConnection();
  console.log('✅ Connected to MySQL:', dbConfig.database);
  conn.release();
}

// ─── API ROUTES ───────────────────────────────────────────────────

// --- Hotels ---
app.get('/api/hotels', async (req, res) => {
  try {
    const { city, star_rating, page = 1, limit = 20 } = req.query;
    let query = 'SELECT * FROM hotels WHERE 1=1';
    const params = [];
    if (city) { query += ' AND city LIKE ?'; params.push(`%${city}%`); }
    if (star_rating) { query += ' AND star_rating = ?'; params.push(Number(star_rating)); }

    const [[{ total }]] = await pool.query(query.replace('SELECT *', 'SELECT COUNT(*) as total'), params);
    const offset = (Number(page) - 1) * Number(limit);
    query += ' ORDER BY hotel_id LIMIT ? OFFSET ?';
    params.push(Number(limit), offset);
    const [data] = await pool.query(query, params);

    res.json({ data, total, page: Number(page), limit: Number(limit) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/hotels/:id', async (req, res) => {
  try {
    const [[hotel]] = await pool.query('SELECT * FROM hotels WHERE hotel_id = ?', [req.params.id]);
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    const [room_types] = await pool.query('SELECT * FROM room_types WHERE hotel_id = ?', [req.params.id]);
    res.json({ ...hotel, room_types });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/hotels', async (req, res) => {
  try {
    const { name, city, country, address, star_rating, phone, email } = req.body;
    const [result] = await pool.query(
      'INSERT INTO hotels (name,city,country,address,star_rating,phone,email) VALUES (?,?,?,?,?,?,?)',
      [name, city, country, address, star_rating, phone, email]
    );
    res.status(201).json({ hotel_id: result.insertId });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// --- Room Types ---
app.get('/api/hotels/:hotelId/room-types', async (req, res) => {
  try {
    const [data] = await pool.query('SELECT * FROM room_types WHERE hotel_id = ?', [req.params.hotelId]);
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/room-types', async (req, res) => {
  try {
    const { hotel_id, type_name, description, max_occupancy, price_per_night, total_rooms } = req.body;
    const [result] = await pool.query(
      'INSERT INTO room_types (hotel_id,type_name,description,max_occupancy,price_per_night,total_rooms) VALUES (?,?,?,?,?,?)',
      [hotel_id, type_name, description, max_occupancy, price_per_night, total_rooms]
    );
    res.status(201).json({ room_type_id: result.insertId });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// --- Guests ---
app.get('/api/guests', async (req, res) => {
  try {
    const { family_id, search, page = 1, limit = 20 } = req.query;
    let query = 'SELECT * FROM guests WHERE 1=1';
    const params = [];
    if (family_id) { query += ' AND family_id = ?'; params.push(family_id); }
    if (search) { query += ' AND (first_name LIKE ? OR last_name LIKE ? OR email LIKE ?)'; params.push(`%${search}%`,`%${search}%`,`%${search}%`); }

    const [[{ total }]] = await pool.query(query.replace('SELECT *', 'SELECT COUNT(*) as total'), params);
    const offset = (Number(page) - 1) * Number(limit);
    query += ' ORDER BY guest_id LIMIT ? OFFSET ?';
    params.push(Number(limit), offset);
    const [data] = await pool.query(query, params);

    res.json({ data, total, page: Number(page), limit: Number(limit) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/guests/:id', async (req, res) => {
  try {
    const [[guest]] = await pool.query('SELECT * FROM guests WHERE guest_id = ?', [req.params.id]);
    if (!guest) return res.status(404).json({ error: 'Guest not found' });
    res.json(guest);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/guests', async (req, res) => {
  try {
    const { first_name, last_name, email, phone, passport_number, nationality, date_of_birth, family_id } = req.body;
    const [result] = await pool.query(
      'INSERT INTO guests (first_name,last_name,email,phone,passport_number,nationality,date_of_birth,family_id) VALUES (?,?,?,?,?,?,?,?)',
      [first_name, last_name, email, phone, passport_number, nationality, date_of_birth, family_id]
    );
    res.status(201).json({ guest_id: result.insertId });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// --- Bookings ---
app.get('/api/bookings', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 15;
    const offset = (page - 1) * limit;

    const [rows] = await pool.query(
      `SELECT 
        b.*, g.first_name, g.last_name, g.email as guest_email, g.family_id,
        h.name as hotel_name, h.city,
        rt.type_name as room_type, rt.price_per_night
      FROM bookings b
      JOIN guests g ON b.guest_id = g.guest_id
      JOIN hotels h ON b.hotel_id = h.hotel_id
      JOIN room_types rt ON b.room_type_id = rt.room_type_id
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM bookings`
    );

    res.json({
      data: rows,
      total,
      page,
      limit
    });

  } catch (err) {
    console.error('Error fetching bookings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/bookings/:id', async (req, res) => {
  try {
    const [[booking]] = await pool.query(`
      SELECT b.*, g.first_name, g.last_name, g.email as guest_email, g.phone as guest_phone,
             g.family_id, g.passport_number, g.nationality,
             h.name as hotel_name, h.city, h.country, h.address as hotel_address,
             rt.type_name as room_type, rt.price_per_night, rt.max_occupancy
      FROM bookings b
      JOIN guests g ON b.guest_id = g.guest_id
      JOIN hotels h ON b.hotel_id = h.hotel_id
      JOIN room_types rt ON b.room_type_id = rt.room_type_id
      WHERE b.booking_id = ?
    `, [req.params.id]);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    const [[payment]] = await pool.query('SELECT * FROM payments WHERE booking_id = ?', [req.params.id]);
    res.json({ ...booking, payment: payment || null });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/bookings', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { guest_id, hotel_id, room_type_id, room_number, check_in, check_out, num_guests, total_amount, special_requests } = req.body;
    const ref = 'LBK' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2,6).toUpperCase();

    const [bResult] = await conn.query(
      `INSERT INTO bookings (guest_id,hotel_id,room_type_id,room_number,check_in,check_out,num_guests,total_amount,booking_reference,special_requests)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [guest_id, hotel_id, room_type_id, room_number, check_in, check_out, num_guests, total_amount, ref, special_requests]
    );

    const txnId = 'TXN' + Date.now().toString(36).toUpperCase();
    await conn.query(
      'INSERT INTO payments (booking_id,amount,payment_method,payment_status,transaction_id) VALUES (?,?,?,?,?)',
      [bResult.insertId, total_amount, 'credit_card', 'completed', txnId]
    );

    await conn.commit();
    res.status(201).json({ booking_id: bResult.insertId, booking_reference: ref });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ error: err.message });
  } finally {
    conn.release();
  }
});

app.put('/api/bookings/:id/status', async (req, res) => {
  try {
    const [result] = await pool.query('UPDATE bookings SET status = ? WHERE booking_id = ?', [req.body.status, req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Booking not found' });
    res.json({ success: true });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// --- Payments ---
app.get('/api/payments/:bookingId', async (req, res) => {
  try {
    const [[payment]] = await pool.query('SELECT * FROM payments WHERE booking_id = ?', [req.params.bookingId]);
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    res.json(payment);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Stats / Dashboard ---
app.get('/api/stats', async (req, res) => {
  try {
    const [[{ totalBookings }]] = await pool.query('SELECT COUNT(*) as totalBookings FROM bookings');
    const [[{ totalGuests }]] = await pool.query('SELECT COUNT(*) as totalGuests FROM guests');
    const [[{ totalRevenue }]] = await pool.query("SELECT COALESCE(SUM(total_amount),0) as totalRevenue FROM bookings WHERE status != 'cancelled'");
    const [[{ totalHotels }]] = await pool.query('SELECT COUNT(*) as totalHotels FROM hotels');
    const [statusBreakdown] = await pool.query('SELECT status, COUNT(*) as count FROM bookings GROUP BY status');
    res.json({ totalBookings, totalGuests, totalRevenue: Number(totalRevenue), totalHotels, statusBreakdown });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Export all (for migration) ---
app.get('/api/export/all', async (req, res) => {
  try {
    const [hotels] = await pool.query('SELECT * FROM hotels');
    const [roomTypes] = await pool.query('SELECT * FROM room_types');
    const [guests] = await pool.query('SELECT * FROM guests');
    const [bookings] = await pool.query(`
      SELECT b.*, g.first_name, g.last_name, g.email as guest_email, g.family_id, g.phone as guest_phone,
             g.passport_number, g.nationality, g.date_of_birth,
             h.name as hotel_name, h.city, h.country, h.star_rating,
             rt.type_name as room_type, rt.price_per_night, rt.max_occupancy, rt.room_type_id as rt_id,
             p.amount as payment_amount, p.payment_method, p.payment_status, p.transaction_id, p.paid_at
      FROM bookings b
      JOIN guests g ON b.guest_id = g.guest_id
      JOIN hotels h ON b.hotel_id = h.hotel_id
      JOIN room_types rt ON b.room_type_id = rt.room_type_id
      LEFT JOIN payments p ON b.booking_id = p.booking_id
      ORDER BY g.family_id, b.check_in
    `);
    res.json({ hotels, roomTypes, guests, bookings });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Serve React frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── START ────────────────────────────────────────────────────────
initDB().then(() => {
  app.listen(PORT, () => {
    console.log(`\n🏨 Legacy Hotel Booking System running at http://localhost:${PORT}`);
    console.log(`   API:       http://localhost:${PORT}/api`);
    console.log(`   Database:  MySQL → ${dbConfig.database}`);
    console.log(`   Dashboard: http://localhost:${PORT}\n`);
  });
}).catch(err => {
  console.error('❌ Failed to connect to MySQL:', err.message);
  console.error('   Make sure MySQL is running and update legacy-app/db-config.js');
  process.exit(1);
});
