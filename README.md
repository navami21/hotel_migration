# Hotel Booking Migration Project

## Legacy MySQL System → Modern NoSQL Microservices Platform

A complete end-to-end project demonstrating data migration from a legacy hotel booking system (MySQL / relational) to a modern universal travel booking platform (MongoDB / microservices).

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         PROJECT STRUCTURE                               │
├──────────────────────────┬──────────────────────────────────────────────┤
│                          │                                              │
│   LEGACY APP (Port 3001) │   MODERN APP (Ports 4001-4003, 5000)        │
│   ─────────────────────  │   ──────────────────────────────────         │
│                          │                                              │
│   React Frontend         │   React + Tailwind Frontend                  │
│        │                 │        │                                     │
│   Express REST API       │   API Gateway (5000)                         │
│        │                 │        ├── Hotel Service (4001)              │
│   MySQL Database         │        ├── Guest Service (4002)              │
│   ┌──────────────┐       │        └── Booking Service (4003)            │
│   │ hotels       │       │             │                                │
│   │ room_types   │       │        MongoDB                               │
│   │ guests       │       │        ┌──────────────────┐                  │
│   │ bookings     │       │        │ hotels (document) │                  │
│   │ payments     │       │        │ guests (document) │                  │
│   └──────────────┘       │        │ bookings (multi-  │                  │
│                          │        │   room document)  │                  │
│   ⚠️ 1 room/booking      │        └──────────────────┘                  │
│                          │        ✅ Multiple rooms/booking              │
│                          │        ✅ Airlines + Hotels                   │
│                          │        ✅ Family consolidation                │
└──────────────────────────┴──────────────────────────────────────────────┘
                    │                              ▲
                    │    MIGRATION (2 modes)        │
                    │    ──────────────────         │
                    │                              │
                    ├── API Mode ───────────────────┤ (via REST APIs)
                    │                              │
                    └── DB-to-DB Mode ─────────────┘ (direct MongoDB)
```

---

## Prerequisites

- **Node.js 18+**
- **MySQL 8.0+** (running and accessible)
- **MongoDB 6+** (for modern app)

---

## Quick Start

### 1. Configure MySQL Connection

Edit `legacy-app/db-config.js` to match your MySQL setup:

```js
module.exports = {
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '',           // ← set your MySQL password here
  database: 'legacy_hotel_booking',
};
```

Or use environment variables:
```bash
export MYSQL_HOST=localhost
export MYSQL_PORT=3306
export MYSQL_USER=root
export MYSQL_PASSWORD=yourpassword
export MYSQL_DATABASE=legacy_hotel_booking
```

### 2. Setup Legacy App

```bash
cd legacy-app
npm install
npm run seed    # Creates database, tables, and 1000 bookings
npm start       # Starts on http://localhost:3001
```

### 3. Setup Modern App

```bash
cd modern-app
npm install

# Start all microservices + gateway
npm run start:all

# Or start individually:
npm run start:hotels    # Port 4001
npm run start:bookings  # Port 4003
npm run start:guests    # Port 4002
npm start               # Gateway on Port 5000
```

### 4. Run Migration

```bash
cd migration
npm install

# Mode 1: Via REST APIs (requires modern app running)
npm run migrate:api

# Mode 2: Direct to MongoDB (requires MongoDB access)
npm run migrate:db

# DB-to-DB with clean slate
node db-to-db-mode.js --clean
```

---

## Legacy App Details

### Tech Stack
- **Frontend**: React 18 (CDN), vanilla CSS
- **Backend**: Express.js, REST API
- **Database**: MySQL 8 (mysql2 driver with connection pooling)

### MySQL Database Schema

```sql
hotels (hotel_id PK, name, city, country, address, star_rating, phone, email)
  │
  ├── room_types (room_type_id PK, hotel_id FK, type_name, max_occupancy, price_per_night)
  │
  └── bookings (booking_id PK, guest_id FK, hotel_id FK, room_type_id FK,
  │             check_in, check_out, total_amount, status, booking_reference)
  │      │
  │      └── payments (payment_id PK, booking_id FK, amount, method, status, transaction_id)
  │
