import React, { useEffect, useState, useCallback } from "react";
import { Plus, ShieldCheck, AlertCircle, CheckCircle2, Trash2, ChevronUp, ChevronDown } from "lucide-react";
import { adminApi, apiError } from "../lib/api";
import { toast } from "sonner";
import { formatDateTime, INDIAN_STATES } from "../lib/utils";
import { StatusChip, Modal, Field, inputCls, PageHead, Empty } from "./ui";
import { RichEditor } from "./RichEditor";

const DEFAULT_NAVIGATION = [
  { key: "shop", label: "Shop", to: "/shop", page_heading: "Shop All", page_subheading: "Explore the complete ARTFUL collection." },
  { key: "collections", label: "Collections", to: "/collections", page_heading: "Collections", page_subheading: "Discover thoughtful collections for every occasion." },
  { key: "gifts", label: "Games and Gifts", to: "/collections/festive-gifts", page_heading: "Games and Gifts", page_subheading: "Find thoughtful gifts and playful finds." },
  { key: "new_arrivals", label: "New Arrivals", to: "/collections/new-arrivals", page_heading: "New Arrivals", page_subheading: "Discover what's new at ARTFUL." },
  { key: "bestsellers", label: "Bestsellers", to: "/collections/bestsellers", page_heading: "Bestsellers", page_subheading: "Customer favourites, all in one place." },
  { key: "corporate_gifting", label: "Business and Bulk Orders", to: "/corporate-gifting", page_heading: "Business and Bulk Orders", page_subheading: "Thoughtful gifting and custom orders for your business." },
  { key: "about", label: "About", to: "/about", page_heading: "About ARTFUL", page_subheading: "Thoughtfully chosen finds, made to mean more." },
];

