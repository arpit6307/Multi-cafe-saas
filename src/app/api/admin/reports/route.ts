import { NextResponse } from "next/server";
import { apiError, withVerifiedAuth } from "@/lib/api-helpers";
import { requireStaffMember } from "@/lib/staff-auth";
import type {
  AuditLogEntry,
  Bill,
  CafeTable,
  MenuItem,
  Order,
  Payment,
  ReconciliationReport,
  Review,
} from "@/lib/types";

export interface PaidOrderProfitItem {
  item_id: string;
  name: string;
  qty: number;
  unit_sell: number;
  unit_cost: number;
  line_sell: number;
  line_cost: number;
  line_profit: number;
  used_default_cost: boolean;
}

export interface PaidOrderProfitRow {
  order_id: string;
  order_number: number;
  invoice_no: string;
  table_label: string;
  guest_name: string;
  placed_at: string;
  paid_at: string;
  selling_subtotal: number;
  discount: number;
  tax: number;
  order_total: number;
  making_cost: number;
  profit: number;
  margin_pct: number;
  payment_methods: string[];
  confirmed_by: string;
  upi_refs: string[];
  items: PaidOrderProfitItem[];
}

export interface PaidOrdersProfitSummary {
  paidOrdersCount: number;
  totalSellingRevenue: number;
  totalGstCollected: number;
  totalPaidAmount: number;
  totalMakingCost: number;
  totalNetProfit: number;
  avgMarginPct: number;
  cashCollected: number;
  upiCollected: number;
}

