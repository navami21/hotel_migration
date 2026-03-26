/**
 * ═══════════════════════════════════════════════════════════════════
 * MIGRATION MODE 1: API MODE
 * ═══════════════════════════════════════════════════════════════════
 * 
 * Flow: Legacy SQL DB → Extract → Transform → Call Modern REST APIs → Load
 * 
 * This mode uses the modern app's APIs to load data, which means:
 * ✅ All business logic/validation in the service layer is applied
 * ✅ Any API-triggered side effects (notifications, audit logs) fire
 * ✅ Data consistency is guaranteed through the API contracts
 * ⚠️  Slower than direct DB writes (network overhead + validation)
 * ⚠️  Requires the modern app services to be running
 */

const { runFullExtractAndTransform } = require('./transform');

const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:5000';
const API = `${GATEWAY_URL}/api/v1`;

// ─── API HELPER ───────────────────────────────────────────────────

async function apiCall(method, path, body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (body) options.body = JSON.stringify(body);

  const res = await fetch(`${API}${path}`, options);
  const data = await res.json();

  if (!res.ok) {
    throw new Error(`API ${method} ${path} failed: ${res.status} - ${JSON.stringify(data)}`);
  }
  return data;
}

async function apiCallSafe(method, path, body = null) {
  try {
    return await apiCall(method, path, body);
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ─── LOAD PHASE ───────────────────────────────────────────────────

async function loadHotelsViaAPI(hotels) {
  console.log('\n📤 Loading hotels via API...');
  let success = 0, failed = 0;

  // Use bulk endpoint
  const batchSize = 10;
  for (let i = 0; i < hotels.length; i += batchSize) {
    const batch = hotels.slice(i, i + batchSize);
    const result = await apiCallSafe('POST', '/hotels/bulk', { data: batch });

if (result && !result.error) {
  success += batch.length;
} else {
  for (const hotel of batch) {
    const r = await apiCallSafe('POST', '/hotels', hotel);
    if (r && !r.error) success++;
    else failed++;
  }
}
  }

  console.log(`   ✅ Hotels loaded: ${success} success, ${failed} failed`);
  return { success, failed };
}

async function loadGuestsViaAPI(guests) {
  console.log('\n📤 Loading guests via API...');
  let success = 0, failed = 0;

  const batchSize = 50;
  for (let i = 0; i < guests.length; i += batchSize) {
    const batch = guests.slice(i, i + batchSize);
    const result = await apiCallSafe('POST', '/guests/bulk', { data: batch });

if (result && !result.error) {
  success += batch.length;
} else {
  for (const guest of batch) {
    const r = await apiCallSafe('POST', '/guests', guest);
    if (r && !r.error) success++;
    else failed++;
  }
}
    // Progress
    if ((i + batchSize) % 200 === 0 || i + batchSize >= guests.length) {
      process.stdout.write(`\r   Processing guests: ${Math.min(i + batchSize, guests.length)}/${guests.length}`);
    }
  }

  console.log(`\n   ✅ Guests loaded: ${success} success, ${failed} failed`);
  return { success, failed };
}

async function loadBookingsViaAPI(bookings) {
  console.log('\n📤 Loading bookings via API...');
  let success = 0, failed = 0;
  const errors = [];

  // Set migration mode
  bookings.forEach(b => {
    b.migration.migrationMode = 'api';
  });

  // Use bulk migration endpoint
  const batchSize = 25;
  for (let i = 0; i < bookings.length; i += batchSize) {
    const batch = bookings.slice(i, i + batchSize);
    const result = await apiCallSafe('POST', '/bookings/migrate/bulk', { data: batch, mode: 'api' });

if (result && !result.error) {
  success += result.created || batch.length;
  failed += result.failed || 0;
} else {
  for (const booking of batch) {
    const r = await apiCallSafe('POST', '/bookings', booking);
    if (r && !r.error) success++;
    else failed++;
  }
}

    // Progress
    if ((i + batchSize) % 100 === 0 || i + batchSize >= bookings.length) {
      process.stdout.write(`\r   Processing bookings: ${Math.min(i + batchSize, bookings.length)}/${bookings.length}`);
    }
  }

  console.log(`\n   ✅ Bookings loaded: ${success} success, ${failed} failed`);
  if (errors.length > 0) {
    console.log(`   ⚠️  ${errors.length} errors (see migration-api-errors.json)`);
    const fs = require('fs');
    fs.writeFileSync('migration-api-errors.json', JSON.stringify(errors, null, 2));
  }
  return { success, failed, errors };
}

// ─── VERIFY ───────────────────────────────────────────────────────

async function verifyMigration(expectedStats) {
  console.log('\n🔍 Verifying migration...');

  const hotelResult = await apiCallSafe('GET', '/hotels?limit=1');
  const guestResult = await apiCallSafe('GET', '/guests?limit=1');
  const bookingStats = await apiCallSafe('GET', '/bookings/stats/summary');

  const checks = [];

  if (bookingStats.success) {
    const bs = bookingStats.data;
    checks.push({
      check: 'Total bookings in modern system',
      expected: expectedStats.totalConsolidatedBookings,
      actual: bs.totalBookings,
      pass: bs.totalBookings >= expectedStats.totalConsolidatedBookings
    });
    checks.push({
      check: 'Migrated bookings count',
      expected: expectedStats.totalConsolidatedBookings,
      actual: bs.migratedBookings,
      pass: bs.migratedBookings >= expectedStats.totalConsolidatedBookings
    });
    checks.push({
      check: 'Multi-room bookings exist',
      expected: `>= ${expectedStats.familyConsolidations}`,
      actual: bs.multiRoomBookings,
      pass: bs.multiRoomBookings >= expectedStats.familyConsolidations
    });
  }

  console.log('\n   Verification Results:');
  for (const c of checks) {
    const icon = c.pass ? '✅' : '❌';
    console.log(`   ${icon} ${c.check}: expected ${c.expected}, got ${c.actual}`);
  }

  return checks;
}

// ─── MAIN ─────────────────────────────────────────────────────────

async function main() {
  console.log('═══════════════════════════════════════════════════════');
  console.log(' MIGRATION MODE: API');
  console.log(' Legacy Hotel SQL → Modern Travel NoSQL via REST APIs');
  console.log('═══════════════════════════════════════════════════════');

  const startTime = Date.now();

  // Step 1: Extract & Transform
  const { hotels, guests, bookings, stats } = await runFullExtractAndTransform();

  // Step 2: Check if modern services are running
  console.log(`\n🔌 Checking modern services at ${GATEWAY_URL}...`);
  try {
    const health = await apiCall('GET', '/../health');
    console.log('   Gateway: ✅');
    for (const [svc, status] of Object.entries(health.services || {})) {
      console.log(`   ${svc}: ${status === 'healthy' ? '✅' : '❌ ' + status}`);
    }
  } catch (err) {
    console.error(`\n❌ Cannot reach modern services at ${GATEWAY_URL}`);
    console.error('   Make sure the modern app is running: cd modern-app && npm run start:all');
    process.exit(1);
  }

  // Step 3: Load via APIs
  console.log('\n📤 ═══════════════════════════════════════════════════');
  console.log('   LOAD PHASE (via REST APIs)');
  console.log('   ═══════════════════════════════════════════════════');

  const hotelResult = await loadHotelsViaAPI(hotels);
  const guestResult = await loadGuestsViaAPI(guests);
  const bookingResult = await loadBookingsViaAPI(bookings);

  // Step 4: Verify
  const checks = await verifyMigration(stats);

  // Summary
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('\n═══════════════════════════════════════════════════════');
  console.log(' MIGRATION COMPLETE (API MODE)');
  console.log('═══════════════════════════════════════════════════════');
  console.log(`   Time elapsed:    ${elapsed}s`);
  console.log(`   Hotels:          ${hotelResult.success} loaded`);
  console.log(`   Guests:          ${guestResult.success} loaded`);
  console.log(`   Bookings:        ${bookingResult.success} loaded (${stats.totalLegacyBookings} legacy → ${stats.totalConsolidatedBookings} consolidated)`);
  console.log(`   Family merges:   ${stats.familyConsolidations}`);
  console.log(`   Errors:          ${hotelResult.failed + guestResult.failed + bookingResult.failed}`);
  console.log('═══════════════════════════════════════════════════════\n');
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
