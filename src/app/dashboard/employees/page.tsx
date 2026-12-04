"use client";

import { useEffect, useState } from "react";
import { UserCheck, Plus, X } from "lucide-react";
import { formatDateKE, formatKES } from "@/lib/format";

interface EmployeeRow {
  id: number;
  employee_code: string;
  full_name: string;
  department: string;
  role_title: string;
  phone: string;
  email: string;
  monthly_salary_kes?: number;
  status: string;
  hire_date: string;
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [userRole, setUserRole] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("Sorting Line");
  const [roleTitle, setRoleTitle] = useState("");
  const [phone, setPhone] = useState("+254 7");
  const [email, setEmail] = useState("");
  const [salary, setSalary] = useState("35000");

  async function load() {
    const [eRes, meRes] = await Promise.all([fetch("/api/employees"), fetch("/api/auth/me")]);
    if (eRes.ok) {
      const d = await eRes.json();
      setEmployees(d.employees);
    }
    if (meRes.ok) {
      const me = await meRes.json();
      setUserRole(me.user?.role_code || "");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName,
        department,
        roleTitle,
        phone,
        email,
        monthlySalaryKes: Number(salary),
      }),
    });
    if (res.ok) {
      setShowModal(false);
      setFullName("");
      setRoleTitle("");
      load();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Employees &amp; Plant Workforce</h1>
          <p className="text-xs text-gray-500 mt-1">
            Sorting staff, shredder operators, press-moulding technicians, carpentry &amp; administration
          </p>
        </div>
        {userRole === "SUPER_ADMIN" && (
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2 rounded-xl bg-green-900 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" /> Add Employee
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-gray-500 border-b">
            <tr>
              <th className="text-left p-3.5">Code</th>
              <th className="text-left p-3.5">Employee Name</th>
              <th className="text-left p-3.5">Department &amp; Role</th>
              <th className="text-left p-3.5">Contact</th>
              {userRole === "SUPER_ADMIN" && <th className="text-right p-3.5">Monthly Salary</th>}
              <th className="text-left p-3.5">Hire Date</th>
              <th className="text-left p-3.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {employees.map((emp) => (
              <tr key={emp.id} className="hover:bg-slate-50">
                <td className="p-3.5 font-mono text-xs font-bold text-green-900">{emp.employee_code}</td>
                <td className="p-3.5 font-semibold text-gray-900">{emp.full_name}</td>
                <td className="p-3.5">
                  <p className="font-medium text-gray-800">{emp.role_title}</p>
                  <p className="text-xs text-gray-500">{emp.department}</p>
                </td>
                <td className="p-3.5 text-xs">
                  <p>{emp.phone}</p>
                  <p className="text-gray-500">{emp.email}</p>
                </td>
                {userRole === "SUPER_ADMIN" && (
                  <td className="p-3.5 text-right font-semibold">{formatKES(emp.monthly_salary_kes)}</td>
                )}
                <td className="p-3.5 text-xs text-gray-600">{formatDateKE(emp.hire_date)}</td>
                <td className="p-3.5">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                    {emp.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold flex items-center gap-2"><UserCheck className="w-4 h-4" /> Register Employee</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Department</label>
                <input required value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role Title</label>
                <input required value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Monthly Salary (KES)</label>
                <input type="number" value={salary} onChange={(e) => setSalary(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-green-900 text-white text-sm font-semibold">
              Save Employee
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