guests (guest_id PK, first_name, last_name, email UNIQUE, family_id INDEX)
```

**Key Features:**
- Foreign key constraints with `ON DELETE CASCADE`
- Indexed columns for city, star_rating, family_id, booking status, check-in dates
- InnoDB engine for transaction support
- Connection pooling (10 connections)
- Transaction-safe booking creation (booking + payment in one transaction)

### Key Limitation
**One room per booking.** If a family of 4 needs 2 rooms, they create 2 separate bookings.

### API Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/hotels | List hotels (filters: city, star_rating) |
| GET | /api/hotels/:id | Hotel detail with room types |
| GET | /api/bookings | List bookings with JOINs (filters: guest_id, hotel_id, status, family_id) |
| GET | /api/bookings/:id | Full booking detail with payment |
| POST | /api/bookings | Create booking (single room, with transaction) |
| GET | /api/guests | List guests (filters: family_id, search) |
| GET | /api/stats | Dashboard statistics |
| GET | /api/export/all | Export all data (for migration) |

### Seed Data
- 15 hotels across India
- 5 room types per hotel (75 total)
- ~200 families (2-5 members each) + ~120 solo travelers
- **1,000 bookings** spanning April 2026 → March 2029
- ~60% family bookings, ~40% solo

---

## Modern App Details

### Tech Stack
- **Frontend**: React 18 + Tailwind CSS (CDN)
- **Backend**: Express.js microservices (SOA)
- **Database**: MongoDB (Mongoose ODM)
- **Architecture**: API Gateway → 3 Microservices

### Microservices Architecture
```
Client → API Gateway (:5000)
              ├── /api/v1/hotels   → Hotel Service (:4001)
              ├── /api/v1/guests   → Guest Service (:4002)
              └── /api/v1/bookings → Booking Service (:4003)
                                          │
                                     MongoDB
```

### Key Improvements Over Legacy
| Feature | Legacy (MySQL) | Modern (MongoDB) |
|---------|----------------|------------------|
| Rooms per booking | 1 | Unlimited |
| Booking types | Hotels only | Hotels + Airlines |
| Architecture | Monolith | SOA Microservices |
| Database | Relational (normalized) | Document (denormalized) |
| API versioning | None | `/api/v1/` |
| Family support | Separate bookings | Consolidated multi-room |
| Payment tracking | 1:1 with booking | Multiple transactions |
| Soft deletes | No | Yes (isActive flag) |

### Booking Document Structure (MongoDB)
```json
{
  "bookingCode": "MBK-000001",
  "bookingType": "hotel",
  "primaryGuest": { "guestCode": "GST-00001", "firstName": "Aarav", ... },
  "familyId": "FAM0042",
  "hotel": {
    "hotelCode": "HTL-0003",
    "checkIn": "2027-06-15",
    "checkOut": "2027-06-20",
    "rooms": [
      { "roomTypeName": "Deluxe", "guestName": "Aarav Sharma", "totalPrice": 27500 },
      { "roomTypeName": "Deluxe", "guestName": "Priya Sharma", "totalPrice": 27500 },
      { "roomTypeName": "Standard", "guestName": "Riya Sharma", "totalPrice": 15000 }
    ]
  },
  "payment": { "totalAmount": 70000, "transactions": [...] },
  "migration": {
    "migratedFrom": "legacy_hotel_system",
    "migrationMode": "api",
    "consolidatedFromCount": 3,
    "legacyBookingRefs": ["LBK000045", "LBK000046", "LBK000047"]
  }
}
```

### Complete API Documentation
Access at: `http://localhost:5000/api/docs`

---

## Migration Details

### The Core Problem
In the legacy system, a family of 3 booking at the same hotel creates **3 separate bookings**:
```
Booking #45 → Dad  → Deluxe Room 301  → June 15-20 → ₹27,500
Booking #46 → Mom  → Deluxe Room 302  → June 15-20 → ₹27,500
Booking #47 → Kid  → Standard Room 303 → June 15-20 → ₹15,000
```

### The Solution: Consolidation Transform
The migration groups these by `family_id + hotel_id + check_in + check_out` and merges them:
```
Booking MBK-000001 → Sharma Family → 3 rooms → June 15-20 → ₹70,000
  ├── Room 1: Deluxe #301 (Dad)      [was LBK000045]
  ├── Room 2: Deluxe #302 (Mom)      [was LBK000046]
  └── Room 3: Standard #303 (Kid)    [was LBK000047]
```

