const { spawnSync } = require('node:child_process');

function createDatabaseUrl({ user, password, database, host, port }) {
  const url = new URL('postgres://localhost');
  url.username = user;
  url.password = password;
  url.hostname = host;
  url.port = String(port);
  url.pathname = `/${encodeURIComponent(database)}`;
  return url.toString();
}

function getEnvironmentDatabaseUrl() {
  const user = process.env.TEST_DB_USER || process.env.DB_USER;
  const password = process.env.TEST_DB_PASSWORD || process.env.DB_PASSWORD;
  const database = process.env.TEST_DB_NAME || process.env.DB_NAME;
  const port = process.env.TEST_DB_PORT || process.env.DB_FORWARD_PORT;

  if (!user || !password || !database || !port) return null;

  return createDatabaseUrl({
    user,
    password,
    database,
    host: process.env.TEST_DB_HOST || '127.0.0.1',
    port
  });
}

function getComposeDatabaseUrl() {
  const result = spawnSync('docker', [
    'compose',
    'exec',
    '-T',
    'db',
    'sh',
    '-c',
    'printf "%s\\n" "$POSTGRES_USER" "$POSTGRES_PASSWORD" "$POSTGRES_DB"'
  ], { encoding: 'utf8' });

  if (result.error || result.status !== 0) return null;

  const [user, password, database] = result.stdout.trimEnd().split(/\r?\n/);
  if (!user || !password || !database) return null;

  return createDatabaseUrl({
    user,
    password,
    database,
    host: process.env.TEST_DB_HOST || '127.0.0.1',
    port: process.env.TEST_DB_PORT || process.env.DB_FORWARD_PORT || '5433'
  });
}

const databaseUrl = process.env.TEST_DATABASE_URL ||
  getEnvironmentDatabaseUrl() ||
  getComposeDatabaseUrl();

if (!databaseUrl) {
  console.error(
    'Integration database configuration is missing. Set TEST_DATABASE_URL, ' +
    'configure DB_NAME/DB_USER/DB_PASSWORD/DB_FORWARD_PORT in .env, or run ' +
    '"npm run test:integration:compose" to start and use the Compose database.'
  );
  process.exitCode = 1;
} else {
  const result = spawnSync(process.execPath, [
    '--test',
    'tests/integration/api.test.js'
  ], {
    stdio: 'inherit',
    env: { ...process.env, TEST_DATABASE_URL: databaseUrl }
  });

  if (result.error) {
    console.error('Unable to start the integration test process:', result.error.message);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status === null ? 1 : result.status;
  }
}
