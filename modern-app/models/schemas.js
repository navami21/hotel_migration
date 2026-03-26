const mongoose = require('mongoose');

// ─── HOTEL MODEL ──────────────────────────────────────────────────
const HotelSchema = new mongoose.Schema({
  hotelCode: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  brand: String,
  type: { type: String, enum: ['hotel', 'resort', 'boutique', 'hostel', 'villa'], default: 'hotel' },
  starRating: { type: Number, min: 1, max: 5 },
  location: {
    address: String,
    city: { type: String, required: true, index: true },
    state: String,
    country: { type: String, required: true },
    postalCode: String,
    coordinates: {
      lat: Number,
      lng: Number
    }
  },
  contact: {
    phone: String,
    email: String,
    website: String
  },
  amenities: [String],
  images: [{
    url: String,
    caption: String,
    isPrimary: Boolean
  }],
  roomTypes: [{
    roomTypeCode: { type: String, required: true },
    name: String,
    description: String,
    maxOccupancy: { type: Number, default: 2 },
    bedType: String,
    amenities: [String],
    pricing: {
      basePrice: Number,
      currency: { type: String, default: 'INR' },
      seasonalRates: [{
        season: String,
        startDate: Date,
        endDate: Date,
        price: Number
      }]
    },
    totalInventory: { type: Number, default: 10 },
    images: [String]
  }],
  policies: {
    checkInTime: { type: String, default: '14:00' },
    checkOutTime: { type: String, default: '11:00' },
    cancellationPolicy: String,
    petPolicy: String
  },
  reviewSummary: {
    averageRating: { type: Number, default: 0 },
    totalReviews: { type: Number, default: 0 }
  },
  isActive: { type: Boolean, default: true },
  legacyHotelId: Number // reference back to SQL system
}, { timestamps: true });

HotelSchema.index({ 'location.city': 1, starRating: -1 });
HotelSchema.index({ 'roomTypes.pricing.basePrice': 1 });

// ─── GUEST / TRAVELER MODEL ──────────────────────────────────────
const GuestSchema = new mongoose.Schema({
  guestCode: { type: String, required: true, unique: true, index: true },
  profile: {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    email: { type: String, required: true, index: true },
    phone: String,
    dateOfBirth: Date,
    nationality: String,
    passportNumber: String
  },
  family: {
    familyId: { type: String, index: true },
    relationship: String // head, spouse, child, parent, etc.
  },
  preferences: {
    roomType: String,
    bedType: String,
    floorPreference: String,
    dietaryRestrictions: [String],
    specialNeeds: [String]
  },
  loyaltyProgram: {
    memberId: String,
    tier: { type: String, enum: ['bronze', 'silver', 'gold', 'platinum'], default: 'bronze' },
    points: { type: Number, default: 0 }
  },
  isActive: { type: Boolean, default: true },
  legacyGuestId: Number
}, { timestamps: true });

// ─── BOOKING MODEL (MULTI-ROOM) ──────────────────────────────────
const BookingSchema = new mongoose.Schema({
  bookingCode: { type: String, required: true, unique: true, index: true },
  bookingType: { type: String, enum: ['hotel', 'airline', 'package'], required: true },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show'],
    default: 'confirmed',
    index: true
  },

  // Primary booker
  primaryGuest: {
    guestCode: { type: String, required: true, index: true },
    firstName: String,
    lastName: String,
    email: String,
    phone: String
  },

  // Family/group info
  familyId: { type: String, index: true },
  groupName: String,
  totalGuests: Number,

  // Hotel booking details - MULTIPLE ROOMS supported
  hotel: {
    hotelCode: String,
    hotelName: String,
    city: String,
    country: String,
    checkIn: Date,
    checkOut: Date,
    nights: Number,
    rooms: [{
      roomTypeCode: String,
      roomTypeName: String,
      roomNumber: String,
      guestCode: String,        // which guest is in this room
      guestName: String,
      numOccupants: Number,
      pricePerNight: Number,
      totalPrice: Number,
      specialRequests: String,
      legacyBookingId: Number,  // reference to original legacy booking
      legacyBookingRef: String
    }]
  },

  // Airline booking details (for future use)
  flights: [{
    flightNumber: String,
    airline: String,
    departure: {
      airport: String,
      city: String,
      dateTime: Date
    },
    arrival: {
      airport: String,
      city: String,
      dateTime: Date
    },
    class: { type: String, enum: ['economy', 'premium_economy', 'business', 'first'] },
    passengers: [{
      guestCode: String,
      guestName: String,
      seatNumber: String
    }],
    price: Number
  }],

  // Payment summary
  payment: {
    totalAmount: Number,
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['pending', 'paid', 'partial', 'refunded', 'failed'], default: 'paid' },
    transactions: [{
      transactionId: String,
      amount: Number,
      method: String,
      status: String,
      processedAt: Date
    }]
  },

  // Migration metadata
  migration: {
    migratedFrom: String,   // 'legacy_hotel_system'
    migratedAt: Date,
    migrationMode: String,  // 'api' or 'db_to_db'
    legacyBookingIds: [Number],
    legacyBookingRefs: [String],
    consolidatedFromCount: Number // how many legacy bookings were merged
  },

  notes: String
}, { timestamps: true });

BookingSchema.index({ 'hotel.checkIn': 1, 'hotel.checkOut': 1 });
BookingSchema.index({ 'migration.legacyBookingRefs': 1 });

// ─── EXPORTS ──────────────────────────────────────────────────────
module.exports = {
  HotelSchema,
  GuestSchema,
  BookingSchema,
  createModels: (connection) => ({
    Hotel: connection.model('Hotel', HotelSchema),
    Guest: connection.model('Guest', GuestSchema),
    Booking: connection.model('Booking', BookingSchema)
  })
};
