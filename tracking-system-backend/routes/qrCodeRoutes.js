const express = require("express");
const router = express.Router();
const pool = require("../config/db");
const jwt = require("jsonwebtoken");
const QRCode = require("qrcode");

// ==================== Database Initialization ====================

let qrCodesTableReady = false;
let auditLogsTableReady = false;

async function ensureQRCodesTable() {
  if (qrCodesTableReady) return;

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS qr_codes (
        id SERIAL PRIMARY KEY,
        qr_code_value VARCHAR(500) UNIQUE NOT NULL,
        dealer_id INTEGER,
        dealer_name VARCHAR(255),
        status VARCHAR(50) NOT NULL DEFAULT 'Available',
        activator_id VARCHAR(255),
        activated_by_id INTEGER,
        activated_date TIMESTAMP,
        vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
        assigned_date TIMESTAMP,
        created_date TIMESTAMP DEFAULT NOW(),
        created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_by_name VARCHAR(255),
        updated_date TIMESTAMP DEFAULT NOW(),
        replaced_by_qr_code_id INTEGER REFERENCES qr_codes(id) ON DELETE SET NULL,
        CONSTRAINT valid_status CHECK (status IN ('Available', 'Assigned', 'Sold', 'Generated', 'Activated', 'Replaced'))
      )
    `);

    await pool.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS dealer_name VARCHAR(255)`);
    await pool.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(255)`);
    await pool.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS replaced_by_qr_code_id INTEGER REFERENCES qr_codes(id) ON DELETE SET NULL`);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_qr_dealer_id ON qr_codes(dealer_id)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_qr_activator_id ON qr_codes(activator_id)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_qr_status ON qr_codes(status)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_qr_vehicle_id ON qr_codes(vehicle_id)
    `);

    qrCodesTableReady = true;
    console.log("QR codes table initialized");
  } catch (err) {
    console.error("Failed to ensure QR codes table:", err);
  }
}

async function ensureAuditLogsTable() {
  if (auditLogsTableReady) return;

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS qr_code_audit_logs (
        id SERIAL PRIMARY KEY,
        qr_code_id INTEGER REFERENCES qr_codes(id) ON DELETE CASCADE,
        action VARCHAR(100) NOT NULL,
        details JSONB,
        performed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        timestamp TIMESTAMP DEFAULT NOW(),
        ip_address VARCHAR(45),
        user_agent TEXT
      )
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_audit_qr_code_id ON qr_code_audit_logs(qr_code_id)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_audit_action ON qr_code_audit_logs(action)
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON qr_code_audit_logs(timestamp)
    `);

    auditLogsTableReady = true;
    console.log("Audit logs table initialized");
  } catch (err) {
    console.error("Failed to ensure audit logs table:", err);
  }
}

// Initialize tables on module load
ensureQRCodesTable();
ensureAuditLogsTable();

// ==================== Middleware ====================

const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];

  if (!token) {
    return res.status(401).json({ message: "No token provided" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "your_secret_key");
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(403).json({ message: "Invalid token" });
  }
};

const verifyAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
};

// ==================== Audit Logging Helper ====================

