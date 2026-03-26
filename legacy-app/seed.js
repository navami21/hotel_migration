const mysql = require('mysql2/promise');
const dbConfig = require('./db-config');

// ─── SEED DATA ────────────────────────────────────────────────────

const HOTELS = [
  { name:'Grand Palace Hotel', city:'Mumbai', country:'India', address:'123 Marine Drive', star_rating:5, phone:'+91-22-12345678', email:'info@grandpalace.com' },
  { name:'Seaside Resort', city:'Goa', country:'India', address:'45 Baga Beach Road', star_rating:4, phone:'+91-832-2345678', email:'stay@seasideresort.com' },
  { name:'Mountain View Lodge', city:'Manali', country:'India', address:'78 Mall Road', star_rating:3, phone:'+91-1902-345678', email:'book@mountainview.com' },
  { name:'Heritage Haveli', city:'Jaipur', country:'India', address:'12 Amber Fort Road', star_rating:4, phone:'+91-141-4567890', email:'stay@heritagehaveli.com' },
  { name:'Backwater Retreat', city:'Kochi', country:'India', address:'90 Fort Kochi', star_rating:4, phone:'+91-484-5678901', email:'info@backwater.com' },
  { name:'Tech Park Inn', city:'Bangalore', country:'India', address:'56 Whitefield', star_rating:3, phone:'+91-80-67890123', email:'stay@techparkinn.com' },
  { name:'Royal Orchid', city:'Delhi', country:'India', address:'34 Connaught Place', star_rating:5, phone:'+91-11-78901234', email:'book@royalorchid.com' },
  { name:'Lake Palace Hotel', city:'Udaipur', country:'India', address:'1 Lake Pichola', star_rating:5, phone:'+91-294-8901234', email:'info@lakepalace.com' },
  { name:'Sunrise Beach Hotel', city:'Chennai', country:'India', address:'67 Marina Beach', star_rating:3, phone:'+91-44-9012345', email:'stay@sunrisebeach.com' },
  { name:'Hilltop Retreat', city:'Ooty', country:'India', address:'23 Doddabetta Road', star_rating:4, phone:'+91-423-0123456', email:'book@hilltop.com' },
  { name:'City Center Suites', city:'Hyderabad', country:'India', address:'89 HITEC City', star_rating:4, phone:'+91-40-1234567', email:'info@citycenter.com' },
  { name:'Spice Garden Resort', city:'Munnar', country:'India', address:'45 Tea Estate Rd', star_rating:3, phone:'+91-4865-234567', email:'stay@spicegarden.com' },
  { name:'Golden Sands', city:'Puri', country:'India', address:'12 Beach Road', star_rating:3, phone:'+91-6752-345678', email:'book@goldensands.com' },
  { name:'Cloud Nine Resort', city:'Shimla', country:'India', address:'78 The Ridge', star_rating:4, phone:'+91-177-4567890', email:'info@cloudnine.com' },
  { name:'Coral Reef Hotel', city:'Andaman', country:'India', address:'34 Havelock Island', star_rating:4, phone:'+91-3192-567890', email:'stay@coralreef.com' }
];

const ROOM_TYPES = [
  { type_name:'Standard', description:'Comfortable standard room', max_occupancy:2, price_per_night:3000, total_rooms:30 },
  { type_name:'Deluxe', description:'Spacious deluxe room with view', max_occupancy:2, price_per_night:5500, total_rooms:20 },
  { type_name:'Suite', description:'Luxury suite with living area', max_occupancy:4, price_per_night:12000, total_rooms:10 },
  { type_name:'Family Room', description:'Large room for families', max_occupancy:4, price_per_night:7500, total_rooms:15 },
  { type_name:'Executive', description:'Business executive room', max_occupancy:2, price_per_night:8000, total_rooms:12 }
];

const FIRST_NAMES = ['Aarav','Vivaan','Aditya','Vihaan','Arjun','Sai','Reyansh','Ayaan','Krishna','Ishaan','Ananya','Diya','Myra','Sara','Aadhya','Isha','Anika','Priya','Neha','Riya','Rohan','Karan','Amit','Rahul','Vikram','Suresh','Mahesh','Rajesh','Deepak','Manoj','Sneha','Kavya','Pooja','Meera','Shreya','Tanvi','Nisha','Swati','Divya','Anjali','James','Robert','Michael','William','David','Sarah','Emma','Lisa','Anna','Maria'];
const LAST_NAMES = ['Sharma','Patel','Kumar','Singh','Reddy','Nair','Gupta','Joshi','Verma','Iyer','Mehta','Chatterjee','Das','Menon','Pillai','Rao','Bhat','Desai','Kapoor','Malhotra','Smith','Johnson','Williams','Brown','Jones','Garcia','Miller','Davis','Wilson','Taylor'];
const NATIONALITIES = ['Indian','Indian','Indian','Indian','Indian','American','British','Australian','Canadian','German'];
const SPECIAL_REQUESTS = ['Late check-in after 10 PM','Early check-in before noon','Airport transfer needed','Extra bed required','Vegetarian meals only','Sea-facing room preferred','Quiet room','Baby crib required','Anniversary decoration','Wheelchair accessible room','Non-smoking room','High floor preferred',null,null,null,null];
const PAYMENT_METHODS = ['credit_card','debit_card','upi','net_banking','credit_card','credit_card'];

