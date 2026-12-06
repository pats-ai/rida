import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Phone, Search, Store, X, Check, MapPin } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { RidaUser } from '../lib/auth';
import { AREAS } from '../lib/areas';
import { feeGuide, feeText, totalText } from '../lib/fees';

// ─────────────────────────────────────────────────────────────
// What a customer sees:
//   1. "Your orders" — live status, and the price check once bought
//   2. Shops — filter by area / search, call the shop
//   3. The order form — tap items, tap a limit, pick where you are
// The delivery fee is NOT typed by anyone: we show the usual fee for
// the distance, and the final fee is settled in person at delivery.
// ─────────────────────────────────────────────────────────────

interface Shop {
  id: string;
  business_name: string | null;
  full_name: string;
  phone: string;
  area: string | null;
  shop_items: string | null;
}

interface Place { name: string; area: string; landmark: string }

interface Errand {
  id: string;
  status: string;
  dropoff_location: string;
  items_wanted: string | null;
  max_spend: number | null;
  item_cost: number | null;
  guide_fee_min: number | null;
  guide_fee_max: number | null;
  shop_name: string | null;
  driver_name: string | null;
  driver_phone: string | null;
}

// Passed in from History's "Order again" button.
export interface Reorder { items: string; shopId: string | null }

const ACTIVE = ['pending', 'accepted', 'bought', 'in_progress'];

const STATUS_LABEL: Record<string, string> = {
  pending:     'Waiting for a rider',
  accepted:    'Rider is going to the shop',
  bought:      'Rider has your items and is coming',
  in_progress: 'Rider is on the way',
};
const STATUS_COLOR: Record<string, string> = {
  pending: 'text-blue-400', accepted: 'text-primary', bought: 'text-yellow-400', in_progress: 'text-yellow-400',
};

const LIMITS = [5000, 10000, 20000, 50000];
const fmt = (n: number) => n.toLocaleString('en-US');

// "hair conditioner, soap, rice" -> ['hair conditioner','soap','rice']
const splitItems = (text: string | null) =>
  (text ?? '').split(/[,\n]/).map(t => t.trim()).filter(Boolean);

