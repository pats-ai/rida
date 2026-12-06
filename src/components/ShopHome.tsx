import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { RidaUser } from '../lib/auth';

// ─────────────────────────────────────────────────────────────
// What a shop owner sees:
//   1. "What I sell" — a plain-text list she can edit any time.
//      Customers read this (and search it) before ordering.
//   2. "Orders for my shop" — errands where a customer chose her
//      shop, so she knows a rider is coming to buy.
// ─────────────────────────────────────────────────────────────

interface ShopOrder {
  id: string;
  status: string;
  items_wanted: string | null;
  driver_name: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<string, string> = {
  pending:  'Waiting for a rider',
  accepted: 'Rider is coming to your shop',
  bought:   'Rider has bought the items',
};

export function ShopHome({ user }: { user: RidaUser }) {
  const [items, setItems]   = useState(user.shop_items ?? '');
  const [saved, setSaved]   = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');
  const [orders, setOrders] = useState<ShopOrder[]>([]);

  // Load the latest saved list (the copy in App memory can be stale).
  useEffect(() => {
    supabase.from('profiles').select('shop_items').eq('id', user.id).single()
      .then(({ data }) => { if (data?.shop_items != null) setItems(data.shop_items); });
  }, [user.id]);

  // Orders for my shop: live.
  useEffect(() => {
    const load = () =>
      supabase.from('ride_requests')
        .select('id, status, items_wanted, driver_name, created_at')
        .eq('shop_id', user.id).in('status', ['pending', 'accepted', 'bought'])
        .order('created_at', { ascending: false })
        .then(({ data }) => setOrders((data as ShopOrder[]) ?? []));

    load();
    const ch = supabase.channel(`shop_orders_${user.id}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'ride_requests', filter: `shop_id=eq.${user.id}` },
        () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user.id]);

  const save = async () => {
    setSaving(true); setError(''); setSaved(false);
    const { error: err } = await supabase.from('profiles')
      .update({ shop_items: items.trim() }).eq('id', user.id);
    if (err) setError(err.message); else setSaved(true);
    setSaving(false);
  };

  return (
    <div className="space-y-10 max-w-md mx-auto">

      <div className="section-recession p-6">
        <h3 className="font-headline font-bold text-lg mb-1">What I sell</h3>
        <p className="text-xs text-on-surface-variant mb-4">
          Customers read this before ordering. Keep it up to date — list the things people often ask for.
        </p>
        <textarea
          className="w-full bg-surface-container-high rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-1 focus:ring-primary/40 resize-none placeholder:text-on-surface-variant/30"
          rows={6}
          placeholder="e.g. hair conditioner, soap, rice, cooking oil, sugar, bread"
          value={items}
          onChange={e => { setItems(e.target.value); setSaved(false); }}
        />
        {error && <p className="text-xs font-mono text-red-400 mt-2">{error}</p>}
        <motion.button whileTap={{ scale: 0.98 }} onClick={save} disabled={saving}
          className="w-full primary-cta py-3 rounded-xl text-sm font-bold mt-3 flex items-center justify-center gap-2">
          {saving ? 'Saving…' : saved ? <><Check size={16} /> Saved</> : 'Save list'}
        </motion.button>
      </div>

      <div>
        <h3 className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.3em] mb-3 px-1">
          Orders for my shop
        </h3>
        {orders.length === 0 && (
          <p className="text-sm text-on-surface-variant font-mono">
            No orders right now. When a customer picks your shop, it shows here.
          </p>
        )}
        {orders.map(o => (
          <motion.div key={o.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            className="section-recession p-5 mb-3">
            <p className="text-[11px] font-mono font-bold text-primary mb-2">{STATUS_LABEL[o.status] ?? o.status}</p>
            <p className="font-bold text-sm">{o.items_wanted}</p>
            {o.driver_name && <p className="text-xs text-on-surface-variant mt-1">Rider: {o.driver_name}</p>}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
