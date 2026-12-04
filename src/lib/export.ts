"use client";

import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateKE, formatKES } from "./format";

export function exportToExcel(
  filename: string,
  sheetName: string,
  rows: Record<string, unknown>[]
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportTableToPDF(params: {
  filename: string;
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  const doc = new jsPDF({ orientation: params.columns.length > 6 ? "landscape" : "portrait" });
  doc.setFillColor(20, 83, 45); // Forest green #14532d
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(`TWENDE GREEN — ${params.title}`, 14, 11);
  doc.setFontSize(9);
  doc.text(
    params.subtitle ||
      `Generated on ${formatDateKE(new Date())} (EAT) | Currency: KES | Weight: kg`,
    14,
    18
  );

  autoTable(doc, {
    startY: 30,
    head: [params.columns],
    body: params.rows,
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [5, 150, 105], textColor: 255 },
    alternateRowStyles: { fillColor: [244, 249, 246] },
  });

  doc.save(`${params.filename}.pdf`);
}

export function exportCollectionReceiptPDF(col: {
  transaction_ref: string;
  collection_datetime: string;
  agency_name?: string;
  truck_reg?: string;
  driver_name: string;
  driver_ref: string;
  location_name: string;
  supplier_name: string;
  plastic_category_code: string;
  gross_weight_kg: number;
  tare_weight_kg: number;
  net_weight_kg: number;
  receiving_officer: string;
  status: string;
}) {
  const doc = new jsPDF();
  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, 210, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text("TWENDE GREEN — WEIGHBRIDGE COLLECTION RECEIPT", 14, 13);
  doc.setFontSize(10);
  doc.text(`Transaction Ref: ${col.transaction_ref}   |   Status: ${col.status}`, 14, 21);

  autoTable(doc, {
    startY: 36,
    head: [["Field", "Recorded Value"]],
    body: [
      ["Date & Time (EAT)", formatDateKE(col.collection_datetime)],
      ["Collection Agency", col.agency_name || "Registered Agency"],
      ["Truck Registration", col.truck_reg || "—"],
      ["Driver Name & ID", `${col.driver_name} (${col.driver_ref})`],
      ["Collection Location", col.location_name],
      ["Waste Supplier", col.supplier_name],
      ["Plastic Category", col.plastic_category_code],
      ["Gross Weight", `${col.gross_weight_kg.toLocaleString()} kg`],
      ["Tare Weight", `${col.tare_weight_kg.toLocaleString()} kg`],
      ["Net Weight (Gross - Tare)", `${col.net_weight_kg.toLocaleString()} kg`],
      ["Receiving Officer", col.receiving_officer],
    ],
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 10 },
  });

  doc.setTextColor(75, 85, 99);
  doc.setFontSize(9);
  doc.text("TWENDE GREEN Eco-Manufacturing Ltd • Lunga Lunga Rd, Industrial Area, Nairobi, Kenya", 14, 275);
  doc.save(`Receipt-${col.transaction_ref}.pdf`);
}

export function exportInvoicePDF(inv: {
  invoice_number: string;
  sale_ref?: string;
  customer_name?: string;
  product_name?: string;
  quantity?: number;
  amount_kes: number;
  paid_kes: number;
  balance_kes: number;
  status: string;
  issued_date: string;
  due_date: string;
}) {
  const doc = new jsPDF();
  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, 210, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("TWENDE GREEN INVOICE", 14, 14);
  doc.setFontSize(10);
  doc.text(`Invoice #: ${inv.invoice_number}  |  Status: ${inv.status}`, 14, 22);

  autoTable(doc, {
    startY: 38,
    head: [["Invoice Detail", "Information"]],
    body: [
      ["Customer", inv.customer_name || "Customer"],
      ["Order Reference", inv.sale_ref || "—"],
      ["Product Ordered", `${inv.product_name || "Recycled Furniture"} (Qty: ${inv.quantity ?? 1})`],
      ["Issued Date", formatDateKE(inv.issued_date)],
      ["Due Date", formatDateKE(inv.due_date)],
      ["Total Amount", formatKES(inv.amount_kes)],
      ["Amount Paid", formatKES(inv.paid_kes)],
      ["Outstanding Balance", formatKES(inv.balance_kes)],
    ],
    headStyles: { fillColor: [5, 150, 105] },
    styles: { fontSize: 10 },
  });

  doc.setTextColor(75, 85, 99);
  doc.setFontSize(9);
  doc.text("Pay via M-Pesa Paybill or Bank EFT • TWENDE GREEN Eco-Manufacturing Ltd, Nairobi, Kenya", 14, 275);
  doc.save(`Invoice-${inv.invoice_number}.pdf`);
}

export function exportEnvironmentalCertificatePDF(stats: {
  total_collected_kg: number;
  total_diverted_kg: number;
  total_recycled_kg: number;
  boards_produced: number;
  estimated_co2_avoided_kg: number;
  landfillDiversionRatePct: number;
  methodologyNote: string;
}) {
  const doc = new jsPDF();
  doc.setDrawColor(20, 83, 45);
  doc.setLineWidth(1.5);
  doc.rect(8, 8, 194, 281);

  doc.setFillColor(20, 83, 45);
  doc.rect(12, 12, 186, 32, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("TWENDE GREEN SUSTAINABILITY REPORT", 20, 26);
  doc.setFontSize(10);
  doc.text(`Environmental Impact & Estimated Carbon Savings Certificate • ${formatDateKE(new Date())}`, 20, 35);

  autoTable(doc, {
    startY: 54,
    head: [["Environmental Performance Metric", "Recorded / Estimated Value"]],
    body: [
      ["Total Plastic Waste Collected", `${stats.total_collected_kg.toLocaleString()} kg (${(stats.total_collected_kg / 1000).toFixed(2)} tonnes)`],
      ["Verified Plastic Diverted from Disposal", `${stats.total_diverted_kg.toLocaleString()} kg`],
      ["Landfill Diversion Rate", `${stats.landfillDiversionRatePct}%`],
      ["Plastic Processed into Recycled Boards", `${stats.total_recycled_kg.toLocaleString()} kg`],
      ["Recycled Plastic Boards Manufactured", `${stats.boards_produced.toLocaleString()} boards`],
      ["Estimated Carbon Emissions Avoided (CO2e)", `${stats.estimated_co2_avoided_kg.toLocaleString()} kg CO2e (${(stats.estimated_co2_avoided_kg / 1000).toFixed(2)} tCO2e)`],
    ],
    headStyles: { fillColor: [5, 150, 105] },
    styles: { fontSize: 10, cellPadding: 4 },
  });

  doc.setTextColor(55, 65, 81);
  doc.setFontSize(9);
  doc.text("Methodology & Assumptions Disclosure:", 16, 155);
  const split = doc.splitTextToSize(
    `${stats.methodologyNote} Note: Carbon emission avoidance figures are model estimates derived from verified plastic weights and configurable material emission factors, not directly measured stack emissions.`,
    176
  );
  doc.text(split, 16, 162);

  doc.save(`TWENDE-GREEN-Sustainability-Report-${new Date().toISOString().slice(0, 10)}.pdf`);
}
