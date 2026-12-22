import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Bell, Check, ChefHat, CircleAlert, Clock3, MapPin, PackageCheck, Search, Truck, X } from 'lucide-react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, firebaseReady, updateOrderStatus, watchAdminOrders, type CloudOrder } from './firebase';
import './admin-orders.css';

const statuses = ['New Order', 'Accepted', 'Preparing', 'Ready', 'Packed', 'Out for Delivery', 'Delivered', 'Rejected', 'Cancelled'];
const nextFor: Record<string, string> = {
  'New Order': 'Accepted', Accepted: 'Preparing', Preparing: 'Ready', Ready: 'Out for Delivery', Packed: 'Out for Delivery', 'Out for Delivery': 'Delivered',
};
const money = (amount: unknown) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;
const when = (value: any) => value?.toDate ? value.toDate() : value instanceof Date ? value : null;

function AdminOrders() {
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState('');
  const [orders, setOrders] = useState<CloudOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [dateFilter, setDateFilter] = useState('Today');
  const [summaryDate, setSummaryDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [selected, setSelected] = useState<CloudOrder | null>(null);
  const [reasonFor, setReasonFor] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const knownIds = useRef<Set<string> | null>(null);
  const pendingCount = orders.filter(order => !['Delivered', 'Rejected', 'Cancelled'].includes(String(order.status))).length;

  useEffect(() => {
    if (!auth) { setLoading(false); setError('Firebase is not configured for this build.'); return; }
    return onAuthStateChanged(auth, async current => {
      setUser(current);
      if (!current) { setRole(''); setLoading(false); return; }
      try {
        const token = await current.getIdTokenResult(true);
        setRole(String(token.claims.role || '').toLowerCase());
      } catch { setError('Could not verify staff access.'); setLoading(false); }
    });
  }, []);

  useEffect(() => {
    if (!user || !['owner', 'admin', 'kitchen', 'delivery'].includes(role)) return;
    setLoading(true); setError('');
    return watchAdminOrders(items => {
      if (knownIds.current) {
        const incoming = items.filter(item => !knownIds.current!.has(item.id) && item.status === 'New Order');
        if (incoming.length) {
          setToast(`${incoming.length} new order${incoming.length === 1 ? '' : 's'} received`);
          window.setTimeout(() => setToast(''), 4200);
          try {
            const AudioContextType = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioContextType) { const context = new AudioContextType(); const oscillator = context.createOscillator(); const gain = context.createGain(); oscillator.frequency.value = 740; gain.gain.value = 0.035; oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 0.16); }
          } catch { /* Sound is optional and browser controlled. */ }
        }
      }
      knownIds.current = new Set(items.map(item => item.id));
      setOrders(items);
      setSelected(current => current ? items.find(item => item.id === current.id) || current : current);
      setLoading(false);
    }, err => { setError(err.message || 'Could not load orders.'); setLoading(false); });
  }, [user, role]);

  const filtered = useMemo(() => orders.filter(order => {
    const haystack = `${order.id} ${order.customerName || ''} ${order.phone || ''}`.toLowerCase();
    const at = when(order.createdAt); const now = new Date();
    const dateMatches = dateFilter === 'All dates' || (at && (dateFilter === 'Today'
      ? at.toDateString() === now.toDateString()
      : now.getTime() - at.getTime() <= 7 * 86400000));
    return haystack.includes(search.toLowerCase()) && (statusFilter === 'All statuses' || order.status === statusFilter) && dateMatches;
  }), [orders, search, statusFilter, dateFilter]);
  const todayOrders = orders.filter(order => when(order.createdAt)?.toDateString() === new Date().toDateString());
  const stat = (status: string) => todayOrders.filter(order => order.status === status).length;
  const revenue = todayOrders.filter(order => !['Rejected', 'Cancelled'].includes(String(order.status))).reduce((sum, order) => sum + Number(order.total || 0), 0);
  const summaryOrders = orders.filter(order => {
    const date = when(order.createdAt);
    return date && `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` === summaryDate;
  });
  const summaryActive = summaryOrders.filter(order => !['Rejected', 'Cancelled'].includes(String(order.status)));
  const summaryOrderValue = summaryActive.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const summaryDelivered = summaryOrders.filter(order => order.status === 'Delivered').reduce((sum, order) => sum + Number(order.total || 0), 0);
  const summaryAverage = summaryActive.length ? summaryOrderValue / summaryActive.length : 0;
  const summaryStatus = (status: string) => summaryOrders.filter(order => order.status === status).length;
  const canMove = (status: string) => role === 'owner' || role === 'admin' || (role === 'kitchen' && ['Accepted', 'Preparing', 'Ready', 'Packed'].includes(status)) || (role === 'delivery' && ['Out for Delivery', 'Delivered'].includes(status));

  async function changeStatus(order: CloudOrder, status: string, why = '') {
    setSaving(true); setError('');
    try {
      await updateOrderStatus(order.id, status, why);
      setReasonFor(''); setReason(''); setToast(`Order ${order.id.slice(-8)} marked ${status.toLowerCase()}.`);
      window.setTimeout(() => setToast(''), 3500);
    } catch (err) { setError(err instanceof Error ? err.message : 'Status update failed.'); }
    finally { setSaving(false); }
  }

  if (loading && !user) return <main className="ao-screen"><div className="ao-card">Checking your sign-in…</div></main>;
  if (!firebaseReady) return <main className="ao-screen"><div className="ao-card"><CircleAlert/><h1>Orders aren’t connected</h1><p>Set the Firebase environment values and rebuild this app.</p></div></main>;
  if (!user) return <main className="ao-screen"><form className="ao-card ao-login" onSubmit={async event => { event.preventDefault(); if (!auth) return; setLoginBusy(true); setLoginError(''); try { await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword); } catch (err) { setLoginError(err instanceof Error ? err.message : 'Could not sign in.'); } finally { setLoginBusy(false); } }}><span className="ao-kicker">GUNTURU RUCHULU · KITCHEN</span><h1>Staff sign in</h1><p>Use your authorized kitchen email and password.</p>{loginError && <div className="ao-error" role="alert">{loginError}</div>}<label>Email<input type="email" autoComplete="username" required value={loginEmail} onChange={event => setLoginEmail(event.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={loginPassword} onChange={event => setLoginPassword(event.target.value)}/></label><button className="ao-primary" disabled={loginBusy}>{loginBusy ? 'Signing in…' : 'Sign in securely'}</button></form></main>;
  if (!['owner', 'admin', 'kitchen', 'delivery'].includes(role)) return <main className="ao-screen"><div className="ao-card"><CircleAlert/><h1>Kitchen access unavailable</h1><p>This account does not have a staff role assigned by a project administrator.</p><button className="ao-back" onClick={() => auth && signOut(auth)}>Sign out</button></div></main>;

  return <main className="ao-shell">
    <header className="ao-header"><span className="ao-backlink"><ChefHat size={17}/> Kitchen console</span><div className="ao-heading-brand"><img src="/gunturu-ruchulu-emblem.png" alt=""/><div><span className="ao-kicker">GUNTURU RUCHULU</span><h1>Live orders</h1></div></div><div className="ao-live"><i/> Live updates <span className="ao-badge">{pendingCount} pending</span><Bell size={17}/><button className="ao-signout" onClick={() => auth && signOut(auth)}>Sign out</button></div></header>
    {error && <div className="ao-error" role="alert"><CircleAlert size={18}/>{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={16}/></button></div>}
    <section className="ao-stats">
      {[['Today’s orders', todayOrders.length, ''], ['New orders', stat('New Order'), 'new'], ['Accepted', stat('Accepted'), ''], ['Preparing', stat('Preparing'), ''], ['Out for delivery', stat('Out for Delivery'), ''], ['Delivered', stat('Delivered'), ''], ['Cancelled', stat('Cancelled'), ''], ['Today’s revenue', money(revenue), 'revenue']].map(([label, value, kind]) => <article key={String(label)} className={`ao-stat ${kind}`}><small>{label}</small><b>{value}</b></article>)}
    </section>
    <section className="ao-daily-summary" aria-label="Daily sales and order summary">
      <div className="ao-summary-heading"><div><span className="ao-kicker">SALES SNAPSHOT</span><h2>Daily sales &amp; orders</h2><p>Choose a date to review order totals and progress.</p></div><label className="ao-summary-date">Summary date<input type="date" value={summaryDate} onChange={event => setSummaryDate(event.target.value)}/></label></div>
      <div className="ao-summary-metrics">
        <article><small>Orders placed</small><b>{summaryOrders.length}</b></article>
        <article><small>Order value <i>excluding cancelled / rejected</i></small><b>{money(summaryOrderValue)}</b></article>
        <article><small>Delivered value</small><b>{money(summaryDelivered)}</b></article>
        <article><small>Average order value</small><b>{money(summaryAverage)}</b></article>
      </div>
      <div className="ao-summary-status" aria-label="Order statuses for selected date">
        {['New Order', 'Accepted', 'Preparing', 'Ready', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled', 'Rejected'].map(status => <span key={status}><small>{status}</small><b>{summaryStatus(status)}</b></span>)}
      </div>
    </section>
    <section className="ao-panel">
      <div className="ao-toolbar"><div><h2>Customer orders</h2><p>Latest orders appear automatically as customers check out.</p></div><div className="ao-filters"><label className="ao-search"><Search size={17}/><input aria-label="Search orders" placeholder="Order, customer or mobile" value={search} onChange={event => setSearch(event.target.value)}/></label><select aria-label="Filter by date" value={dateFilter} onChange={event => setDateFilter(event.target.value)}><option>Today</option><option>Last 7 days</option><option>All dates</option></select><select aria-label="Filter by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option>All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}</select></div></div>
      {loading ? <div className="ao-empty">Loading live orders…</div> : filtered.length === 0 ? <div className="ao-empty"><PackageCheck size={25}/><b>No orders match</b><span>Try a different date, status or search.</span></div> : <div className="ao-list">
        {filtered.map(order => <button className={`ao-row ${order.status === 'New Order' ? 'is-new' : ''}`} key={order.id} onClick={() => setSelected(order)}>
          <span className="ao-order-id">#{order.id.slice(-10)}{order.status === 'New Order' && <i>NEW</i>}</span><span><b>{order.customerName || 'Customer'}</b><small>{order.phone || 'No mobile number'}</small></span><span className="ao-items">{Array.isArray(order.items) ? order.items.map((item: any) => `${item.name} × ${item.quantity}`).join(', ') : 'No item details'}</span><span className={`ao-status ${String(order.status).toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span><b>{money(order.total)}</b><small>{when(order.createdAt)?.toLocaleString('en-IN') || 'Time unavailable'}</small>
        </button>)}
      </div>}
    </section>
    {selected && <div className="ao-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null); }}><section className="ao-drawer" role="dialog" aria-modal="true" aria-label={`Order ${selected.id}`}>
      <header><div><span className="ao-kicker">ORDER DETAILS</span><h2>#{selected.id}</h2></div><button className="ao-icon-button" onClick={() => setSelected(null)} aria-label="Close order details"><X/></button></header>
      <div className="ao-detail-scroll"><div className="ao-detail-grid"><div><small>CUSTOMER</small><b>{selected.customerName || '—'}</b>{selected.phone && <a href={`tel:${selected.phone}`} className="ao-contact-link">{selected.phone}</a>}</div><div><small>PLACED</small><b>{when(selected.createdAt)?.toLocaleString('en-IN') || '—'}</b><span>{selected.status === 'Ready' ? 'Ready for delivery' : selected.status}</span></div><div><small>DELIVERY ADDRESS</small><b><MapPin size={16}/>{selected.address || '—'}</b>{selected.landmark && <span>Landmark: {selected.landmark}</span>}{selected.address && <a className="ao-contact-link" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${selected.address}${selected.landmark ? `, ${selected.landmark}` : ''}`)}`}>Open in Google Maps</a>}</div><div><small>PAYMENT</small><b>{selected.paymentMethod || '—'}</b><span>{selected.paymentStatus || 'Pending'}</span></div></div>
        <h3>Items</h3><div className="ao-line-items">{(selected.items || []).map((item: any, index: number) => <div key={`${item.dishId}-${index}`}><span><b>{item.quantity} × {item.name}</b>{item.spice && <small>Heat: {item.spice}</small>}</span><b>{money(Number(item.unitPrice || 0) * Number(item.quantity || 0))}</b></div>)}</div>
        {selected.instructions && <div className="ao-instructions"><b>Cooking instructions</b><p>{selected.instructions}</p></div>}
        <div className="ao-totals"><span>Subtotal <b>{money(selected.subtotal)}</b></span><span>Delivery <b>{money(selected.deliveryFee)}</b></span><strong>Total <b>{money(selected.total)}</b></strong></div>
        <h3>Status history</h3><ol className="ao-history">{(selected.statusHistory || []).map((entry: any, index: number) => <li key={`${entry.status}-${index}`}><i/><b>{entry.status}</b><span>{when(entry.at)?.toLocaleString('en-IN') || 'Just now'}{entry.reason ? ` · ${entry.reason}` : ''}</span></li>)}</ol>
      </div>
      <footer className="ao-actions"><div className="ao-contact-actions">{selected.phone && <a href={`tel:${selected.phone}`}>Call customer</a>}<button type="button" onClick={() => window.print()}>Print ticket</button></div>{nextFor[selected.status || ''] && canMove(nextFor[selected.status || '']) && <button className="ao-primary" disabled={saving} onClick={() => changeStatus(selected, nextFor[selected.status || ''])}>{saving ? 'Saving…' : nextFor[selected.status || ''] === 'Accepted' ? 'Accept order' : nextFor[selected.status || ''] === 'Preparing' ? <><ChefHat size={17}/> Preparing food</> : nextFor[selected.status || ''] === 'Ready' ? 'Ready for delivery' : nextFor[selected.status || ''] === 'Packed' ? <><PackageCheck size={17}/> Packed</> : nextFor[selected.status || ''] === 'Out for Delivery' ? <><Truck size={17}/> Out for delivery</> : <><Check size={17}/> Delivered</>}</button>}
        {selected.status === 'New Order' && ['owner', 'admin', 'kitchen'].includes(role) && <div className="ao-secondary-actions"><button disabled={saving} onClick={() => { setReasonFor('Rejected'); setReason(''); }}>Reject order</button></div>}
        {['owner', 'admin'].includes(role) && ['New Order', 'Accepted', 'Preparing', 'Ready', 'Packed', 'Out for Delivery'].includes(String(selected.status)) && <div className="ao-secondary-actions"><button disabled={saving} onClick={() => { setReasonFor('Cancelled'); setReason(''); }}>Cancel order</button></div>}
      </footer>
    </section></div>}
    {reasonFor && <div className="ao-overlay ao-reason-overlay"><form className="ao-reason-card" onSubmit={event => { event.preventDefault(); if (reason.trim().length >= 3) void changeStatus(selected!, reasonFor, reason.trim()); }}><button type="button" className="ao-icon-button" onClick={() => setReasonFor('')} aria-label="Close"><X/></button><h2>{reasonFor === 'Rejected' ? 'Reject order' : 'Cancel order'}</h2><p>Please add a reason. The customer’s tracking page will show this update.</p><textarea autoFocus minLength={3} maxLength={300} required value={reason} onChange={event => setReason(event.target.value)} placeholder="Reason for this decision"/><button className="ao-primary" disabled={saving || reason.trim().length < 3}>{saving ? 'Saving…' : `Confirm ${reasonFor.toLowerCase()}`}</button></form></div>}
    {toast && <div className="ao-toast" role="status"><Clock3 size={16}/>{toast}</div>}
  </main>;
}

createRoot(document.getElementById('admin-orders-root')!).render(<AdminOrders/>);
