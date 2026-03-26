/**
 * ═══════════════════════════════════════════════════════════════════
 * MIGRATION MODE 2: DB-TO-DB MODE
 * ═══════════════════════════════════════════════════════════════════
 * 
 * Flow: Legacy SQL DB → Extract → Transform → Direct MongoDB Insert
 * 
 * This mode writes directly to MongoDB, bypassing the API layer:
 * ✅ Much faster than API mode (no HTTP overhead)
 * ✅ Can handle larger datasets efficiently
 * ✅ Bulk insert operations with MongoDB
 * ⚠️  Bypasses API validation/business rules
 * ⚠️  No API-triggered side effects fire
 * ⚠️  Requires direct MongoDB access
 */

const mongoose = require('mongoose');
const { runFullExtractAndTransform } = require('./transform');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/modern_travel';

// ─── MODELS ───────────────────────────────────────────────────────

const { HotelSchema, GuestSchema, BookingSchema } = require('../modern-app/models/schemas');

// ─── LOAD PHASE ───────────────────────────────────────────────────

async function loadHotelsToDB(Hotel, hotels) {
  console.log('\n📤 Loading hotels directly to MongoDB...');
  let success = 0, failed = 0;

  const bulkOps = hotels.map(hotel => ({
    updateOne: {
      filter: { hotelCode: hotel.hotelCode },
      update: { $set: hotel },
      upsert: true
    }
  }));

  try {
    const result = await Hotel.bulkWrite(bulkOps, { ordered: false });
    success = result.upsertedCount + result.modifiedCount;
    console.log(`   ✅ Hotels: ${success} upserted (${result.upsertedCount} new, ${result.modifiedCount} updated)`);
  } catch (err) {
    // Partial success possible with ordered: false
    success = err.result?.nUpserted || 0;
    failed = hotels.length - success;
    console.log(`   ⚠️  Hotels: ${success} success, ${failed} failed - ${err.message}`);
  }

  return { success, failed };
}

async function loadGuestsToDB(Guest, guests) {
  console.log('\n📤 Loading guests directly to MongoDB...');
  let success = 0, failed = 0;

  // Batch processing for large datasets
  const batchSize = 100;
  for (let i = 0; i < guests.length; i += batchSize) {
    const batch = guests.slice(i, i + batchSize);

    const bulkOps = batch.map(guest => ({
      updateOne: {
        filter: { guestCode: guest.guestCode },
        update: { $set: guest },
        upsert: true
      }
    }));

    try {
      const result = await Guest.bulkWrite(bulkOps, { ordered: false });
      success += result.upsertedCount + result.modifiedCount;
    } catch (err) {
      success += err.result?.nUpserted || 0;
      failed += batch.length - (err.result?.nUpserted || 0);
    }

    if ((i + batchSize) % 300 === 0 || i + batchSize >= guests.length) {
      process.stdout.write(`\r   Processing guests: ${Math.min(i + batchSize, guests.length)}/${guests.length}`);
    }
  }

  console.log(`\n   ✅ Guests: ${success} loaded, ${failed} failed`);
  return { success, failed };
}

async function loadBookingsToDB(Booking, bookings) {
  console.log('\n📤 Loading bookings directly to MongoDB...');
  let success = 0, failed = 0;
  const errors = [];

  // Set migration mode
  bookings.forEach(b => {
    b.migration.migrationMode = 'db_to_db';
  });

  const batchSize = 50;
  for (let i = 0; i < bookings.length; i += batchSize) {
    const batch = bookings.slice(i, i + batchSize);

    try {
      // Use insertMany with ordered: false for best performance
      const result = await Booking.insertMany(batch, { ordered: false });
      success += result.length;
    } catch (err) {
      // With ordered: false, some may have succeeded
      if (err.insertedDocs) {
        success += err.insertedDocs.length;
      }

      // Try individual inserts for failed ones
      const insertedCodes = new Set((err.insertedDocs || []).map(d => d.bookingCode));
      for (const booking of batch) {
        if (!insertedCodes.has(booking.bookingCode)) {
          try {
            // Try upsert for duplicates
            await Booking.findOneAndUpdate(
              { bookingCode: booking.bookingCode },
              { $set: booking },
              { upsert: true, new: true }
            );
            success++;
          } catch (innerErr) {
            failed++;
            errors.push({ bookingCode: booking.bookingCode, error: innerErr.message });
          }
        }
      }
    }

    if ((i + batchSize) % 100 === 0 || i + batchSize >= bookings.length) {
      process.stdout.write(`\r   Processing bookings: ${Math.min(i + batchSize, bookings.length)}/${bookings.length}`);
    }
  }

  console.log(`\n   ✅ Bookings: ${success} loaded, ${failed} failed`);
  if (errors.length > 0) {
    console.log(`   ⚠️  ${errors.length} errors (see migration-db-errors.json)`);
    const fs = require('fs');
    fs.writeFileSync('migration-db-errors.json', JSON.stringify(errors, null, 2));
  }
  return { success, failed, errors };
}

// ─── VERIFY ───────────────────────────────────────────────────────

