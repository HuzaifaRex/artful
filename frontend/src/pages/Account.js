import React, { useEffect, useState } from "react";
import { Routes, Route, Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { User, Package, MapPin, Heart, LogOut, Plus, Trash2, Check, X, AlertTriangle, Ticket } from "lucide-react";
import { api, apiError } from "../lib/api";
import { useStore } from "../context/StoreContext";
import ProductCard from "../components/ProductCard";
import InvoiceDownloadButton from "../components/InvoiceDownloadButton";
import { inr, formatDate, isValidPhone, isValidEmail, isValidPincode, sanitizePhone, INDIAN_STATES, getCitiesForState } from "../lib/utils";
import { toast } from "sonner";

const NAV = [
  ["/account", "Profile", User],
  ["/account/orders", "Orders", Package],
  ["/account/addresses", "Addresses", MapPin],
  ["/account/wishlist", "Wishlist", Heart],
  ["/account/tickets", "Business Tickets", Ticket],
];

function Profile() {
  const { customer, setCustomer } = useStore();
  const [form, setForm] = useState({ name: customer?.name || "", email: customer?.email || "", phone: customer?.phone || "" });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (form.phone && !isValidPhone(form.phone)) return toast.error("Enter a valid 10-digit mobile number");
    if (form.email && !isValidEmail(form.email)) return toast.error("Enter a valid email address");
    setSaving(true);
    try { const { data } = await api.put("/customers/me", form); setCustomer((c) => ({ ...c, ...data })); toast.success("Profile updated"); }
    catch (e) { toast.error(apiError(e)); }
    setSaving(false);
  };
  return (
    <div className="w-full max-w-md">
      <h2 className="font-serif text-2xl text-plum mb-6">Profile</h2>
      <div className="space-y-4">
        <div><label className="label-caption block mb-1.5">Name</label><input value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" data-testid="profile-name" /></div>
        <div><label className="label-caption block mb-1.5">Mobile</label><input value={form.phone || ""} onChange={(e) => setForm({ ...form, phone: sanitizePhone(e.target.value) })} inputMode="numeric" placeholder="Add mobile number" className="input-field" data-testid="profile-phone" /></div>
        <div><label className="label-caption block mb-1.5">Email</label><input value={form.email || ""} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Add email" className="input-field" data-testid="profile-email" /></div>
        <button onClick={save} disabled={saving} className="btn-primary w-full sm:w-auto" data-testid="profile-save">{saving ? "Saving…" : "Save Changes"}</button>
      </div>
    </div>
  );
}

function CancelOrderModal({ orderNumber, onClose, onConfirmed }) {
  const [agreed, setAgreed] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const confirm = async () => {
    if (!agreed) return toast.error("Please read & accept the T&C and Refund Policy to continue.");
    setLoading(true);
    try {
      const { data } = await api.post(`/orders/${orderNumber}/cancel`, { reason: reason || "Customer request" });
      toast.success(data.message);
      onConfirmed();
    } catch (e) { toast.error(apiError(e)); }
    setLoading(false);
  };
  return (
    <div className="fixed inset-0 z-[9997] flex items-center justify-center p-4" data-testid="cancel-order-modal">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-cream rounded-2xl max-w-md w-full p-7 shadow-2xl animate-fadeUp">
        <button onClick={onClose} className="absolute top-4 right-4 text-ink-muted hover:text-plum" data-testid="cancel-modal-close"><X size={20} /></button>
        <div className="w-14 h-14 rounded-full bg-red-50 text-err flex items-center justify-center mb-5"><AlertTriangle size={26} /></div>
        <h3 className="font-serif text-2xl text-plum mb-2">Cancel this order?</h3>
        <p className="text-sm text-ink-secondary leading-relaxed">Order <b className="text-plum">{orderNumber}</b> will be cancelled. If it was prepaid, a refund will be initiated as per our policy.</p>

        <div className="mt-5">
          <label className="label-caption block mb-1.5">Reason (optional)</label>
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="input-field" data-testid="cancel-reason">
            <option value="">Select a reason</option>
            <option>Ordered by mistake</option>
            <option>Found a better price</option>
            <option>Delivery taking too long</option>
            <option>Changed my mind</option>
            <option>Other</option>
          </select>
        </div>

        <label className="flex items-start gap-3 mt-5 cursor-pointer">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 accent-plum w-4 h-4" data-testid="cancel-agree-checkbox" />
          <span className="text-sm text-ink-secondary leading-relaxed">
            I have read and agree to the{" "}
            <Link to="/terms" target="_blank" className="text-plum underline font-medium" data-testid="cancel-terms-link">Terms &amp; Conditions</Link> and{" "}
            <Link to="/returns" target="_blank" className="text-plum underline font-medium" data-testid="cancel-refund-link">Refund Policy</Link>. <span className="text-err">*</span>
          </span>
        </label>

        <div className="flex gap-3 mt-7">
          <button onClick={onClose} className="btn-outline flex-1" data-testid="cancel-modal-keep">Keep Order</button>
          <button onClick={confirm} disabled={!agreed || loading} className="btn-primary flex-1 !bg-err hover:!bg-red-800" data-testid="cancel-modal-confirm">{loading ? "Cancelling…" : "Cancel Order"}</button>
        </div>
      </div>
    </div>
  );
}

