import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Phone, Search, Store, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { RidaUser } from '../lib/auth';
import { AREAS } from '../lib/areas';

// ─────────────────────────────────────────────────────────────
// What a customer sees:
//   1. Shops (filtered by area / search) — read what they sell, call them
//   2. An errand form — "rider, please buy this for me"
//   3. Their active errands, with live status
// ─────────────────────────────────────────────────────────────

interface Shop {
  id: string;
  business_name: string | null;
  full_name: string;
  phone: string;
  area: string | null;
  shop_items: string | null;
}

interface Errand {
  id: string;
  status: string;
  pickup_location: string;
  dropoff_location: string;
  items_wanted: string | null;
  max_spend: number | null;
  offered_fee: number | null;
  item_cost: number | null;
  shop_name: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  plate: string | null;
  created_at: string;
}

const ACTIVE = ['pending', 'accepted', 'bought', 'in_progress'];

const STATUS_LABEL: Record<string, string> = {
  pending:     'Waiting for a rider',
  accepted:    'Rider is going to the shop',
  bought:      'Rider has your items and is coming',
  in_progress: 'Rider is on the way',
};

const STATUS_COLOR: Record<string, string> = {
  pending:     'text-blue-400',
  accepted:    'text-primary',
  bought:      'text-yellow-400',
  in_progress: 'text-yellow-400',
};

const fmt = (n: number) => n.toLocaleString('en-US');