async function logAudit(qrCodeId, action, details, performedById, req) {
  try {
    const ipAddress = req.headers["x-forwarded-for"] || req.socket.remoteAddress || null;
    const userAgent = req.headers["user-agent"] || null;

    await pool.query(
      `INSERT INTO qr_code_audit_logs (qr_code_id, action, details, performed_by_id, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [qrCodeId, action, JSON.stringify(details), performedById, ipAddress, userAgent]
    );
  } catch (err) {
    console.error("Failed to log audit:", err);
  }
}

const LEGACY_QR_BASE_URL = "https://tracking-system-liart.vercel.app";

function buildVehicleScanUrl(identifier) {
  return `${LEGACY_QR_BASE_URL}/scan/${encodeURIComponent(identifier)}`;
}

function generateQrCodeValue() {
  return `QR-${Date.now()}-${Math.random().toString(36).substring(2, 11).toUpperCase()}`;
}

function coerceDealerValue(value) {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }

  return value;
}

function coerceDealerId(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    if (!/^\d+$/.test(trimmed)) {
      return null;
    }

    return parseInt(trimmed, 10);
  }

  return null;
}

function resolveCreatedByMetadata(user) {
  const trimmedName = [user?.firstName, user?.middleName, user?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return {
    createdById: user?.id ?? user?.userId ?? null,
    createdByName: user?.name || trimmedName || user?.email || null,
  };
}

function extractQrCodeIdFromValue(value) {
  if (value === undefined || value === null) {
    return null;
  }

  const trimmed = String(value).trim();

  if (!trimmed) {
    return null;
  }

  if (/^\d+$/.test(trimmed)) {
    return parseInt(trimmed, 10);
  }

  try {
    const parsedUrl = new URL(trimmed);
    const lastSegment = decodedURIComponent(parsedUrl.pathname.split("/").filter(Boolean).pop() || "");
    if (/^\d+$/.test(lastSegment)) {
      return parseInt(lastSegment, 10);
    }
  } catch (err) {
    // Ignore invalid URLs and fall back to legacy parsing below.
  }

  const scanPathMatch = trimmed.match(/\/scan\/([^/?#]+)/i);
  if (scanPathMatch) {
    const scanSegment = decodeURIComponent(scanPathMatch[1]);
    if (/^\d+$/.test(scanSegment)) {
      return parseInt(scanSegment, 10);
    }
  }

  return null;
}

async function getQrCodeByValueOrId(value) {
  const qrCodeId = extractQrCodeIdFromValue(value);

  if (qrCodeId) {
    const byIdResult = await pool.query(
      `SELECT id, status, vehicle_id, qr_code_value FROM qr_codes WHERE id = $1`,
      [qrCodeId]
    );

    if (byIdResult.rows.length > 0) {
      return byIdResult.rows[0];
    }
  }

  const byValueResult = await pool.query(
    `SELECT id, status, vehicle_id, qr_code_value FROM qr_codes WHERE qr_code_value = $1`,
    [String(value).trim()]
  );

  return byValueResult.rows[0] || null;
}

async function createGeneratedQRCodeForVehicle(vehicleId) {
  const tempQrValue = generateQrCodeValue();

  const result = await pool.query(
    `INSERT INTO qr_codes (
      qr_code_value,
      dealer_id,
      dealer_name,
      status,
      activator_id,
      activated_by_id,
      activated_date,
      vehicle_id,
      assigned_date,
      created_date,
      created_by_id,
      created_by_name,
      updated_date,
      replaced_by_qr_code_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), $10, $11, NOW(), NULL)
    RETURNING id`,
    [
      tempQrValue,
      null,
      null,
      "Generated",
      null,
      null,
      null,
      vehicleId,
      null,
      null,
      null,
      null,
    ]
  );

  const qrCodeId = result.rows[0].id;
  const qrCodeValue = buildVehicleScanUrl(String(qrCodeId));

  await pool.query(
    `UPDATE qr_codes
     SET qr_code_value = $1,
         updated_date = NOW()
     WHERE id = $2`,
    [qrCodeValue, qrCodeId]
  );

  return { id: qrCodeId, qr_code_value: qrCodeValue, status: "Generated" };
}

async function replaceVehicleQRCode(vehicleId, qrCodeId, activatorId, activatedById) {
  const currentActiveResult = await pool.query(
    `SELECT id
     FROM qr_codes
     WHERE vehicle_id = $1
       AND status IN ('Generated', 'Activated')
     ORDER BY COALESCE(activated_date, created_date) DESC
     LIMIT 1`,
    [vehicleId]
  );

  const currentActive = currentActiveResult.rows[0];
  const targetQrResult = await pool.query(
    `SELECT id, vehicle_id, status
     FROM qr_codes
     WHERE id = $1`,
    [qrCodeId]
  );

  if (targetQrResult.rows.length === 0) {
    throw new Error("QR code not found");
  }

  const targetQr = targetQrResult.rows[0];

  if (targetQr.vehicle_id && targetQr.vehicle_id !== vehicleId) {
    throw new Error("QR code is already assigned to another vehicle");
  }

  if (currentActive && currentActive.id !== qrCodeId) {
    await pool.query(
      `UPDATE qr_codes
       SET status = 'Replaced',
           vehicle_id = NULL,
           replaced_by_qr_code_id = $1,
           updated_date = NOW()
       WHERE id = $2`,
      [qrCodeId, currentActive.id]
    );
  }

  const qrCodeValue = buildVehicleScanUrl(String(qrCodeId));

  await pool.query(
    `UPDATE qr_codes
     SET vehicle_id = $1,
         status = 'Activated',
         activator_id = $2,
         activated_by_id = $3,
         activated_date = NOW(),
         updated_date = NOW(),
         replaced_by_qr_code_id = NULL,
         qr_code_value = $5
     WHERE id = $4`,
    [vehicleId, activatorId, activatedById, qrCodeId, qrCodeValue]
  );

  return { currentActiveId: currentActive?.id, qrCodeId };
}

// ==================== QR Code APIs ====================

// 1. Generate QR Codes (Bulk)
router.post("/generate", verifyToken, verifyAdmin, async (req, res) => {
  const { quantity, dealerId, dealerName } = req.body;

  try {
    if (!quantity || quantity < 1 || quantity > 1000) {
      return res.status(400).json({ message: "Quantity must be between 1 and 1000" });
    }

    const generatedQRCodes = [];
    const payloadDealerId = coerceDealerId(dealerId);
    const payloadDealerName = coerceDealerValue(dealerName);

    if (dealerId !== undefined && dealerId !== null && dealerId !== "" && payloadDealerId === null) {
      return res.status(400).json({ message: "Dealer ID must be a valid numeric ID" });
    }

    const { createdById, createdByName } = resolveCreatedByMetadata(req.user);

    for (let i = 0; i < quantity; i++) {
      const tempQrValue = generateQrCodeValue();

      const result = await pool.query(
        `INSERT INTO qr_codes (qr_code_value, dealer_id, dealer_name, status, created_by_id, created_by_name)
         VALUES ($1, $2, $3, 'Available', $4, $5)
         RETURNING id`,
        [tempQrValue, payloadDealerId, payloadDealerName, createdById, createdByName]
      );

      const qrCodeId = result.rows[0].id;
      const qrValue = buildVehicleScanUrl(String(qrCodeId));

      await pool.query(
        `UPDATE qr_codes
         SET qr_code_value = $1,
             updated_date = NOW()
         WHERE id = $2`,
        [qrValue, qrCodeId]
      );

      generatedQRCodes.push({
        id: qrCodeId,
        qrValue,
        dealerId: payloadDealerId,
        dealerName: payloadDealerName,
        status: "Available",
      });

      // Log generation
      await logAudit(
        qrCodeId,
        "GENERATED",
        { dealerId: payloadDealerId, dealerName: payloadDealerName },
        createdById,
        req
      );
    }

    res.json({
      message: `${quantity} QR codes generated successfully`,
      count: generatedQRCodes.length,
      qrCodes: generatedQRCodes,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 2. Assign QR Codes to Dealer (Bulk Scan)
router.post("/assign-to-dealer", verifyToken, verifyAdmin, async (req, res) => {
  const { qrCodes, dealerId, dealerName } = req.body;

  try {
    if (!Array.isArray(qrCodes) || qrCodes.length === 0) {
      return res.status(400).json({ message: "QR codes array is required" });
    }

    if (qrCodes.length > 20) {
      return res.status(400).json({ message: "Maximum 20 QR codes can be assigned at once" });
    }

    if (!dealerId) {
      return res.status(400).json({ message: "Dealer ID is required" });
    }

    const payloadDealerId = coerceDealerId(dealerId);
    if (payloadDealerId === null) {
      return res.status(400).json({ message: "Dealer ID must be a valid numeric ID" });
    }

    const assignmentResults = [];
    const failedCodes = [];

    const payloadDealerName = coerceDealerValue(dealerName);

    for (const qrInput of qrCodes) {
      try {
        const qrCode = await getQrCodeByValueOrId(qrInput);

        if (!qrCode) {
          failedCodes.push({
            qrInput,
            reason: "QR code not found",
          });
          continue;
        }

        if (qrCode.status !== "Available") {
          failedCodes.push({
            qrInput,
            reason: `QR code status is ${qrCode.status}, cannot reassign`,
          });
          continue;
        }

        // Update QR code with dealer assignment
        await pool.query(
          `UPDATE qr_codes
           SET dealer_id = $1,
               dealer_name = $2,
               status = 'Assigned',
               assigned_date = NOW(),
               updated_date = NOW()
           WHERE id = $3`,
          [payloadDealerId, payloadDealerName, qrCode.id]
        );

        // Log assignment
        await logAudit(
          qrCode.id,
          "ASSIGNED_TO_DEALER",
          {
            dealerId,
            dealerName: payloadDealerName,
            qrCodeValue: qrCode.qr_code_value,
            inputType: extractQrCodeIdFromValue(qrInput) ? "ID" : "VALUE",
          },
          req.user.id || req.user.userId,
          req
        );

        assignmentResults.push({
          qrCodeValue: qrCode.qr_code_value,
          id: qrCode.id,
          status: "Assigned",
          dealerId,
          dealerName: payloadDealerName,
        });
      } catch (err) {
        console.error(`Error processing QR ${qrInput}:`, err);
        failedCodes.push({
          qrInput,
          reason: "Error during assignment",
        });
      }
    }

    res.json({
      message: "Bulk assignment completed",
      assigned: assignmentResults.length,
      failed: failedCodes.length,
      assignmentResults,
      failedCodes: failedCodes.length > 0 ? failedCodes : undefined,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 3. Get QR Codes List with Filters
router.get("/list", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const {
      dealerId,
      activatorId,
      status,
      activatedDateFrom,
      activatedDateTo,
      activated_date_from,
      activated_date_to,
      page = 1,
      pageSize = 20,
    } = req.query;

    const startDate = activatedDateFrom || activated_date_from;
    const endDate = activatedDateTo || activated_date_to;

    const offset = (page - 1) * pageSize;
    const conditions = [];
    const values = [];
    let paramCount = 1;

    if (dealerId) {
      conditions.push(`dealer_id = $${paramCount++}`);
      values.push(dealerId);
    }

    if (activatorId) {
      conditions.push(`activator_id = $${paramCount++}`);
      values.push(activatorId);
    }

    if (status) {
      conditions.push(`status = $${paramCount++}`);
      values.push(status);
    }

    if (startDate) {
      const normalizedStart = `${startDate}T00:00:00.000`;
      conditions.push(`activated_date >= $${paramCount++}`);
      values.push(normalizedStart);
    }

    if (endDate) {
      const normalizedEnd = new Date(`${endDate}T23:59:59.999`);
      conditions.push(`activated_date <= $${paramCount++}`);
      values.push(normalizedEnd.toISOString());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Get total count
    const countResult = await pool.query(
      `SELECT COUNT(*) AS total FROM qr_codes ${whereClause}`,
      values
    );
    const total = parseInt(countResult.rows[0].total, 10);
    const totalPages = Math.ceil(total / pageSize);

    // Get paginated results
    values.push(pageSize);
    values.push(offset);

    const result = await pool.query(
      `SELECT 
        qr_codes.id,
        qr_codes.qr_code_value,
        qr_codes.dealer_id,
        qr_codes.vehicle_id,
        qr_codes.activator_id,
        qr_codes.activated_by_id,
        qr_codes.activated_date,
        qr_codes.status,
        qr_codes.assigned_date,
        qr_codes.created_date,
        vehicles.vehicle_number,
        vehicles.vehicle_display_name,
        users.first_name,
        users.last_name
       FROM qr_codes
       LEFT JOIN vehicles ON qr_codes.vehicle_id = vehicles.id
       LEFT JOIN users ON qr_codes.activated_by_id = users.id
       ${whereClause}
       ORDER BY qr_codes.created_date DESC
       LIMIT $${paramCount} OFFSET $${paramCount + 1}`,
      values
    );

    res.json({
      data: result.rows,
      page: parseInt(page, 10),
      pageSize: parseInt(pageSize, 10),
      total,
      totalPages,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 4. Get QR Code by Value (for scanning)
router.get("/scan/:qrValue", async (req, res) => {
  const { qrValue } = req.params;

  try {
    const qrCode = await getQrCodeByValueOrId(qrValue);

    if (!qrCode) {
      return res.status(404).json({ message: "QR code not found" });
    }

    if (qrCode.status === "Replaced") {
      return res.status(409).json({
        message: "QR code has been replaced and cannot be used",
        qrCode,
      });
    }

    if (qrCode.status === "Activated") {
      return res.status(409).json({
        message: "QR code is already activated",
        qrCode,
      });
    }

    res.json(qrCode);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 5. Activate QR Code and Tag to Vehicle
router.post("/activate", verifyToken, async (req, res) => {
  const { qrCodeId, vehicleId } = req.body;
  const activatorId = req.body.activatorId || req.user?.userId || req.user?.id || null;
  const activatedById = req.user?.id || req.user?.userId || null;

  try {
    if (!qrCodeId || !vehicleId) {
      return res.status(400).json({
        message: "QR Code ID and Vehicle ID are required",
      });
    }

    const vehicleResult = await pool.query(
      `SELECT id FROM vehicles WHERE id = $1 AND COALESCE(is_deleted, false) = false`,
      [vehicleId]
    );

    if (vehicleResult.rows.length === 0) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    await replaceVehicleQRCode(vehicleId, qrCodeId, activatorId, activatedById);

    await logAudit(
      qrCodeId,
      "ACTIVATED",
      {
        vehicleId,
        activatorId,
        activatedById,
      },
      activatedById,
      req
    );

    res.json({
      message: "QR code activated and tagged to vehicle successfully",
      qrCodeId,
      vehicleId,
    });
  } catch (err) {
    console.error(err);
    if (err.message === "QR code not found") {
      return res.status(404).json({ message: "QR code not found" });
    }
    if (err.message === "QR code is already assigned to another vehicle") {
      return res.status(409).json({ message: "QR code is already assigned to another vehicle" });
    }
    res.status(500).json({ message: "Server error" });
  }
});

// 6. Validate QR Code without requiring a vehicle ID
router.get("/check/:qrCodeValue", async (req, res) => {
  const qrCodeValue = decodeURIComponent(req.params.qrCodeValue || "").trim();

  if (!qrCodeValue) {
    return res.status(400).json({
      isValid: false,
      message: "Please enter a QR code ID or value",
    });
  }

  try {
    const qrCode = await getQrCodeByValueOrId(qrCodeValue);

    if (!qrCode) {
      return res.status(404).json({
        isValid: false,
        message: "QR code not found",
      });
    }

    if (qrCode.status === "Sold") {
      return res.status(400).json({
        isValid: false,
        message: "QR code is sold and cannot be tagged",
      });
    }

    if (qrCode.status === "Replaced") {
      return res.status(400).json({
        isValid: false,
        message: "QR code has been replaced and cannot be tagged",
      });
    }

    if (qrCode.status === "Activated" || qrCode.vehicle_id) {
      return res.status(400).json({
        isValid: false,
        message: "QR code is already activated and assigned to another vehicle",
        currentVehicleId: qrCode.vehicle_id,
      });
    }

    res.json({
      isValid: true,
      message: "QR code validated successfully",
      qrCodeId: qrCode.id,
      qrCodeValue: qrCode.qr_code_value,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 7. Check if QR Code can be assigned to Vehicle
router.get("/check/:qrCodeValue/vehicle/:vehicleId", async (req, res) => {
  const { qrCodeValue, vehicleId } = req.params;

  try {
    const qrCode = await getQrCodeByValueOrId(qrCodeValue);

    if (!qrCode) {
      return res.status(404).json({
        isValid: false,
        message: "QR code not found",
      });
    }

    if (qrCode.status === "Replaced") {
      return res.status(400).json({
        isValid: false,
        message: "QR code has been replaced and cannot be assigned",
      });
    }

    if (qrCode.status === "Activated") {
      return res.status(400).json({
        isValid: false,
        message: "QR code is already activated and assigned to another vehicle",
        currentVehicleId: qrCode.vehicle_id,
      });
    }

    // Check if vehicle exists
    const vehicleResult = await pool.query(
      `SELECT id FROM vehicles WHERE id = $1 AND COALESCE(is_deleted, false) = false`,
      [vehicleId]
    );

    if (vehicleResult.rows.length === 0) {
      return res.status(404).json({
        isValid: false,
        message: "Vehicle not found",
      });
    }

    // Check if vehicle already has an activated QR code
    const existingQRResult = await pool.query(
      `SELECT id FROM qr_codes WHERE vehicle_id = $1 AND status = 'Activated'`,
      [vehicleId]
    );

    if (existingQRResult.rows.length > 0) {
      return res.status(400).json({
        isValid: false,
        message: "Vehicle already has an activated QR code",
      });
    }

    res.json({
      isValid: true,
      message: "QR code can be assigned to this vehicle",
      qrCodeId: qrCode.id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 7. Get QR Code Image
router.get("/:qrCodeId/image", verifyToken, verifyAdmin, async (req, res) => {
  const { qrCodeId } = req.params;

  try {
    const result = await pool.query(
      `SELECT qr_code_value FROM qr_codes WHERE id = $1`,
      [qrCodeId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "QR code not found" });
    }

    const qrCodeValue = String(result.rows[0].qr_code_value);
    const imageBuffer = await QRCode.toBuffer(qrCodeValue, {
      type: "png",
      errorCorrectionLevel: "H",
      margin: 1,
      scale: 6,
    });

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Content-Disposition", `inline; filename="qr-${qrCodeId}.png"`);
    res.send(imageBuffer);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 8. Get QR Code Inventory Summary (Dealer-wise)
router.get("/summary/dealer-inventory", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const { dealerId } = req.query;
    const whereClause = dealerId ? `WHERE ds.dealer_id = $1` : "";
    const queryParams = dealerId ? [dealerId] : [];

    const query = `WITH dealer_stats AS (
         SELECT
           dealer_id,
           COUNT(*) AS total_qr_codes,
           COUNT(CASE WHEN status = 'Available' THEN 1 END) AS available,
           COUNT(CASE WHEN status = 'Activated' THEN 1 END) AS activated
         FROM qr_codes
         GROUP BY dealer_id
       ), subscription_breakdown AS (
         SELECT
           qr_codes.dealer_id,
           COALESCE(s.name, 'Unknown') AS subscription_name,
           COUNT(*) AS activated_count,
           COALESCE(s.name, 'Unknown') || ': ' || COUNT(*) AS subscription_breakdown
         FROM qr_codes
         LEFT JOIN vehicles ON qr_codes.vehicle_id = vehicles.id
         LEFT JOIN users u ON vehicles.user_id = u.id
         LEFT JOIN subscriptions s ON u.subscription_id = s.id
         WHERE qr_codes.status = 'Activated'
         GROUP BY qr_codes.dealer_id, COALESCE(s.name, 'Unknown')
       )
       SELECT
         ds.dealer_id,
         ds.total_qr_codes,
         ds.available,
         ds.activated,
         STRING_AGG(sb.subscription_breakdown, ', ' ORDER BY sb.subscription_name) AS subscription_breakdown
       FROM dealer_stats ds
       LEFT JOIN subscription_breakdown sb ON ds.dealer_id = sb.dealer_id
       ${whereClause}
       GROUP BY ds.dealer_id, ds.total_qr_codes, ds.available, ds.activated
       ORDER BY ds.total_qr_codes DESC`;

    const result = await pool.query(query, queryParams);

    res.json({
      summary: result.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 8. Get Audit Logs for a QR Code
router.get("/:qrCodeId/audit-logs", verifyToken, verifyAdmin, async (req, res) => {
  const { qrCodeId } = req.params;

  try {
    const result = await pool.query(
      `SELECT 
        audit_logs.id,
        audit_logs.action,
        audit_logs.details,
        audit_logs.timestamp,
        users.first_name,
        users.last_name
       FROM qr_code_audit_logs audit_logs
       LEFT JOIN users ON audit_logs.performed_by_id = users.id
       WHERE audit_logs.qr_code_id = $1
       ORDER BY audit_logs.timestamp DESC`,
      [qrCodeId]
    );

    res.json({
      auditLogs: result.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 9. Get User's QR Codes (for dashboard display)
router.get("/user/my-qr-codes", verifyToken, async (req, res) => {
  try {
    const userId = req.user.userId || req.user.id;

    const result = await pool.query(
      `SELECT 
        qr_codes.id,
        qr_codes.qr_code_value,
        qr_codes.status,
        qr_codes.activator_id,
        qr_codes.activated_date,
        qr_codes.assigned_date,
        vehicles.id AS vehicle_id,
        vehicles.vehicle_number,
        vehicles.vehicle_display_name,
        qr_codes.created_date
       FROM qr_codes
       LEFT JOIN vehicles ON qr_codes.vehicle_id = vehicles.id
       WHERE (qr_codes.activated_by_id = $1 OR qr_codes.created_by_id = $1)
          OR (vehicles.user_id = $1 AND COALESCE(vehicles.is_deleted, false) = false)
       ORDER BY qr_codes.created_date DESC`,
      [userId]
    );

    res.json({
      qrCodes: result.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// 10. Get Single QR Code with Image Generation
router.get("/user/qr-details/:qrCodeId", verifyToken, async (req, res) => {
  const { qrCodeId } = req.params;

  try {
    const userId = req.user.userId || req.user.id;

    const result = await pool.query(
      `SELECT 
        qr_codes.id,
        qr_codes.qr_code_value,
        qr_codes.status,
        qr_codes.activator_id,
        qr_codes.activated_date,
        qr_codes.assigned_date,
        qr_codes.dealer_id,
        vehicles.id AS vehicle_id,
        vehicles.vehicle_number,
        vehicles.vehicle_display_name,
        qr_codes.created_date
       FROM qr_codes
       LEFT JOIN vehicles ON qr_codes.vehicle_id = vehicles.id
       WHERE qr_codes.id = $1
         AND (qr_codes.activated_by_id = $2 OR qr_codes.created_by_id = $2)`,
      [qrCodeId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "QR code not found" });
    }

    const qrCode = result.rows[0];

    // Generate QR code image as data URL
    const qrImage = await QRCode.toDataURL(qrCode.qr_code_value);

    res.json({
      ...qrCode,
      qrImage,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
module.exports.createGeneratedQRCodeForVehicle = createGeneratedQRCodeForVehicle;
module.exports.replaceVehicleQRCode = replaceVehicleQRCode;
module.exports.buildVehicleScanUrl = buildVehicleScanUrl;
module.exports.generateQrCodeValue = generateQrCodeValue;
module.exports.extractQrCodeIdFromValue = extractQrCodeIdFromValue;
module.exports.getQrCodeByValueOrId = getQrCodeByValueOrId;
