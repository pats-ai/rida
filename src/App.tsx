import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  RefreshCcw, Home, History, User, Wallet,
  ShieldCheck, TrendingUp, Store, LogOut, Bell, X, Check, Star
} from "lucide-react";

import { ShopHome }       from "./components/ShopHome";
import { AreaPicker }     from "./components/AreaPicker";
import { ErrandHistory, CompletedCount } from "./components/ErrandHistory";
import { CustomerHome, type Reorder } from "./components/CustomerHome";
import { DriverDashboard } from "./components/DriverDashboard";
import { AuthScreen }     from "./components/AuthScreen";
import { supabase }       from "./lib/supabase";
import { getProfile, signOut, RidaUser } from "./lib/auth";
import { sendNotification } from "./lib/notifications";
import { useFCM } from './lib/useFCM';
type Tab = 'home' | 'history' | 'profile';

interface Notification {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
}

// Real notifications loaded from Supabase
const SAMPLE_NOTIFICATIONS: Notification[] = [];

// Friendly names for the roles stored in the database.
const ROLE_LABEL: Record<string, string> = { commuter: 'Customer', driver: 'Rider', business: 'Shop' };

export default function App() {
  const [user,    setUser]    = useState<RidaUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [view,    setView]    = useState<'commuter' | 'driver' | 'shopkeeper'>('commuter');
  const [tab,     setTab]     = useState<Tab>('home');
  const [showNotifs, setShowNotifs] = useState(false);
  const [reorder, setReorder] = useState<Reorder | null>(null); // "Order again" from History
  const [notifs, setNotifs]   = useState<Notification[]>(SAMPLE_NOTIFICATIONS);
const { status: notifStatus, enable: enableNotif } = useFCM(user?.id ?? null);
  // ── Restore session on load ──────────────────────────────
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session?.user) {
        const profile = await getProfile(data.session.user.id);
        if (profile) {
          setUser(profile);
          // Auto-switch to correct view based on role
          if (profile.role === 'driver')   setView('driver');
          if (profile.role === 'business') setView('shopkeeper');
        }
      }
      setChecking(false);
    });

    // Keep session fresh
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') setUser(null);
    });
    return () => subscription.unsubscribe();
  }, []);
