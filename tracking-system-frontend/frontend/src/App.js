import "./App.css";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Register from "./pages/Register";
import ResetPassword from "./pages/ResetPassword";
import Scan from "./pages/Scan";
import Scanner from "./pages/Scanner";
import Call from "./pages/Call";
import AdminLogin from "./pages/AdminLogin";
import Admin from "./pages/Admin";
import QRCodeAssignment from "./pages/QRCodeAssignment";
import QRCodeList from "./pages/QRCodeList";

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/reset" element={<ResetPassword />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/scanner" element={<Scanner />} />
        <Route path="/scan/:vehicleNumber" element={<Scan />} />
        <Route path="/call/:vehicleNumber" element={<Call />} />
        <Route path="/admin-login" element={<AdminLogin />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/qr-codes/assignment" element={<QRCodeAssignment />} />
        <Route path="/admin/qr-codes/list" element={<QRCodeList />} />
      </Routes>
    </Router>
  );
}

export default App;
