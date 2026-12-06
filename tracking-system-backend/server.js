const pool = require("./config/db");
const { initializeDatabase } = require("./config/initDatabase");
const express = require("express");
const path = require("path");
const cors = require("cors");
const bcrypt = require("bcrypt")
require("dotenv").config({ path: '.env.local' });
 
const app = express();
 
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
 
app.get("/test-db", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Database connection failed");
  }
});
 
const userRoutes = require("./routes/userRoutes");
app.use("/users", userRoutes);

const vehicleRoutes = require("./routes/vehicleRoutes");
app.use("/vehicles", vehicleRoutes);

const helpRoutes = require("./routes/helpRoutes");
app.use("/help", helpRoutes);

const qrCodeRoutes = require("./routes/qrCodeRoutes");
app.use("/qr-codes", qrCodeRoutes);

const PORT = process.env.PORT || 5000;

async function startServer() {
  await initializeDatabase();

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start server:", error.message);
  process.exit(1);
});

const authMiddleware = require("./middleware/authMiddleware");
 
app.get("/protected", authMiddleware, (req, res) => {
  res.json({
    message: "You accessed protected route",
    user: req.user,
  });
});