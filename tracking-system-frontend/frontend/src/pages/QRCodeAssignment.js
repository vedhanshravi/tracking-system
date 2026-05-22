import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import './QRCodeManagement.css';

function QRCodeAssignment() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("generate"); // generate or assign
  const [quantity, setQuantity] = useState(10);
  const [dealerId, setDealerId] = useState("");
  const [scannedQRCodes, setScannedQRCodes] = useState([]);
  const [qrInput, setQRInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState(""); // success, error
  const [generatedQRs, setGeneratedQRs] = useState([]);

  const handleGenerateQRCodes = async () => {
    if (!quantity || quantity < 1 || quantity > 1000) {
      setMessage("Quantity must be between 1 and 1000");
      setMessageType("error");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/qr-codes/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: JSON.stringify({
          quantity: parseInt(quantity),
          dealerId: dealerId || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Failed to generate QR codes");
        setMessageType("error");
        return;
      }

      setGeneratedQRs(data.qrCodes);
      setMessage(`${data.count} QR codes generated successfully`);
      setMessageType("success");
      setQuantity(10);
      setDealerId("");
    } catch (err) {
      console.error(err);
      setMessage("Error generating QR codes");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleScanQRCode = () => {
    if (!qrInput.trim()) {
      setMessage("Please enter or scan a QR code value");
      setMessageType("error");
      return;
    }

    if (scannedQRCodes.includes(qrInput.trim())) {
      setMessage("This QR code is already scanned");
      setMessageType("error");
      setQRInput("");
      return;
    }

    if (scannedQRCodes.length >= 20) {
      setMessage("Maximum 20 QR codes can be scanned at once");
      setMessageType("error");
      return;
    }

    setScannedQRCodes([...scannedQRCodes, qrInput.trim()]);
    setQRInput("");
    setMessage("");
  };

  const removeScannedQR = (index) => {
    setScannedQRCodes(scannedQRCodes.filter((_, i) => i !== index));
  };

  const handleAssignQRCodes = async () => {
    if (scannedQRCodes.length === 0) {
      setMessage("Please scan at least one QR code");
      setMessageType("error");
      return;
    }

    if (!dealerId) {
      setMessage("Please enter Dealer ID");
      setMessageType("error");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/qr-codes/assign-to-dealer`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: JSON.stringify({
          qrCodes: scannedQRCodes,
          dealerId: parseInt(dealerId),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Failed to assign QR codes");
        setMessageType("error");
        return;
      }

      setMessage(`${data.assigned} QR codes assigned successfully${data.failed > 0 ? `, ${data.failed} failed` : ""}`);
      setMessageType("success");
      setScannedQRCodes([]);
      setDealerId("");

      if (data.failedCodes && data.failedCodes.length > 0) {
        console.log("Failed codes:", data.failedCodes);
      }
    } catch (err) {
      console.error(err);
      setMessage("Error assigning QR codes");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadQRs = () => {
    if (generatedQRs.length === 0) return;

    const csvContent = "QR Code ID,QR Code Value,Dealer ID,Status,Created Date\n" +
      generatedQRs.map(qr => 
        `${qr.id},${qr.qrValue},${qr.dealerId || ""},${qr.status},${new Date().toISOString()}`
      ).join("\n");

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qr-codes-${Date.now()}.csv`;
    a.click();
  };

  return (
    <div className="page-container">
      <div className="page-card" style={{ maxWidth: 900 }}>
        <div className="page-hero">
          <h2 className="page-title">QR Code Management</h2>
          <p className="page-subtitle">Generate and assign QR codes to dealers</p>
        </div>

        {message && (
          <div className={`alert-banner ${messageType}`} style={{
            background: messageType === "error" ? "rgba(255, 107, 122, 0.08)" : "rgba(56, 224, 178, 0.08)",
            borderColor: messageType === "error" ? "rgba(255, 107, 122, 0.25)" : "rgba(56, 224, 178, 0.25)",
            color: messageType === "error" ? "#ffd6da" : "#a8f0dd"
          }}>
            {message}
          </div>
        )}

        <div className="tab-list">
          <button
            className={`tab-btn ${activeTab === "generate" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("generate");
              setMessage("");
            }}
          >
            Generate QR Codes
          </button>
          <button
            className={`tab-btn ${activeTab === "assign" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("assign");
              setMessage("");
            }}
          >
            Assign to Dealer
          </button>
        </div>

        {activeTab === "generate" && (
          <div className="form-grid" style={{ gap: 20 }}>
            <div className="form-group">
              <label className="form-label">Number of QR Codes</label>
              <input
                type="number"
                className="input-field"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                min="1"
                max="1000"
                placeholder="Enter quantity (1-1000)"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Dealer ID (Optional)</label>
              <input
                type="text"
                className="input-field"
                value={dealerId}
                onChange={(e) => setDealerId(e.target.value)}
                placeholder="Enter dealer ID or leave empty"
              />
            </div>

            <button
              className="primary-btn"
              onClick={handleGenerateQRCodes}
              disabled={loading}
            >
              {loading ? "Generating..." : "Generate QR Codes"}
            </button>

            {generatedQRs.length > 0 && (
              <div style={{
                background: "rgba(56, 224, 178, 0.08)",
                padding: 16,
                borderRadius: 12,
                border: "1px solid rgba(56, 224, 178, 0.2)",
              }}>
                <p style={{ margin: "0 0 12px", color: "#a8f0dd" }}>
                  <strong>{generatedQRs.length} QR codes generated</strong>
                </p>
                <button
                  className="secondary-btn"
                  onClick={handleDownloadQRs}
                  style={{ width: "auto" }}
                >
                  Download CSV
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === "assign" && (
          <div className="form-grid" style={{ gap: 20 }}>
            <div className="form-group">
              <label className="form-label">Dealer ID *</label>
              <input
                type="text"
                className="input-field"
                value={dealerId}
                onChange={(e) => setDealerId(e.target.value)}
                placeholder="Enter dealer ID"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Scan or Enter QR Code</label>
              <div style={{ display: "flex", gap: 10 }}>
                <input
                  type="text"
                  className="input-field"
                  value={qrInput}
                  onChange={(e) => setQRInput(e.target.value)}
                  onKeyPress={(e) => e.key === "Enter" && handleScanQRCode()}
                  placeholder="Scan QR code or enter value"
                  autoFocus
                />
                <button
                  className="primary-btn"
                  onClick={handleScanQRCode}
                  style={{ width: "auto", minWidth: 100 }}
                  disabled={!qrInput.trim()}
                >
                  Add
                </button>
              </div>
              <p style={{ fontSize: "0.85rem", color: "#89b89a", marginTop: 8 }}>
                Scanned: {scannedQRCodes.length}/20
              </p>
            </div>

            {scannedQRCodes.length > 0 && (
              <div style={{
                background: "rgba(94, 255, 209, 0.05)",
                padding: 16,
                borderRadius: 12,
                border: "1px solid rgba(94, 255, 209, 0.2)",
                maxHeight: 300,
                overflowY: "auto",
              }}>
                <p style={{ margin: "0 0 12px", color: "#a8f0dd" }}>
                  <strong>Scanned QR Codes ({scannedQRCodes.length})</strong>
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {scannedQRCodes.map((qr, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 12px",
                        background: "rgba(255, 255, 255, 0.04)",
                        borderRadius: 8,
                        fontSize: "0.9rem",
                      }}
                    >
                      <span>{qr}</span>
                      <button
                        onClick={() => removeScannedQR(idx)}
                        style={{
                          background: "rgba(255, 107, 122, 0.2)",
                          border: "none",
                          color: "#ff6b7a",
                          padding: "4px 8px",
                          borderRadius: 4,
                          cursor: "pointer",
                          fontSize: "0.8rem",
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              className="primary-btn"
              onClick={handleAssignQRCodes}
              disabled={loading || scannedQRCodes.length === 0 || !dealerId}
            >
              {loading ? "Assigning..." : `Assign ${scannedQRCodes.length} QR Codes`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default QRCodeAssignment;