export async function GET(request: Request) {
  try {
    const { caller, db } = await withVerifiedAuth(request);
    const staff = await requireStaffMember(db, caller, ["owner"]);

    const [
      tables,
      orders,
      bills,
      payments,
      menuItems,
      reviews,
      auditLogs,
      reconciliations,
    ] = await Promise.all([
      db.queryEqual<CafeTable>("tables", "cafe_id", staff.cafe_id, 300),
      db.queryEqual<Order>("orders", "cafe_id", staff.cafe_id, 500),
      db.queryEqual<Bill>("bills", "cafe_id", staff.cafe_id, 500),
      db.queryEqual<Payment>("payments", "cafe_id", staff.cafe_id, 500),
      db.queryEqual<MenuItem>("menu_items", "cafe_id", staff.cafe_id, 500),
      db.queryEqual<Review>("reviews", "cafe_id", staff.cafe_id, 300),
      db.queryEqual<AuditLogEntry>("audit_log", "cafe_id", staff.cafe_id, 300),
      db.queryEqual<ReconciliationReport>("reconciliations", "cafe_id", staff.cafe_id, 100),
    ]);

    const menuCostMap = new Map<string, number>();
    for (const m of menuItems) {
      if (typeof m.cost_price === "number" && m.cost_price >= 0) {
        menuCostMap.set(m.id, m.cost_price);
      }
    }

    const nonCancelledOrders = orders.filter((o) => o.status !== "cancelled");
    const confirmedPayments = payments.filter((p) => p.status === "confirmed");
    const paidSales = confirmedPayments.reduce((sum, p) => sum + p.amount, 0);
    const cashCollected = confirmedPayments
      .filter((p) => p.provider === "cash")
      .reduce((sum, p) => sum + p.amount, 0);
    const upiCollected = confirmedPayments
      .filter((p) => p.provider !== "cash")
      .reduce((sum, p) => sum + p.amount, 0);
    const bookedOrderSales = nonCancelledOrders.reduce((sum, o) => sum + o.total, 0);

    const activeTables = tables.filter(
      (t) => !t.is_takeaway && t.status !== "idle"
    ).length;
    const totalDineInTables = tables.filter((t) => !t.is_takeaway && t.is_active).length;

    const hourlyBuckets = Array.from({ length: 14 }, (_, idx) => {
      const hour = 9 + idx; // 09:00 to 22:00
      return {
        hour,
        label: `${hour > 12 ? hour - 12 : hour}${hour >= 12 ? "p" : "a"}`,
        sales: 0,
        orders: 0,
      };
    });

    const itemStats = new Map<
      string,
      { id: string; name: string; count: number; revenue: number; cost: number; profit: number }
    >();

    for (const order of nonCancelledOrders) {
      const hourStr = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        hour12: false,
      }).format(new Date(order.placed_at));
      const hourNum = Number(hourStr);
      const bucket = hourlyBuckets.find((b) => b.hour === hourNum);
      if (bucket) {
        bucket.sales += order.total;
        bucket.orders += 1;
      }

      for (const line of order.items) {
        if (line.status === "cancelled") continue;
        const unitCost = menuCostMap.get(line.item_id) ?? Math.round(line.unit_price * 0.35);
        const lineCost = unitCost * line.qty;
        const prev = itemStats.get(line.item_id) ?? {
          id: line.item_id,
          name: line.name.replace(" (Deal)", ""),
          count: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        prev.count += line.qty;
        prev.revenue += line.line_total;
        prev.cost += lineCost;
        prev.profit += line.line_total - lineCost;
        itemStats.set(line.item_id, prev);
      }
    }

    const topItems = Array.from(itemStats.values()).sort((a, b) => b.count - a.count);
    const avgBill =
      nonCancelledOrders.length > 0
        ? Math.round(bookedOrderSales / nonCancelledOrders.length)
        : 0;

    // Build exact per-order Paid Orders & Cost vs Selling Profit Ledger
    const billByOrderId = new Map<string, Bill>();
    for (const b of bills) {
      billByOrderId.set(b.order_id, b);
      if (Array.isArray(b.order_ids)) {
        for (const oid of b.order_ids) {
          billByOrderId.set(oid, b);
        }
      }
    }

    const paidOrdersLedger: PaidOrderProfitRow[] = orders
      .filter((o) => o.status === "paid")
      .map((ord) => {
        const linkedBill = billByOrderId.get(ord.id) ?? null;
        const matchedPayments = confirmedPayments.filter(
          (p) =>
            p.order_id === ord.id ||
            (linkedBill ? p.bill_id === linkedBill.id : false)
        );
        const paymentMethods = Array.from(
          new Set(
            matchedPayments.map((p) => (p.provider === "cash" ? "cash" : "upi"))
          )
        );
        const upiRefs = Array.from(
          new Set(matchedPayments.map((p) => p.upi_ref).filter(Boolean))
        );
        const confirmedBy =
          matchedPayments.find((p) => p.confirmed_by)?.confirmed_by || "Staff";

        const itemRows: PaidOrderProfitItem[] = [];
        let orderCostTotal = 0;
        let orderSellingItems = 0;

        for (const line of ord.items) {
          if (line.status === "cancelled") continue;
          const explicitCost = menuCostMap.get(line.item_id);
          const hasExplicitCost = typeof explicitCost === "number";
          const unitCost = hasExplicitCost
            ? explicitCost
            : Math.round(line.unit_price * 0.35);
          const lineCost = unitCost * line.qty;
          const lineProfit = line.line_total - lineCost;

          orderCostTotal += lineCost;
          orderSellingItems += line.line_total;
          itemRows.push({
            item_id: line.item_id,
            name: line.name,
            qty: line.qty,
            unit_sell: line.unit_price,
            unit_cost: unitCost,
            line_sell: line.line_total,
            line_cost: lineCost,
            line_profit: lineProfit,
            used_default_cost: !hasExplicitCost,
          });
        }

        const sellingSubtotal =
          ord.subtotal > 0 ? ord.subtotal : orderSellingItems;
        const profit = sellingSubtotal - orderCostTotal;
        const marginPct =
          sellingSubtotal > 0
            ? Math.round((profit / sellingSubtotal) * 100)
            : 0;

        return {
          order_id: ord.id,
          order_number: ord.order_number,
          invoice_no: linkedBill?.invoice_no || "",
          table_label: ord.table_label,
          guest_name: ord.guest_name,
          placed_at: ord.placed_at,
          paid_at: ord.paid_at || ord.updated_at || ord.placed_at,
          selling_subtotal: sellingSubtotal,
          discount: ord.discount || 0,
          tax: ord.tax,
          order_total: ord.total,
          making_cost: orderCostTotal,
          profit,
          margin_pct: marginPct,
          payment_methods: paymentMethods.length > 0 ? paymentMethods : ["paid"],
          confirmed_by: confirmedBy,
          upi_refs: upiRefs,
          items: itemRows,
        };
      })
      .sort((a, b) => b.paid_at.localeCompare(a.paid_at));

    const totalSellingRevenue = paidOrdersLedger.reduce(
      (s, r) => s + r.selling_subtotal,
      0
    );
    const totalGstCollected = paidOrdersLedger.reduce((s, r) => s + r.tax, 0);
    const totalMakingCost = paidOrdersLedger.reduce(
      (s, r) => s + r.making_cost,
      0
    );
    const totalNetProfit = totalSellingRevenue - totalMakingCost;
    const avgMarginPct =
      totalSellingRevenue > 0
        ? Math.round((totalNetProfit / totalSellingRevenue) * 100)
        : 0;

    const profitSummary: PaidOrdersProfitSummary = {
      paidOrdersCount: paidOrdersLedger.length,
      totalSellingRevenue,
      totalGstCollected,
      totalPaidAmount: paidSales,
      totalMakingCost,
      totalNetProfit,
      avgMarginPct,
      cashCollected,
      upiCollected,
    };

    reviews.sort((a, b) => b.created_at.localeCompare(a.created_at));
    auditLogs.sort((a, b) => b.at.localeCompare(a.at));
    reconciliations.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const helpCount = tables.filter((t) => t.status === "help").length;

    return NextResponse.json({
      summary: {
        activeTables,
        totalTables: totalDineInTables,
        ordersCount: nonCancelledOrders.length,
        bookedSales: bookedOrderSales,
        collectedSales: paidSales,
        avgBill,
        allTablesOk: helpCount === 0,
        helpCount,
      },
      profitSummary,
      paidOrdersLedger,
      hourlyBuckets,
      topItems,
      reviews,
      auditLogs: auditLogs.slice(0, 40),
      reconciliations: reconciliations.slice(0, 10),
    });
  } catch (err) {
    return apiError(err);
  }
}
