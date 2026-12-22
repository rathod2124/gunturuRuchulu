import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();

// This is the trusted demo catalogue. Update it together with the Firestore menu before launch.
const catalog: Record<number, { name: string; price: number; variants?: Record<string, number> }> = {
  1: { name: 'Gongura Mamsam', price: 329 }, 2: { name: 'Hyderabadi Dum Biryani', price: 289 },
  3: { name: 'Natu Kodi Vepudu', price: 349 }, 4: { name: 'Andhra Bhojanam', price: 239 },
  5: { name: 'Royyala Iguru', price: 369 }, 6: { name: 'Gutthi Vankaya', price: 219 },
  7: { name: 'Dosa', price: 70, variants: { 'Ghee Karam Dosa': 100, 'Onion Dosa': 90, 'Plain Dosa': 70, 'Masala Dosa': 100 } }, 8: { name: 'Avakaya Pickle', price: 149 },
  9: { name: 'Pesarattu & Upma', price: 169 }, 10: { name: 'Kodi Kura', price: 279 },
  11: { name: 'Filter Coffee', price: 65 },
  12: { name: 'Idli', price: 80 }, 13: { name: 'Urid Vada', price: 80 },
  14: { name: 'Uttapam', price: 80 },
};

const orderStatuses = ['New Order', 'Accepted', 'Preparing', 'Ready', 'Packed', 'Out for Delivery', 'Delivered', 'Rejected', 'Cancelled'] as const;
const transitions: Record<string, string[]> = {
  'New Order': ['Accepted', 'Rejected', 'Cancelled'],
  Accepted: ['Preparing', 'Cancelled'],
  Preparing: ['Ready', 'Cancelled'],
  Ready: ['Out for Delivery', 'Cancelled'],
  Packed: ['Out for Delivery', 'Cancelled'],
  'Out for Delivery': ['Delivered', 'Cancelled'],
};
const staffRoles = ['owner', 'admin', 'kitchen', 'delivery'];

