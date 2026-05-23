const express = require("express");
const router = express.Router();
const pool = require("../config/db");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const qrCodeHelpers = require("./qrCodeRoutes");

async function ensureSoftDeleteColumns() {
  try {
    await pool.query("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE");
    await pool.query("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS vehicle_display_name VARCHAR(255)");
    await pool.query("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS do_not_disturb BOOLEAN DEFAULT FALSE");
    await pool.query(`DO $$
BEGIN
  ALTER TABLE vehicles ALTER COLUMN vehicle_number DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN
  NULL;
END
$$;`);
    await pool.query(`DO $$
BEGIN
  ALTER TABLE vehicles ALTER COLUMN rc_document DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN
  NULL;
END
$$;`);
    await pool.query(`DO $$
BEGIN
  ALTER TABLE vehicles ALTER COLUMN adhar_document DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN
  NULL;
END
$$;`);
    await pool.query(`DO $$
BEGIN
  ALTER TABLE vehicles ALTER COLUMN rc_document_name DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN
  NULL;
END
$$;`);
    await pool.query(`DO $$
BEGIN
  ALTER TABLE vehicles ALTER COLUMN adhar_document_name DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN
  NULL;
END
$$;`);
    await pool.query("UPDATE vehicles SET is_deleted = FALSE WHERE is_deleted IS NULL");
  } catch (err) {
    console.error("Failed to ensure vehicles columns:", err);
  }
}

async function ensureScanPhotoColumns() {
  try {
    await pool.query("ALTER TABLE scans ADD COLUMN IF NOT EXISTS scan_image VARCHAR(255)");
    await pool.query("ALTER TABLE scans ADD COLUMN IF NOT EXISTS scan_image_name VARCHAR(255)");
  } catch (err) {
    console.error("Failed to ensure scan photo columns:", err);
  }
}

ensureSoftDeleteColumns();
ensureScanPhotoColumns();
const path = require("path");
const fs = require("fs");
const { sendSmsMessage: sendExotelSms } = require("../utils/twilioCall");

async function notifyOwnerSms(toPhone, body) {
  try {
    const result = await sendExotelSms(toPhone, body);
    console.log("Owner SMS sent via Exotel", { toPhone, result });
    return result;
  } catch (exotelError) {
    console.error("Exotel SMS failed:", exotelError);
    throw exotelError;
  }
}

// Ensure upload dir exists
const uploadDir = path.join(__dirname, "..", "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const name = `${Date.now()}-${file.fieldname}${ext}`;
    cb(null, name);
  },
});

const upload = multer({ storage, limits: { fileSize: MAX_FILE_SIZE } });
const uploadFields = upload.fields([{ name: "rc", maxCount: 1 }, { name: "adhar", maxCount: 1 }]);
const scanPhotoUpload = upload.single("scanPhoto");

async function resolveVehicleForScan(scanKey) {
  const qrCodeId = qrCodeHelpers.extractQrCodeIdFromValue(scanKey);

  if (qrCodeId) {
    const qrCode = await qrCodeHelpers.getQrCodeByValueOrId(scanKey);

    if (!qrCode) {
      return { error: { status: 404, message: "Invalid QR Code" } };
    }

    if (qrCode.status === "Sold") {
      return { error: { status: 400, message: "QR code is sold" } };
    }

    if (qrCode.status === "Replaced") {
      return { error: { status: 400, message: "QR code has been replaced" } };
    }

    if (!qrCode.vehicle_id) {
      return { error: { status: 404, message: "Vehicle details not found" } };
    }

    const vehicleResult = await pool.query(
      `
      SELECT v.*, u.email, u.subscription_end
      FROM vehicles v
      JOIN users u ON v.user_id = u.id
      WHERE v.id = $1
        AND COALESCE(v.is_deleted, false) = false
      `,
      [qrCode.vehicle_id]
    );

    if (vehicleResult.rows.length === 0) {
      return { error: { status: 404, message: "Vehicle details not found" } };
    }

    return { vehicle: vehicleResult.rows[0], qrCode };
  }

  const result = await pool.query(
    `
    SELECT v.*, u.email, u.subscription_end
    FROM vehicles v
    JOIN users u ON v.user_id = u.id
    WHERE (UPPER(v.vehicle_number) = UPPER($1) OR UPPER(v.vehicle_display_name) = UPPER($1))
      AND COALESCE(v.is_deleted, false) = false
    `,
    [scanKey]
  );

  if (result.rows.length === 0) {
    return { error: { status: 404, message: "Vehicle not found" } };
  }

  return { vehicle: result.rows[0] };
}

