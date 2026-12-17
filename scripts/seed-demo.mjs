import pg from 'pg';

const { DATABASE_URL } = process.env;

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is required.');
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });

try {
  const { rows } = await pool.query('select public.seed_demo_data() as counts');
  console.log(JSON.stringify(rows[0].counts, null, 2));
} finally {
  await pool.end();
}