export function Settings() {
  const [s, setS] = useState(null);
  const load = () => adminApi.get("/settings").then(({ data }) => setS(data)).catch(() => {});
  useEffect(() => { load(); }, []);
  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const setSocial = (k, v) => setS((p) => ({ ...p, social: { ...(p.social || {}), [k]: v } }));
  const navigation = Array.isArray(s?.navigation_menu) && s.navigation_menu.length ? s.navigation_menu : DEFAULT_NAVIGATION;
  const setNavigation = (next) => setS((p) => ({ ...p, navigation_menu: next }));
  const updateNavigation = (index, key, value) => setNavigation(navigation.map((item, i) => i === index ? { ...item, [key]: value } : item));
  const moveNavigation = (index, delta) => { const next = [...navigation]; const target = index + delta; if (target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; setNavigation(next); };

  const defaultDelivery = { dispatch_min_days: 1, dispatch_max_days: 2, delivery_min_days: 3, delivery_max_days: 5 };
  const currentDelivery = () => s.delivery_logic || { default: defaultDelivery, state_rules: [] };
  const setDelivery = (next) => setS((p) => ({ ...p, delivery_logic: next }));
  const updateDeliveryDefault = (k, v) => {
    const current = currentDelivery();
    const d = { ...(current.default || defaultDelivery) };
    d[k] = Number(v);
    setDelivery({ default: d, state_rules: [...(current.state_rules || [])] });
  };
  const updateDeliveryRule = (index, key, value) => {
    const current = currentDelivery();
    const rules = [...(current.state_rules || [])];
    rules[index] = { ...rules[index], [key]: key === "state" || key === "label" ? value : Number(value) };
    setDelivery({ default: { ...(current.default || defaultDelivery) }, state_rules: rules });
  };
  const addDeliveryRule = () => {
    const current = currentDelivery();
    const used = new Set((current.state_rules || []).map((r) => r.state));
    const first = INDIAN_STATES.find((name) => !used.has(name)) || "";
    setDelivery({
      default: { ...(current.default || defaultDelivery) },
      state_rules: [...(current.state_rules || []), { state: first, label: "", dispatch_min_days: 1, dispatch_max_days: 2, delivery_min_days: 3, delivery_max_days: 5, shipping_charge: 79 }],
    });
  };
  const removeDeliveryRule = (index) => {
    const current = currentDelivery();
    setDelivery({ default: { ...(current.default || defaultDelivery) }, state_rules: (current.state_rules || []).filter((_, i) => i !== index) });
  };
  const save = async () => { try { await adminApi.put("/settings", s); toast.success("Settings saved"); } catch (e) { toast.error(apiError(e)); } };
  if (!s) return null;
  return (
    <div className="">
      <PageHead title="Store Settings" />
      <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
        <h3 className="font-semibold text-gray-900 mb-4 text-sm">Integrations</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <IntegrationRow label="Razorpay Payments" ok={s.integrations?.razorpay_configured} hint="Set RAZORPAY_KEY_ID & SECRET in backend .env" />
          <IntegrationRow label="Twilio SMS (OTP)" ok={s.integrations?.twilio_configured} hint="Set TWILIO_* in backend .env" />
        </div>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Store Name"><input value={s.store_name || ""} onChange={(e) => set("store_name", e.target.value)} className={inputCls} data-testid="set-store-name" /></Field>
          <Field label="Contact Email"><input value={s.contact_email || ""} onChange={(e) => set("contact_email", e.target.value)} className={inputCls} /></Field>
          <Field label="Contact Phone"><input value={s.contact_phone || ""} onChange={(e) => set("contact_phone", e.target.value)} className={inputCls} /></Field>
          <Field label="Free Shipping Threshold ₹"><input type="number" value={s.free_shipping_threshold ?? ""} onChange={(e) => set("free_shipping_threshold", Number(e.target.value))} className={inputCls} data-testid="set-free-ship" /></Field>
        </div>
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3">
          <div><h3 className="font-semibold text-gray-900 text-sm">GST & Tax Configuration</h3><p className="text-xs text-gray-500 mt-1">Set the applicable rate and whether product prices already include GST. Checkout and order snapshots use these settings.</p></div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="GST Rate (%)"><input type="number" min="0" max="100" step="0.01" value={s.tax_rate ?? 0} onChange={e => set("tax_rate", Math.max(0, Math.min(100, Number(e.target.value || 0))))} className={inputCls} data-testid="set-tax-rate" /></Field>
            <Field label="Business State"><select value={s.business_state || "Madhya Pradesh"} onChange={e => set("business_state", e.target.value)} className={inputCls} data-testid="set-business-state">{INDIAN_STATES.map(state => <option key={state} value={state}>{state}</option>)}</select></Field>
            <Field label="Other Tax / Cess Rate (%)"><input type="number" min="0" max="100" step="0.01" value={s.other_tax_rate ?? 0} onChange={e => set("other_tax_rate", Math.max(0, Math.min(100, Number(e.target.value || 0))))} className={inputCls} data-testid="set-other-tax-rate" /></Field>
            <Field label="Other Tax / Cess Label"><input value={s.other_tax_label || "Other tax / cess"} onChange={e => set("other_tax_label", e.target.value)} className={inputCls} data-testid="set-other-tax-label" /></Field>
            <div className="space-y-3 pt-6"><label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={s.tax_inclusive !== false} onChange={e => set("tax_inclusive", e.target.checked)} className="accent-plum" data-testid="set-tax-inclusive"/> Product prices include GST</label><label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={!!s.tax_shipping} onChange={e => set("tax_shipping", e.target.checked)} className="accent-plum" data-testid="set-tax-shipping"/> Apply GST to shipping</label></div>
          </div>
        </div>
        <Field label="Announcement Text"><input value={s.announcement_text || ""} onChange={(e) => set("announcement_text", e.target.value)} className={inputCls} data-testid="set-announcement" /></Field>
        <div className="flex gap-6">
          <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={!!s.announcement_enabled} onChange={(e) => set("announcement_enabled", e.target.checked)} className="accent-plum" /> Show announcement bar</label>
        </div>
        <div className="pt-2">
          <h3 className="font-semibold text-gray-900 mb-3 text-sm">Social Links</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Instagram URL">
              <input
                type="url"
                placeholder="https://instagram.com/yourbrand"
                value={s.social?.instagram || ""}
                onChange={(e) => setSocial("instagram", e.target.value)}
                className={inputCls}
                data-testid="set-instagram-url"
              />
            </Field>
            <Field label="Pinterest URL">
              <input
                type="url"
                placeholder="https://pinterest.com/yourbrand"
                value={s.social?.pinterest || ""}
                onChange={(e) => setSocial("pinterest", e.target.value)}
                className={inputCls}
                data-testid="set-pinterest-url"
              />
            </Field>
            <Field label="YouTube URL">
              <input
                type="url"
                placeholder="https://youtube.com/@yourbrand"
                value={s.social?.youtube || ""}
                onChange={(e) => setSocial("youtube", e.target.value)}
                className={inputCls}
                data-testid="set-youtube-url"
              />
            </Field>
            <Field label="Instagram Handle">
              <input
                value={s.instagram_handle || ""}
                onChange={(e) => set("instagram_handle", e.target.value)}
                className={inputCls}
                placeholder="@yourbrand"
                data-testid="set-instagram-handle"
              />
            </Field>
          </div>
          <p className="text-xs text-gray-500 mt-2">Only Instagram, Pinterest and YouTube are displayed on the storefront.</p>
        </div>
        <div className="pt-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-semibold text-gray-900 text-sm">Delivery, Dispatch & State-wise Shipping</h3>
              <p className="text-xs text-gray-500 mt-1">Default timing applies across India. Add a state rule only when you want different dispatch.</p>
            </div>
            <button type="button" onClick={addDeliveryRule} className="border border-gray-300 text-gray-700 rounded-md px-3 py-2 text-xs flex items-center gap-1">
              <Plus size={14} /> Add State Rule
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            <Field label="Default Dispatch Min (business days)"><input type="number" min="0" value={s.delivery_logic?.default?.dispatch_min_days ?? s.delivery_logic?.default?.dispatch_days ?? 1} onChange={(e) => updateDeliveryDefault("dispatch_min_days", e.target.value)} className={inputCls} /></Field>
            <Field label="Default Dispatch Max (business days)"><input type="number" min="0" value={s.delivery_logic?.default?.dispatch_max_days ?? s.delivery_logic?.default?.dispatch_days ?? 2} onChange={(e) => updateDeliveryDefault("dispatch_max_days", e.target.value)} className={inputCls} /></Field>
            <Field label="Default Delivery Min (business days)"><input type="number" min="0" value={s.delivery_logic?.default?.delivery_min_days ?? 3} onChange={(e) => updateDeliveryDefault("delivery_min_days", e.target.value)} className={inputCls} /></Field>
            <Field label="Default Delivery Max (business days)"><input type="number" min="0" value={s.delivery_logic?.default?.delivery_max_days ?? 5} onChange={(e) => updateDeliveryDefault("delivery_max_days", e.target.value)} className={inputCls} /></Field>
          </div>
          {(s.delivery_logic?.state_rules || []).map((rule, i) => (
            <div key={i} className="border border-gray-200 rounded-md p-3 mb-3">
              <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <Field label="State">
                  <select value={rule.state || ""} onChange={(e) => updateDeliveryRule(i, "state", e.target.value)} className={inputCls}>
                    <option value="">Select state</option>
                    {INDIAN_STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                  </select>
                </Field>
                <Field label="Rule Label"><input value={rule.label || ""} onChange={(e) => updateDeliveryRule(i, "label", e.target.value)} className={inputCls} placeholder="e.g. Maharashtra" /></Field>
                <Field label="Dispatch Min"><input type="number" min="0" value={rule.dispatch_min_days ?? rule.dispatch_days ?? 1} onChange={(e) => updateDeliveryRule(i, "dispatch_min_days", e.target.value)} className={inputCls} /></Field>
                <Field label="Dispatch Max"><input type="number" min="0" value={rule.dispatch_max_days ?? rule.dispatch_days ?? 2} onChange={(e) => updateDeliveryRule(i, "dispatch_max_days", e.target.value)} className={inputCls} /></Field>
                <Field label="Delivery Min"><input type="number" min="0" value={rule.delivery_min_days ?? 3} onChange={(e) => updateDeliveryRule(i, "delivery_min_days", e.target.value)} className={inputCls} /></Field>
                <Field label="Delivery Max"><input type="number" min="0" value={rule.delivery_max_days ?? 5} onChange={(e) => updateDeliveryRule(i, "delivery_max_days", e.target.value)} className={inputCls} /></Field>
                <div className="flex items-end gap-2">
                  <button type="button" onClick={() => removeDeliveryRule(i)} className="h-10 px-3 border border-gray-300 rounded-md text-xs text-red-600 mb-0.5">Remove</button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="pt-4 border-t border-gray-200 space-y-3">
          <h3 className="font-semibold text-gray-900 text-sm">Footer Content</h3>
          <Field label="Footer Description"><RichEditor value={s.footer_description || ""} onChange={(value) => set("footer_description", value)} testid="footer-description-editor" /></Field>
        </div>
        <div className="pt-4 border-t border-gray-200 space-y-3">
          <div className="flex flex-wrap justify-between items-center gap-3"><div><h3 className="font-semibold text-gray-900 text-sm">Website Menu & Page Headings</h3><p className="text-xs text-gray-500 mt-1">Labels, destinations, headings and subheadings shown on the storefront.</p></div><button type="button" onClick={() => setNavigation([...navigation, { key: `custom_${Date.now()}`, label: "New menu item", to: "/shop", page_heading: "", page_subheading: "" }])} className="flex items-center gap-1 border rounded px-3 py-2 text-xs"><Plus size={14}/> Add Menu</button></div>
          <div className="space-y-3">{navigation.map((item, index) => <div key={item.key || index} className="rounded-lg border border-gray-200 p-3 space-y-3">
            <div className="flex justify-between items-center gap-2"><p className="text-sm font-semibold text-gray-800">Menu item {index + 1}</p><div className="flex items-center gap-1"><button type="button" title="Move up" disabled={index === 0} onClick={() => moveNavigation(index, -1)} className="p-1.5 border rounded disabled:opacity-30"><ChevronUp size={14}/></button><button type="button" title="Move down" disabled={index === navigation.length - 1} onClick={() => moveNavigation(index, 1)} className="p-1.5 border rounded disabled:opacity-30"><ChevronDown size={14}/></button><button type="button" title="Remove menu item" onClick={() => setNavigation(navigation.filter((_, i) => i !== index))} className="p-1.5 border border-red-200 text-red-600 rounded"><Trash2 size={14}/></button></div></div>
            <div className="grid sm:grid-cols-2 gap-3"><Field label="Display Name"><input value={item.label || ""} onChange={(e) => updateNavigation(index, "label", e.target.value)} className={inputCls}/></Field><Field label="Destination / Route"><input value={item.to || ""} onChange={(e) => updateNavigation(index, "to", e.target.value)} className={inputCls} placeholder="/collections/new-arrivals"/></Field><Field label="Page Heading"><input value={item.page_heading || ""} onChange={(e) => updateNavigation(index, "page_heading", e.target.value)} className={inputCls}/></Field><Field label="Page Subheading"><textarea rows={2} value={item.page_subheading || ""} onChange={(e) => updateNavigation(index, "page_subheading", e.target.value)} className={inputCls}/></Field></div>
          </div>)}</div>
        </div>
        <Field label="SEO Title"><input value={s.seo_title || ""} onChange={(e) => set("seo_title", e.target.value)} className={inputCls} /></Field>
        <Field label="SEO Description"><textarea rows={2} value={s.seo_description || ""} onChange={(e) => set("seo_description", e.target.value)} className={inputCls} /></Field>
        <button onClick={save} className="bg-plum text-white rounded-md px-5 py-2 text-sm" data-testid="save-settings">Save Settings</button>
      </div>
    </div>
  );
}

function IntegrationRow({ label, ok, hint }) {
  return (
    <div className="flex items-start gap-2 border border-gray-200 rounded-md p-3">
      {ok ? <CheckCircle2 size={18} className="text-emerald-600 mt-0.5" /> : <AlertCircle size={18} className="text-amber-500 mt-0.5" />}
      <div><p className="text-sm font-medium text-gray-900">{label}</p><p className="text-xs text-gray-500">{ok ? "Configured — live mode" : `Not configured — demo mode. ${hint}`}</p></div>
    </div>
  );
}

export function AdminUsers() {
  const [items, setItems] = useState([]);
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => {
    adminApi.get("/admin-users").then(({ data }) => setItems(data.items)).catch(() => {});
    adminApi.get("/roles").then(({ data }) => setRoles(data.roles)).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    try {
      if (editing.id) await adminApi.put(`/admin-users/${editing.id}`, editing);
      else await adminApi.post("/admin-users", editing);
      toast.success("Saved"); setEditing(null); load();
    } catch (e) { toast.error(apiError(e)); }
  };
  return (
    <div>
      <PageHead title="Admin Users & Roles" subtitle="RBAC — permissions enforced server-side" action={<button onClick={() => setEditing({ role: "Order Manager", status: "Active" })} className="bg-plum text-white rounded-md px-4 py-2 text-sm flex items-center gap-2" data-testid="add-admin"><Plus size={16} /> Add Admin</button>} />
      <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto mb-6">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-gray-400 text-xs bg-gray-50 border-b border-gray-200"><th className="px-4 py-3 font-medium">Email</th><th className="px-4 py-3 font-medium">Name</th><th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Status</th></tr></thead>
          <tbody>{items.map((u) => <tr key={u.id} className="border-b border-gray-50"><td className="px-4 py-3 text-gray-900">{u.email}</td><td className="px-4 py-3 text-gray-600">{u.name}</td><td className="px-4 py-3 text-gray-600">{u.role}</td><td className="px-4 py-3"><StatusChip status={u.status} /></td></tr>)}</tbody>
        </table>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-5">
        <h3 className="font-semibold text-gray-900 mb-3 text-sm flex items-center gap-2"><ShieldCheck size={15} /> Roles & Permissions</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {roles.map((r) => <div key={r.name} className="border border-gray-200 rounded p-3"><p className="font-medium text-gray-800">{r.name}</p><p className="text-gray-500 mt-1">{r.permissions.join(", ")}</p></div>)}
        </div>
      </div>
      {editing && (
        <Modal open title={editing.id ? "Edit Admin" : "Add Admin"} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <Field label="Email"><input value={editing.email || ""} onChange={(e) => setEditing({ ...editing, email: e.target.value })} disabled={!!editing.id} className={inputCls} data-testid="admin-user-email" /></Field>
            <Field label="Name"><input value={editing.name || ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={inputCls} /></Field>
            <Field label={editing.id ? "New Password (optional)" : "Password"}><input type="password" value={editing.password || ""} onChange={(e) => setEditing({ ...editing, password: e.target.value })} className={inputCls} data-testid="admin-user-password" /></Field>
            <Field label="Role"><select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value })} className={inputCls} data-testid="admin-user-role">{roles.map((r) => <option key={r.name}>{r.name}</option>)}</select></Field>
            <Field label="Status"><select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className={inputCls}><option>Active</option><option>Inactive</option></select></Field>
          </div>
          <div className="flex justify-end gap-3 mt-6"><button onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button><button onClick={save} className="bg-plum text-white rounded-md px-5 py-2 text-sm" data-testid="save-admin-user">Save</button></div>
        </Modal>
      )}
    </div>
  );
}

export function AuditLogs() {
  const [items, setItems] = useState([]);
  useEffect(() => { adminApi.get("/audit-logs").then(({ data }) => setItems(data.items)).catch(() => {}); }, []);
  return (
    <div>
      <PageHead title="Audit Logs" subtitle="Every admin action is recorded" />
      <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-gray-400 text-xs bg-gray-50 border-b border-gray-200"><th className="px-4 py-3 font-medium">Time</th><th className="px-4 py-3 font-medium">Admin</th><th className="px-4 py-3 font-medium">Action</th><th className="px-4 py-3 font-medium">Resource</th></tr></thead>
          <tbody>{items.map((a) => <tr key={a.id} className="border-b border-gray-50"><td className="px-4 py-3 text-gray-500 text-xs">{formatDateTime(a.at)}</td><td className="px-4 py-3 text-gray-700">{a.admin_email}</td><td className="px-4 py-3 text-gray-600">{a.action}</td><td className="px-4 py-3 text-gray-600">{a.resource} {a.resource_id ? `#${String(a.resource_id).slice(0, 8)}` : ""}</td></tr>)}</tbody>
        </table>
        {items.length === 0 && <Empty text="No activity yet" />}
      </div>
    </div>
  );
}

export function Corporate() {
  const [items, setItems] = useState([]);
  const STATUSES = ["Pending", "In Discussion", "Accepted", "Rejected"];
  const load = () => adminApi.get("/corporate-inquiries").then(({ data }) => setItems(data.items)).catch(() => {});
  useEffect(() => { load(); }, []);
  const update = async (id, status) => { await adminApi.put(`/corporate-inquiries/${id}`, { status }); toast.success("Updated"); load(); };
  return (
    <div>
      <PageHead title="Business and Bulk Orders Inquiries" subtitle="Review submissions and update customer-visible ticket status" />
      <div className="space-y-3">
        {items.map((c) => (
          <div key={c.id} className="bg-white rounded-lg border border-gray-200 p-4">
            <div className="flex justify-between flex-wrap gap-3">
              <div><p className="font-medium text-gray-900">{c.company_name}</p><p className="text-sm text-gray-600">{c.contact_person} · {c.mobile} {c.email && `· ${c.email}`}</p><p className="text-sm text-gray-500 mt-1">{c.requirement} {c.quantity && `· Qty ${c.quantity}`} {c.budget && `· ₹${c.budget}`}</p>{c.message && <p className="text-sm text-gray-500 mt-1 italic">"{c.message}"</p>}<p className="text-[11px] text-gray-400 mt-2">Ref: {c.id} · Submitted {c.created_at ? formatDateTime(c.created_at) : "—"}</p>{Array.isArray(c.status_history) && c.status_history.length > 1 && <p className="text-[11px] text-gray-400 mt-1">Last status update: {formatDateTime(c.status_history[c.status_history.length - 1].at)}</p>}</div>
              <select value={c.status} onChange={(e) => update(c.id, e.target.value)} className={inputCls + " max-w-[160px] h-9"}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            </div>
          </div>
        ))}
        {items.length === 0 && <Empty text="No inquiries yet" />}
      </div>
    </div>
  );
}
