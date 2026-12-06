const fs = require("fs");
const path = require("path");
const pool = require("./db");

async function initializeDatabase() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");

  try {
    await pool.query(schemaSql);
    console.log("Database schema initialized successfully");
  } catch (error) {
    console.error("Database schema initialization failed:", error.message);
    throw error;
  }
}

module.exports = { initializeDatabase };
