import { useState, useEffect, useCallback, useRef } from "react";
import './QRCodeManagement.css';

function QRCodeList() {
  const [qrCodes, setQRCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedQrCodes, setSelectedQrCodes] = useState([]);
  const masterCheckboxRef = useRef(null);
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
  const [summaryFilters, setSummaryFilters] = useState({
    dealerId: "",
  });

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
      const params = new URLSearchParams(
        Object.fromEntries(Object.entries(summaryFilters).filter(([, v]) => v))
      );
      const queryString = params.toString();
      const url = `${process.env.REACT_APP_API_URL}/qr-codes/summary/dealer-inventory${
        queryString ? `?${queryString}` : ""
      }`;

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
      });

      const data = await response.json();
      if (response.ok) {
        setSummary(data.summary);
      }
    } catch (err) {
      console.error(err);
    }
  }, [summaryFilters]);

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

  const handleSummaryFilterChange = (key, value) => {
    setSummaryFilters({
      ...summaryFilters,
      [key]: value,
    });
  };

  const resetSummaryFilters = () => {
    setSummaryFilters({
      dealerId: "",
    });
  };

  // Selection handlers
  const toggleQrSelection = (qrId) => {
    setSelectedQrCodes((prev) => {
      if (prev.includes(qrId)) {
        return prev.filter((id) => id !== qrId);
      } else {
        return [...prev, qrId];
      }
    });
  };

  const selectAllQrCodes = () => {
    const allIds = qrCodes.map((qr) => qr.id);
    setSelectedQrCodes(allIds);
  };

  const deselectAllQrCodes = () => {
    setSelectedQrCodes([]);
  };

  // Update master checkbox indeterminate state
  useEffect(() => {
    if (masterCheckboxRef.current) {
      if (selectedQrCodes.length === 0) {
        masterCheckboxRef.current.indeterminate = false;
        masterCheckboxRef.current.checked = false;
      } else if (selectedQrCodes.length === qrCodes.length && qrCodes.length > 0) {
        masterCheckboxRef.current.indeterminate = false;
        masterCheckboxRef.current.checked = true;
      } else {
        masterCheckboxRef.current.indeterminate = true;
      }
    }
  }, [selectedQrCodes, qrCodes]);

  const getAuthHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem("token")}`,
  });

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read QR image"));
    reader.readAsDataURL(blob);
  });

  const getQrImageDataUrl = async (qrId) => {
    const response = await fetch(
      `${process.env.REACT_APP_API_URL}/qr-codes/${qrId}/image`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to load QR image for ${qrId}`);
    }

    const blob = await response.blob();
    return blobToDataUrl(blob);
  };

  const handleDownloadQRCodes = () => {
    if (!qrCodes.length) {
      return;
    }

    const csvContent = [
      ["ID", "QR Code", "Dealer ID", "Vehicle", "Activator ID", "Status", "Assigned Date", "Activated Date"],
      ...qrCodes.map((qr) => [
        qr.id ?? "",
        qr.qr_code_value ?? "",
        qr.dealer_id ?? "",
        qr.vehicle_display_name || qr.vehicle_number || "",
        qr.activator_id ?? "",
        qr.status ?? "",
        qr.assigned_date ? new Date(qr.assigned_date).toISOString() : "",
        qr.activated_date ? new Date(qr.activated_date).toISOString() : "",
      ]),
    ]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qr-codes-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadQrImages = async () => {
    if (!qrCodes.length) {
      return;
    }

    for (const qr of qrCodes) {
      const dataUrl = await getQrImageDataUrl(qr.id);
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `qr-${qr.id}.png`;
      link.click();
    }
  };

  const handlePrintQRCodes = async () => {
    if (!selectedQrCodes.length) {
      alert("Please select at least one QR code to print");
      return;
    }

    // Filter to only get selected QR codes
    const selectedQrs = qrCodes.filter((qr) => selectedQrCodes.includes(qr.id));

    const qrImages = await Promise.all(
      selectedQrs.map(async (qr) => ({
        id: qr.id,
        label: qr.qr_code_value,
        dataUrl: await getQrImageDataUrl(qr.id),
      }))
    );

    const printWindow = window.open("", "_blank", "width=900,height=700");

    if (!printWindow) {
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>QR Codes Print</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
            .qr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 24px; }
            .qr-card { border: 1px solid #d1d5db; border-radius: 12px; padding: 16px; text-align: center; }
            .qr-card img { width: 180px; height: 180px; display: block; margin: 0 auto 12px; }
            .qr-label { font-size: 12px; word-break: break-all; }
            @media print {
              body { margin: 0; }
              .qr-grid { gap: 18px; }
              .qr-card { break-inside: avoid; }
            }
          </style>
        </head>
        <body>
          <h2>QR Codes (${qrImages.length} selected)</h2>
          <div class="qr-grid">
            ${qrImages
              .map(
                (item) => `
                  <div class="qr-card">
                    <img src="${item.dataUrl}" alt="QR Code ${item.id}" />
                    <div class="qr-label">ID: ${item.id}</div>
                    <div class="qr-label">${item.label}</div>
                  </div>`
              )
              .join("")}
          </div>
          <script>
            window.onload = () => {
              window.focus();
              window.print();
              setTimeout(() => window.close(), 500);
            };
          <\/script>
        </body>
      </html>
    `);
    printWindow.document.close();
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
                  <label className="form-label">Activated Date From</label>
                  <input
                    type="date"
                    className="input-field"
                    value={filters.activatedDateFrom}
                    onChange={(e) => handleFilterChange("activatedDateFrom", e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Activated Date To</label>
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

            {loading ? (
              <p className="page-subtitle">Loading QR codes...</p>
            ) : qrCodes.length === 0 ? (
              <p className="page-subtitle">No QR codes found</p>
            ) : (
              <>
                {/* Selection Controls */}
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                  padding: "12px",
                  background: "rgba(56, 224, 178, 0.05)",
                  borderRadius: 8,
                  border: "1px solid rgba(56, 224, 178, 0.1)",
                  flexWrap: "wrap",
                  gap: 12,
                }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.9rem", color: "#89b89a" }}>
                      {selectedQrCodes.length > 0 ? `${selectedQrCodes.length} selected` : "No selection"}
                    </span>
                    <button
                      className="secondary-btn"
                      onClick={selectAllQrCodes}
                      style={{ width: "auto", minWidth: 100 }}
                    >
                      Select All
                    </button>
                    <button
                      className="secondary-btn"
                      onClick={deselectAllQrCodes}
                      style={{ width: "auto", minWidth: 100 }}
                    >
                      Deselect All
                    </button>
                  </div>
                </div>

                {/* Action Buttons */}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
                  <button
                    className="primary-btn"
                    onClick={handleDownloadQRCodes}
                    style={{ width: "auto", minWidth: 140 }}
                  >
                    Download CSV
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={handleDownloadQrImages}
                    style={{ width: "auto", minWidth: 160 }}
                  >
                    Download QR Images
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={handlePrintQRCodes}
                    style={{ width: "auto", minWidth: 140 }}
                  >
                    Print QR Codes
                  </button>
                </div>
                <div className="table-card">
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: "40px", textAlign: "center" }}>
                          <input
                            ref={masterCheckboxRef}
                            type="checkbox"
                            onChange={(e) => {
                              if (e.target.checked) {
                                selectAllQrCodes();
                              } else {
                                deselectAllQrCodes();
                              }
                            }}
                            style={{ cursor: "pointer" }}
                          />
                        </th>
                        <th>ID</th>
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
                          <td style={{ width: "40px", textAlign: "center" }}>
                            <input
                              type="checkbox"
                              checked={selectedQrCodes.includes(qr.id)}
                              onChange={() => toggleQrSelection(qr.id)}
                              style={{ cursor: "pointer" }}
                            />
                          </td>
                          <td>{qr.id ?? "-"}</td>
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
          <>
            {/* Summary Filters */}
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
                    value={summaryFilters.dealerId}
                    onChange={(e) => handleSummaryFilterChange("dealerId", e.target.value)}
                    placeholder="Filter by dealer ID"
                  />
                </div>

                <div style={{ display: "flex", alignItems: "flex-end" }}>
                  <button
                    className="secondary-btn"
                    onClick={resetSummaryFilters}
                    style={{ width: "100%" }}
                  >
                    Clear Filters
                  </button>
                </div>
              </div>
            </div>

            <div className="table-card">
              <table>
                <thead>
                  <tr>
                    <th>Dealer ID</th>
                    <th>Total QR Codes</th>
                    <th>Available</th>
                    <th>Activated</th>
                    <th>Subscription Breakdown</th>
                  </tr>
                </thead>
              <tbody>
                {summary.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: "center", padding: 20 }}>
                      No dealer data available
                    </td>
                  </tr>
                ) : (
                  summary.map((item) => (
                    <tr key={item.dealer_id}>
                      <td>{item.dealer_id || "Unassigned"}</td>
                      <td>{item.total_qr_codes ?? 0}</td>
                      <td>{item.available ?? 0}</td>
                      <td>{item.activated ?? 0}</td>
                      <td>{item.subscription_breakdown || "No activated QR codes"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default QRCodeList;