// ── Load notifications + subscribe to realtime ───────────
  useEffect(() => {
    if (!user) return;

    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (data) {
          setNotifs(data.map((n: any) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            time: new Date(n.created_at).toLocaleString(),
            read: n.read,
          })));
        }
      });

    const channel = supabase
      .channel(`notifications-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload: any) => {
        const n = payload.new;
        setNotifs(prev => [{ id: n.id, title: n.title, body: n.body, time: 'Just now', read: n.read }, ...prev]);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);
  const handleAuth  = (u: RidaUser) => {
    setUser(u);
    // Lock view to role — no switching allowed
    if (u.role === 'driver')   setView('driver');
    else if (u.role === 'business') setView('shopkeeper');
    else setView('commuter');
  };

  const handleSignOut = async () => {
    await signOut();
    setUser(null);
    setView('commuter');
    setTab('home');
  };

  const unreadCount = notifs.filter(n => !n.read).length;

  const markAllRead = async () => {
    setNotifs(prev => prev.map(n => ({ ...n, read: true })));
    if (user) await supabase.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false);
  };

  const markRead = async (id: string) => {
    setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    await supabase.from('notifications').update({ read: true }).eq('id', id);
  };

  // ── Loading ──────────────────────────────────────────────
  if (checking) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-5xl font-headline font-bold tracking-tighter mb-4">Ri<span className="text-primary">d</span>a</h1>
          <div className="w-1 h-1 rounded-full bg-primary mx-auto animate-ping" />
        </div>
      </div>
    );
  }

  // ── Not logged in ────────────────────────────────────────
  if (!user) return <AuthScreen onAuth={handleAuth} />;

  // ── View helpers (locked to role) ────────────────────────
  const getViewColor = () => {
    if (view === 'commuter')   return 'bg-primary shadow-[0_0_20px_rgba(200,240,74,0.3)]';
    if (view === 'driver')     return 'bg-secondary shadow-[0_0_20px_rgba(96,165,250,0.3)]';
    return 'bg-primary-fixed-dim shadow-[0_0_20px_rgba(174,213,47,0.3)]';
  };

  const getAccentColor = () => {
    if (view === 'commuter') return 'text-primary';
    if (view === 'driver')   return 'text-secondary';
    return 'text-primary-fixed-dim';
  };

  const getViewText = () => {
    if (view === 'commuter') return 'CUSTOMER';
    if (view === 'driver')   return 'RIDER';
    return 'SHOP';
  };

  const initials = user.full_name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen pb-32 font-sans bg-background text-on-surface overflow-x-hidden selection:bg-primary selection:text-on-primary">

      {/* Top bar */}
      <header className="fixed top-0 w-full z-50 glass-navigator border-b border-outline-variant">
        <div className="flex justify-between items-center px-6 py-4 w-full max-w-2xl mx-auto">
          <div className="flex items-center gap-4">
            <div className={`w-10 h-10 ${getViewColor()} rounded-lg flex items-center justify-center transition-all duration-500`}>
              {view === 'shopkeeper' ? <Store size={20} className="text-on-primary" /> : view === 'driver' ? <ShieldCheck size={20} className="text-on-primary" /> : <Home size={20} className="text-on-primary" />}
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight uppercase">
                RIDA <span className={`${getAccentColor()} italic transition-colors duration-500`}>{getViewText()}</span>
              </h1>
              <div className="flex items-center gap-2">
                <div className={`h-1.5 w-1.5 rounded-full ${view === 'commuter' ? 'bg-primary' : 'bg-secondary'} animate-pulse`} />
                <p className="text-[9px] text-on-surface-variant uppercase tracking-widest font-mono">
                  {user.full_name} · {ROLE_LABEL[user.role] ?? user.role}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Notifications bell */}
            <motion.button whileTap={{ scale: 0.9 }} onClick={() => setShowNotifs(true)} className="relative text-on-surface-variant hover:text-on-surface transition-colors">
              <Bell size={20} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-[9px] font-bold text-white flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </motion.button>
            {/* Avatar */}
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold text-sm ${view === 'driver' ? 'bg-secondary/20 text-secondary' : 'bg-primary/20 text-primary'}`}>
              {initials}
            </div>
          </div>
        </div>
      </header>

      {/* ── Notifications panel ── */}
      <AnimatePresence>
        {showNotifs && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 z-50 backdrop-blur-sm" onClick={() => setShowNotifs(false)} />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              className="fixed bottom-0 left-0 right-0 z-50 bg-surface-container rounded-t-3xl border-t border-outline-variant max-w-2xl mx-auto px-6 pt-6 pb-10 max-h-[70vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-headline font-bold text-xl">Notifications</h2>
                <div className="flex gap-4 items-center">
                  {unreadCount > 0 && (
                    <button onClick={markAllRead} className="text-xs font-mono text-primary underline">Mark all read</button>
                  )}
                  <motion.button whileTap={{ scale: 0.9 }} onClick={() => setShowNotifs(false)}>
                    <X size={20} className="text-on-surface-variant" />
                  </motion.button>
                </div>
              </div>
              {notifs.length === 0 ? (
                <p className="text-on-surface-variant text-sm text-center py-8 font-mono">No notifications yet</p>
              ) : (
                <div className="space-y-3">
                  {notifs.map(n => (
                    <motion.div key={n.id} whileTap={{ scale: 0.98 }} onClick={() => markRead(n.id)}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer ${n.read ? 'border-outline-variant bg-surface-container-low opacity-60' : 'border-primary/30 bg-primary/5'}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <p className="font-bold text-sm">{n.title}</p>
                          <p className="text-xs text-on-surface-variant mt-1">{n.body}</p>
                          <p className="text-[10px] font-mono text-on-surface-variant mt-2 opacity-60">{n.time}</p>
                        </div>
                        {!n.read ? <div className="w-2 h-2 rounded-full bg-primary mt-1 flex-shrink-0" /> : <Check size={14} className="text-on-surface-variant mt-1 flex-shrink-0" />}
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <main className="pt-24 px-6 max-w-2xl mx-auto space-y-8">
        <AnimatePresence mode="wait">

          {/* ── HISTORY TAB ── */}
          {tab === 'history' && (
            <motion.div key="history" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}>
              <ErrandHistory user={user} onReorder={(items, shopId) => { setReorder({ items, shopId }); setTab('home'); }} />
            </motion.div>
          )}

          {/* ── PROFILE TAB ── */}
          {tab === 'profile' && (
            <motion.div key="profile-tab" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="space-y-6 pb-12">
              <h2 className="font-headline font-bold text-2xl">Profile</h2>
              <div className="p-6 rounded-2xl bg-surface-container-low border border-outline-variant space-y-4">
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center font-bold text-xl ${view === 'driver' ? 'bg-secondary/20 text-secondary' : 'bg-primary/20 text-primary'}`}>
                  {initials}
                </div>
                <div>
                  <p className="font-bold text-lg">{user.full_name}</p>
                  <p className="text-xs font-mono text-on-surface-variant mt-1">{user.phone}</p>
                  <AreaPicker user={user} onChange={a => setUser({ ...user, area: a })} />
                </div>
                <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest ${view === 'driver' ? 'bg-secondary/10 text-secondary' : 'bg-primary/10 text-primary'}`}>
                  {ROLE_LABEL[user.role] ?? user.role}
                </div>
              </div>

              <CompletedCount user={user} />

              {import.meta.env.DEV && (
              <motion.button whileTap={{ scale: 0.98 }} onClick={() => sendNotification(user.id, 'Test notification', 'This is a test push from Rida 🎉')}
                className="w-full flex items-center justify-center gap-3 p-4 rounded-2xl border border-outline-variant bg-surface-container-low font-bold text-sm">
                <Bell size={16} /> Send test notification
              </motion.button>
              )}
              <motion.button whileTap={{ scale: 0.98 }} onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-3 p-4 rounded-2xl border border-red-500/20 bg-red-500/5 text-red-400 font-bold text-sm">
                <LogOut size={16} /> Sign out
              </motion.button>
            </motion.div>
          )}

          {/* ── HOME: COMMUTER ── */}
          {tab === 'home' && view === 'commuter' && (
            <motion.div key="commuter" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-12">
              <motion.section className="relative h-72 rounded-2xl overflow-hidden group bg-surface-container-lowest">
                <div className="absolute top-4 right-4 z-20 flex gap-2">
                  <div className="px-2 py-1 rounded bg-black/60 border border-outline-variant backdrop-blur-md text-[8px] font-mono text-on-surface-variant uppercase tracking-widest">Mtwara</div>
                  <div className="px-2 py-1 rounded bg-primary/20 border border-primary/30 text-[8px] font-mono text-primary uppercase tracking-widest">Live</div>
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent z-10" />
                <motion.img
                  initial={{ scale: 1.1, opacity: 0.3 }} animate={{ scale: 1, opacity: 0.6 }} transition={{ duration: 1.5 }}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 mix-blend-screen grayscale brightness-125"
                  src="https://lh3.googleusercontent.com/aida-public/AB6AXuCq2_xc8rt5QUcKojAocudBCowXneWkwwh9vdl35Ysu30ymOHbF1Gn0DEjefktEO-SnM1zdWXcEMEW2coUWqbIjuDDCxWygya4js-uoJ08h4QFdRrNggu9AzrIA9pxE2odfOQbCOgPA7nsVrMJXZTeCywCOi7sdv92nEi-iwnwTIiQkKWCaso33G1KuZxzMTrIKPwu8sq5lNUZ0dgmX0fNp9IlrYm_yU16yHb-J-YnaD5YtOi8I1HbuZprj07duMm32cQuLvgo9r80"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute bottom-8 left-8 z-20 max-w-[80%]">
                  <p className="text-[10px] font-mono text-primary uppercase tracking-[0.3em] mb-3">Order from shops in town</p>
                  <h2 className="font-headline text-5xl font-bold text-on-surface tracking-tighter leading-[0.9] mb-4">
                    Habari,<br /><span className="text-primary italic opacity-90">{user.full_name.split(' ')[0]}.</span>
                  </h2>
                </div>
              </motion.section>
              <CustomerHome user={user} reorder={reorder} onReorderUsed={() => setReorder(null)} />
            </motion.div>
          )}

          {/* ── HOME: RIDER ── */}
          {tab === 'home' && view === 'driver' && (
            <motion.div key="driver" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-8">
              <section className="space-y-2">
                <h2 className={`text-4xl font-headline font-bold tracking-tighter italic ${getAccentColor()}`}>
                  Habari, {user.full_name.split(' ')[0]}.
                </h2>
                <p className="text-on-surface-variant text-[10px] font-mono uppercase tracking-[0.4em] font-black">
                  {user.area ? `Based in ${user.area}` : 'Errands'}
                </p>
              </section>
              <DriverDashboard user={user} />
            </motion.div>
          )}

          {/* ── HOME: SHOP ── */}
          {tab === 'home' && view === 'shopkeeper' && (
            <motion.div key="shopkeeper" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-8">
              <section className="space-y-2">
                <h2 className={`text-4xl font-headline font-bold tracking-tighter italic ${getAccentColor()}`}>
                  {user.business_name ?? 'My shop'}
                </h2>
                <p className="text-on-surface-variant text-[10px] font-mono uppercase tracking-[0.4em] font-black">
                  {user.area ?? 'Mtwara'}
                </p>
              </section>
              <ShopHome user={user} />
            </motion.div>
          )}

        </AnimatePresence>
      </main>
{notifStatus === 'idle' && (
  <div className="fixed bottom-28 left-4 right-4 z-40 max-w-md mx-auto bg-surface-container border border-outline-variant rounded-2xl p-4 shadow-2xl">
    <p className="font-bold text-sm mb-1">Enable notifications</p>
    <p className="text-xs text-on-surface-variant mb-3">Get alerts for rides and deliveries</p>
    <button onClick={enableNotif} className="w-full bg-primary text-on-primary py-2.5 rounded-xl text-sm font-bold">Turn on</button>
  </div>
)}
      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-0 w-full z-50 px-6 pb-8 max-w-2xl mx-auto left-1/2 -translate-x-1/2">
        <div className="flex justify-around items-center p-2 glass-navigator rounded-3xl border border-outline-variant shadow-[0_-20px_60px_rgba(0,0,0,0.6)]">
          <motion.button whileTap={{ scale: 0.9 }} onClick={() => setTab('home')}
            className={`flex-1 flex flex-col items-center justify-center rounded-2xl py-4 transition-all duration-300 ${tab === 'home' ? `${getViewColor()} text-on-primary shadow-xl border border-white/10` : 'text-on-surface-variant'}`}>
            <Home size={22} fill={tab === 'home' ? 'currentColor' : 'none'} />
            <span className="text-[10px] font-mono font-black mt-1.5 uppercase tracking-[0.2em]">
              {view === 'commuter' ? 'Shops' : view === 'driver' ? 'Errands' : 'My shop'}
            </span>
          </motion.button>
          <motion.button whileTap={{ scale: 0.9 }} onClick={() => setTab('history')}
            className={`flex-1 flex flex-col items-center justify-center rounded-2xl py-4 transition-all duration-300 ${tab === 'history' ? `${getViewColor()} text-on-primary shadow-xl border border-white/10` : 'text-on-surface-variant'}`}>
            <History size={22} fill={tab === 'history' ? 'currentColor' : 'none'} />
            <span className="text-[10px] font-mono font-black mt-1.5 uppercase tracking-widest">History</span>
          </motion.button>
          <motion.button whileTap={{ scale: 0.9 }} onClick={() => setTab('profile')}
            className={`flex-1 flex flex-col items-center justify-center rounded-2xl py-4 transition-all duration-300 ${tab === 'profile' ? `${getViewColor()} text-on-primary shadow-xl border border-white/10` : 'text-on-surface-variant'}`}>
            <User size={22} fill={tab === 'profile' ? 'currentColor' : 'none'} />
            <span className="text-[10px] font-mono font-black mt-1.5 uppercase tracking-widest">Profile</span>
          </motion.button>
        </div>
      </nav>

    </div>
  );
}