### Migration Mode Comparison

| Aspect | API Mode | DB-to-DB Mode |
|--------|----------|---------------|
| Speed | Slower (HTTP overhead) | Faster (direct writes) |
| Validation | Full API validation | Schema-only (Mongoose) |
| Side effects | Triggers any API hooks | No side effects |
| Requirements | Modern app running | MongoDB access only |
| Error handling | Per-API response codes | Bulk write results |
| Best for | Production migration | Data warehouse / bulk loads |

### ETL Pipeline
```
EXTRACT (MySQL)            TRANSFORM                      LOAD
───────────────            ─────────                      ────
MySQL hotels           →   Denormalize into             → MongoDB hotels
  + room_types              hotel documents                collection
                            (embed room types)

MySQL guests           →   Map to guest profiles         → MongoDB guests
  + family_id               (add loyalty, preferences)     collection

MySQL bookings         →   GROUP BY family+hotel+dates   → MongoDB bookings
  + guests (JOIN)      →   CONSOLIDATE into multi-room   →   collection
  + hotels (JOIN)      →   AGGREGATE payments            →
  + payments (JOIN)    →   SET migration metadata        →
```

---

## Environment Variables

### Legacy App
| Variable | Default | Description |
|----------|---------|-------------|
| PORT | 3001 | Server port |
| MYSQL_HOST | localhost | MySQL host |
| MYSQL_PORT | 3306 | MySQL port |
| MYSQL_USER | root | MySQL user |
| MYSQL_PASSWORD | (empty) | MySQL password |
| MYSQL_DATABASE | legacy_hotel_booking | Database name |

### Modern App
| Variable | Default | Description |
|----------|---------|-------------|
| GATEWAY_PORT | 5000 | API Gateway port |
| HOTEL_SERVICE_PORT | 4001 | Hotel microservice port |
| GUEST_SERVICE_PORT | 4002 | Guest microservice port |
| BOOKING_SERVICE_PORT | 4003 | Booking microservice port |
| MONGO_URI | mongodb://localhost:27017/modern_travel | MongoDB connection |

### Migration
| Variable | Default | Description |
|----------|---------|-------------|
| GATEWAY_URL | http://localhost:5000 | Modern app gateway (API mode) |
| MONGO_URI | mongodb://localhost:27017/modern_travel | MongoDB (DB-to-DB mode) |

---

## Project Structure

```
hotel-migration-project/
├── legacy-app/                  # Legacy Hotel Booking System
│   ├── package.json
│   ├── db-config.js             # ← MySQL connection config (edit this!)
│   ├── server.js                # Express + MySQL backend
│   ├── seed.js                  # Generate database + 1000 bookings
│   └── public/
│       └── index.html           # React frontend
│
├── modern-app/                  # Modern Travel Platform
│   ├── package.json
│   ├── gateway/
│   │   └── index.js             # API Gateway + proxy routing
│   ├── services/
│   │   ├── hotel-service/
│   │   │   └── index.js         # Hotel microservice
│   │   ├── booking-service/
│   │   │   └── index.js         # Booking microservice (multi-room)
│   │   └── guest-service/
│   │       └── index.js         # Guest microservice
│   ├── models/
│   │   └── schemas.js           # Mongoose schemas
│   └── public/
│       └── index.html           # React + Tailwind frontend
│
├── migration/                   # Data Migration Scripts
│   ├── package.json
│   ├── transform.js             # Shared ETL logic (reads from MySQL)
│   ├── api-mode.js              # Mode 1: Via REST APIs
│   └── db-to-db-mode.js         # Mode 2: Direct MongoDB
│
└── README.md
```

---

## Troubleshooting

### "Access denied for user 'root'@'localhost'"
Update `legacy-app/db-config.js` with your MySQL credentials.

### "ER_NOT_SUPPORTED_AUTH_MODE"
MySQL 8+ uses `caching_sha2_password` by default. Either:
```sql
ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY 'yourpassword';
```
Or use `mysql2` (already included) which supports `caching_sha2_password`.

### "ECONNREFUSED" on modern app
Make sure MongoDB is running: `mongod --dbpath /data/db` or `brew services start mongodb-community`.

### Migration shows 0 bookings
Run `cd legacy-app && npm run seed` first to populate the MySQL database.