export function CustomerHome({ user, reorder, onReorderUsed }: {
  user: RidaUser; reorder?: Reorder | null; onReorderUsed?: () => void;
}) {
  // ── Shops ──
  const [shops, setShops]               = useState<Shop[]>([]);
  const [shopsLoading, setShopsLoading] = useState(true);
  const [search, setSearch]             = useState('');
  const [areaFilter, setAreaFilter]     = useState<string>(user.area ?? 'all');

  // ── Order form ──
  const [shopId, setShopId]   = useState('');            // '' = rider looks around
  const [picked, setPicked]   = useState<string[]>([]);  // tapped items
  const [extra, setExtra]     = useState('');            // anything else, typed
  const [limit, setLimit]     = useState<number>(10000);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg]         = useState('');

  // Where to deliver: a saved place, or "somewhere else"
  const [places, setPlaces]       = useState<Place[]>([]);
  const [placeSel, setPlaceSel]   = useState<string>('other'); // index in `places`, or 'other'
  const [otherArea, setOtherArea] = useState<string>((AREAS as readonly string[]).includes(user.area ?? '') ? (user.area as string) : '');
  const [otherLandmark, setOtherLandmark] = useState('');
  const [savePlace, setSavePlace] = useState(false);
  const [placeName, setPlaceName] = useState('');

  const [errands, setErrands] = useState<Errand[]>([]);

  // Shops (RLS from migration 002 lets any logged-in user read shop profiles)
  useEffect(() => {
    supabase.from('profiles')
      .select('id, business_name, full_name, phone, area, shop_items')
      .eq('role', 'business')
      .then(({ data }) => { setShops((data as Shop[]) ?? []); setShopsLoading(false); });
  }, []);

  // My saved places (fresh from the database)
  useEffect(() => {
    supabase.from('profiles').select('saved_places').eq('id', user.id).single()
      .then(({ data }) => {
        const list = (data?.saved_places as Place[] | undefined) ?? [];
        setPlaces(list);
        if (list.length > 0) setPlaceSel('0');
      });
  }, [user.id]);

  // "Order again" from History: fill the form
  useEffect(() => {
    if (!reorder) return;
    setShopId(reorder.shopId ?? '');
    setPicked([]);
    setExtra(reorder.items);
    setMsg('');
    onReorderUsed?.();
    setTimeout(() => document.getElementById('errand-form')?.scrollIntoView({ behavior: 'smooth' }), 100);
  }, [reorder]);

  // My active errands, live
  useEffect(() => {
    supabase.from('ride_requests').select('*')
      .eq('user_id', user.id).eq('type', 'errand').in('status', ACTIVE)
      .order('created_at', { ascending: false })
      .then(({ data }) => setErrands((data as Errand[]) ?? []));

    const ch = supabase.channel(`customer_errands_${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_requests', filter: `user_id=eq.${user.id}` },
        payload => {
          const r = payload.new as Errand & { type: string };
          if (r.type === 'errand' && ACTIVE.includes(r.status)) setErrands(prev => prev.some(x => x.id === r.id) ? prev : [r, ...prev]);
        })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ride_requests', filter: `user_id=eq.${user.id}` },
        payload => {
          const r = payload.new as Errand & { type: string };
          if (r.type !== 'errand') return;
          if (ACTIVE.includes(r.status)) {
            setErrands(prev => prev.some(x => x.id === r.id) ? prev.map(x => (x.id === r.id ? r : x)) : [r, ...prev]);
          } else {
            setErrands(prev => prev.filter(x => x.id !== r.id));
          }
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user.id]);

  const visibleShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter(s => {
      if (areaFilter !== 'all' && s.area !== areaFilter) return false;
      if (!q) return true;
      return `${s.business_name ?? ''} ${s.shop_items ?? ''}`.toLowerCase().includes(q);
    });
  }, [shops, search, areaFilter]);

  const chosenShop = shops.find(s => s.id === shopId) ?? null;
  const chips = splitItems(chosenShop?.shop_items ?? null);

  // Where we are delivering
  const usingSaved = placeSel !== 'other' && places[Number(placeSel)];
  const dest: { area: string; landmark: string } = usingSaved
    ? { area: places[Number(placeSel)].area, landmark: places[Number(placeSel)].landmark }
    : { area: otherArea, landmark: otherLandmark.trim() };

  // The usual fee for shop area → delivery area
  const guide = feeGuide(chosenShop?.area, dest.area);

  const pickShop = (id: string) => { setShopId(id); setPicked([]); setMsg(''); };
  const toggleChip = (c: string) => setPicked(p => (p.includes(c) ? p.filter(x => x !== c) : [...p, c]));

  // ── Send ──
  const submitErrand = async (e: FormEvent) => {
    e.preventDefault();
    const itemsText = [...picked, extra.trim()].filter(Boolean).join(', ');
    if (!itemsText)      { setMsg('Please choose or write what you want bought'); return; }
    if (!dest.area)      { setMsg('Please choose the area to deliver to'); return; }
    if (!dest.landmark)  { setMsg('Please write a landmark so the rider can find you'); return; }
    if (!usingSaved && savePlace && !placeName.trim()) { setMsg('Give this place a name, e.g. Home'); return; }

    setSubmitting(true); setMsg('');
    const shopLabel = chosenShop ? (chosenShop.business_name ?? chosenShop.full_name) : null;

    const { error } = await supabase.from('ride_requests').insert([{
      user_id:          user.id,
      type:             'errand',
      status:           'pending',
      pickup_location:  shopLabel ?? 'Any shop in town (rider will look around)',
      dropoff_location: `${dest.landmark} · ${dest.area}`,
      items_wanted:     itemsText,
      max_spend:        limit,
      shop_id:          chosenShop?.id ?? null,
      shop_name:        shopLabel,
      shop_area:        chosenShop?.area ?? null,
      guide_fee_min:    guide?.min ?? null,
      guide_fee_max:    guide?.max ?? null,
      customer_name:    user.full_name,
      customer_phone:   user.phone,
      customer_area:    dest.area,          // where the goods are going
    }]);

    if (error) { setMsg(error.message); setSubmitting(false); return; }

    // Remember this place for next time, if asked
    if (!usingSaved && savePlace) {
      const next = [...places, { name: placeName.trim(), area: dest.area, landmark: dest.landmark }];
      const { error: pErr } = await supabase.from('profiles').update({ saved_places: next }).eq('id', user.id);
      if (!pErr) { setPlaces(next); setPlaceSel(String(next.length - 1)); }
    }

    setMsg('✅ Sent! A rider will see it shortly.');
    setPicked([]); setExtra(''); setShopId(''); setOtherLandmark(''); setSavePlace(false); setPlaceName('');
    setSubmitting(false);
  };

  const cancelErrand = async (id: string) => {
    await supabase.from('ride_requests').update({ status: 'cancelled' }).eq('id', id).eq('status', 'pending');
  };

  const deletePlace = async (idx: number) => {
    const next = places.filter((_, i) => i !== idx);
    const { error } = await supabase.from('profiles').update({ saved_places: next }).eq('id', user.id);
    if (!error) { setPlaces(next); setPlaceSel(next.length > 0 ? '0' : 'other'); }
  };

  const inputCls  = 'w-full bg-surface-container-high rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 transition-all placeholder:text-on-surface-variant/30';
  const selectCls = `${inputCls} appearance-none`;

  return (
    <div className="space-y-10 max-w-md mx-auto">

      {/* ── Your orders ── */}
      {errands.length > 0 && (
        <div>
          <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.3em] mb-4 px-1">Your orders</h3>
          {errands.map(er => {
            const usual = feeText(er.guide_fee_min, er.guide_fee_max);
            const total = er.item_cost != null ? totalText(er.item_cost, er.guide_fee_min, er.guide_fee_max) : null;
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
                  {er.max_spend != null && <p>Items up to: {fmt(er.max_spend)} TSh</p>}
                  <p>Delivery fee: {usual ? `usually ${usual}` : 'agree with the rider'}</p>
                </div>

                {/* The price check: shown as soon as the rider has bought */}
                {er.item_cost != null && (
                  <div className="mt-3 pt-3 border-t border-outline-variant text-sm font-mono space-y-0.5">
                    <p>Items paid by rider: <span className="font-bold">{fmt(er.item_cost)} TSh</span></p>
                    <p>Delivery fee: <span className="font-bold">{usual ?? 'agree with the rider'}</span></p>
                    {total && <p className="text-primary">You pay about: <span className="font-bold">{total}</span></p>}
                  </div>
                )}

                {er.driver_name && (
                  <div className="mt-3 pt-3 border-t border-outline-variant flex items-center justify-between gap-3">
                    <p className="text-xs font-mono text-on-surface-variant">Rider: <span className="text-on-surface font-bold">{er.driver_name}</span></p>
                    {er.driver_phone && (
                      <a href={`tel:${er.driver_phone}`}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant text-sm font-bold">
                        <Phone size={14} /> Call rider
                      </a>
                    )}
                  </div>
                )}

                {er.status === 'pending' && (
                  <button onClick={() => cancelErrand(er.id)} className="mt-3 flex items-center gap-1.5 text-xs font-mono text-red-400 underline">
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
          <input className={`${inputCls} pl-10`} placeholder="Search e.g. hair conditioner" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="mb-4">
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
          <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="section-recession p-5 mb-3">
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
              <button type="button"
                onClick={() => { pickShop(s.id); document.getElementById('errand-form')?.scrollIntoView({ behavior: 'smooth' }); }}
                className="flex-1 py-2.5 rounded-xl bg-primary/20 text-primary border border-primary/30 text-sm font-bold">
                Order from here
              </button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* ── Order form ── */}
      <div id="errand-form" className="section-recession p-6">
        <h3 className="font-headline font-bold text-lg mb-1">Send a rider to buy</h3>
        <p className="text-xs text-on-surface-variant mb-5">
          A rider buys it with his own cash and you pay him when it arrives.
        </p>

        <form onSubmit={submitErrand} className="space-y-5">

          {/* 1. Shop */}
          <div>
            <p className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest mb-2">1 · Which shop?</p>
            <select className={selectCls} value={shopId} onChange={e => pickShop(e.target.value)}>
              <option value="">Not sure — rider will look around</option>
              {shops.map(s => <option key={s.id} value={s.id}>{s.business_name ?? s.full_name}{s.area ? ` (${s.area})` : ''}</option>)}
            </select>
          </div>

          {/* 2. Items: tap the shop's list, type only for extras */}
          <div>
            <p className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest mb-2">2 · What to buy?</p>
            {chips.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {chips.map(c => {
                  const on = picked.includes(c);
                  return (
                    <button key={c} type="button" onClick={() => toggleChip(c)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold border transition-colors ${
                        on ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container-high border-outline-variant text-on-surface'}`}>
                      {on && <Check size={12} />} {c}
                    </button>
                  );
                })}
              </div>
            )}
            <textarea className={`${inputCls} resize-none`} rows={2}
              placeholder={chips.length > 0 ? 'Anything else? e.g. 2 soap' : 'e.g. 1 hair conditioner (any brand), 2 soap'}
              value={extra} onChange={e => setExtra(e.target.value)} />
          </div>

          {/* 3. Limit: one tap */}
          <div>
            <p className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest mb-2">3 · Most to spend on items</p>
            <div className="grid grid-cols-4 gap-2">
              {LIMITS.map(l => (
                <button key={l} type="button" onClick={() => setLimit(l)}
                  className={`py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    limit === l ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container-high border-outline-variant'}`}>
                  {l / 1000}k
                </button>
              ))}
            </div>
          </div>

          {/* 4. Where are you? */}
          <div>
            <p className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest mb-2">4 · Deliver to</p>

            {places.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {places.map((pl, i) => (
                  <button key={i} type="button" onClick={() => setPlaceSel(String(i))}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold border transition-colors ${
                      placeSel === String(i) ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container-high border-outline-variant'}`}>
                    <MapPin size={12} /> {pl.name}
                  </button>
                ))}
                <button type="button" onClick={() => setPlaceSel('other')}
                  className={`px-3 py-2 rounded-full text-xs font-bold border transition-colors ${
                    placeSel === 'other' ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container-high border-outline-variant'}`}>
                  Somewhere else
                </button>
              </div>
            )}

            {usingSaved ? (
              <div className="flex items-start justify-between gap-3 text-xs font-mono text-on-surface-variant">
                <p>{places[Number(placeSel)].landmark} · {places[Number(placeSel)].area}</p>
                <button type="button" onClick={() => deletePlace(Number(placeSel))} className="underline text-red-400 shrink-0">Remove</button>
              </div>
            ) : (
              <div className="space-y-3">
                <select className={selectCls} value={otherArea} onChange={e => setOtherArea(e.target.value)}>
                  <option value="">Which area?</option>
                  {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
                <input className={inputCls} placeholder="A landmark, e.g. near the white mosque"
                  value={otherLandmark} onChange={e => setOtherLandmark(e.target.value)} />
                <label className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <input type="checkbox" checked={savePlace} onChange={e => setSavePlace(e.target.checked)} />
                  Save this place for next time
                </label>
                {savePlace && (
                  <input className={inputCls} placeholder="Name it, e.g. Home, Work"
                    value={placeName} onChange={e => setPlaceName(e.target.value)} />
                )}
              </div>
            )}
          </div>

          {/* Usual fee */}
          <div className="rounded-xl bg-surface-container-high px-4 py-3 text-xs font-mono">
            <p className="text-on-surface-variant">Usual delivery fee</p>
            <p className="font-bold text-sm mt-0.5">
              {guide ? feeText(guide.min, guide.max)
                : chosenShop && dest.area ? 'Agree with the rider'
                : 'Shown once you choose a shop and area'}
            </p>
            <p className="text-on-surface-variant mt-1 opacity-70">The final fee is settled with the rider when he arrives.</p>
          </div>

          {msg && <p className={`text-xs font-mono ${msg.startsWith('Please') || msg.startsWith('Give') ? 'text-red-400' : 'text-primary'}`}>{msg}</p>}

          <motion.button whileTap={{ scale: 0.98 }} disabled={submitting} className="w-full primary-cta py-4 rounded-xl font-bold text-sm">
            {submitting ? 'Sending…' : 'Send to riders'}
          </motion.button>
        </form>
      </div>
    </div>
  );
}
