/**
 * SHARED TRANSFORM MODULE
 * Extracts from legacy MySQL, transforms with family consolidation.
 */

const mysql = require('mysql2/promise');
const path = require('path');

// MySQL config — same as legacy app
const dbConfig = require(path.join(__dirname, '..', 'legacy-app', 'db-config'));

async function openLegacyDB() {
  const pool = mysql.createPool(dbConfig);
  // Verify connection
  const conn = await pool.getConnection();
  console.log(`   Connected to MySQL: ${dbConfig.database}`);
  conn.release();
  return pool;
}

async function extractHotels(pool) {
  const [hotels] = await pool.query('SELECT * FROM hotels');
  const [roomTypes] = await pool.query('SELECT * FROM room_types');
  const byHotel = {};
  for (const rt of roomTypes) { (byHotel[rt.hotel_id] = byHotel[rt.hotel_id] || []).push(rt); }
  return hotels.map(h => ({ ...h, room_types: byHotel[h.hotel_id] || [] }));
}

async function extractGuests(pool) {
  const [guests] = await pool.query('SELECT * FROM guests');
  return guests;
}

async function extractBookingsWithDetails(pool) {
  const [bookings] = await pool.query(`
    SELECT b.*, g.first_name, g.last_name, g.email as guest_email, g.phone as guest_phone,
      g.passport_number, g.nationality, g.date_of_birth, g.family_id,
      h.name as hotel_name, h.city, h.country, h.star_rating,
      rt.type_name as room_type, rt.price_per_night, rt.max_occupancy, rt.room_type_id,
      p.amount as payment_amount, p.payment_method, p.payment_status, p.transaction_id, p.paid_at
    FROM bookings b
    JOIN guests g ON b.guest_id = g.guest_id
    JOIN hotels h ON b.hotel_id = h.hotel_id
    JOIN room_types rt ON b.room_type_id = rt.room_type_id
    LEFT JOIN payments p ON b.booking_id = p.booking_id
    ORDER BY g.family_id, h.hotel_id, b.check_in
  `);
  return bookings;
}

// ─── TRANSFORM ─────────────────────────────────────────────────

function generateAmenities(stars) {
  const base = ['wifi','parking','restaurant'];
  if (stars >= 3) base.push('room_service','laundry');
  if (stars >= 4) base.push('pool','gym','spa','concierge');
  if (stars >= 5) base.push('bar','business_center','valet','airport_shuttle');
  return base;
}

function formatDate(d) {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d).split('T')[0];
}

function transformHotel(h) {
  return {
    hotelCode: `HTL-${String(h.hotel_id).padStart(4,'0')}`,
    name: h.name, type: 'hotel', starRating: h.star_rating,
    location: { address: h.address, city: h.city, country: h.country, coordinates: { lat: 0, lng: 0 } },
    contact: { phone: h.phone, email: h.email },
    amenities: generateAmenities(h.star_rating),
    roomTypes: (h.room_types || []).map(rt => ({
      roomTypeCode: `RT-${String(rt.room_type_id).padStart(4,'0')}`,
      name: rt.type_name, description: rt.description, maxOccupancy: rt.max_occupancy,
      bedType: rt.type_name === 'Suite' ? 'King' : rt.type_name === 'Family Room' ? 'Twin + Sofa' : 'Queen',
      amenities: ['wifi','ac','tv'],
      pricing: { basePrice: Number(rt.price_per_night), currency: 'INR' },
      totalInventory: rt.total_rooms
    })),
    policies: { checkInTime: '14:00', checkOutTime: '11:00', cancellationPolicy: 'Free cancellation up to 24 hours before check-in' },
    isActive: true, legacyHotelId: h.hotel_id
  };
}

function transformGuest(g) {
  return {
    guestCode: `GST-${String(g.guest_id).padStart(5,'0')}`,
    profile: {
      firstName: g.first_name, lastName: g.last_name, email: g.email, phone: g.phone,
      dateOfBirth: g.date_of_birth ? new Date(g.date_of_birth) : null,
      nationality: g.nationality, passportNumber: g.passport_number
    },
    family: { familyId: g.family_id || null, relationship: g.family_id ? 'member' : null },
    preferences: {},
    loyaltyProgram: { tier: 'bronze', points: 0 },
    isActive: true, legacyGuestId: g.guest_id
  };
}

/**
 * CORE: Consolidate family bookings
 * Groups by family_id + hotel_id + check_in + check_out
 * Multiple single-room bookings → one multi-room booking
 */
