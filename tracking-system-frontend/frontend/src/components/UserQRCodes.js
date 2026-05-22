import { useState, useEffect } from "react";

function UserQRCodes() {
  const [qrCodes, setQRCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedQR, setSelectedQR] = useState(null);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    fetchUserQRCodes();
  }, []);

  const fetchUserQRCodes = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/qr-codes/user/my-qr-codes`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        setQRCodes(data.qrCodes || []);
      } else {
        setError("Failed to load QR codes");
      }
    } catch (err) {
      console.error(err);
      setError("Error loading QR codes");
    } finally {
      setLoading(false);
    }
  };

  const fetchQRDetails = async (qrCodeId) => {
    try {
      const response = await fetch(
        `${process.env.REACT_APP_API_URL}/qr-codes/user/qr-details/${qrCodeId}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setSelectedQR(data);
        setShowDetails(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const downloadQRCode = async (qrCode) => {
    try {
      const response = await fetch(
        `${process.env.REACT_APP_API_URL}/qr-codes/user/qr-details/${qrCode.id}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        const link = document.createElement("a");
        link.href = data.qrImage;
        link.download = `qr-code-${qrCode.qr_code_value}.png`;
        link.click();
      }
    } catch (err) {
      console.error("Error downloading QR code:", err);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "Available":
        return "#89b89a";
      case "Assigned":
        return "#5effd1";
      case "Activated":
        return "#34d399";
      case "Sold":
        return "#ffc56b";
      default:
        return "#89b89a";
    }
  };

  if (loading) {
    return (
      <div className="help-card">
        <p>Loading your QR codes...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert-banner" style={{
        background: "rgba(255, 107, 122, 0.08)",
        borderColor: "rgba(255, 107, 122, 0.25)",
        color: "#ffd6da",
      }}>
        {error}
      </div>
    );
  }

  return (
    <div className="qr-codes-section">
      <div className="section-title">Current QR Code</div>

      {qrCodes.length === 0 ? (
        <div className="help-card">
          <p>No QR codes assigned yet. Once a QR code is assigned to your vehicle, it will appear here.</p>
        </div>
      ) : (
        <>
          <div className="qr-codes-container">
            {qrCodes.map((qr) => (
              <div key={qr.id} className="qr-code-card">
                <div className="qr-card-header">
                  <div>
                    <p className="qr-code-value" style={{ fontFamily: "monospace", fontSize: "0.85rem" }}>
                      {qr.qr_code_value}
                    </p>
                    <p className="qr-vehicle-info" style={{ fontSize: "0.85rem", color: "#89b89a", marginTop: 4 }}>
                      {qr.vehicle_display_name || qr.vehicle_number || "Not yet assigned to vehicle"}
                    </p>
                  </div>
                  <span
                    className="qr-status-badge"
                    style={{
                      background: `${getStatusColor(qr.status)}20`,
                      color: getStatusColor(qr.status),
                      padding: "4px 10px",
                      borderRadius: 6,
                      fontSize: "0.8rem",
                      fontWeight: 500,
                    }}
                  >
                    {qr.status}
                  </span>
                </div>

                <div className="qr-card-details" style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                  fontSize: "0.85rem",
                  color: "#89b89a",
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: "1px solid rgba(255, 255, 255, 0.05)",
                }}>
                  {qr.activator_id && (
                    <div>
                      <p style={{ margin: 0, color: "#bddcc7" }}>Activator ID</p>
                      <p style={{ margin: "4px 0 0", color: "#f6fff9" }}>{qr.activator_id}</p>
                    </div>
                  )}
                  {qr.activated_date && (
                    <div>
                      <p style={{ margin: 0, color: "#bddcc7" }}>Activated Date</p>
                      <p style={{ margin: "4px 0 0", color: "#f6fff9" }}>
                        {new Date(qr.activated_date).toLocaleDateString()}
                      </p>
                    </div>
                  )}
                </div>

                <div className="qr-card-actions" style={{
                  display: "flex",
                  gap: 10,
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: "1px solid rgba(255, 255, 255, 0.05)",
                }}>
                  <button
                    onClick={() => fetchQRDetails(qr.id)}
                    className="secondary-btn"
                    style={{ flex: 1, fontSize: "0.85rem", padding: "8px 12px" }}
                  >
                    View Details
                  </button>
                  <button
                    onClick={() => downloadQRCode(qr)}
                    className="primary-btn"
                    style={{ flex: 1, fontSize: "0.85rem", padding: "8px 12px" }}
                  >
                    Download
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Help Note */}
          <div style={{
            background: "rgba(56, 224, 178, 0.05)",
            padding: 16,
            borderRadius: 12,
            border: "1px solid rgba(56, 224, 178, 0.1)",
            marginTop: 16,
          }}>
            <p style={{
              margin: 0,
              color: "#a8f0dd",
              fontSize: "0.9rem",
              lineHeight: 1.5,
            }}>
              <strong>📝 Need Help?</strong> If you are facing any issue with your QR code or need a replacement/update, please{" "}
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  const helpSection = document.querySelector('[data-section="help"]');
                  if (helpSection) {
                    helpSection.scrollIntoView({ behavior: "smooth" });
                  }
                }}
                style={{
                  color: "#38e0b2",
                  textDecoration: "underline",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                raise a Help Request
              </a>.
            </p>
          </div>
        </>
      )}

      {/* QR Details Modal */}
      {showDetails && selectedQR && (
        <div
          className="register-modal-overlay"
          onClick={() => setShowDetails(false)}
        >
          <div
            className="register-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 500 }}
          >
            <div className="register-modal-icon">
              {selectedQR.qrImage && (
                <img
                  src={selectedQR.qrImage}
                  alt="QR Code"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                  }}
                />
              )}
            </div>

            <h3 className="register-modal-title">QR Code Details</h3>

            <div style={{
              background: "rgba(255, 255, 255, 0.03)",
              padding: 12,
              borderRadius: 10,
              marginBottom: 16,
              textAlign: "left",
            }}>
              <p style={{
                fontSize: "0.85rem",
                color: "#89b89a",
                margin: "8px 0 4px",
              }}>
                QR Code Value
              </p>
              <p style={{
                fontSize: "0.9rem",
                color: "#f6fff9",
                margin: 0,
                fontFamily: "monospace",
                wordBreak: "break-all",
              }}>
                {selectedQR.qr_code_value}
              </p>
            </div>

            <div style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 12,
              marginBottom: 16,
            }}>
              <div>
                <p style={{
                  fontSize: "0.85rem",
                  color: "#89b89a",
                  margin: "0 0 4px",
                }}>
                  Status
                </p>
                <p style={{
                  fontSize: "0.9rem",
                  color: "#f6fff9",
                  margin: 0,
                }}>
                  {selectedQR.status}
                </p>
              </div>
              <div>
                <p style={{
                  fontSize: "0.85rem",
                  color: "#89b89a",
                  margin: "0 0 4px",
                }}>
                  Created Date
                </p>
                <p style={{
                  fontSize: "0.9rem",
                  color: "#f6fff9",
                  margin: 0,
                }}>
                  {new Date(selectedQR.created_date).toLocaleDateString()}
                </p>
              </div>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setShowDetails(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  downloadQRCode(selectedQR);
                  setShowDetails(false);
                }}
              >
                Download QR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserQRCodes;
