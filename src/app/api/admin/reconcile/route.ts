import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { requireStaffMember, writeAuditLog } from "@/lib/staff-auth";
import type { Payment, ReconciliationReport, ReconciliationRow } from "@/lib/types";

function parsePaytmCsv(csvText: string): ReconciliationRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const splitRow = (line: string) =>
    line
      .split(delimiter)
      .map((cell) => cell.replace(/^"|"$/g, "").trim());

  const firstCells = splitRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some(
    (c) => c.includes("ref") || c.includes("amount") || c.includes("tx")
  );
  const startIndex = hasHeader ? 1 : 0;

  const refIdx = hasHeader
    ? firstCells.findIndex((c) => c.includes("ref") || c.includes("tr") || c.includes("order"))
    : 1;
  const amtIdx = hasHeader
    ? firstCells.findIndex((c) => c.includes("amount"))
    : 2;
  const txIdx = hasHeader
    ? firstCells.findIndex((c) => c.includes("tx") || c.includes("utr"))
    : 0;
  const statusIdx = hasHeader ? firstCells.findIndex((c) => c.includes("status")) : 3;

  const rows: ReconciliationRow[] = [];
  for (let i = startIndex; i < lines.length; i++) {
    const cells = splitRow(lines[i]);
    if (cells.length < 2) continue;
    const upiRef = (cells[refIdx >= 0 ? refIdx : 1] || "").toUpperCase();
    const amountRaw = cells[amtIdx >= 0 ? amtIdx : 2] || "0";
    const amount = Number(amountRaw.replace(/[^\d.-]/g, ""));
    const txId = cells[txIdx >= 0 ? txIdx : 0] || `TX-${i}`;
    const status = (cells[statusIdx] || "SUCCESS").toUpperCase();

    if (!upiRef || Number.isNaN(amount) || amount <= 0) continue;
    rows.push({
      tx_id: txId,
      upi_ref: upiRef,
      amount,
      date: new Date().toISOString().slice(0, 10),
      status,
    });
  }
  return rows;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      csvText: string;
      date?: string;
    };
    if (!body.csvText || typeof body.csvText !== "string") {
      return NextResponse.json({ error: "csvText is required" }, { status: 400 });
    }

    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const paytmRows = parsePaytmCsv(body.csvText);
    const payments = await db.queryEqual<Payment>("payments", "cafe_id", staff.cafe_id, 500);
    const confirmedUpi = payments.filter(
      (p) => p.status === "confirmed" && p.provider === "upi_qr"
    );

    const paytmByRef = new Map<string, ReconciliationRow>();
    for (const row of paytmRows) {
      paytmByRef.set(row.upi_ref.toUpperCase(), row);
    }

    const softwareByRef = new Map<string, Payment>();
    for (const p of confirmedUpi) {
      softwareByRef.set(p.upi_ref.toUpperCase(), p);
    }

    let matchedCount = 0;
    const paidInSoftwareNotPaytm: ReconciliationReport["paid_in_software_not_paytm"] = [];
    const paidInPaytmNotSoftware: ReconciliationReport["paid_in_paytm_not_software"] = [];

    for (const p of confirmedUpi) {
      const match = paytmByRef.get(p.upi_ref.toUpperCase());
      if (match && Math.abs(match.amount - p.amount) <= 1) {
        matchedCount += 1;
      } else {
        paidInSoftwareNotPaytm.push({
          payment_id: p.id,
          upi_ref: p.upi_ref,
          amount: p.amount,
          table_label: p.table_label,
        });
      }
    }

    for (const row of paytmRows) {
      const match = softwareByRef.get(row.upi_ref.toUpperCase());
      if (!match || Math.abs(match.amount - row.amount) > 1) {
        paidInPaytmNotSoftware.push({
          tx_id: row.tx_id,
          upi_ref: row.upi_ref,
          amount: row.amount,
        });
      }
    }

    const reportId = `rec_${Date.now().toString(36)}`;
    const report: ReconciliationReport = {
      id: reportId,
      cafe_id: staff.cafe_id,
      date: body.date || new Date().toISOString().slice(0, 10),
      uploaded_by: staff.name,
      total_paytm_rows: paytmRows.length,
      matched_count: matchedCount,
      paid_in_software_not_paytm: paidInSoftwareNotPaytm,
      paid_in_paytm_not_software: paidInPaytmNotSoftware,
      created_at: new Date().toISOString(),
    };

    await db.setDoc("reconciliations", reportId, { ...report });
    await writeAuditLog(db, staff, "paytm_reconcile", "reconciliations", reportId, {
      matched_count: matchedCount,
      software_mismatch: paidInSoftwareNotPaytm.length,
      paytm_mismatch: paidInPaytmNotSoftware.length,
    });

    return NextResponse.json({ report });
  } catch (err) {
    return apiError(err);
  }
}
