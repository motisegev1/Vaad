// Data rules of the old admin "payment history" tab (PaymentHistoryTab in vaad-app AdminDashboard.jsx):
// per building, subscription payments (api/Subscription/payments) placed in their month, plus the months
// "covered" up to the subscription's NextPaymentDue. Added here: the manual building payments
// (api/BuildingPayment) so they can be edited from the grid.
import { fetchBuildings, getBuildingPayments, getBuildingSubscription, getSubscriptionPayments } from '../../api';

const UNKNOWN = 'לא ידוע';
const CONCURRENCY = 6;

// Like Promise.all(items.map(fn)) with at most `limit` calls in flight.
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function emptyRow(building, year) {
  return {
    key: `${building.buildingID}-${year}`,
    buildingId: building.buildingID,
    year,
    buildingAddress: building.address || UNKNOWN,
    addressNumber: building.addressNumber ?? '',
    city: building.city || UNKNOWN,
    payments: Array(12).fill(null), // subscription payment / covered month per month
    manual: Array(12).fill(null),   // BuildingPayment per month
  };
}

function rowFor(map, building, year) {
  const key = `${building.buildingID}-${year}`;
  if (!map[key]) map[key] = emptyRow(building, year);
  return map[key];
}

// Subscription payments of one building into the year rows (same rules as the old screen).
function addSubscriptionPayments(map, building, payments, subscription) {
  payments.forEach((payment) => {
    const paymentDate = new Date(payment.paymentDate);
    const year = paymentDate.getFullYear();
    const month = paymentDate.getMonth() + 1;
    const row = rowFor(map, building, year);

    if (month >= 1 && month <= 12) {
      row.payments[month - 1] = {
        amount: payment.amount,
        date: payment.paymentDate,
        id: payment.paymentAppId,
        status: payment.paymentStatus,
        method: payment.paymentMethod,
        isActualPayment: true,
      };
    }

    // The payment covers every month up to the subscription's NextPaymentDue.
    if (subscription?.nextPaymentDue) {
      const nextPaymentDue = new Date(subscription.nextPaymentDue);
      const current = new Date(paymentDate);
      current.setDate(1);
      while (current < nextPaymentDue) {
        const cy = current.getFullYear();
        const cm = current.getMonth() + 1;
        if (!(cy === year && cm === month)) {
          const coveredRow = rowFor(map, building, cy);
          if (!coveredRow.payments[cm - 1]) {
            coveredRow.payments[cm - 1] = {
              amount: payment.amount,
              date: payment.paymentDate,
              id: payment.paymentAppId,
              status: 'Covered',
              method: payment.paymentMethod,
              isActualPayment: false,
              coveredByPayment: true,
              originalPaymentDate: payment.paymentDate,
            };
          }
        }
        current.setMonth(current.getMonth() + 1);
      }
    }
  });
}

function addManualPayments(map, buildingsById, manualPayments) {
  manualPayments.forEach((p) => {
    if (!p || p.month < 1 || p.month > 12) return;
    const building = buildingsById.get(p.buildingId) || {
      buildingID: p.buildingId,
      address: p.buildingAddress,
      addressNumber: '',
      city: p.buildingCity,
    };
    rowFor(map, building, p.year).manual[p.month - 1] = p;
  });
}

const byAddress = (a, b) => `${a.buildingAddress} ${a.addressNumber}`.localeCompare(`${b.buildingAddress} ${b.addressNumber}`, 'he');

// Every building + its subscription payments and subscription, fetched once
// (filtering by year / search happens on the page). Returns { buildings, perBuilding }.
export async function loadSubscriptionHistory() {
  const buildingsResponse = await fetchBuildings(1, 1000);
  const buildings = buildingsResponse?.items || [];

  const perBuilding = await mapLimit(buildings, CONCURRENCY, async (building) => {
    try {
      const [paymentResponse, subscriptionResponse] = await Promise.all([
        getSubscriptionPayments(building.buildingID),
        getBuildingSubscription(building.buildingID).catch(() => null),
      ]);
      return {
        payments: paymentResponse?.success && paymentResponse?.payments ? paymentResponse.payments : [],
        subscription: subscriptionResponse?.success ? subscriptionResponse.data : null,
      };
    } catch {
      // Continue with the other buildings even if one fails
      return { payments: [], subscription: null };
    }
  });

  return { buildings, perBuilding };
}

export async function loadManualPayments() {
  const payments = await getBuildingPayments();
  return Array.isArray(payments) ? payments : [];
}

// Merge subscription history + manual payments into sorted year rows.
export function buildRows({ buildings, perBuilding }, manualPayments) {
  const map = {};
  buildings.forEach((b, i) => {
    const { payments, subscription } = perBuilding[i] || {};
    if (payments?.length) addSubscriptionPayments(map, b, payments, subscription);
  });
  addManualPayments(map, new Map(buildings.map((b) => [b.buildingID, b])), manualPayments);
  return Object.values(map).sort(byAddress);
}

// Yearly summary over the shown rows (same figures as the old screen + manual payments).
export function summarize(rows) {
  let payments = 0;
  let amount = 0;
  let covered = 0;
  let manualCount = 0;
  let manualAmount = 0;
  rows.forEach((row) => {
    row.payments.forEach((p) => {
      if (p?.isActualPayment) { payments += 1; amount += Number(p.amount) || 0; }
      if (p?.coveredByPayment) covered += 1;
    });
    row.manual.forEach((m) => {
      if (m) { manualCount += 1; manualAmount += Number(m.money) || 0; }
    });
  });
  return { buildings: rows.length, payments, amount, covered, manualCount, manualAmount };
}
