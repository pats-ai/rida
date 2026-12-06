import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { RidaUser } from '../lib/auth';
import { AREAS } from '../lib/areas';

// Lets anyone change their area from the Profile tab.
// Matters because matching riders to shops depends on the area names
// being exactly the ones in AREAS — older accounts have free-typed areas.
export function AreaPicker({ user, onChange }: { user: RidaUser; onChange: (area: string) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');
  const known = !!user.area && (AREAS as readonly string[]).includes(user.area);

  const change = async (area: string) => {
    if (!area) return;
    setSaving(true); setError('');
    const { error: err } = await supabase.from('profiles').update({ area }).eq('id', user.id);
    if (err) setError(err.message); else onChange(area);
    setSaving(false);
  };

  return (
    <div className="mt-1">
      <select
        value={known ? user.area : ''}
        onChange={e => change(e.target.value)}
        disabled={saving}
        className="bg-surface-container-high rounded-lg py-1.5 px-2 text-xs font-mono text-on-surface-variant appearance-none"
      >
        <option value="">{user.area && !known ? `${user.area} — choose your area` : 'Choose your area'}</option>
        {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
      </select>
      {error && <p className="text-[10px] font-mono text-red-400 mt-1">{error}</p>}
    </div>
  );
}