function transformAndConsolidateBookings(legacyBookings) {
  const groups = {};
  for (const b of legacyBookings) {
    const ciStr = formatDate(b.check_in);
    const coStr = formatDate(b.check_out);
    const key = b.family_id
      ? `${b.family_id}|${b.hotel_id}|${ciStr}|${coStr}`
      : `SOLO|${b.booking_id}`;
    (groups[key] = groups[key] || []).push(b);
  }

  const consolidated = [];
  let consolidatedCount = 0, idx = 0;
  const statusPri = { checked_in: 4, confirmed: 3, checked_out: 2, cancelled: 1 };

  for (const [, bookings] of Object.entries(groups)) {
    idx++;
    const primary = bookings[0];
    const isMulti = bookings.length > 1;
    if (isMulti) consolidatedCount++;

    const bestStatus = bookings.reduce((best, b) =>
      (statusPri[b.status]||0) > (statusPri[best]||0) ? b.status : best, bookings[0].status);

    const rooms = bookings.map(b => ({
      roomTypeCode: `RT-${String(b.room_type_id).padStart(4,'0')}`,
      roomTypeName: b.room_type, roomNumber: b.room_number,
      guestCode: `GST-${String(b.guest_id).padStart(5,'0')}`,
      guestName: `${b.first_name} ${b.last_name}`,
      numOccupants: b.num_guests,
      pricePerNight: Number(b.price_per_night),
      totalPrice: Number(b.total_amount),
      specialRequests: b.special_requests || null,
      legacyBookingId: b.booking_id,
      legacyBookingRef: b.booking_reference
    }));

    const totalAmount = bookings.reduce((s,b) => s + Number(b.payment_amount || b.total_amount), 0);
    const transactions = bookings.filter(b => b.transaction_id).map(b => ({
      transactionId: b.transaction_id,
      amount: Number(b.payment_amount || b.total_amount),
      method: b.payment_method || 'credit_card',
      status: b.payment_status || 'completed',
      processedAt: b.paid_at ? new Date(b.paid_at) : new Date()
    }));

    const ci = new Date(primary.check_in), co = new Date(primary.check_out);
    const nights = Math.ceil((co - ci) / (1000 * 60 * 60 * 24));

    consolidated.push({
      bookingCode: `MBK-${String(idx).padStart(6,'0')}`,
      bookingType: 'hotel', status: bestStatus,
      primaryGuest: {
        guestCode: `GST-${String(primary.guest_id).padStart(5,'0')}`,
        firstName: primary.first_name, lastName: primary.last_name,
        email: primary.guest_email, phone: primary.guest_phone
      },
      familyId: primary.family_id || null,
      groupName: primary.family_id ? `${primary.last_name} Family` : null,
      totalGuests: rooms.reduce((s, r) => s + r.numOccupants, 0),
      hotel: {
        hotelCode: `HTL-${String(primary.hotel_id).padStart(4,'0')}`,
        hotelName: primary.hotel_name, city: primary.city, country: primary.country,
        checkIn: ci, checkOut: co, nights, rooms
      },
      flights: [],
      payment: {
        totalAmount, currency: 'INR',
        status: bestStatus === 'cancelled' ? 'refunded' : 'paid',
        transactions
      },
      migration: {
        migratedFrom: 'legacy_hotel_system', migratedAt: new Date(), migrationMode: null,
        legacyBookingIds: bookings.map(b => b.booking_id),
        legacyBookingRefs: bookings.map(b => b.booking_reference),
        consolidatedFromCount: bookings.length
      }
    });
  }

  return {
    bookings: consolidated,
    stats: {
      totalLegacyBookings: legacyBookings.length,
      totalConsolidatedBookings: consolidated.length,
      familyConsolidations: consolidatedCount,
      soloBookings: consolidated.length - consolidatedCount
    }
  };
}

async function runFullExtractAndTransform() {
  console.log('\n🔄 ═══════════════════════════════════════════════════');
  console.log('   EXTRACT & TRANSFORM PHASE');
  console.log('   ═══════════════════════════════════════════════════\n');

  const pool = await openLegacyDB();

  console.log('📥 Extracting from legacy MySQL database...');
  const legacyHotels = await extractHotels(pool);
  const legacyGuests = await extractGuests(pool);
  const legacyBookings = await extractBookingsWithDetails(pool);
  console.log(`   Hotels: ${legacyHotels.length} | Guests: ${legacyGuests.length} | Bookings: ${legacyBookings.length}`);

  console.log('\n🔧 Transforming data...');
  const hotels = legacyHotels.map(transformHotel);
  const guests = legacyGuests.map(transformGuest);
  const { bookings, stats } = transformAndConsolidateBookings(legacyBookings);

  console.log(`   Hotels: ${hotels.length} | Guests: ${guests.length}`);
  console.log(`   Bookings consolidated: ${stats.totalLegacyBookings} → ${stats.totalConsolidatedBookings}`);
  console.log(`   ├─ Family consolidations: ${stats.familyConsolidations}`);
  console.log(`   └─ Solo bookings:         ${stats.soloBookings}`);

  await pool.end();
  return { hotels, guests, bookings, stats };
}

module.exports = {
  openLegacyDB, extractHotels, extractGuests, extractBookingsWithDetails,
  transformHotel, transformGuest, transformAndConsolidateBookings, runFullExtractAndTransform
};
