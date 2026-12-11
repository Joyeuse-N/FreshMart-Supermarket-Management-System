require('dotenv').config();

const { Pool } = require('pg');
const { createApp } = require('./app');

const databaseConfig = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'freshmart_db',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || ''
    };
const pool = new Pool({ ...databaseConfig, connectionTimeoutMillis: 5000 });
const app = createApp(pool);
const port = Number(process.env.PORT) || 3000;

pool.on('error', error => {
  console.error('Unexpected PostgreSQL pool error:', error.message);
});

async function start() {
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    console.error('Unable to connect to PostgreSQL:', error.message);
    await pool.end();
    process.exitCode = 1;
    return;
  }

  const server = app.listen(port, () => {
    console.log(`FreshMart API listening on port ${port}`);
  });

  async function shutdown() {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start();