export function CustomerHome({ user }: { user: RidaUser }) {
  // ── Shops ──────────────────────────────────────────────────
  const [shops, setShops]           = useState<Shop[]>([]);
  const [shopsLoading, setShopsLoading] = useState(true);
  const [search, setSearch]         = useState('');
  const [areaFilter, setAreaFilter] = useState<string>(user.area ?? 'all');

  // ── Errand form ────────────────────────────────────────────
  const [shopId, setShopId]     = useState('');      // '' = "not sure, rider will look around"
  const [items, setItems]       = useState('');
  const [maxSpend, setMaxSpend] = useState('');
  const [fee, setFee]           = useState('');
  const [landmark, setLandmark] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg]           = useState('');

  // ── Active errands ─────────────────────────────────────────
  const [errands, setErrands]   = useState<Errand[]>([]);

  // Load shops once.
  // (RLS rule from migration 002 lets any logged-in user read shop profiles.)
  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, business_name, full_name, phone, area, shop_items')
      .eq('role', 'business')
      .then(({ data }) => {
        setShops((data as Shop[]) ?? []);
        setShopsLoading(false);
      });
  }, []);

  // Load my active errands + keep them live.
  useEffect(() => {
    supabase
      .from('ride_requests')
      .select('*')
      .eq('user_id', user.id)
      .eq('type', 'errand')
      .in('status', ACTIVE)
      .order('created_at', { ascending: false })
      .then(({ data }) => setErrands((data as Errand[]) ?? []));

    const channel = supabase
      .channel(`customer_errands_${user.id}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'ride_requests', filter: `user_id=eq.${user.id}` },
        payload => {
          const r = payload.new as Errand & { type: string };
          if (r.type === 'errand' && ACTIVE.includes(r.status)) setErrands(prev => [r, ...prev]);
        })
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'ride_requests', filter: `user_id=eq.${user.id}` },
        payload => {
          const r = payload.new as Errand & { type: string };
          if (r.type !== 'errand') return;
          if (ACTIVE.includes(r.status)) {
            setErrands(prev => prev.some(x => x.id === r.id)
              ? prev.map(x => (x.id === r.id ? r : x))
              : [r, ...prev]);
          } else {
            // completed or cancelled → remove from the active list
            setErrands(prev => prev.filter(x => x.id !== r.id));
          }
        })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user.id]);

  // Filter shops by area + search words (matches shop name OR what they sell).
  const visibleShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter(s => {
      if (areaFilter !== 'all' && s.area !== areaFilter) return false;
      if (!q) return true;
      const haystack = `${s.business_name ?? ''} ${s.shop_items ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [shops, search, areaFilter]);

  const chosenShop = shops.find(s => s.id === shopId) ?? null;

  // ── Send the errand ────────────────────────────────────────
  const submitErrand = async (e: FormEvent) => {
    e.preventDefault();
    if (!items.trim())    { setMsg('Please write what you want bought'); return; }
    if (!landmark.trim()) { setMsg('Please write where to deliver (a landmark helps)'); return; }

    setSubmitting(true); setMsg('');

    const shopLabel = chosenShop ? (chosenShop.business_name ?? chosenShop.full_name) : null;

    const { error } = await supabase.from('ride_requests').insert([{
      user_id:          user.id,
      type:             'errand',
      status:           'pending',
      // pickup_location / dropoff_location are required by the table,
      // so we fill them in with human-readable text.
      pickup_location:  shopLabel ?? 'Any shop in town (rider will look around)',
      dropoff_location: `${landmark.trim()}${user.area ? ` · ${user.area}` : ''}`,
      items_wanted:     items.trim(),
      max_spend:        maxSpend ? parseInt(maxSpend, 10) : null,
      offered_fee:      fee ? parseInt(fee, 10) : null,
      shop_id:          chosenShop?.id ?? null,
      shop_name:        shopLabel,
      shop_area:        chosenShop?.area ?? null,
      // Copied onto the request so the rider can call us
      // (riders can't read customer profiles — see migration 002 notes).
      customer_name:    user.full_name,
      customer_phone:   user.phone,
      customer_area:    user.area ?? null,
    }]);

    if (error) {
      setMsg(error.message);
    } else {
      setMsg('✅ Sent! A rider will see it shortly.');
      setItems(''); setMaxSpend(''); setFee(''); setLandmark(''); setShopId('');
    }
    setSubmitting(false);
  };

  const cancelErrand = async (id: string) => {
    await supabase.from('ride_requests').update({ status: 'cancelled' }).eq('id', id).eq('status', 'pending');
  };

  const inputCls  = 'w-full bg-surface-container-high rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 transition-all placeholder:text-on-surface-variant/30';
  const selectCls = `${inputCls} appearance-none`;

  return (
    <div className="space-y-10 max-w-md mx-auto">

      {/* ── Active errands (shown first so you see progress right away) ── */}
      {errands.length > 0 && (
        <div>
          <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.3em] mb-4 px-1">Your orders</h3>
          {errands.map(er => {
            const total = er.item_cost != null ? er.item_cost + (er.offered_fee ?? 0) : null;
            return (
              <motion.div key={er.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                className="section-recession p-5 mb-3 border border-primary/20">
                <p className={`text-[11px] font-mono font-bold mb-2 ${STATUS_COLOR[er.status] ?? 'text-on-surface-variant'}`}>
                  {STATUS_LABEL[er.status] ?? er.status}
                </p>
                <p className="font-bold text-sm">{er.items_wanted}</p>
                <p className="text-xs text-on-surface-variant mt-1">From: {er.shop_name ?? 'Any shop (rider will look around)'}</p>
                <p className="text-xs text-on-surface-variant">To: {er.dropoff_location}</p>

                <div className="mt-3 text-xs font-mono text-on-surface-variant space-y-0.5">
                  {er.max_spend != null && <p>Spend up to: {fmt(er.max_spend)} TSh</p>}
                  {er.offered_fee != null && <p>Rider fee offered: {fmt(er.offered_fee)} TSh</p>}
                </div>

                {/* Once the rider has bought the items he enters the real price. */}
                {er.item_cost != null && (
                  <div className="mt-3 pt-3 border-t border-outline-variant text-sm font-mono space-y-0.5">
                    <p>Items paid by rider: <span className="font-bold">{fmt(er.item_cost)} TSh</span></p>
                    {total != null && <p className="text-primary">You pay on delivery: <span className="font-bold">{fmt(total)} TSh</span></p>}
                  </div>
                )}

                {er.driver_name && (
                  <div className="mt-3 pt-3 border-t border-outline-variant flex items-center justify-between gap-3">
                    <div className="text-xs font-mono text-on-surface-variant">
                      <p>Rider: <span className="text-on-surface font-bold">{er.driver_name}</span></p>
                      {er.plate && <p>Plate: {er.plate}</p>}
                    </div>
                    {er.driver_phone && (
                      <a href={`tel:${er.driver_phone}`}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant text-sm font-bold">
                        <Phone size={14} /> Call rider
                      </a>
                    )}
                  </div>
                )}

                {er.status === 'pending' && (
                  <button onClick={() => cancelErrand(er.id)}
                    className="mt-3 flex items-center gap-1.5 text-xs font-mono text-red-400 underline">
                    <X size={12} /> Cancel order
                  </button>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {/* ── Shops ── */}
      <div>
        <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.3em] mb-4 px-1">Shops in town</h3>

        <div className="relative mb-3">
          <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant opacity-50" />
          <input className={`${inputCls} pl-10`} placeholder="Search e.g. hair conditioner"
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        <div className="relative mb-4">
          <select className={selectCls} value={areaFilter} onChange={e => setAreaFilter(e.target.value)}>
            <option value="all">All of Mtwara</option>
            {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>

        {shopsLoading && <p className="text-sm text-on-surface-variant font-mono">Loading shops…</p>}

        {!shopsLoading && visibleShops.length === 0 && (
          <p className="text-sm text-on-surface-variant font-mono section-recession px-4 py-4">
            No shops found{search ? ` for "${search}"` : ''}. You can still send a rider to look around — use the form below.
          </p>
        )}

        {visibleShops.map(s => (
          <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="section-recession p-5 mb-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Store size={14} className="text-primary" />
                <p className="font-bold text-sm">{s.business_name ?? s.full_name}</p>
              </div>
              <span className="text-[10px] font-mono text-on-surface-variant uppercase">{s.area ?? ''}</span>
            </div>
            {s.shop_items
              ? <p className="text-xs text-on-surface-variant mt-2">{s.shop_items}</p>
              : <p className="text-xs text-on-surface-variant mt-2 italic">No items listed yet</p>}
            <div className="flex gap-3 mt-4">
              <a href={`tel:${s.phone}`}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant text-sm font-bold">
                <Phone size={14} /> Call shop
              </a>
              <button type="button" onClick={() => { setShopId(s.id); setMsg(''); document.getElementById('errand-form')?.scrollIntoView({ behavior: 'smooth' }); }}
                className="flex-1 py-2.5 rounded-xl bg-primary/20 text-primary border border-primary/30 text-sm font-bold">
                Order from here
              </button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* ── Errand form ── */}
      <div id="errand-form" className="section-recession p-6">
        <h3 className="font-headline font-bold text-lg mb-1">Send a rider to buy</h3>
        <p className="text-xs text-on-surface-variant mb-5">
          Tell us what you need. A rider buys it with his own cash and you pay him when it arrives.
        </p>

        <form onSubmit={submitErrand} className="space-y-3">
          <div className="relative">
            <select className={selectCls} value={shopId} onChange={e => setShopId(e.target.value)}>
              <option value="">Not sure which shop — rider will look around</option>
              {shops.map(s => (
                <option key={s.id} value={s.id}>{s.business_name ?? s.full_name}{s.area ? ` (${s.area})` : ''}</option>
              ))}
            </select>
          </div>

          <textarea className={`${inputCls} resize-none`} rows={3}
            placeholder="What should the rider buy? e.g. 1 hair conditioner (any brand), 2 soap"
            value={items} onChange={e => setItems(e.target.value)} />

          <input className={inputCls} inputMode="numeric" type="number" min="0"
            placeholder="Most he should spend on items (TSh)"
            value={maxSpend} onChange={e => setMaxSpend(e.target.value)} />

          <input className={inputCls} inputMode="numeric" type="number" min="0"
            placeholder="Fee you offer the rider (TSh)"
            value={fee} onChange={e => setFee(e.target.value)} />

          <input className={inputCls} placeholder="Deliver to — a landmark helps"
            value={landmark} onChange={e => setLandmark(e.target.value)} />

          {msg && (
            <p className={`text-xs font-mono ${msg.startsWith('Please') ? 'text-red-400' : 'text-primary'}`}>{msg}</p>
          )}

          <motion.button whileTap={{ scale: 0.98 }} disabled={submitting}
            className="w-full primary-cta py-4 rounded-xl font-bold text-sm">
            {submitting ? 'Sending…' : 'Send to riders'}
          </motion.button>
        </form>
      </div>
    </div>
  );
}