export const createOrder = onCall({ enforceAppCheck: false, maxInstances: 20 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in before placing an order.');
  const data = request.data as { idempotencyKey?: unknown; customerName?: unknown; phone?: unknown; address?: unknown; landmark?: unknown; paymentMethod?: unknown; instructions?: unknown; items?: unknown };
  const claimPhone = request.auth.token.phone_number;
  const enteredPhone = typeof data.phone === 'string' ? data.phone.replace(/\D/g, '').replace(/^91/, '') : '';
  const phone = /^[6-9]\d{9}$/.test(enteredPhone) ? '+91' + enteredPhone : typeof claimPhone === 'string' ? claimPhone : '';
  if (!phone) throw new HttpsError('invalid-argument', 'Enter a valid 10-digit Indian phone number.');
  if (typeof data.idempotencyKey !== 'string' || !/^[a-zA-Z0-9-]{12,80}$/.test(data.idempotencyKey)) throw new HttpsError('invalid-argument', 'Invalid order request.');
  if (typeof data.customerName !== 'string' || data.customerName.trim().length < 2 || data.customerName.length > 100) throw new HttpsError('invalid-argument', 'Add a valid name.');
  if (typeof data.address !== 'string' || data.address.trim().length < 12 || data.address.length > 500) throw new HttpsError('invalid-argument', 'Add a complete delivery address.');
  if (data.landmark !== undefined && (typeof data.landmark !== 'string' || data.landmark.trim().length > 160)) throw new HttpsError('invalid-argument', 'Delivery landmark must be 160 characters or fewer.');
  if (data.instructions !== undefined && (typeof data.instructions !== 'string' || data.instructions.trim().length > 500)) throw new HttpsError('invalid-argument', 'Cooking instructions must be 500 characters or fewer.');
  const customerName = data.customerName.trim();
  const address = data.address.trim();
  if (data.paymentMethod !== 'Cash on delivery') throw new HttpsError('failed-precondition', 'Online payments are not enabled yet. Choose cash on delivery.');
  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 20) throw new HttpsError('invalid-argument', 'Your cart is empty or too large.');

  const items = data.items.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new HttpsError('invalid-argument', 'Invalid cart item.');
    const item = raw as { dishId?: unknown; quantity?: unknown; spice?: unknown; variant?: unknown };
    if (typeof item.dishId !== 'number' || !Number.isInteger(item.dishId) || !catalog[item.dishId]) throw new HttpsError('invalid-argument', 'A dish is no longer available.');
    if (typeof item.quantity !== 'number' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) throw new HttpsError('invalid-argument', 'Invalid dish quantity.');
    const dish = catalog[item.dishId];
    const variant = item.variant === undefined ? undefined : String(item.variant);
    if (item.variant !== undefined && (!dish.variants || !variant || !(variant in dish.variants))) throw new HttpsError('invalid-argument', 'That dish option is not available.');
    const unitPrice = variant && dish.variants ? dish.variants[variant] : dish.price;
    return { dishId: item.dishId, name: variant ? `${dish.name} — ${variant}` : dish.name, variant: variant ?? null, quantity: item.quantity, unitPrice, spice: ['Mild', 'Medium', 'Guntur hot'].includes(String(item.spice)) ? item.spice : 'Medium' };
  });
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const deliveryFee = subtotal >= 499 ? 0 : 29;
  const total = subtotal + deliveryFee;
  const orderId = `${request.auth.uid}_${data.idempotencyKey}`;
  const orderRef = db.collection('orders').doc(orderId);
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(orderRef);
    if (existing.exists) return;
    transaction.create(orderRef, {
      customerId: request.auth!.uid,
      customerName,
      phone,
      address,
      landmark: typeof data.landmark === 'string' ? data.landmark.trim() : '',
      paymentMethod: 'Cash on delivery',
      paymentStatus: 'Pending',
      instructions: typeof data.instructions === 'string' ? data.instructions.trim() : '',
      items,
      subtotal,
      deliveryFee,
      total,
      status: 'New Order',
      // Timestamp values inside arrays must be concrete values, not transform sentinels.
      statusHistory: [{ status: 'New Order', at: new Date(), actorId: request.auth!.uid }],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { orderId, subtotal, deliveryFee, total };
});

export const updateOrderStatus = onCall({ enforceAppCheck: false, maxInstances: 20 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to manage orders.');
  const role = String(request.auth.token.role ?? '').toLowerCase();
  if (!staffRoles.includes(role)) throw new HttpsError('permission-denied', 'Kitchen staff access is required.');
  const data = request.data as { orderId?: unknown; status?: unknown; reason?: unknown };
  if (typeof data.orderId !== 'string' || data.orderId.length > 180) throw new HttpsError('invalid-argument', 'Invalid order ID.');
  if (typeof data.status !== 'string' || !orderStatuses.includes(data.status as typeof orderStatuses[number])) throw new HttpsError('invalid-argument', 'Invalid order status.');
  const status = data.status;
  const currentRoleAllowed = role === 'owner' || role === 'admin'
    || (role === 'kitchen' && ['Accepted', 'Preparing', 'Ready', 'Packed', 'Rejected'].includes(status))
    || (role === 'delivery' && ['Out for Delivery', 'Delivered'].includes(status));
  if (!currentRoleAllowed) throw new HttpsError('permission-denied', 'Your staff role cannot make this order update.');
  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
  if (['Rejected', 'Cancelled'].includes(status) && (reason.length < 3 || reason.length > 300)) throw new HttpsError('invalid-argument', 'Add a reason (3–300 characters).');
  const orderRef = db.collection('orders').doc(data.orderId);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(orderRef);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Order not found.');
    const current = String(snapshot.get('status') ?? '');
    if (!transitions[current]?.includes(status)) throw new HttpsError('failed-precondition', `Order cannot move from ${current} to ${status}.`);
    const history = Array.isArray(snapshot.get('statusHistory')) ? snapshot.get('statusHistory') : [];
    transaction.update(orderRef, {
      status,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: [...history, { status, at: new Date(), actorId: request.auth!.uid, ...(reason ? { reason } : {}) }],
    });
  });
  return { orderId: data.orderId, status };
});