// Global variable to store the current vehicle number for incoming calls
global.currentVehicleCall = null;

router.post("/scan", async (req, res) => {
  const { vehicleNumber, scanLatitude, scanLongitude, scanAccuracy, callType } = req.body;

  try {
    const resolved = await resolveVehicleForScan(vehicleNumber);

    if (resolved.error) {
      return res.status(resolved.error.status).json({ message: resolved.error.message });
    }

    const vehicle = resolved.vehicle;

    const lat = scanLatitude != null ? parseFloat(scanLatitude) : null;
    const lon = scanLongitude != null ? parseFloat(scanLongitude) : null;
    const hasScanCoords = !Number.isNaN(lat) && !Number.isNaN(lon);

    let city = "Unknown city";
    let country = "Unknown country";
    let ip = null;
    let latitude = null;
    let longitude = null;
    let mapUrl = null;

    if (hasScanCoords) {
      latitude = lat;
      longitude = lon;
      mapUrl = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
    } else {
      // 🌍 Get IP address of requester
      const forwarded = req.headers["x-forwarded-for"];
      const clientIp = forwarded ? forwarded.split(",")[0].trim() : req.socket.remoteAddress;
      const probeIp = (clientIp === "::1" || clientIp.startsWith("127.")) ? "8.8.8.8" : clientIp;

      // 🌍 Get location via IP fallback
      const geoResponse = await fetch(
        `http://ip-api.com/json/${probeIp}?fields=status,country,city,query,lat,lon`
      );
      const geoData = await geoResponse.json();

      city = geoData.city || "Unknown city";
      country = geoData.country || "Unknown country";
      latitude = geoData.lat != null ? geoData.lat : null;
      longitude = geoData.lon != null ? geoData.lon : null;
      ip = geoData.query || probeIp;
      mapUrl = latitude !== null && longitude !== null
        ? `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
        : null;
    }

    // 🔥 Insert scan with location
    const insertScanResult = await pool.query(
      `
      INSERT INTO scans (
        vehicle_id,
        ip_address,
        city,
        country,
        latitude,
        longitude,
        map_url,
        scanned_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      RETURNING id
      `,
      [vehicle.id, ip, city, country, latitude, longitude, mapUrl]
    );

    const scanId = insertScanResult.rows[0]?.id;
    const maskedPhone =
      "XXXXXXX" + vehicle.owner_phone.slice(-3);

    // Send response immediately
    res.json({
      ownerName: vehicle.owner_name,
      phone: maskedPhone,
      ownerPhone: vehicle.owner_phone,
      emergencyContact: vehicle.emergency_contact,
      doNotDisturb: Boolean(vehicle.do_not_disturb),
      latitude,
      longitude,
      mapUrl,
      scanLatitude: hasScanCoords ? latitude : null,
      scanLongitude: hasScanCoords ? longitude : null,
      scanAccuracy: hasScanCoords ? parseFloat(scanAccuracy) : null,
      scanId,
      callType: callType || "owner",
    });

    const coordinatesText = hasScanCoords
      ? ` Coordinates: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}.`
      : "";
    const locationText = mapUrl ? ` Location: ${mapUrl}` : "";
    const placeText = hasScanCoords ? "at the scanned coordinates" : `in ${city}, ${country}`;
    const vehicleIdentifier = vehicle.vehicle_number || vehicle.vehicle_display_name || "your vehicle";

    // 🔔 Send SMS via Exotel asynchronously (doesn't block the response)
    notifyOwnerSms(
      vehicle.owner_phone,
      `Your vehicle ${vehicleIdentifier} was scanned at ${new Date().toLocaleString()} ${placeText}.${coordinatesText}${locationText}`
    ).catch(err => console.error('SMS send failed:', err));

    // Async: prune old scans for this vehicle to keep storage bounded
    (async () => {
      try {
        // 1) Delete scans older than 2 months for this vehicle and remove files
        const oldRes = await pool.query(
          "SELECT scan_image FROM scans WHERE vehicle_id = $1 AND scanned_at < NOW() - interval '2 months' AND scan_image IS NOT NULL",
          [vehicle.id]
        );

        for (const row of oldRes.rows) {
          try {
            const filePath = path.join(uploadDir, row.scan_image);
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          } catch (fsErr) {
            console.error('Failed to remove old scan image file:', fsErr);
          }
        }

        await pool.query(
          "DELETE FROM scans WHERE vehicle_id = $1 AND scanned_at < NOW() - interval '2 months'",
          [vehicle.id]
        );

        // 2) Ensure we keep at most 100 scans per vehicle — delete oldest beyond latest 100
        const overflow = await pool.query(
          `SELECT id, scan_image FROM scans WHERE vehicle_id = $1 ORDER BY scanned_at DESC OFFSET 100`,
          [vehicle.id]
        );

        if (overflow.rows.length > 0) {
          const idsToDelete = overflow.rows.map(r => r.id);

          for (const r of overflow.rows) {
            try {
              if (r.scan_image) {
                const filePath = path.join(uploadDir, r.scan_image);
                if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
              }
            } catch (fsErr) {
              console.error('Failed to remove overflow scan image file:', fsErr);
            }
          }

          await pool.query(
            'DELETE FROM scans WHERE id = ANY($1)',
            [idsToDelete]
          );
        }
      } catch (pruneErr) {
        console.error('Scan pruning failed:', pruneErr);
      }
    })();

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// New endpoint: POST /scan/complete - Combines location + vehicle picture in ONE DB call
// Then sends SMS only after successful DB insert
router.post("/scan/complete", scanPhotoUpload, async (req, res) => {
  try {
    const { scanId, vehicleNumber, callType } = req.body;
    const file = req.file;
    let scanImageFileName = null;
    let scanImageName = null;

    // callType determines if vehicle picture is required
    // "owner" = vehicle picture required
    // "emergency" = vehicle picture optional
    const isEmergencyFlow = callType === "emergency";

    if (!scanId) {
      return res.status(400).json({ message: "scanId is required" });
    }

    if (!vehicleNumber) {
      return res.status(400).json({ message: "vehicleNumber is required" });
    }

    // For Call Owner flow: vehicle picture is mandatory
    if (!isEmergencyFlow && !file) {
      return res.status(400).json({ 
        message: "Scan photo is required for Call Owner flow",
        errorCode: "PHOTO_REQUIRED"
      });
    }

    // For Emergency flow: vehicle picture is optional
    if (file) {
      // Validate scan expiry before updating
      const scanRow = await pool.query(
        "SELECT id, scanned_at FROM scans WHERE id = $1",
        [scanId]
      );

      if (scanRow.rows.length === 0) {
        return res.status(404).json({ message: "Scan record not found" });
      }

      // Check expiry: scanned_at must be within last 5 minutes
      const isExpiredResult = await pool.query(
        "SELECT (NOW() - $1) > interval '5 minutes' AS expired",
        [scanRow.rows[0].scanned_at]
      );

      if (isExpiredResult.rows[0].expired) {
        return res.status(410).json({ message: "Scan has expired. Please rescan the QR code." });
      }

      scanImageFileName = file.filename;
      scanImageName = file.originalname;
    }

    // Get vehicle info for SMS content
    const vehicleResult = await pool.query(
      `
      SELECT v.*, u.email, u.subscription_end, u.phone
      FROM vehicles v
      JOIN users u ON v.user_id = u.id
      WHERE (UPPER(v.vehicle_number) = UPPER($1) OR UPPER(v.vehicle_display_name) = UPPER($1))
        AND COALESCE(v.is_deleted, false) = false
      `,
      [vehicleNumber]
    );

    if (vehicleResult.rows.length === 0) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    const vehicle = vehicleResult.rows[0];

    // 🔥 SINGLE DB CALL: Update scans table with location + vehicle picture
    const updateResult = await pool.query(
      `UPDATE scans 
       SET scan_image = $1, 
           scan_image_name = $2 
       WHERE id = $3
       RETURNING id, vehicle_id, latitude, longitude, map_url, city, country`,
      [scanImageFileName, scanImageName, scanId]
    );

    if (updateResult.rows.length === 0) {
      return res.status(404).json({ message: "Scan record not found" });
    }

    const scanData = updateResult.rows[0];

    // 🔔 SEND SMS ONLY AFTER successful DB insert
    const coordinatesText = scanData.latitude && scanData.longitude
      ? ` Coordinates: ${scanData.latitude.toFixed(6)}, ${scanData.longitude.toFixed(6)}.`
      : "";
    const locationText = scanData.map_url ? ` Location: ${scanData.map_url}` : "";
    const placeText = scanData.latitude && scanData.longitude 
      ? "at the scanned coordinates" 
      : `in ${scanData.city}, ${scanData.country}`;
    const vehicleIdentifier = vehicle.vehicle_number || vehicle.vehicle_display_name || "your vehicle";

    const smsBody = `Your vehicle ${vehicleIdentifier} was scanned at ${new Date().toLocaleString()} ${placeText}.${coordinatesText}${locationText}`;

    // Send SMS asynchronously
    notifyOwnerSms(vehicle.owner_phone, smsBody)
      .catch(err => console.error('SMS send failed:', err));

    res.json({
      message: "Scan completed successfully with photo and location",
      scanId: scanData.id,
      hasPhoto: !!scanImageFileName,
      scanImageUrl: scanImageFileName 
        ? `${req.protocol}://${req.get("host")}/uploads/${scanImageFileName}`
        : null,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/scan/photo", scanPhotoUpload, async (req, res) => {
  try {
    const { scanId } = req.body;
    const file = req.file;

    if (!scanId) {
      return res.status(400).json({ message: "scanId is required" });
    }
    if (!file) {
      return res.status(400).json({ message: "Scan photo file is required" });
    }

    const result = await pool.query(
      "SELECT id, scanned_at FROM scans WHERE id = $1",
      [scanId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Scan record not found" });
    }

    const scanRow = result.rows[0];
    // Check expiry: scanned_at must be within last 5 minutes
    const isExpiredResult = await pool.query(
      "SELECT (NOW() - $1) > interval '5 minutes' AS expired",
      [scanRow.scanned_at]
    );

    if (isExpiredResult.rows[0].expired) {
      return res.status(410).json({ message: "Scan has expired. Please rescan the QR code." });
    }

    await pool.query(
      `UPDATE scans SET scan_image = $1, scan_image_name = $2 WHERE id = $3`,
      [file.filename, file.originalname, scanId]
    );

    res.json({
      message: "Scan photo uploaded successfully",
      scanImageUrl: `${req.protocol}://${req.get("host")}/uploads/${file.filename}`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Middleware to verify token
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

// Admin-only middleware
const verifyAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
};

router.post("/add", verifyToken, async (req, res, next) => {
  try {
    const userId = req.user.userId || req.user.id;
    const userResult = await pool.query(
      "SELECT subscription_tier FROM users WHERE id = $1",
      [userId]
    );
    const subscriptionTier = userResult.rows[0]?.subscription_tier || 1;
    const vehicleLimit = subscriptionTier === 2 ? 5 : 2;

    const countResult = await pool.query(
      "SELECT COUNT(*) AS total FROM vehicles WHERE user_id = $1 AND COALESCE(is_deleted, false) = false",
      [userId]
    );
    const existingVehicles = parseInt(countResult.rows[0].total, 10);

    if (existingVehicles >= vehicleLimit) {
      return res.status(400).json({ message: "You reached maximum number of vehicles limit, Please contact customer Support" });
    }

    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
}, (req, res, next) => {
  uploadFields(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ message: "RC and Aadhar documents must be 5MB or smaller" });
      }
      return res.status(400).json({ message: err.message || "File upload failed" });
    }
    next();
  });
}, async (req, res) => {
    const { vehicleNumber, vehicleDisplayName, ownerName, ownerPhone, emergencyContact } = req.body;
  const rcFile = req.files?.rc?.[0];
  const adharFile = req.files?.adhar?.[0];

  if (!ownerName || !ownerPhone || !emergencyContact) {
    return res.status(400).json({ message: "Owner name, phone, and emergency contact are required" });
  }

  if ((rcFile && rcFile.size > MAX_FILE_SIZE) || (adharFile && adharFile.size > MAX_FILE_SIZE)) {
    return res.status(400).json({ message: "RC and Aadhar documents must be 5MB or smaller" });
  }

  try {
    console.log("/vehicles/add requested by user:", req.user);

    const rcFileBuffer = rcFile ? fs.readFileSync(rcFile.path) : null;
    const adharFileBuffer = adharFile ? fs.readFileSync(adharFile.path) : null;

    const vehicleInsertResult = await pool.query(
      `INSERT INTO vehicles (
          user_id,
          vehicle_number,
          vehicle_display_name,
          owner_name,
          owner_phone,
          emergency_contact,
          rc_document,
          adhar_document,
          rc_document_name,
          adhar_document_name,
          rc_document_data,
          adhar_document_data,
          is_verified,
          is_deleted
        )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        req.user.userId || req.user.id,
        vehicleNumber ? vehicleNumber.toUpperCase() : null,
        vehicleDisplayName || null,
        ownerName,
        ownerPhone,
        emergencyContact,
        rcFile ? rcFile.filename : null,
        adharFile ? adharFile.filename : null,
        rcFile ? rcFile.originalname : null,
        adharFile ? adharFile.originalname : null,
        rcFileBuffer,
        adharFileBuffer,
        false,
        false,
      ]
    );

    const vehicleId = vehicleInsertResult.rows[0]?.id;

    if (!req.body.qrCodeId) {
      await qrCodeHelpers.createGeneratedQRCodeForVehicle(vehicleId);
    }

    res.json({
      message: "Vehicle added successfully; pending admin approval",
      vehicleId,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

const QRCode = require("qrcode");

// Get logged-in user's vehicles
router.get("/my", verifyToken, async (req, res) => {
  try {
    console.log("/vehicles/my requested by user:", req.user);
    const result = await pool.query(
      "SELECT * FROM vehicles WHERE user_id = $1 AND COALESCE(is_deleted, false) = false",
      [req.user.userId || req.user.id]
    );

    const vehicles = await Promise.all(
      result.rows.map(async (vehicle) => {
        let qrImage = null;
        const identifier = vehicle.vehicle_display_name || vehicle.vehicle_number;

        const taggedQrResult = await pool.query(
          "SELECT qr_code_value FROM qr_codes WHERE vehicle_id = $1 AND status IN ('Generated', 'Activated') ORDER BY COALESCE(activated_date, created_date) DESC LIMIT 1",
          [vehicle.id]
        );

        const taggedQrValue = taggedQrResult.rows[0]?.qr_code_value;
        const qrPayload = taggedQrValue || (vehicle.is_verified && identifier
          ? `https://tracking-system-liart.vercel.app/scan/${encodeURIComponent(identifier)}`
          : null);

        if (qrPayload) {
          qrImage = await QRCode.toDataURL(qrPayload);
        }

        return {
          ...vehicle,
          qr: qrImage,
          rc_url: vehicle.rc_document ? `${req.protocol}://${req.get("host")}/uploads/${vehicle.rc_document}` : null,
          adhar_url: vehicle.adhar_document ? `${req.protocol}://${req.get("host")}/uploads/${vehicle.adhar_document}` : null,
        };
      })
    );

    res.json(vehicles);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Soft delete a vehicle for the logged-in user
router.patch("/delete/:vehicleId", verifyToken, async (req, res) => {
  try {
    const { vehicleId } = req.params;
    const result = await pool.query(
      "SELECT user_id FROM vehicles WHERE id = $1 AND COALESCE(is_deleted, false) = false",
      [vehicleId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    if (result.rows[0].user_id !== (req.user.userId || req.user.id)) {
      return res.status(403).json({ message: "Not authorized to delete this vehicle" });
    }

    await pool.query(
      "UPDATE vehicles SET is_deleted = true WHERE id = $1",
      [vehicleId]
    );

    res.json({ message: "Vehicle deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Update a vehicle for the logged-in user
router.put("/update/:vehicleId", verifyToken, uploadFields, async (req, res) => {
  try {
    const { vehicleId } = req.params;
    const { vehicleNumber, vehicleDisplayName, ownerName, ownerPhone, emergencyContact, doNotDisturb } = req.body;
    const rcFile = req.files?.rc?.[0];
    const adharFile = req.files?.adhar?.[0];

    const vehicleCheck = await pool.query(
      "SELECT * FROM vehicles WHERE id = $1 AND COALESCE(is_deleted, false) = false",
      [vehicleId]
    );

    if (vehicleCheck.rows.length === 0) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    const vehicle = vehicleCheck.rows[0];
    if (vehicle.user_id !== (req.user.userId || req.user.id)) {
      return res.status(403).json({ message: "Not authorized to update this vehicle" });
    }

    if (!ownerName || !ownerPhone || !emergencyContact) {
      return res.status(400).json({ message: "Owner name, phone, and emergency contact are required" });
    }

    if ((rcFile && rcFile.size > MAX_FILE_SIZE) || (adharFile && adharFile.size > MAX_FILE_SIZE)) {
      return res.status(400).json({ message: "RC and Aadhar documents must be 5MB or smaller" });
    }

    const rcFileBuffer = rcFile ? fs.readFileSync(rcFile.path) : null;
    const adharFileBuffer = adharFile ? fs.readFileSync(adharFile.path) : null;
    const doNotDisturbValue = doNotDisturb === undefined || doNotDisturb === null
      ? null
      : (typeof doNotDisturb === "string"
          ? doNotDisturb.toLowerCase() === "true"
          : Boolean(doNotDisturb));

    await pool.query(
      `UPDATE vehicles SET
          vehicle_number = $1,
          vehicle_display_name = $2,
          owner_name = $3,
          owner_phone = $4,
          emergency_contact = $5,
          do_not_disturb = COALESCE($6, do_not_disturb),
          rc_document = COALESCE($7, rc_document),
          adhar_document = COALESCE($8, adhar_document),
          rc_document_name = COALESCE($9, rc_document_name),
          adhar_document_name = COALESCE($10, adhar_document_name),
          rc_document_data = COALESCE($11, rc_document_data),
          adhar_document_data = COALESCE($12, adhar_document_data)
        WHERE id = $13`,
      [
        vehicleNumber ? vehicleNumber.toUpperCase() : null,
        vehicleDisplayName || null,
        ownerName,
        ownerPhone,
        emergencyContact,
        doNotDisturbValue,
        rcFile ? rcFile.filename : null,
        adharFile ? adharFile.filename : null,
        rcFile ? rcFile.originalname : null,
        adharFile ? adharFile.originalname : null,
        rcFileBuffer,
        adharFileBuffer,
        vehicleId,
      ]
    );

    res.json({ message: "Vehicle updated successfully" });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Admin: list pending vehicles or lookup a specific vehicle by number
router.get("/pending", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const vehicleNumber = req.query.vehicleNumber?.trim();

    if (vehicleNumber) {
      const result = await pool.query(
        "SELECT * FROM vehicles WHERE UPPER(vehicle_number) = UPPER($1) AND COALESCE(is_deleted, false) = false ORDER BY id ASC",
        [vehicleNumber]
      );

      return res.json({
        data: result.rows,
        page: 1,
        pageSize: result.rows.length,
        total: result.rows.length,
        totalPages: 1,
      });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const pageSize = 10;
    const offset = (page - 1) * pageSize;

    const countResult = await pool.query(
      "SELECT COUNT(*) AS total FROM vehicles WHERE is_verified = false AND COALESCE(is_deleted, false) = false"
    );
    const total = parseInt(countResult.rows[0].total, 10);
    const totalPages = Math.ceil(total / pageSize);

    const result = await pool.query(
      "SELECT * FROM vehicles WHERE is_verified = false AND COALESCE(is_deleted, false) = false ORDER BY id ASC LIMIT $1 OFFSET $2",
      [pageSize, offset]
    );

    res.json({
      data: result.rows,
      page,
      pageSize,
      total,
      totalPages,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Admin: list all vehicles by status for document verification
router.get("/all", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const vehicleNumber = req.query.vehicleNumber?.trim();
    const status = req.query.status || "All";
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const pageSize = 10;
    const offset = (page - 1) * pageSize;

    const conditions = ["COALESCE(is_deleted, false) = false"];
    if (status === "Pending") {
      conditions.push("is_verified = false");
    } else if (status === "Approved") {
      conditions.push("is_verified = true");
    }

    if (vehicleNumber) {
      const result = await pool.query(
        `SELECT * FROM vehicles WHERE UPPER(vehicle_number) = UPPER($1) AND ${conditions.join(" AND ")} ORDER BY id ASC`,
        [vehicleNumber]
      );

      return res.json({
        data: result.rows,
        page: 1,
        pageSize: result.rows.length,
        total: result.rows.length,
        totalPages: 1,
      });
    }

    const countResult = await pool.query(
      `SELECT COUNT(*) AS total FROM vehicles WHERE ${conditions.join(" AND ")}`
    );
    const total = parseInt(countResult.rows[0].total, 10);
    const totalPages = Math.ceil(total / pageSize);

    const result = await pool.query(
      `SELECT * FROM vehicles WHERE ${conditions.join(" AND ")} ORDER BY id ASC LIMIT $1 OFFSET $2`,
      [pageSize, offset]
    );

    res.json({
      data: result.rows,
      page,
      pageSize,
      total,
      totalPages,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Admin: serve vehicle document by ID and type
router.get("/document/:vehicleId/:type", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const { vehicleId, type } = req.params;
    if (!["rc", "adhar"].includes(type)) {
      return res.status(400).json({ message: "Invalid document type" });
    }

    const filenameField = type === "rc" ? "rc_document" : "adhar_document";
    const originalNameField = type === "rc" ? "rc_document_name" : "adhar_document_name";
    const dataField = type === "rc" ? "rc_document_data" : "adhar_document_data";

    const result = await pool.query(
      `SELECT ${filenameField}, ${originalNameField}, ${dataField} FROM vehicles WHERE id = $1`,
      [vehicleId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    const vehicle = result.rows[0];
    const filename = vehicle[filenameField];
    const originalName = vehicle[originalNameField];
    const fileData = vehicle[dataField];

    if (filename) {
      const filePath = path.join(__dirname, "..", "uploads", filename);
      if (fs.existsSync(filePath)) {
        return res.sendFile(filePath);
      }
    }

    if (fileData) {
      const safeName = originalName || `${type}_document`;
      const ext = path.extname(safeName).toLowerCase();
      let contentType = "application/octet-stream";
      if (ext === ".pdf") contentType = "application/pdf";
      else if (ext === ".jpg" || ext === ".jpeg") contentType = "image/jpeg";
      else if (ext === ".png") contentType = "image/png";

      res.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
      res.setHeader("Content-Type", contentType);
      return res.send(fileData);
    }

    return res.status(404).json({ message: "Document not found" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

router.get("/stats", verifyToken, async (req, res) => {
  try {
    console.log("/vehicles/stats requested by user:", req.user);
    const result = await pool.query(
      `
      SELECT 
        v.id,
        v.vehicle_display_name,
        v.vehicle_number,
        COUNT(s.id) AS total_scans,
        MAX(s.scanned_at) AS last_scanned,
        COALESCE(
          (
            SELECT json_agg(scan_item)
            FROM (
              SELECT json_build_object(
                'city', s2.city,
                'country', s2.country,
                'latitude', s2.latitude,
                'longitude', s2.longitude,
                'map_url', s2.map_url,
                'scan_image', s2.scan_image,
                'scan_image_name', s2.scan_image_name,
                'scanned_at', s2.scanned_at
              ) AS scan_item
              FROM scans s2
              WHERE s2.vehicle_id = v.id
              ORDER BY s2.scanned_at DESC
            ) sub
          ), '[]'
        ) AS scan_locations
      FROM vehicles v
      LEFT JOIN scans s ON v.id = s.vehicle_id
      WHERE v.user_id = $1 AND COALESCE(v.is_deleted, false) = false
      GROUP BY v.id
      `,
      [req.user.userId || req.user.id]
    );

    console.log("/vehicles/stats rows:", result.rows.length);
    res.json(result.rows);

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Admin: verify vehicle documents
router.post("/verify/:vehicleId", verifyToken, verifyAdmin, async (req, res) => {
  try {
    const { vehicleId } = req.params;
    const verifierName = [req.user.firstName, req.user.middleName, req.user.lastName]
      .filter(Boolean)
      .join(" ") || null;
    await pool.query(
      "UPDATE vehicles SET is_verified = true, verified_by = $2, verified_at = NOW(), verification_status = 'approved' WHERE id = $1",
      [vehicleId, verifierName]
    );
    res.json({ message: "Vehicle verified" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});
 


// GET /call/:vehicleNumber - returns Exotel XML to dial owner
router.get("/call/:vehicleNumber", async (req, res) => {
  const { vehicleNumber } = req.params;

  try {
    const result = await pool.query(
      `SELECT v.owner_phone, u.subscription_end
       FROM vehicles v
       JOIN users u ON v.user_id = u.id
       WHERE (v.vehicle_number = $1 OR v.vehicle_display_name = $1)
         AND COALESCE(v.is_deleted, false) = false`,
      [vehicleNumber]
    );

    if (result.rows.length === 0) {
      return res.status(404).send("Vehicle not found");
    }

    const { owner_phone: ownerPhone, subscription_end: subscriptionEnd } = result.rows[0];
    if (!subscriptionEnd || new Date(subscriptionEnd) < new Date()) {
      return res.status(403).send("Owner subscription has expired. Call not allowed.");
    }

    // Return Exotel XML to dial the owner
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Dial callerId="${process.env.EXOTEL_PHONE_NUMBER}">
    ${ownerPhone}
  </Dial>
</Response>`;

    res.type('text/xml');
    res.send(xml);

  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

// POST /connect - connect scanner to owner
router.post("/connect", async (req, res) => {
  const { scannerPhone, vehicleNumber } = req.body;

  try {
    const result = await pool.query(
      `SELECT v.owner_phone, u.subscription_end
       FROM vehicles v
       JOIN users u ON v.user_id = u.id
       WHERE (v.vehicle_number = $1 OR v.vehicle_display_name = $1)
         AND COALESCE(v.is_deleted, false) = false`,
      [vehicleNumber]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    const { owner_phone: ownerPhone, subscription_end: subscriptionEnd } = result.rows[0];
    if (!subscriptionEnd || new Date(subscriptionEnd) < new Date()) {
      return res.status(403).json({ message: "Owner subscription has expired. Connection not allowed." });
    }

    const callSid = await connectScannerToOwner(scannerPhone, ownerPhone);

    res.json({
      message: "Connecting...",
      callSid,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Connection failed" });
  }
});

// POST /set-twiml - store vehicle number and call type for incoming call
router.post("/set-twiml", async (req, res) => {
  const { vehicleNumber, callType } = req.body;
  const type = callType === "emergency" ? "emergency" : "owner";

  try {
    // Store the current call context globally
    global.currentVehicleCall = { vehicleNumber, callType: type };

    console.log(`Set current vehicle call to: ${vehicleNumber} (${type})`);
    res.json({ message: "Vehicle call set", vehicleNumber, callType: type });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to set vehicle call" });
  }
});

// GET/POST /incoming-call - Exotel webhook for incoming calls
router.all("/incoming-call", async (req, res) => {
  try {
    const callContext = global.currentVehicleCall;
    const vehicleNumber = callContext?.vehicleNumber;
    const callType = callContext?.callType || "owner";

    if (!vehicleNumber) {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>No vehicle selected for call</Say>
</Response>`;
      res.type('text/xml');
      return res.send(xml);
    }

    const result = await pool.query(
      `SELECT v.owner_phone, v.emergency_contact, u.subscription_end
       FROM vehicles v
       JOIN users u ON v.user_id = u.id
       WHERE (v.vehicle_number = $1 OR v.vehicle_display_name = $1)
         AND COALESCE(v.is_deleted, false) = false`,
      [vehicleNumber]
    );

    if (result.rows.length === 0) {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>Vehicle not found</Say>
</Response>`;
      res.type('text/xml');
      return res.send(twiml);
    }

    const row = result.rows[0];
    const subscriptionEnd = row.subscription_end;
    if (!subscriptionEnd || new Date(subscriptionEnd) < new Date()) {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>Your subscription has expired. Contact is not allowed.</Say>
</Response>`;
      res.type('text/xml');
      return res.send(twiml);
    }

    const targetPhone = callType === "emergency" ? row.emergency_contact : row.owner_phone;

    if (!targetPhone) {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>Phone number not found for this contact</Say>
</Response>`;
      res.type('text/xml');
      return res.send(xml);
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Dial callerId="${process.env.EXOTEL_PHONE_NUMBER}">
    ${targetPhone}
  </Dial>
</Response>`;

    res.type('text/xml');
    res.send(xml);

  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

module.exports = router;