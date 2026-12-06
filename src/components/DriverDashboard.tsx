import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { MapPin, Phone, ShoppingBag, Home } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { RidaUser } from '../lib/auth';
import { sendNotification } from '../lib/notifications';
import { feeText, totalText } from '../lib/fees';

// ─────────────────────────────────────────────────────────────
// What a rider sees:
//   1. "New errands" — customers waiting for someone to buy for them
//      (errands near the rider's area are shown first)
//   2. "My errands" — the ones he accepted, moving through:
//        accepted  → [I've bought it + real price] →
//        bought    → [Delivered & paid]            → done
// ─────────────────────────────────────────────────────────────

interface Errand {
  id: string;
  user_id: string;
  status: string;
  pickup_location: string;
  dropoff_location: string;
  items_wanted: string | null;
  max_spend: number | null;
  guide_fee_min: number | null;
  guide_fee_max: number | null;
  final_fee: number | null;
  item_cost: number | null;
  shop_name: string | null;
  shop_area: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_area: string | null;
  driver_id: string | null;
  type: string;
  created_at: string;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export function DriverDashboard({ user }: { user: RidaUser }) {
  const [pending, setPending]   = useState<Errand[]>([]);
  const [mine, setMine]         = useState<Errand[]>([]);
  const [loading, setLoading]   = useState(true);
  const [acting, setActing]     = useState<string | null>(null);
  const [notice, setNotice]     = useState('');

  // Per-card inputs (keyed by errand id):
  //   paid     = real price of the items (at "I've bought it")
  //   feeTaken = fee actually received (at "Delivered & paid") — just a record
  const [paid,     setPaid]     = useState<Record<string, string>>({});
  const [feeTaken, setFeeTaken] = useState<Record<string, string>>({});

  // ── Load (server-side filtered — we only download what we need) ──
  const load = async () => {
    setLoading(true);
    const [p, m] = await Promise.all([
      supabase.from('ride_requests').select('*')
        .eq('type', 'errand').eq('status', 'pending')
        .order('created_at', { ascending: false }),
      supabase.from('ride_requests').select('*')
        .eq('type', 'errand').eq('driver_id', user.id).in('status', ['accepted', 'bought'])
        .order('created_at', { ascending: false }),
    ]);
    setPending((p.data as Errand[]) ?? []);
    setMine((m.data as Errand[]) ?? []);
    setLoading(false);
  };

  // ── Live updates — only errand rows ──────────────────────
  useEffect(() => {
    load();
    const ch = supabase
      .channel(`rider_errands_${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_requests', filter: 'type=eq.errand' },
        payload => {
          const r = payload.new as Errand;
          if (r.status === 'pending') setPending(prev => prev.some(x => x.id === r.id) ? prev : [r, ...prev]);
        })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ride_requests', filter: 'type=eq.errand' },
        payload => {
          const r = payload.new as Errand;
          // back in the pending pool (e.g. another rider released it)
          if (r.status === 'pending') {
            setPending(prev => prev.some(x => x.id === r.id) ? prev.map(x => x.id === r.id ? r : x) : [r, ...prev]);
          } else {
            setPending(prev => prev.filter(x => x.id !== r.id));
          }
          // my own errands
          if (r.driver_id === user.id && ['accepted', 'bought'].includes(r.status)) {
            setMine(prev => prev.some(x => x.id === r.id) ? prev.map(x => x.id === r.id ? r : x) : [r, ...prev]);
          } else {
            setMine(prev => prev.filter(x => x.id !== r.id));
          }
        })
      .subscribe();
    // Safety net: live updates skip rows a rider is no longer allowed to see
    // (e.g. another rider accepted it), so also refresh every 30 seconds.
    const timer = setInterval(load, 30000);
    return () => { supabase.removeChannel(ch); clearInterval(timer); };
  }, [user.id]);

  // Errands near this rider first (shop area OR customer area matches his area)
  const near = (e: Errand) => !!user.area && (e.shop_area === user.area || e.customer_area === user.area);
  const sortedPending = [...pending].sort((a, b) => Number(near(b)) - Number(near(a)));

  // ── Accept ───────────────────────────────────────────────
  const accept = async (e: Errand) => {
    setActing(e.id); setNotice('');
    // The .eq('status','pending') guard means only ONE rider can win.
    // .select() returns the rows that were actually changed, so an empty
    // list tells us someone else was faster.
    const { data, error } = await supabase.from('ride_requests')
      .update({
        status: 'accepted',
        driver_id: user.id,
        driver_name: user.full_name,
        driver_phone: user.phone,
      })
      .eq('id', e.id).eq('status', 'pending')
      .select('id');

    if (error) setNotice('Something went wrong. Please try again.');
    else if (!data || data.length === 0) setNotice('Sorry — another rider just took that one.');
    else {
      await sendNotification(e.user_id, '🏍️ Rider found',
        `${user.full_name} is going to buy your items. You can call him to agree the fee.`);
      await load();
    }
    setActing(null);
  };

  // ── Bought: rider enters the REAL price he paid ──────────
  const markBought = async (e: Errand) => {
    const cost = parseInt(paid[e.id] ?? '', 10);
    if (!Number.isFinite(cost) || cost < 0) { setNotice('Enter how much you paid for the items.'); return; }
    setActing(e.id); setNotice('');
    const { error } = await supabase.from('ride_requests')
      .update({ status: 'bought', item_cost: cost })
      .eq('id', e.id).eq('driver_id', user.id);
    if (error) setNotice('Could not save. Please try again.');
    else {
      const total = totalText(cost, e.guide_fee_min, e.guide_fee_max);
      await sendNotification(e.user_id, '🛍️ Items bought',
        total
          ? `Items cost ${fmt(cost)} TSh. With the usual delivery fee you pay about ${total}.`
          : `Items cost ${fmt(cost)} TSh. Agree the delivery fee with your rider.`);
    }
    setActing(null);
  };

  // ── Delivered & paid ─────────────────────────────────────
  const complete = async (e: Errand) => {
    // Prefilled with the low end of the usual fee; rider changes it if different.
    const raw = feeTaken[e.id] ?? (e.guide_fee_min != null ? String(e.guide_fee_min) : '');
    const received = parseInt(raw, 10);
    if (!Number.isFinite(received) || received < 0) { setNotice('Enter the delivery fee you received.'); return; }

    setActing(e.id); setNotice('');
    await supabase.from('ride_requests').update({ status: 'completed', final_fee: received }).eq('id', e.id).eq('driver_id', user.id);
    await sendNotification(e.user_id, '✅ Delivered', 'Your order has been delivered. Thank you!');
    setActing(null);
  };

  // ── Can't do it → put it back for other riders ───────────
  const release = async (e: Errand) => {
    setActing(e.id); setNotice('');
    await supabase.from('ride_requests')
      .update({ status: 'pending', driver_id: null, driver_name: null, driver_phone: null })
      .eq('id', e.id).eq('driver_id', user.id).eq('status', 'accepted');
    await sendNotification(e.user_id, 'Rider changed', 'Your rider could not do it. We are finding another rider.');
    setActing(null);
  };

  const inputCls = 'w-full bg-surface-container-high rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-secondary/40 placeholder:text-on-surface-variant/30';

  return (
    <div className="space-y-10">

      {notice && (
        <p className="text-sm font-mono text-yellow-400 section-recession px-4 py-3">{notice}</p>
      )}

      {/* ── My errands ── */}
      <div>
        <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.3em] mb-3 px-1">My errands</h3>
        {mine.length === 0 && <p className="text-sm text-on-surface-variant font-mono">No active errands</p>}

        {mine.map(e => {
          const cost  = parseInt(paid[e.id] ?? '', 10);
          const overLimit = e.max_spend != null && Number.isFinite(cost) && cost > e.max_spend;
          const total = e.item_cost != null ? totalText(e.item_cost, e.guide_fee_min, e.guide_fee_max) : null;
          return (
            <motion.div key={e.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className="section-recession p-5 mb-3 border border-secondary/20">

              <p className="text-[11px] font-mono font-bold text-secondary mb-2">
                {e.status === 'accepted' ? '1 · Go to the shop and buy' : '2 · Take it to the customer'}
              </p>

              <p className="font-bold text-sm">{e.items_wanted}</p>
              <p className="text-xs text-on-surface-variant mt-2 flex items-center gap-1.5"><ShoppingBag size={12} /> Buy from: {e.shop_name ?? 'Any shop — look around'}{e.shop_area ? ` (${e.shop_area})` : ''}</p>
              <p className="text-xs text-on-surface-variant mt-1 flex items-center gap-1.5"><Home size={12} /> Deliver to: {e.dropoff_location}</p>
              <div className="mt-2 text-xs font-mono text-on-surface-variant space-y-0.5">
                {e.max_spend != null && <p>Customer's limit for items: {fmt(e.max_spend)} TSh</p>}
                <p>Usual delivery fee: {feeText(e.guide_fee_min, e.guide_fee_max) ?? 'agree with the customer'}</p>
              </div>

              {e.customer_phone && (
                <a href={`tel:${e.customer_phone}`}
                  className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant text-sm font-bold">
                  <Phone size={14} /> Call {e.customer_name ?? 'customer'}
                </a>
              )}

              {/* Step 1 → bought */}
              {e.status === 'accepted' && (
                <div className="mt-4 pt-4 border-t border-outline-variant space-y-3">
                  <input className={inputCls} type="number" inputMode="numeric" min="0"
                    placeholder="How much did you pay for the items? (TSh)"
                    value={paid[e.id] ?? ''} onChange={ev => setPaid(p => ({ ...p, [e.id]: ev.target.value }))} />
                  {overLimit && (
                    <p className="text-xs font-mono text-yellow-400">
                      ⚠️ That is above the customer's limit. Call the customer to confirm before continuing.
                    </p>
                  )}
                  <motion.button whileTap={{ scale: 0.97 }} disabled={acting === e.id} onClick={() => markBought(e)}
                    className="w-full bg-secondary/20 text-secondary border border-secondary/30 py-3 rounded-xl text-sm font-bold">
                    I've bought it
                  </motion.button>
                  <button onClick={() => release(e)} disabled={acting === e.id}
                    className="w-full text-xs font-mono text-on-surface-variant underline">
                    I can't do this one
                  </button>
                </div>
              )}

              {/* Step 2 → completed */}
              {e.status === 'bought' && (
                <div className="mt-4 pt-4 border-t border-outline-variant space-y-3">
                  <div className="font-mono text-sm space-y-0.5">
                    <p>Items you paid: {fmt(e.item_cost ?? 0)} TSh</p>
                    <p>Usual delivery fee: {feeText(e.guide_fee_min, e.guide_fee_max) ?? 'agree with the customer'}</p>
                    {total && <p className="text-secondary font-bold">Collect about: {total}</p>}
                    <p className="text-xs text-on-surface-variant pt-1">Settle the final fee with the customer when you arrive.</p>
                  </div>
                  <input className={inputCls} type="number" inputMode="numeric" min="0"
                    placeholder="Delivery fee you received (TSh)"
                    value={feeTaken[e.id] ?? (e.guide_fee_min != null ? String(e.guide_fee_min) : '')}
                    onChange={ev => setFeeTaken(p => ({ ...p, [e.id]: ev.target.value }))} />
                  <motion.button whileTap={{ scale: 0.97 }} disabled={acting === e.id} onClick={() => complete(e)}
                    className="w-full primary-cta py-3 rounded-xl text-sm font-bold">
                    Delivered & paid
                  </motion.button>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* ── New errands ── */}
      <div>
        <div className="flex justify-between items-center mb-3 px-1">
          <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.3em]">
            New errands {pending.length > 0 && <span className="text-primary ml-1">({pending.length})</span>}
          </h3>
          <button onClick={load} className="text-[10px] font-mono text-on-surface-variant underline">
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>

        {!loading && sortedPending.length === 0 && (
          <p className="text-sm text-on-surface-variant font-mono">No new errands right now</p>
        )}

        {sortedPending.map(e => (
          <motion.div key={e.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="section-recession p-5 mb-3 border border-primary/20">
            {near(e) && (
              <span className="inline-block text-[9px] font-mono font-bold uppercase tracking-widest bg-primary/20 text-primary px-2 py-1 rounded-full mb-2">
                Near you
              </span>
            )}
            <p className="font-bold text-sm">{e.items_wanted}</p>
            <p className="text-xs text-on-surface-variant mt-2 flex items-center gap-1.5"><ShoppingBag size={12} /> {e.shop_name ?? 'Any shop — look around'}{e.shop_area ? ` (${e.shop_area})` : ''}</p>
            <p className="text-xs text-on-surface-variant mt-1 flex items-center gap-1.5"><MapPin size={12} /> To: {e.dropoff_location}</p>
            <div className="mt-2 text-xs font-mono text-on-surface-variant space-y-0.5">
              {e.max_spend != null && <p>Items up to: {fmt(e.max_spend)} TSh (your cash)</p>}
              <p>Usual delivery fee: {feeText(e.guide_fee_min, e.guide_fee_max) ?? 'agree with the customer'}</p>
            </div>
            <motion.button whileTap={{ scale: 0.97 }} disabled={acting === e.id} onClick={() => accept(e)}
              className="w-full primary-cta py-3 rounded-xl text-sm font-bold mt-4">
              {acting === e.id ? 'Accepting…' : 'Accept'}
            </motion.button>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
