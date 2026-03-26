/**
 * Shared MySQL Configuration
 * Update these values to match your local MySQL setup.
 */
module.exports = {
  host: process.env.MYSQL_HOST || 'localhost',
  port: process.env.MYSQL_PORT || 3306,
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'legacy_hotel_booking',

  // Connection pool settings
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};