function pick(arr) { return arr[Math.floor(Math.random()*arr.length)]; }
function randInt(a,b) { return Math.floor(Math.random()*(b-a+1))+a; }
function randDate(s,e) { return new Date(s.getTime()+Math.random()*(e.getTime()-s.getTime())).toISOString().split('T')[0]; }
function addDays(d,n) { const x=new Date(d); x.setDate(x.getDate()+n); return x.toISOString().split('T')[0]; }

async function seed() {
  console.log('🌱 Starting seed process...\n');

  // Connect without database first to create it
  const initConn = await mysql.createConnection({
    host: dbConfig.host, port: dbConfig.port,
    user: dbConfig.user, password: dbConfig.password
  });

  await initConn.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await initConn.end();
  console.log(`✅ Database "${dbConfig.database}" ready`);

  // Connect to the database
  const conn = await mysql.createConnection({
    host: dbConfig.host, port: dbConfig.port,
    user: dbConfig.user, password: dbConfig.password,
    database: dbConfig.database, multipleStatements: true
  });

  // Drop and recreate tables
  await conn.query(`
    DROP TABLE IF EXISTS payments;
    DROP TABLE IF EXISTS bookings;
    DROP TABLE IF EXISTS guests;
    DROP TABLE IF EXISTS room_types;
    DROP TABLE IF EXISTS hotels;
  `);

  await conn.query(`
    CREATE TABLE hotels (
      hotel_id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      city VARCHAR(100) NOT NULL,
      country VARCHAR(100) NOT NULL,
      address VARCHAR(500),
      star_rating TINYINT CHECK(star_rating BETWEEN 1 AND 5),
      phone VARCHAR(50),
      email VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_city (city),
      INDEX idx_star (star_rating)
    ) ENGINE=InnoDB
  `);

  await conn.query(`
    CREATE TABLE room_types (
      room_type_id INT AUTO_INCREMENT PRIMARY KEY,
      hotel_id INT NOT NULL,
      type_name VARCHAR(100) NOT NULL,
      description TEXT,
      max_occupancy INT DEFAULT 2,
      price_per_night DECIMAL(10,2) NOT NULL,
      total_rooms INT DEFAULT 10,
      FOREIGN KEY (hotel_id) REFERENCES hotels(hotel_id) ON DELETE CASCADE,
      INDEX idx_hotel (hotel_id)
    ) ENGINE=InnoDB
  `);

  await conn.query(`
    CREATE TABLE guests (
      guest_id INT AUTO_INCREMENT PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      phone VARCHAR(50),
      passport_number VARCHAR(50),
      nationality VARCHAR(100),
      date_of_birth DATE,
      family_id VARCHAR(20),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_family (family_id),
      INDEX idx_email (email)
    ) ENGINE=InnoDB
  `);

  await conn.query(`
    CREATE TABLE bookings (
      booking_id INT AUTO_INCREMENT PRIMARY KEY,
      guest_id INT NOT NULL,
      hotel_id INT NOT NULL,
      room_type_id INT NOT NULL,
      room_number VARCHAR(20),
      check_in DATE NOT NULL,
      check_out DATE NOT NULL,
      num_guests INT DEFAULT 1,
      total_amount DECIMAL(10,2) NOT NULL,
      status ENUM('confirmed','checked_in','checked_out','cancelled') DEFAULT 'confirmed',
      booking_reference VARCHAR(50) UNIQUE NOT NULL,
      special_requests TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (guest_id) REFERENCES guests(guest_id) ON DELETE CASCADE,
      FOREIGN KEY (hotel_id) REFERENCES hotels(hotel_id) ON DELETE CASCADE,
      FOREIGN KEY (room_type_id) REFERENCES room_types(room_type_id) ON DELETE CASCADE,
      INDEX idx_guest (guest_id),
      INDEX idx_hotel (hotel_id),
      INDEX idx_status (status),
      INDEX idx_checkin (check_in),
      INDEX idx_ref (booking_reference)
    ) ENGINE=InnoDB
  `);

  await conn.query(`
    CREATE TABLE payments (
      payment_id INT AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      amount DECIMAL(10,2) NOT NULL,
      payment_method VARCHAR(50) NOT NULL,
      payment_status ENUM('pending','completed','refunded','failed') DEFAULT 'completed',
      transaction_id VARCHAR(100) UNIQUE,
      paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
      INDEX idx_booking (booking_id)
    ) ENGINE=InnoDB
  `);

  console.log('✅ Tables created');

  // ─── Insert Hotels ──────────────────────────────────────────
  const hotelIds = [];
  for (const h of HOTELS) {
    const [result] = await conn.query(
      'INSERT INTO hotels (name,city,country,address,star_rating,phone,email) VALUES (?,?,?,?,?,?,?)',
      [h.name, h.city, h.country, h.address, h.star_rating, h.phone, h.email]
    );
    hotelIds.push(result.insertId);
  }
  console.log(`✅ Inserted ${HOTELS.length} hotels`);

  // ─── Insert Room Types ──────────────────────────────────────
  const roomTypeMap = {};
  for (const hid of hotelIds) {
    roomTypeMap[hid] = [];
    const mult = 0.8 + Math.random() * 0.6;
    for (const rt of ROOM_TYPES) {
      const price = Math.round(rt.price_per_night * mult / 100) * 100;
      const [result] = await conn.query(
        'INSERT INTO room_types (hotel_id,type_name,description,max_occupancy,price_per_night,total_rooms) VALUES (?,?,?,?,?,?)',
        [hid, rt.type_name, rt.description, rt.max_occupancy, price, rt.total_rooms]
      );
      roomTypeMap[hid].push({ id: result.insertId, ...rt, price_per_night: price });
    }
  }
  console.log(`✅ Inserted ${HOTELS.length * ROOM_TYPES.length} room types`);

  // ─── Insert Guests (families + solo) ────────────────────────
  const familyGuests = {};
  const allGuestIds = [];
  let gi = 0;
  const NUM_FAMILIES = 200;
  const domains = ['gmail.com','yahoo.com','outlook.com','hotmail.com','protonmail.com'];

  for (let f = 1; f <= NUM_FAMILIES; f++) {
    const fid = `FAM${String(f).padStart(4,'0')}`;
    const ln = pick(LAST_NAMES);
    const size = randInt(2, 5);
    const nat = pick(NATIONALITIES);
    familyGuests[fid] = [];
    for (let m = 0; m < size; m++) {
      gi++;
      const fn = pick(FIRST_NAMES);
      const [result] = await conn.query(
        'INSERT INTO guests (first_name,last_name,email,phone,passport_number,nationality,date_of_birth,family_id) VALUES (?,?,?,?,?,?,?,?)',
        [fn, ln, `${fn.toLowerCase()}.${ln.toLowerCase()}${gi}@${pick(domains)}`,
         `+91-${randInt(70,99)}${randInt(10000000,99999999)}`,
         String.fromCharCode(65 + randInt(0,25)) + randInt(1000000, 9999999),
         nat, randDate(new Date('1960-01-01'), new Date('2010-12-31')), fid]
      );
      familyGuests[fid].push(result.insertId);
      allGuestIds.push(result.insertId);
    }
  }

  const NUM_SOLO = 120;
  for (let s = 0; s < NUM_SOLO; s++) {
    gi++;
    const fn = pick(FIRST_NAMES), ln = pick(LAST_NAMES);
    const [result] = await conn.query(
      'INSERT INTO guests (first_name,last_name,email,phone,passport_number,nationality,date_of_birth,family_id) VALUES (?,?,?,?,?,?,?,?)',
      [fn, ln, `${fn.toLowerCase()}.${ln.toLowerCase()}${gi}@${pick(domains)}`,
       `+91-${randInt(70,99)}${randInt(10000000,99999999)}`,
       String.fromCharCode(65 + randInt(0,25)) + randInt(1000000, 9999999),
       pick(NATIONALITIES), randDate(new Date('1970-01-01'), new Date('2005-12-31')), null]
    );
    allGuestIds.push(result.insertId);
  }
  const totalGuests = Object.values(familyGuests).reduce((s,a) => s + a.length, 0) + NUM_SOLO;
  console.log(`✅ Inserted ${totalGuests} guests (${NUM_FAMILIES} families + ${NUM_SOLO} solo)`);

  // ─── Insert 1000 Bookings ───────────────────────────────────
  const startDate = new Date('2026-04-01'), endDate = new Date('2029-03-31');
  const statuses = ['confirmed','confirmed','confirmed','confirmed','checked_in','checked_out','cancelled'];
  let bc = 0;
  const TARGET = 1000;

  // 60% family bookings
  const famIds = Object.keys(familyGuests);
  const targetFam = Math.floor(TARGET * 0.6);
  let famBookings = 0;

  while (famBookings < targetFam) {
    const fid = pick(famIds);
    const members = familyGuests[fid];
    const hid = pick(hotelIds);
    const rts = roomTypeMap[hid];
    const ci = randDate(startDate, endDate);
    const nights = randInt(1, 7);
    const co = addDays(ci, nights);
    const numB = Math.min(members.length, randInt(1, 3));

    for (let i = 0; i < numB && famBookings < targetFam; i++) {
      bc++;
      const rt = pick(rts);
      const amt = rt.price_per_night * nights;
      const ref = `LBK${String(bc).padStart(6,'0')}`;
      const st = pick(statuses);

      const [bResult] = await conn.query(
        `INSERT INTO bookings (guest_id,hotel_id,room_type_id,room_number,check_in,check_out,num_guests,total_amount,booking_reference,special_requests,status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [members[i], hid, rt.id,
         `${randInt(1,8)}${String(randInt(1,rt.total_rooms)).padStart(2,'0')}`,
         ci, co, randInt(1, rt.max_occupancy), amt, ref, pick(SPECIAL_REQUESTS), st]
      );

      const ps = st === 'cancelled' ? 'refunded' : 'completed';
      await conn.query(
        'INSERT INTO payments (booking_id,amount,payment_method,payment_status,transaction_id) VALUES (?,?,?,?,?)',
        [bResult.insertId, amt, pick(PAYMENT_METHODS), ps, `TXN${String(bc).padStart(8,'0')}`]
      );
      famBookings++;
    }

    if (bc % 100 === 0) process.stdout.write(`\r   Bookings: ${bc}/${TARGET}`);
  }

  // 40% solo
  while (bc < TARGET) {
    bc++;
    const gid = pick(allGuestIds);
    const hid = pick(hotelIds);
    const rt = pick(roomTypeMap[hid]);
    const ci = randDate(startDate, endDate);
    const nights = randInt(1, 5);
    const co = addDays(ci, nights);
    const amt = rt.price_per_night * nights;
    const ref = `LBK${String(bc).padStart(6,'0')}`;
    const st = pick(statuses);

    const [bResult] = await conn.query(
      `INSERT INTO bookings (guest_id,hotel_id,room_type_id,room_number,check_in,check_out,num_guests,total_amount,booking_reference,special_requests,status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [gid, hid, rt.id,
       `${randInt(1,8)}${String(randInt(1,rt.total_rooms)).padStart(2,'0')}`,
       ci, co, randInt(1, rt.max_occupancy), amt, ref, pick(SPECIAL_REQUESTS), st]
    );

    const ps = st === 'cancelled' ? 'refunded' : 'completed';
    await conn.query(
      'INSERT INTO payments (booking_id,amount,payment_method,payment_status,transaction_id) VALUES (?,?,?,?,?)',
      [bResult.insertId, amt, pick(PAYMENT_METHODS), ps, `TXN${String(bc).padStart(8,'0')}`]
    );

    if (bc % 100 === 0) process.stdout.write(`\r   Bookings: ${bc}/${TARGET}`);
  }

  console.log(`\n✅ Inserted ${bc} bookings with payments`);

  // ─── Summary ────────────────────────────────────────────────
  const [[stats]] = await conn.query(`
    SELECT
      (SELECT COUNT(*) FROM hotels) as h,
      (SELECT COUNT(*) FROM room_types) as rt,
      (SELECT COUNT(*) FROM guests) as g,
      (SELECT COUNT(*) FROM bookings) as b,
      (SELECT COUNT(*) FROM payments) as p,
      (SELECT COUNT(DISTINCT family_id) FROM guests WHERE family_id IS NOT NULL) as f
  `);
  const [[famBk]] = await conn.query(
    "SELECT COUNT(*) as c FROM bookings b JOIN guests g ON b.guest_id=g.guest_id WHERE g.family_id IS NOT NULL"
  );

  console.log(`\n📊 Seed Summary:`);
  console.log(`   Hotels: ${stats.h}  |  Room Types: ${stats.rt}  |  Guests: ${stats.g} (${stats.f} families)`);
  console.log(`   Bookings: ${stats.b}  |  Payments: ${stats.p}`);
  console.log(`   Family bookings: ${famBk.c} | Solo bookings: ${stats.b - famBk.c}`);
  console.log(`\n🎉 Seed complete! Run "npm start" to launch.\n`);

  await conn.end();
}

seed().catch(err => { console.error('❌ Seed failed:', err.message); process.exit(1); });
