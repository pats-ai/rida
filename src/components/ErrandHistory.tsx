import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { supabase } from '../lib/supabase';
import { RidaUser } from '../lib/auth';

// Real history: finished and cancelled errands that involve this user
// (as customer, as rider, or as the shop).

interface Row {
  id: string;
  status: string;
  items_wanted: string | null;
  shop_name: string | null;
  item_cost: number | null;
  offered_fee: number | null;
  created_at: string;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export function ErrandHistory({ user }: { user: RidaUser }) {
  const [rows, setRows]       = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('ride_requests')
      .select('id, status, items_wanted, shop_name, item_cost, offered_fee, created_at')
      .eq('type', 'errand')
      .in('status', ['completed', 'cancelled'])
      .or(`user_id.eq.${user.id},driver_id.eq.${user.id},shop_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => { setRows((data as Row[]) ?? []); setLoading(false); });
  }, [user.id]);

  return (
    <div className="space-y-4 pb-12">
      <h2 className="font-headline font-bold text-2xl">History</h2>
      {loading && <p className="text-sm text-on-surface-variant font-mono">Loading…</p>}
      {!loading && rows.length === 0 && (
        <p className="text-sm text-on-surface-variant font-mono">Nothing here yet. Finished orders will show up here.</p>
      )}
      {rows.map((r, i) => (
        <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
          className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant">
          <div className="flex items-start justify-between gap-3">
            <p className="font-bold text-sm">{r.items_wanted}</p>
            <span className={`text-[10px] font-mono font-bold uppercase ${r.status === 'completed' ? 'text-green-400' : 'text-red-400'}`}>
              {r.status === 'completed' ? 'Delivered' : 'Cancelled'}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant font-mono mt-1">
            {new Date(r.created_at).toLocaleDateString()} · {r.shop_name ?? 'Any shop'}
          </p>
          {r.status === 'completed' && r.item_cost != null && (
            <p className="text-xs font-mono mt-2">
              Items {fmt(r.item_cost)} + fee {fmt(r.offered_fee ?? 0)} = <span className="font-bold">{fmt(r.item_cost + (r.offered_fee ?? 0))} TSh</span>
            </p>
          )}
        </motion.div>
      ))}
    </div>
  );
}

// Small real number for the Profile tab: how many orders this user has completed.
export function CompletedCount({ user }: { user: RidaUser }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    supabase.from('ride_requests')
      .select('id', { count: 'exact', head: true })
      .eq('type', 'errand').eq('status', 'completed')
      .or(`user_id.eq.${user.id},driver_id.eq.${user.id},shop_id.eq.${user.id}`)
      .then(({ count }) => setN(count ?? 0));
  }, [user.id]);
  return (
    <div className="section-recession p-5 flex flex-col items-center justify-center gap-1">
      <span className="text-2xl font-mono font-bold">{n ?? '–'}</span>
      <span className="text-[10px] font-mono text-on-surface-variant uppercase tracking-widest">Orders completed</span>
    </div>
  );
}