function Orders() {
  const [orders, setOrders] = useState(null);
  useEffect(() => { api.get("/orders").then(({ data }) => setOrders(data.items)).catch(() => setOrders([])); }, []);
  if (!orders) return <p className="text-ink-muted">Loading…</p>;
  return (
    <div>
      <h2 className="font-serif text-2xl text-plum mb-6">Your Orders</h2>
      {orders.length === 0 ? <p className="text-ink-secondary">You haven't placed any orders yet.</p> : (
        <div className="space-y-4">
          {orders.map((o) => (
            <Link to={`/account/orders/${o.order_number}`} key={o.id} className="block border border-line p-4 sm:p-5 hover:border-plum transition-colors min-w-0" data-testid={`order-${o.order_number}`}>
              <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap min-w-0">
                <div><p className="font-medium text-ink">{o.order_number}</p><p className="text-xs text-ink-muted">{formatDate(o.created_at)} · {o.items.length} item(s)</p></div>
                <div className="text-right shrink-0"><span className="text-xs sm:text-sm bg-plum-light text-plum px-2.5 sm:px-3 py-1">{o.status}</span><p className="text-plum font-medium mt-1">{inr(o.pricing.total)}</p></div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const STEPS = ["Order Placed", "Confirmed", "Processing", "Packed", "Shipped", "Out for Delivery", "Delivered"];

function OrderItemCustomization({ item }) {
  if (item.product_type !== "customizable" || !item.customization) return null;
  const c = item.customization;
  const rows = [];
  (c.options || []).forEach((o) => {
    if (o.value) rows.push([o.option || "Option", o.value]);
  });
  if (c.size) {
    const s = c.size;
    rows.push(["Size", s.custom ? `${s.width} × ${s.height} ${s.unit || "mm"}` : `${s.label || "Selected"}${s.width && s.height ? ` · ${s.width} × ${s.height} ${s.unit || "mm"}` : ""}`]);
  }
  return (
    <div className="mt-3 rounded-xl border border-plum/15 bg-plum/5 p-3">
      <p className="text-xs font-semibold text-plum">Customization details</p>
      <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
        {rows.map(([label, value], idx) => <p key={idx} className="text-xs text-ink-secondary"><span className="text-ink-muted">{label}:</span> {value}</p>)}
      </div>
      <div className="mt-3 pt-3 border-t border-plum/10 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-muted">
        <span>Quantity: {c.quantity || item.qty}</span>
        {c.unit_definition?.pcs_per_unit && <span>1 {c.unit_definition.label || "Unit"} = {c.unit_definition.pcs_per_unit} pcs</span>}
        {c.quantity_tier?.price != null && <span>Quantity tier: {inr(c.quantity_tier.price)}</span>}
      </div>
      {c.option_addons > 0 || c.size_addon > 0 ? <p className="text-[11px] text-ink-muted mt-2">Customization charges included: {inr((c.option_addons || 0) + (c.size_addon || 0))}</p> : null}
      {(item.artwork || []).length > 0 && <div className="mt-3"><div className="flex items-center justify-between gap-3"><p className="text-[11px] font-semibold text-ink">Design files</p>{item.artwork_status && <span className="text-[10px] rounded-full bg-white border border-line px-2 py-0.5 text-ink-muted">{item.artwork_status}</span>}</div><div className="mt-1 space-y-1">{item.artwork.map((a, ai) => <a key={ai} href={a.url} target="_blank" rel="noreferrer" className="block text-xs text-plum underline truncate">{a.filename || `Artwork ${ai + 1}`}</a>)}</div></div>}
      {item.personalization && <p className="text-xs text-ink-secondary mt-3"><span className="text-ink-muted">Personalisation:</span> {item.personalization}</p>}
    </div>
  );
}
function OrderDetail() {
  const { num } = useParams();
  const [o, setO] = useState(null);
  const [showCancel, setShowCancel] = useState(false);
  const load = () => api.get(`/orders/${num}`).then(({ data }) => setO(data)).catch(() => setO(false));
  useEffect(() => { load(); }, [num]);
  if (!o) return <p className="text-ink-muted">Loading…</p>;

  const normStatus = (st) => (st === "Pending" ? "Order Placed" : st);
  const reachedIdx = Math.max(-1, ...(o.status_history || []).map((h) => STEPS.indexOf(normStatus(h.status))));
  const cancelled = ["Cancelled", "Returned", "Refunded"].includes(o.status);
  const paid = ["paid", "cod_confirmed"].includes(o.payment.status);
  const canCancel = !["Shipped", "Out for Delivery", "Delivered", "Cancelled", "Returned", "Refunded"].includes(o.status);

  return (
    <div>
      <Link to="/account/orders" className="text-sm text-plum">← Back to orders</Link>
      <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap mt-3 mb-1">
        <h2 className="font-serif text-2xl text-plum min-w-0 break-all">{o.order_number}</h2>
        <span className={`text-xs px-3 py-1 shrink-0 ${cancelled ? "bg-red-100 text-err" : "bg-plum-light text-plum"}`}>{o.status}</span>
      </div>
      <p className="text-sm text-ink-muted mb-2">{formatDate(o.created_at)}</p>
      <div className="flex items-center gap-2 mb-6">
        <span className={`text-xs px-2.5 py-1 ${paid ? "bg-emerald-100 text-ok" : "bg-amber-100 text-warn"}`} data-testid="order-payment-status">
          {o.payment.status === "cod_confirmed" ? "Cash on Delivery" : o.payment.status === "paid" ? `Payment Completed${o.payment.dev_mode ? " (Demo)" : ""}` : "Payment " + o.payment.status}
        </span>
        {o.payment_method === "cod" && <span className="text-xs text-ink-muted">Pay on delivery</span>}
      </div>

      {!cancelled && (
        <div className="mb-8 bg-surface p-5" data-testid="order-timeline">
          {STEPS.map((s, i) => {
            const done = i <= reachedIdx;
            return (
              <div key={s} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className={`w-3.5 h-3.5 rounded-full ${done ? "bg-plum" : "bg-line border border-ink-muted/30"}`} />
                  {i < STEPS.length - 1 && <div className={`w-px h-7 ${i < reachedIdx ? "bg-plum" : "bg-line"}`} />}
                </div>
                <span className={`text-sm -mt-0.5 ${done ? "text-ink font-medium" : "text-ink-muted"}`}>{s}</span>
              </div>
            );
          })}
        </div>
      )}
      {o.tracking?.number && <p className="text-sm text-ink-secondary mb-4">Courier: {o.tracking.courier} · AWB: {o.tracking.number}</p>}

      <div className="space-y-4 mb-6">
        {o.items.map((i, idx) => (
          <div key={idx} className="rounded-xl border border-line p-3 sm:p-4 min-w-0">
            <div className="grid grid-cols-[56px,minmax(0,1fr),auto] gap-3 items-start"><img src={i.image} alt="" className="w-14 h-16 sm:w-16 sm:h-20 object-contain bg-surface rounded-md shrink-0" /><div className="min-w-0"><p className="font-serif text-ink break-words">{i.name}</p><p className="text-xs text-ink-muted mt-1">Qty {i.qty}{i.product_type === "customizable" ? " · Custom print" : ""} · Unit {inr(i.price)}</p>{(i.variant_snapshot?.label || i.variant_label) && <p className="text-xs text-ink-secondary mt-1">Option: {i.variant_snapshot?.label || i.variant_label}</p>}{Object.keys(i.variant_snapshot?.options || i.variant_options || {}).length > 0 && <p className="text-xs text-ink-muted mt-1">{Object.entries(i.variant_snapshot?.options || i.variant_options || {}).map(([k,v]) => `${k}: ${v}`).join(" · ")}</p>}<p className="text-[11px] text-ink-muted mt-1">SKU: {i.variant_snapshot?.sku || i.variant_sku || i.sku || "—"}</p></div><span className="text-plum text-sm sm:text-base whitespace-nowrap">{inr(i.line_total ?? (i.price * i.qty))}</span></div>
            <OrderItemCustomization item={i} />
          </div>
        ))}
      </div>
      <div className="border-t border-line pt-4 space-y-1.5 text-sm">
        <div className="flex items-start justify-between gap-4 text-ink-secondary"><span>Subtotal</span><span className="shrink-0">{inr(o.pricing.subtotal)}</span></div>
        {Number(o.pricing.product_discount || 0) > 0 && <div className="flex items-start justify-between gap-4 text-ok"><span>Product savings</span><span className="shrink-0">-{inr(o.pricing.product_discount)}</span></div>}
        {o.pricing.discount > 0 && <div className="flex items-start justify-between gap-4 text-ok"><span>Coupon discount {o.pricing.coupon_code ? `(${o.pricing.coupon_code})` : ""}</span><span className="shrink-0">-{inr(o.pricing.discount)}</span></div>}
        <div className="flex items-start justify-between gap-4 text-ink-secondary"><span>Shipping</span><span className="shrink-0">{o.pricing.shipping === 0 ? "Free" : inr(o.pricing.shipping)}</span></div>
        {Number(o.pricing.tax || 0) > 0 && <><div className="flex items-start justify-between gap-4 text-ink-secondary"><span>Taxable amount</span><span className="shrink-0">{inr(o.pricing.taxable_amount)}</span></div><div className="flex items-start justify-between gap-4 text-ink-secondary"><span>GST ({o.pricing.tax_rate || 0}%)</span><span className="shrink-0">{inr(o.pricing.tax)}</span></div>{Number(o.pricing.cgst || 0)>0 && <div className="flex items-start justify-between gap-4 text-xs text-ink-muted"><span>CGST</span><span>{inr(o.pricing.cgst)}</span></div>}{Number(o.pricing.sgst || 0)>0 && <div className="flex items-start justify-between gap-4 text-xs text-ink-muted"><span>SGST</span><span>{inr(o.pricing.sgst)}</span></div>}{Number(o.pricing.igst || 0)>0 && <div className="flex items-start justify-between gap-4 text-xs text-ink-muted"><span>IGST</span><span>{inr(o.pricing.igst)}</span></div>}</>}
        {Number(o.pricing.other_tax || 0) > 0 && <div className="flex items-start justify-between gap-4 text-ink-secondary"><span>{o.pricing.other_tax_label || "Other tax / cess"}</span><span className="shrink-0">{inr(o.pricing.other_tax)}</span></div>}
        <div className="flex items-start justify-between gap-4 text-plum font-medium text-lg pt-2 border-t border-line-subtle"><span>Total</span><span className="shrink-0">{inr(o.pricing.total)}</span></div>
      </div>
      <div className="mt-6 text-sm text-ink-secondary"><p className="font-medium text-ink mb-1">Delivery Address</p><p className="break-words">{o.address.name}, {o.address.line1}, {o.address.city}, {o.address.state} — {o.address.pincode}</p></div>
      <div className="flex flex-col sm:flex-row flex-wrap gap-3 mt-6">
        <InvoiceDownloadButton orderNumber={num} />
        {canCancel && <button onClick={() => setShowCancel(true)} className="btn-outline !border-err !text-err hover:!bg-err hover:!text-white" data-testid="cancel-order-btn">Cancel Order</button>}
      </div>
      {showCancel && <CancelOrderModal orderNumber={num} onClose={() => setShowCancel(false)} onConfirmed={() => { setShowCancel(false); load(); }} />}
    </div>
  );
}

const EMPTY = { name: "", phone: "", line1: "", line2: "", area: "", city: "", state: "", pincode: "", is_default: false };
function Addresses() {
  const [items, setItems] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const load = () => api.get("/addresses").then(({ data }) => setItems(data.items)).catch(() => {});
  useEffect(() => { load(); }, []);
  const save = async () => {
    for (const f of ["name", "line1", "city", "state", "pincode"]) if (!form[f]) return toast.error("Please complete required fields");
    if (form.phone && !isValidPhone(form.phone)) return toast.error("Enter a valid 10-digit mobile number");
    if (!isValidPincode(form.pincode)) return toast.error("Enter a valid 6-digit pincode");
    try { await api.post("/addresses", form); toast.success("Address saved"); setShowForm(false); setForm(EMPTY); load(); }
    catch (e) { toast.error(apiError(e)); }
  };
  const del = async (id) => { await api.delete(`/addresses/${id}`); toast.success("Address removed"); load(); };
  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6"><h2 className="font-serif text-2xl text-plum">Addresses</h2><button onClick={() => setShowForm(!showForm)} className="btn-ghost !px-0" data-testid="add-address-btn"><Plus size={15} /> Add New</button></div>
      {showForm && (
        <div className="border border-line p-4 sm:p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {["name", "phone", "line1", "line2", "area"].map((f) => (
            <input key={f} value={form[f]} onChange={(e) => setForm({ ...form, [f]: f === "phone" ? sanitizePhone(e.target.value) : e.target.value })} inputMode={f === "phone" ? "numeric" : undefined} placeholder={f === "line1" ? "Address line 1" : f.charAt(0).toUpperCase() + f.slice(1)} className={`input-field min-w-0 ${["line1", "line2"].includes(f) ? "sm:col-span-2" : ""}`} data-testid={`newaddr-${f}`} />
          ))}
          <select value={form.state} onChange={(e) => { const state=e.target.value; setForm({ ...form, state, city: getCitiesForState(state).includes(form.city) ? form.city : "" }); }} className="input-field" data-testid="newaddr-state">
            <option value="">Select State</option>
            {INDIAN_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
          </select>
          <select value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="input-field" data-testid="newaddr-city" disabled={!form.state}>
            <option value="">{form.state ? "Select City" : "Select State First"}</option>
            {getCitiesForState(form.state).map((city) => <option key={city} value={city}>{city}</option>)}
          </select>
          
          <input value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" placeholder="Pincode" className="input-field" data-testid="newaddr-pincode" />
          <label className="flex items-start sm:items-center gap-2 text-sm text-ink-secondary sm:col-span-2"><input type="checkbox" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} className="accent-plum" /> Set as default</label>
          <button onClick={save} className="btn-primary w-full sm:col-span-2" data-testid="save-address-btn">Save Address</button>
        </div>
      )}
      {items.length === 0 ? <p className="text-ink-secondary">No saved addresses yet.</p> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {items.map((a) => (
            <div key={a.id} className="border border-line p-4 sm:p-5 relative min-w-0">
              {a.is_default && <span className="absolute top-3 right-3 text-[10px] bg-plum-light text-plum px-2 py-0.5 flex items-center gap-1"><Check size={11} /> Default</span>}
              <p className="font-medium text-ink">{a.name}</p>
              <p className="text-sm text-ink-secondary mt-1 break-words">{a.line1}, {a.line2} {a.area}</p>
              <p className="text-sm text-ink-secondary break-words">{a.city}, {a.state} — {a.pincode}</p>
              <p className="text-sm text-ink-muted mt-1">{a.phone}</p>
              <button onClick={() => del(a.id)} className="text-err text-xs mt-3 flex items-center gap-1"><Trash2 size={13} /> Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BusinessTickets() {
  const [items, setItems] = useState(null);
  const load = () => api.get("/corporate-inquiries/me").then(({ data }) => setItems(data.items || [])).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  if (items === null) return <p className="text-ink-muted">Loading business inquiries…</p>;
  return <div>
    <h2 className="font-serif text-2xl text-plum mb-2">Business & Bulk Orders Tickets</h2>
    <p className="text-sm text-ink-secondary mb-6">Track the status of your business and bulk-order enquiries.</p>
    {items.length === 0 ? <p className="text-ink-secondary">No business inquiries are linked to this account yet.</p> : <div className="space-y-3">{items.map((item) => <article key={item.id} className="border border-line rounded-xl p-4 sm:p-5 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-ink">{item.company_name || "Business inquiry"}</p><p className="text-xs text-ink-muted mt-1">Reference: {item.id}</p><p className="text-xs text-ink-muted">Submitted: {item.created_at ? new Date(item.created_at).toLocaleString("en-IN") : "—"}</p></div><span className={`rounded-full px-3 py-1 text-xs font-medium ${item.status === "Accepted" ? "bg-emerald-50 text-emerald-700" : item.status === "Rejected" ? "bg-red-50 text-red-700" : item.status === "In Discussion" ? "bg-sky-50 text-sky-700" : "bg-amber-50 text-amber-700"}`}>{item.status || "Pending"}</span></div>
      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2 mt-4 text-sm"><p><span className="text-ink-muted">Contact:</span> {item.contact_person || "—"}</p><p><span className="text-ink-muted">Mobile:</span> {item.mobile || "—"}</p><p><span className="text-ink-muted">Email:</span> {item.email || "—"}</p><p><span className="text-ink-muted">Quantity:</span> {item.quantity || "—"}</p><p><span className="text-ink-muted">Budget:</span> {item.budget || "—"}</p><p><span className="text-ink-muted">Requirement:</span> {item.requirement || "—"}</p></div>
      {item.message && <p className="text-sm text-ink-secondary mt-3 whitespace-pre-wrap">{item.message}</p>}
      {item.updated_at && item.updated_at !== item.created_at && <p className="text-xs text-ink-muted mt-3">Last updated: {new Date(item.updated_at).toLocaleString("en-IN")}</p>}
    </article>)}</div>}
  </div>;
}

function Wishlist() {
  const [items, setItems] = useState(null);
  const { wishlist } = useStore();
  useEffect(() => { api.get("/wishlist").then(({ data }) => setItems(data.items)).catch(() => setItems([])); }, [wishlist]);
  if (!items) return <p className="text-ink-muted">Loading…</p>;
  return (
    <div>
      <h2 className="font-serif text-2xl text-plum mb-6">Wishlist</h2>
      {items.length === 0 ? <p className="text-ink-secondary">Your wishlist is empty. Tap the heart on any product to save it.</p> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-8 sm:gap-y-10">{items.map((p, i) => <ProductCard key={p.id} product={p} index={i} />)}</div>
      )}
    </div>
  );
}

export default function Account() {
  const { customer, logout, setAuthOpen } = useStore();
  const location = useLocation();
  const navigate = useNavigate();

  if (!customer && !window.location.hash.includes("session_id")) {
    return (
      <div className="container-artful py-24 text-center">
        <User size={44} className="mx-auto text-ink-muted mb-5" strokeWidth={1} />
        <h1 className="section-title mb-3">Sign in to your account</h1>
        <p className="text-ink-secondary mb-8">Access your orders, addresses, wishlist and business inquiry tickets.</p>
        <button onClick={() => setAuthOpen(true)} className="btn-primary" data-testid="account-signin-btn">Sign In</button>
      </div>
    );
  }

  return (
    <div className="container-artful py-8 sm:py-10 lg:py-12 overflow-x-hidden">
      <h1 className="section-title mb-6 sm:mb-8 lg:mb-10">My Account</h1>
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 lg:gap-10">
        <aside className="lg:col-span-1 min-w-0">
          <nav className="grid grid-cols-2 sm:flex lg:flex-col gap-1 overflow-visible sm:overflow-x-auto hide-scrollbar">
            {NAV.map(([to, label, Icon]) => {
              const active = to === "/account" ? location.pathname === "/account" : location.pathname.startsWith(to);
              return (
                <Link key={to} to={to} className={`flex items-center justify-center sm:justify-start gap-2 sm:gap-3 px-3 sm:px-4 py-3 text-xs sm:text-sm whitespace-nowrap min-w-0 ${active ? "bg-plum text-white" : "text-ink-secondary hover:bg-surface"}`} data-testid={`account-nav-${label.toLowerCase()}`}>
                  <Icon size={17} /> {label}
                </Link>
              );
            })}
            <button onClick={() => { logout(); navigate("/"); }} className="col-span-2 sm:col-span-1 flex items-center justify-center sm:justify-start gap-2 sm:gap-3 px-3 sm:px-4 py-3 text-xs sm:text-sm text-err hover:bg-surface text-center sm:text-left" data-testid="logout-btn"><LogOut size={17} /> Sign Out</button>
          </nav>
        </aside>
        <div className="lg:col-span-3 min-w-0">
          <Routes>
            <Route index element={<Profile />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/:num" element={<OrderDetail />} />
            <Route path="addresses" element={<Addresses />} />
            <Route path="wishlist" element={<Wishlist />} />
            <Route path="tickets" element={<BusinessTickets />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}
