import { useState, useEffect, useCallback } from "react";
import './QRCodeManagement.css';

function QRCodeList() {
  const [qrCodes, setQRCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({
    dealerId: "",
    activatorId: "",
    status: "",
    activatedDateFrom: "",
    activatedDateTo: "",
  });
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  const [summary, setSummary] = useState([]);
  const [activeView, setActiveView] = useState("list"); // list or summary

  const fetchQRCodes = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: pagination.page,
        pageSize: pagination.pageSize,
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
      });

      const response = await fetch(
        `${process.env.REACT_APP_API_URL}/qr-codes/list?${params}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        }
      );

      const data = await response.json();
      if (response.ok) {
        setQRCodes(data.data);
        setPagination({
          page: data.page,
          pageSize: data.pageSize,
          total: data.total,
          totalPages: data.totalPages,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [filters, pagination.page, pagination.pageSize]);

  const fetchSummary = useCallback(async () => {
    try {
      const response = await fetch(
        `${process.env.REACT_APP_API_URL}/qr-codes/summary/dealer-inventory`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        }
      );

      const data = await response.json();
      if (response.ok) {
        setSummary(data.summary);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    fetchQRCodes();
    fetchSummary();
  }, [fetchQRCodes, fetchSummary]);

  const handleFilterChange = (key, value) => {
    setFilters({
      ...filters,
      [key]: value,
    });
    setPagination({ ...pagination, page: 1 });
  };

  const handlePageChange = (newPage) => {
    setPagination({ ...pagination, page: newPage });
  };

  const resetFilters = () => {
    setFilters({
      dealerId: "",
      activatorId: "",
      status: "",
      activatedDateFrom: "",
      activatedDateTo: "",
    });
    setPagination({ ...pagination, page: 1 });
  };

  return (
    <div className="page-container">
      <div className="page-card" style={{ maxWidth: 1200 }}>
        <div className="page-hero">
          <h2 className="page-title">QR Codes Inventory</h2>
          <p className="page-subtitle">Manage and track QR codes across dealers</p>
        </div>

        {/* View Toggle */}
        <div className="tab-list">
          <button
            className={`tab-btn ${activeView === "list" ? "active" : ""}`}
            onClick={() => setActiveView("list")}
          >
            QR Codes List
          </button>
          <button
            className={`tab-btn ${activeView === "summary" ? "active" : ""}`}
            onClick={() => setActiveView("summary")}
          >
            Dealer Summary
          </button>
        </div>

        {activeView === "list" && (
          <>
            {/* Filters */}
            <div style={{
              background: "rgba(56, 224, 178, 0.05)",
              padding: 16,
              borderRadius: 12,
              marginBottom: 20,
              border: "1px solid rgba(56, 224, 178, 0.1)",
            }}>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 12,
              }}>
                <div className="form-group">
                  <label className="form-label">Dealer ID</label>
                  <input
                    type="text"
                    className="input-field"
                    value={filters.dealerId}
                    onChange={(e) => handleFilterChange("dealerId", e.target.value)}
                    placeholder="Filter by dealer ID"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Activator ID</label>
                  <input
                    type="text"
                    className="input-field"
                    value={filters.activatorId}
                    onChange={(e) => handleFilterChange("activatorId", e.target.value)}
                    placeholder="Filter by activator ID"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select
                    className="select-field"
                    value={filters.status}
                    onChange={(e) => handleFilterChange("status", e.target.value)}
                  >
                    <option value="">All Status</option>
                    <option value="Available">Available</option>
                    <option value="Assigned">Assigned</option>
                    <option value="Sold">Sold</option>
                    <option value="Activated">Activated</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">From Date</label>
                  <input
                    type="date"
                    className="input-field"
                    value={filters.activatedDateFrom}
                    onChange={(e) => handleFilterChange("activatedDateFrom", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">To Date</label>
                  <input
                    type="date"
                    className="input-field"
                    value={filters.activatedDateTo}
                    onChange={(e) => handleFilterChange("activatedDateTo", e.target.value)}
                  />
                </div>

                <div style={{ display: "flex", alignItems: "flex-end" }}>
                  <button
                    className="secondary-btn"
                    onClick={resetFilters}
                    style={{ width: "100%" }}
                  >
                    Clear Filters
                  </button>
                </div>
              </div>
            </div>

            {/* Table */}
            {loading ? (
              <p className="page-subtitle">Loading QR codes...</p>
            ) : qrCodes.length === 0 ? (
              <p className="page-subtitle">No QR codes found</p>
            ) : (
              <>
                <div className="table-card">
                  <table>
                    <thead>
                      <tr>
                        <th>QR Code</th>
                        <th>Dealer ID</th>
                        <th>Vehicle</th>
                        <th>Activator ID</th>
                        <th>Status</th>
                        <th>Assigned Date</th>
                        <th>Activated Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {qrCodes.map((qr) => (
                        <tr key={qr.id}>
                          <td style={{ fontSize: "0.85rem", fontFamily: "monospace" }}>
                            {qr.qr_code_value}
                          </td>
                          <td>{qr.dealer_id || "-"}</td>
                          <td>
                            {qr.vehicle_display_name || qr.vehicle_number || "-"}
                          </td>
                          <td>{qr.activator_id || "-"}</td>
                          <td>
                            <span style={{
                              padding: "4px 8px",
                              borderRadius: 6,
                              fontSize: "0.8rem",
                              background: qr.status === "Activated"
                                ? "rgba(56, 224, 178, 0.15)"
                                : qr.status === "Assigned"
                                ? "rgba(94, 255, 209, 0.15)"
                                : "rgba(137, 184, 154, 0.15)",
                              color: qr.status === "Activated"
                                ? "#34d399"
                                : qr.status === "Assigned"
                                ? "#5effd1"
                                : "#89b89a",
                            }}>
                              {qr.status}
                            </span>
                          </td>
                          <td>
                            {qr.assigned_date
                              ? new Date(qr.assigned_date).toLocaleDateString()
                              : "-"}
                          </td>
                          <td>
                            {qr.activated_date
                              ? new Date(qr.activated_date).toLocaleDateString()
                              : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginTop: 16,
                  padding: "12px 0",
                }}>
                  <p style={{ fontSize: "0.9rem", color: "#89b89a" }}>
                    Showing {(pagination.page - 1) * pagination.pageSize + 1} to{" "}
                    {Math.min(pagination.page * pagination.pageSize, pagination.total)} of{" "}
                    {pagination.total} QR codes
                  </p>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      className="secondary-btn"
                      onClick={() => handlePageChange(pagination.page - 1)}
                      disabled={pagination.page === 1}
                      style={{ width: "auto", minWidth: 80 }}
                    >
                      ← Previous
                    </button>
                    <button
                      className="secondary-btn"
                      style={{ width: "auto", minWidth: 80, cursor: "default" }}
                    >
                      Page {pagination.page}
                    </button>
                    <button
                      className="secondary-btn"
                      onClick={() => handlePageChange(pagination.page + 1)}
                      disabled={pagination.page >= pagination.totalPages}
                      style={{ width: "auto", minWidth: 80 }}
                    >
                      Next →
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {activeView === "summary" && (
          <div className="table-card">
            <table>
              <thead>
                <tr>
                  <th>Dealer ID</th>
                  <th>Total QR Codes</th>
                  <th>Available</th>
                  <th>Assigned</th>
                  <th>Sold</th>
                  <th>Activated</th>
                </tr>
              </thead>
              <tbody>
                {summary.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ textAlign: "center", padding: 20 }}>
                      No dealer data available
                    </td>
                  </tr>
                ) : (
                  summary.map((item) => (
                    <tr key={item.dealer_id}>
                      <td>{item.dealer_id || "Unassigned"}</td>
                      <td>
                        <strong>{item.total_qr_codes}</strong>
                      </td>
                      <td>{item.available}</td>
                      <td>{item.assigned}</td>
                      <td>{item.sold}</td>
                      <td>{item.activated}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default QRCodeList;
