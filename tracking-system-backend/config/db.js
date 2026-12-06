const { Pool } = require("pg");
require("dotenv").config();
const connectionConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    }
  : {
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      database: process.env.DB_NAME,
      ssl:
        process.env.DB_HOST?.includes("render.com") || process.env.NODE_ENV === "production"
          ? { rejectUnauthorized: false }
          : false,
    };

const pool = new Pool(connectionConfig);
module.exports = pool;