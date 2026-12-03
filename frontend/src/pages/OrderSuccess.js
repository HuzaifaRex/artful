import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { CheckCircle2, Package, Truck } from "lucide-react";
import { api } from "../lib/api";
import { inr, formatDate } from "../lib/utils";
import { PageLoader } from "../components/Loader";
import { burstConfetti } from "../lib/confetti";

export default function OrderSuccess() {
  const { orderNumber } = useParams();
  const [order, setOrder] = useState(null);
  useEffect(() => { api.get(`/orders/${orderNumber}`).then(({ data }) => setOrder(data)).catch(() => setOrder(false)); }, [orderNumber]);
  useEffect(() => { const t = setTimeout(() => burstConfetti(), 400); return () => clearTimeout(t); }, []);

  if (order === null) return <PageLoader />;

  return (
    <div className="container-artful py-16 max-w-2xl mx-auto text-center" data-testid="order-success-container">
      <CheckCircle2 size={56} className="mx-auto text-ok mb-6" strokeWidth={1.5} />
      <h1 className="font-serif text-3xl lg:text-4xl text-plum mb-3">Thank you for choosing ARTFUL.</h1>
      <p className="text-ink-secondary mb-2">Your order has been placed successfully.</p>
      <p className="text-sm text-ink-muted mb-10">Order Number: <b className="text-plum" data-testid="order-number">{orderNumber}</b></p>

      {order && order !== false && (
        <div className="bg-surface p-6 sm:p-8 text-left">
          <div className="space-y-4 mb-6">
            {order.items.map((i, idx) => (
              <div key={idx} className="flex gap-4">
                <img src={i.image} alt="" className="w-16 h-16 aspect-square object-contain bg-white rounded-md" />
                <div className="flex-1 min-w-0"><p className="artful-product-name text-ink">{i.name}</p><p className="text-xs text-ink-muted">Qty {i.qty} · Unit {inr(i.price)}{i.gift_wrap ? " · Gift wrapped" : ""}</p>{(i.variant_snapshot?.label || i.variant_label) && <p className="text-xs text-ink-secondary mt-1">Option: {i.variant_snapshot?.label || i.variant_label}</p>}{Object.keys(i.variant_snapshot?.options || i.variant_options || {}).length > 0 && <p className="text-[11px] text-ink-muted mt-1">{Object.entries(i.variant_snapshot?.options || i.variant_options || {}).map(([k,v]) => `${k}: ${v}`).join(" · ")}</p>}<p className="text-[11px] text-ink-muted">SKU: {i.variant_snapshot?.sku || i.variant_sku || i.sku || "—"}</p></div>
                <span className="text-plum text-sm">{inr(i.line_total ?? i.custom_total ?? (i.price * i.qty))}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-line pt-4 space-y-2 text-sm">
            <div className="flex justify-between text-ink-secondary"><span>Payment</span><span className="capitalize">{order.payment.status.replace("_", " ")}{order.payment.dev_mode ? " (Demo)" : ""}</span></div>
            <div className="flex justify-between text-ink-secondary"><span>Subtotal</span><span>{inr(order.pricing.subtotal)}</span></div>
            {Number(order.pricing.gift_wrapping || 0) > 0 && <div className="flex justify-between text-ink-secondary"><span>Gift wrapping</span><span>{inr(order.pricing.gift_wrapping)}</span></div>}
            {Number(order.pricing.product_discount || 0) > 0 && <div className="flex justify-between text-emerald-700"><span>Product savings</span><span>−{inr(order.pricing.product_discount)}</span></div>}
            {Number(order.pricing.discount || 0) > 0 && <div className="flex justify-between text-emerald-700"><span>Coupon discount{order.pricing.coupon_code ? ` (${order.pricing.coupon_code})` : ""}</span><span>−{inr(order.pricing.discount)}</span></div>}
            <div className="flex justify-between text-ink-secondary"><span>Shipping</span><span>{order.pricing.shipping ? inr(order.pricing.shipping) : "Free shipping"}</span></div>
            {Number(order.pricing.shipping_discount || 0) > 0 && <div className="flex justify-between text-emerald-700"><span>Shipping discount</span><span>−{inr(order.pricing.shipping_discount)}</span></div>}
            {Number(order.pricing.tax || 0) > 0 && <><div className="flex justify-between text-ink-secondary"><span>Taxable amount</span><span>{inr(order.pricing.taxable_amount)}</span></div><div className="flex justify-between text-ink-secondary"><span>GST ({order.pricing.tax_rate || 0}%)</span><span>{inr(order.pricing.tax)}</span></div>{Number(order.pricing.cgst || 0)>0 && <div className="flex justify-between text-xs text-ink-muted"><span>CGST</span><span>{inr(order.pricing.cgst)}</span></div>}{Number(order.pricing.sgst || 0)>0 && <div className="flex justify-between text-xs text-ink-muted"><span>SGST</span><span>{inr(order.pricing.sgst)}</span></div>}{Number(order.pricing.igst || 0)>0 && <div className="flex justify-between text-xs text-ink-muted"><span>IGST</span><span>{inr(order.pricing.igst)}</span></div>}</>}
            {Number(order.pricing.other_tax || 0) > 0 && <div className="flex justify-between text-ink-secondary"><span>{order.pricing.other_tax_label || "Other tax / cess"}</span><span>{inr(order.pricing.other_tax)}</span></div>}
            {Number(order.pricing.cod_fee || 0) > 0 && <div className="flex justify-between text-ink-secondary"><span>Cash on Delivery fee</span><span>{inr(order.pricing.cod_fee)}</span></div>}
            <div className="flex justify-between text-plum font-medium text-lg border-t border-line pt-3"><span>Order Total</span><span>{inr(order.pricing.total)}</span></div>
          </div>
          <div className="border-t border-line mt-4 pt-4 text-sm text-ink-secondary">
            <p className="font-medium text-ink mb-1">Delivery Address</p>
            <p>{order.address.name}, {order.address.line1}, {order.address.city}, {order.address.state} — {order.address.pincode}</p>
            <p className="flex items-center gap-2 mt-3 text-plum"><Truck size={15} /> Estimated delivery in 3–5 business days</p>
          </div>
        </div>
      )}

      <div className="bg-plum-light p-5 mt-6 text-sm text-plum flex items-center gap-3 justify-center">
        <Package size={18} /> Your ARTFUL account is ready. Sign in anytime with your mobile number and OTP.
      </div>

      <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
        <Link to="/account/orders" className="btn-primary" data-testid="track-order-link">Track Your Order</Link>
        <Link to="/shop" className="btn-outline">Continue Shopping</Link>
      </div>
    </div>
  );
}