async function verifyMigration(Hotel, Guest, Booking, expectedStats) {
  console.log('\n🔍 Verifying migration...');

  const [hotelCount, guestCount, bookingCount, migratedCount, multiRoomCount] = await Promise.all([
    Hotel.countDocuments(),
    Guest.countDocuments(),
    Booking.countDocuments(),
    Booking.countDocuments({ 'migration.migratedFrom': 'legacy_hotel_system' }),
    Booking.countDocuments({ $expr: { $gt: [{ $size: '$hotel.rooms' }, 1] } })
  ]);

  // Sample a consolidated booking
  const sampleMultiRoom = await Booking.findOne({
    $expr: { $gt: [{ $size: '$hotel.rooms' }, 1] }
  });

  const checks = [
    { check: 'Hotels in MongoDB', expected: expectedStats.hotels, actual: hotelCount, pass: hotelCount >= expectedStats.hotels },
    { check: 'Guests in MongoDB', expected: expectedStats.guests, actual: guestCount, pass: guestCount >= expectedStats.guests },
    { check: 'Consolidated bookings', expected: expectedStats.totalConsolidatedBookings, actual: bookingCount, pass: bookingCount >= expectedStats.totalConsolidatedBookings },
    { check: 'Migrated flag set', expected: expectedStats.totalConsolidatedBookings, actual: migratedCount, pass: migratedCount >= expectedStats.totalConsolidatedBookings },
    { check: 'Multi-room bookings', expected: `>= ${expectedStats.familyConsolidations}`, actual: multiRoomCount, pass: multiRoomCount >= expectedStats.familyConsolidations }
  ];

  console.log('\n   Verification Results:');
  for (const c of checks) {
    const icon = c.pass ? '✅' : '❌';
    console.log(`   ${icon} ${c.check}: expected ${c.expected}, got ${c.actual}`);
  }

  if (sampleMultiRoom) {
    console.log('\n   📋 Sample consolidated booking:');
    console.log(`      Code: ${sampleMultiRoom.bookingCode}`);
    console.log(`      Family: ${sampleMultiRoom.familyId}`);
    console.log(`      Hotel: ${sampleMultiRoom.hotel.hotelName}`);
    console.log(`      Rooms: ${sampleMultiRoom.hotel.rooms.length}`);
    sampleMultiRoom.hotel.rooms.forEach((r, i) => {
      console.log(`        Room ${i + 1}: ${r.roomTypeName} #${r.roomNumber} — ${r.guestName} (₹${r.totalPrice})`);
    });
    console.log(`      Total: ₹${sampleMultiRoom.payment.totalAmount}`);
    console.log(`      Legacy refs: ${sampleMultiRoom.migration.legacyBookingRefs.join(', ')}`);
  }

  return checks;
}

// ─── MAIN ─────────────────────────────────────────────────────────

async function main() {
  console.log('═══════════════════════════════════════════════════════');
  console.log(' MIGRATION MODE: DB-TO-DB');
  console.log(' Legacy Hotel SQL → Modern Travel MongoDB (Direct)');
  console.log('═══════════════════════════════════════════════════════');

  const startTime = Date.now();

  // Step 1: Extract & Transform
  const { hotels, guests, bookings, stats } = await runFullExtractAndTransform();

  // Step 2: Connect to MongoDB
  console.log(`\n🔌 Connecting to MongoDB at ${MONGO_URI}...`);
  try {
    await mongoose.connect(MONGO_URI);
    console.log('   ✅ Connected to MongoDB');
  } catch (err) {
    console.error(`\n❌ Cannot connect to MongoDB at ${MONGO_URI}`);
    console.error('   Make sure MongoDB is running: mongod --dbpath /data/db');
    process.exit(1);
  }

  // Register models
  const Hotel = mongoose.model('Hotel', HotelSchema);
  const Guest = mongoose.model('Guest', GuestSchema);
  const Booking = mongoose.model('Booking', BookingSchema);

  // Step 3: Optional - clear existing migrated data
  if (process.argv.includes('--clean')) {
    console.log('\n🧹 Cleaning existing migrated data...');
    await Booking.deleteMany({ 'migration.migratedFrom': 'legacy_hotel_system', 'migration.migrationMode': 'db_to_db' });
    console.log('   ✅ Cleaned');
  }

  // Step 4: Load directly to MongoDB
  console.log('\n📤 ═══════════════════════════════════════════════════');
  console.log('   LOAD PHASE (Direct MongoDB Insert)');
  console.log('   ═══════════════════════════════════════════════════');

  const hotelResult = await loadHotelsToDB(Hotel, hotels);
  const guestResult = await loadGuestsToDB(Guest, guests);
  const bookingResult = await loadBookingsToDB(Booking, bookings);

  // Step 5: Create indexes
  console.log('\n📇 Ensuring indexes...');
  await Hotel.createIndexes();
  await Guest.createIndexes();
  await Booking.createIndexes();
  console.log('   ✅ Indexes created');

  // Step 6: Verify
  const checks = await verifyMigration(Hotel, Guest, Booking, {
    hotels: hotels.length,
    guests: guests.length,
    ...stats
  });

  // Summary
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('\n═══════════════════════════════════════════════════════');
  console.log(' MIGRATION COMPLETE (DB-TO-DB MODE)');
  console.log('═══════════════════════════════════════════════════════');
  console.log(`   Time elapsed:    ${elapsed}s`);
  console.log(`   Hotels:          ${hotelResult.success} loaded`);
  console.log(`   Guests:          ${guestResult.success} loaded`);
  console.log(`   Bookings:        ${bookingResult.success} loaded`);
  console.log(`   Consolidation:   ${stats.totalLegacyBookings} legacy → ${stats.totalConsolidatedBookings} modern`);
  console.log(`   Family merges:   ${stats.familyConsolidations}`);
  console.log(`   Total errors:    ${hotelResult.failed + guestResult.failed + bookingResult.failed}`);
  console.log('═══════════════════════════════════════════════════════\n');

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Migration failed:', err);
  await mongoose.disconnect();
  process.exit(1);
});
