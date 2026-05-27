import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

function Admin() {
  const [documentVehicles, setDocumentVehicles] = useState([]);
  const [helpIssues, setHelpIssues] = useState([]);
  const [helpError, setHelpError] = useState("");
  const [helpLoading, setHelpLoading] = useState(false);
  const [helpFilterStatus, setHelpFilterStatus] = useState("All");
  const [documentFilterStatus, setDocumentFilterStatus] = useState("All");
  const [activeAdminTab, setActiveAdminTab] = useState("documents");
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [vehicleNumberSearch, setVehicleNumberSearch] = useState("");
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [user, setUser] = useState(null);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const navigate = useNavigate();
  const token = localStorage.getItem("token");

  const fetchDocumentVehicles = useCallback(async (pageNumber = 1, searchText = "", status = documentFilterStatus) => {
    try {
      const query = [];
      if (searchText) {
        query.push(`vehicleNumber=${encodeURIComponent(searchText)}`);
      }
      if (status && status !== "All") {
        query.push(`status=${encodeURIComponent(status)}`);
      }
      query.push(`page=${pageNumber}`);

      const response = await fetch(`${process.env.REACT_APP_API_URL}/vehicles/all?${query.join("&")}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        const data = await response.json();
        setError(data.message || "Failed to load document vehicles");
        setDocumentVehicles([]);
        return;
      }
      const result = await response.json();
      setDocumentVehicles(result.data || []);
      setPage(result.page || 1);
      setTotalPages(result.totalPages || 1);
      setError("");
    } catch (err) {
      setError("Server error while loading document vehicles");
      setDocumentVehicles([]);
    }
  }, [token, documentFilterStatus]);

  const fetchHelpIssues = useCallback(async () => {
    if (!token) return;
    setHelpLoading(true);
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/help/all`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        const data = await response.json();
        setHelpError(data.message || "Failed to load help issues");
        setHelpIssues([]);
        return;
      }
      const result = await response.json();
      setHelpIssues(result);
      setHelpError("");
    } catch (err) {
      setHelpError("Server error while loading help issues");
      setHelpIssues([]);
    } finally {
      setHelpLoading(false);
    }
  }, [token]);

  const fetchUser = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/users/me`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        setUser(null);
        return;
      }
      const userData = await response.json();
      setUser(userData);
    } catch (err) {
      console.error(err);
      setUser(null);
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      navigate("/admin-login");
      return;
    }
    fetchDocumentVehicles();
    fetchUser();
  }, [navigate, token, fetchDocumentVehicles, fetchUser]);

  useEffect(() => {
    if (token) {
      fetchHelpIssues();
    }
  }, [token, fetchHelpIssues]);

  const handleUpdateIssueStatus = async (issueId, status) => {
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/help/status/${issueId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const data = await response.json();
        alert(data.message || "Failed to update issue status");
        return;
      }
      fetchHelpIssues();
      alert("Issue status updated");
    } catch (err) {
      console.error(err);
      alert("Server error while updating issue status");
    }
  };

  const handleSearch = async () => {
    if (!vehicleNumberSearch.trim()) {
      setIsSearchActive(false);
      fetchDocumentVehicles(1, "", documentFilterStatus);
      return;
    }
    setIsSearchActive(true);
    fetchDocumentVehicles(1, vehicleNumberSearch.trim(), documentFilterStatus);
  };

  const clearSearch = () => {
    setVehicleNumberSearch("");
    setIsSearchActive(false);
    fetchDocumentVehicles(1, "", documentFilterStatus);
  };

  const handleVerify = async (vehicleId) => {
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/vehicles/verify/${vehicleId}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        const data = await response.json();
        alert(data.message || "Verification failed");
        return;
      }
      alert("Vehicle verified successfully");
      fetchDocumentVehicles(page, "", documentFilterStatus);
    } catch (err) {
      console.error(err);
      alert("Server error during verification");
    }
  };

  const viewDocument = async (vehicleId, type) => {
    try {
      const response = await fetch(`${process.env.REACT_APP_API_URL}/vehicles/document/${vehicleId}/${type}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const data = await response.json();
        alert(data.message || "Unable to load document");
        return;
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      window.open(url, "_blank");
    } catch (err) {
      console.error(err);
      alert("Unable to load document");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    navigate("/");
  };

  const helpStatusCounts = {
    All: helpIssues.length,
    Open: helpIssues.filter((issue) => issue.status === "Open").length,
    "In progress": helpIssues.filter((issue) => issue.status === "In progress").length,
    Resolved: helpIssues.filter((issue) => issue.status === "Resolved").length,
    Cancelled: helpIssues.filter((issue) => issue.status === "Cancelled").length,
  };

  return (
    <div className="page-container">
      <div className="page-card">
        <div className="page-hero" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div>
            <h2 className="page-title">Admin Dashboard</h2>
            <p className="page-subtitle">Review submitted documents and manage support issues for the tracking platform.</p>
          </div>
          <div className="dashboard-actions">
            <button
              type="button"
              className="dashboard-avatar-button"
              onClick={() => setShowAccountMenu((open) => !open)}
            >
              <div className="dashboard-avatar">
                {user ? user.first_name?.[0]?.toUpperCase() + (user.last_name?.[0]?.toUpperCase() || "") : "AD"}
              </div>
            </button>
            <div className={`dashboard-profile-dropdown ${showAccountMenu ? "open" : ""}`}>
              <p className="badge">Executive</p>
              <p style={{ margin: "14px 0 4px", fontWeight: 700 }}>{user ? `${user.first_name || ""} ${user.last_name || ""}`.trim() : "Admin"}</p>
              <p style={{ margin: "0 0 12px", color: "#94a3b8" }}>{user?.phone || "No mobile number"}</p>
              <div style={{ display: "grid", gap: "10px", marginBottom: "16px" }}>
                <div><strong>Role:</strong> {user?.role || "Admin"}</div>
                <div><strong>Status:</strong> Active</div>
              </div>
              <button className="danger-btn" type="button" onClick={handleLogout}>Logout</button>
            </div>
          </div>
        </div>

        {error && <p className="alert-banner">{error}</p>}

        <div style={{ display: "grid", gap: 16, marginBottom: 20, padding: 20, borderRadius: 18, background: "rgba(56, 224, 178, 0.05)", border: "1px solid rgba(56, 224, 178, 0.12)" }}>
          <div>
            <h3 style={{ margin: 0, marginBottom: 10 }}>Quick access: QR code management</h3>
            <p style={{ margin: 0, color: "#94a3b8" }}>
              Generate, assign and track QR codes from the admin panel. This is the shortcut for tagging vehicles with QR codes and reviewing dealer inventory.
            </p>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button
              type="button"
              className="primary-btn"
              onClick={() => navigate("/admin/qr-codes/assignment")}
            >
              Open QR Code Assignment
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => navigate("/admin/qr-codes/list")}
            >
              Open QR Code Inventory
            </button>
          </div>
        </div>

        <div className="tab-list" style={{ marginBottom: "16px" }}>
          {[
            { id: "documents", label: "Document Verification" },
            { id: "qr", label: "QR Codes" },
            { id: "help", label: "Help Requests" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tab-btn ${activeAdminTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveAdminTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

      {activeAdminTab === "documents" ? (
        <>
          <div style={{ marginBottom: "16px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {['All', 'Pending', 'Approved'].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setDocumentFilterStatus(status)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 4,
                  border: documentFilterStatus === status ? "1px solid #007bff" : "1px solid #ccc",
                  background: documentFilterStatus === status ? "#007bff" : "#f8f9fa",
                  color: documentFilterStatus === status ? "white" : "black",
                  cursor: "pointer",
                }}
              >
                {status}
              </button>
            ))}
          </div>

          <div style={{ marginBottom: "16px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              type="text"
              placeholder="Search by vehicle number"
              value={vehicleNumberSearch}
              onChange={(e) => setVehicleNumberSearch(e.target.value)}
              style={{ padding: "8px", minWidth: "240px" }}
            />
            <button type="button" onClick={handleSearch} style={{ padding: "8px 16px" }}>
              Search
            </button>
            <button type="button" onClick={clearSearch} style={{ padding: "8px 16px" }}>
              Clear
            </button>
          </div>

          {!isSearchActive && (
            <div style={{ marginBottom: "12px" }}>
              <button
                type="button"
                onClick={() => fetchDocumentVehicles(Math.max(page - 1, 1), "", documentFilterStatus)}
                disabled={page <= 1}
                style={{ marginRight: "8px" }}
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => fetchDocumentVehicles(Math.min(page + 1, totalPages), "", documentFilterStatus)}
                disabled={page >= totalPages}
              >
                Next
              </button>
              <span style={{ marginLeft: "16px" }}>
                Page {page} of {totalPages}
              </span>
            </div>
          )}

          {documentVehicles.length === 0 ? (
            <p>No vehicles found for this status.</p>
          ) : (
            documentVehicles.map((vehicle) => (
                <div key={vehicle.id} style={{ border: "1px solid #ccc", padding: "16px", marginBottom: "16px" }}>
                  <p><strong>Vehicle Number:</strong> {vehicle.vehicle_number}</p>
                  <p><strong>Owner Name:</strong> {vehicle.owner_name}</p>
                  <p><strong>Owner Phone:</strong> {vehicle.owner_phone}</p>
                  <p><strong>Emergency Contact:</strong> {vehicle.emergency_contact || "N/A"}</p>
                  <p><strong>Uploaded RC:</strong> {vehicle.rc_document_name || vehicle.rc_document}</p>
                  <p><strong>Uploaded Aadhar:</strong> {vehicle.adhar_document_name || vehicle.adhar_document}</p>
                  <p><strong>Verification Status:</strong> {vehicle.verification_status || (vehicle.is_verified ? "Approved" : "Pending")}</p>
                  <p><strong>Verified By:</strong> {vehicle.verified_by || "N/A"}</p>
                  <p><strong>Verified At:</strong> {vehicle.verified_at ? new Date(vehicle.verified_at).toLocaleString() : "N/A"}</p>

                  <p>
                    RC: <button type="button" onClick={() => viewDocument(vehicle.id, "rc")}>View</button>
                  </p>
                  <p>
                    Aadhar: <button type="button" onClick={() => viewDocument(vehicle.id, "adhar")}>View</button>
                  </p>

                  {!vehicle.is_verified && (
                    <button onClick={() => handleVerify(vehicle.id)}>Mark as Verified</button>
                  )}
                </div>
              ))
          )}
        </>
      ) : activeAdminTab === "qr" ? (
        <div style={{ display: "grid", gap: "20px" }}>
          <div style={{ border: "1px solid rgba(255,255,255,0.08)", padding: 24, borderRadius: 16, background: "#0f172a" }}>
            <h3 style={{ margin: 0, marginBottom: 12 }}>Tag QR Codes</h3>
            <p style={{ margin: 0, color: "#94a3b8" }}>
              Use the QR Code assignment dashboard to generate, assign, and tag QR codes to vehicles.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
              <button
                type="button"
                className="primary-btn"
                onClick={() => navigate("/admin/qr-codes/assignment")}
              >
                Open QR Code Assignment
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => navigate("/admin/qr-codes/list")}
              >
                Open QR Code Inventory
              </button>
            </div>
          </div>
          <div style={{ border: "1px solid rgba(255,255,255,0.08)", padding: 24, borderRadius: 16, background: "#0f172a" }}>
            <h4 style={{ margin: 0, marginBottom: 8 }}>How it works</h4>
            <ul style={{ margin: 0, paddingLeft: 20, color: "#94a3b8" }}>
              <li>Create or assign QR codes to dealers and vehicles.</li>
              <li>Track inventory and activation status in the QR Code Inventory screen.</li>
              <li>Once a QR is assigned to a vehicle, use the vehicle scan flow to tag it.</li>
            </ul>
          </div>
        </div>
      ) : (
        <>
          <div style={{ marginBottom: "16px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {['All', 'Open', 'In progress', 'Resolved', 'Cancelled'].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setHelpFilterStatus(status)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 4,
                  border: helpFilterStatus === status ? "1px solid #007bff" : "1px solid #ccc",
                  background: helpFilterStatus === status ? "#007bff" : "#f8f9fa",
                  color: helpFilterStatus === status ? "white" : "black",
                  cursor: "pointer",
                }}
              >
                {status} ({helpStatusCounts[status]})
              </button>
            ))}
          </div>

          {helpError && <p style={{ color: "red" }}>{helpError}</p>}

          {helpLoading ? (
            <p>Loading help requests...</p>
          ) : helpIssues.length === 0 ? (
            <p>No help requests have been raised yet.</p>
          ) : (
            helpIssues
              .filter((issue) => helpFilterStatus === "All" || issue.status === helpFilterStatus)
              .map((issue) => {
                const badgeColor = issue.status === "Open"
                  ? "#ffeb3b"
                  : issue.status === "In progress"
                  ? "#90caf9"
                  : issue.status === "Resolved"
                  ? "#a5d6a7"
                  : issue.status === "Cancelled"
                  ? "#ef9a9a"
                  : "#e0e0e0";

                return (
                  <div key={issue.id} style={{ border: "1px solid #ccc", padding: "16px", marginBottom: "16px", borderRadius: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                      <p><strong>User:</strong> {issue.first_name} {issue.last_name}</p>
                      <span
                        style={{
                          background: badgeColor,
                          padding: "4px 10px",
                          borderRadius: 999,
                          fontWeight: 600,
                        }}
                      >
                        {issue.status}
                      </span>
                    </div>
                    <p><strong>User Email:</strong> {issue.user_email || "-"}</p>
                    <p><strong>User Phone:</strong> {issue.user_phone || "-"}</p>
                    <p><strong>Contact Email:</strong> {issue.contact_email || "-"}</p>
                    <p><strong>Contact Phone:</strong> {issue.contact_phone || "-"}</p>
                    <p><strong>Description:</strong> {issue.description}</p>
                    <p><strong>Detail Description:</strong> {issue.detail_description || "-"}</p>
                    <p><strong>Submitted At:</strong> {issue.created_at ? new Date(issue.created_at).toLocaleString() : "-"}</p>
                    <p><strong>Updated At:</strong> {issue.updated_at ? new Date(issue.updated_at).toLocaleString() : "-"}</p>
                    <label>
                      Change status:
                      <select
                        value={issue.status}
                        onChange={(e) => handleUpdateIssueStatus(issue.id, e.target.value)}
                        style={{ marginLeft: 8, padding: 6 }}
                      >
                        <option value="Open">Open</option>
                        <option value="In progress">In progress</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </label>
                  </div>
                );
              })
          )}
        </>
      )}
      </div>
    </div>
  );
}

export default Admin;
