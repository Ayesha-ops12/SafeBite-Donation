import { useState, useEffect, useCallback } from "react";
import {
  Home,
  PlusCircle,
  Clock,
  User,
  Bell,
  Package,
  Loader2,
  Utensils,
  LogOut,
  Phone,
  MessageCircle,
  Eye,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import BottomNav from "@/components/BottomNav";
import { useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { ContactVerification } from "@/components/ContactVerification";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { startOfDay, startOfWeek, startOfMonth, isAfter } from "date-fns";

const donorNav = [
  { icon: Home, label: "Home", path: "/donor" },
  { icon: PlusCircle, label: "Donate", path: "/donor/post" },
  { icon: Clock, label: "History", path: "/donor/history" },
  { icon: User, label: "Profile", path: "/donor/profile" },
];

const DonorDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, loading: authLoading, signOut } = useAuth();
  const [donations, setDonations] = useState<any[]>(() => {
    try {
      const cached = localStorage.getItem("cache_d_donations");
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(donations.length === 0);
  const [stats, setStats] = useState(() => {
    try {
      const cached = localStorage.getItem("cache_d_stats");
      return cached ? JSON.parse(cached) : { total: 0, meals: 0, delivered: 0 };
    } catch {
      return { total: 0, meals: 0, delivered: 0 };
    }
  });
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [verification, setVerification] = useState<{
    open: boolean;
    phone: string;
    type: "call" | "wa" | null;
  }>({
    open: false,
    phone: "",
    type: null,
  });

  const fetchData = useCallback(
    async (showLoading = true) => {
      if (!user) return;
      if (showLoading) setLoading(true);
      try {
        console.log("Fetching dashboard data for user:", user.id);
        // Removed limit(10) to ensure new posts are visible and fixed query
        const [notifRes, donationRes, statsRes] = await Promise.all([
          supabase
            .from("notifications")
            .select("*", { count: "exact", head: true })
            .eq("user_id", user.id)
            .eq("read", false),
          supabase
            .from("food_donations")
            .select(
              "*, volunteer:profiles(id, phone, full_name), ngo:profiles!ngo_verified_by(id, phone, full_name)",
            )
            .eq("donor_id", user.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("food_donations")
            .select("quantity, status")
            .eq("donor_id", user.id),
        ]);

        setUnreadNotifications(notifRes.count || 0);

        const allRecent = donationRes.data || [];
        console.log("Donations fetched:", allRecent.length);
        setDonations(allRecent);
        localStorage.setItem("cache_d_donations", JSON.stringify(allRecent));

        const allStatsData = statsRes.data || [];
        
        const newStats = {
          total: allStatsData.length,
          meals: allStatsData.reduce(
            (sum, d) => sum + Number(d.quantity || 0),
            0,
          ),
          delivered: allStatsData.filter((d) => d.status === "delivered")
            .length,
        };
        console.log("New stats computed:", newStats);
        setStats(newStats);
        localStorage.setItem("cache_d_stats", JSON.stringify(newStats));
      } catch (error) {
        console.error("Dashboard data fetch error:", error);
      } finally {
        setLoading(false);
      }
    },
    [user],
  );

  const handleLogout = async () => {
    signOut();
  };

  useEffect(() => {
    if (user) fetchData(false);
  }, [user, fetchData]);

  useEffect(() => {
    if (authLoading || !user) return;

    fetchData(donations.length === 0);

    // Listen for changes to my donations
    const channel = supabase
      .channel("donor-donations-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "food_donations",
        },
        (payload: any) => {
          if (payload.new && payload.new.donor_id === user.id) {
            console.log(
              "Dashboard: Realtime update matched user:",
              payload.eventType,
            );
            fetchData(false);
          } else if (payload.old && payload.old.donor_id === user.id) {
            fetchData(false);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, authLoading, fetchData]);

  const getImageUrl = (url: string | null) => {
    if (!url) return null;
    if (url.startsWith("http")) return url;
    return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/food-images/${url}`;
  };

  const handleCall = (phone: string | null) => {
    if (!phone) {
      toast.error("Rider contact unavailable");
      return;
    }
    setVerification({ open: true, phone, type: "call" });
  };

  const handleWhatsApp = (phone: string | null) => {
    if (!phone) {
      toast.error("Rider WhatsApp unavailable");
      return;
    }
    setVerification({ open: true, phone, type: "wa" });
  };

  const executeContact = () => {
    const { phone, type } = verification;
    if (type === "call") {
      window.location.href = `tel:${phone}`;
    } else if (type === "wa") {
      const cleanPhone = phone.replace(/\D/g, "");
      const message = encodeURIComponent(
        `Assalam o Alaikum, this is regarding the SafeBite food donation. I am the ${profile?.full_name || "assigned person"}.`,
      );
      window.open(`https://wa.me/${cleanPhone}/?text=${message}`, "_blank");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "delivered":
        return "badge-verified";
      case "picked_up":
        return "badge-pending";
      case "accepted":
        return "px-2 py-1 rounded-full text-xs font-medium bg-secondary/20 text-secondary";
      default:
        return "px-2 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground";
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "delivered":
        return "Delivered ✅";
      case "picked_up":
        return "In Transit";
      case "accepted":
        return "Accepted";
      default:
        return "Posted";
    }
  };

  return (
    <div className="mobile-container min-h-screen bg-background pb-20">
      <div className="flex-1 overflow-y-auto no-scrollbar">
        {/* Header */}
        <div className="gradient-primary px-5 pt-6 pb-10 rounded-b-[2.5rem] shadow-xl relative overflow-hidden">
          {/* Decorative background elements */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3"></div>
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-black/5 rounded-full blur-2xl translate-y-1/3 -translate-x-1/4"></div>

          <div className="relative z-10 flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setIsMenuOpen(true)}
                className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white border border-white/30 shadow-lg active:scale-95 transition-all"
              >
                <Utensils size={22} className="text-white" />
              </button>
              <div>
                <h1 className="text-xl font-black text-primary-foreground tracking-tight leading-none mb-0.5">
                  SafeBite
                </h1>
                <p className="text-[9px] uppercase font-bold text-primary-foreground/70 tracking-widest leading-none">
                  Hello, {profile?.full_name?.split(' ')[0] || 'Donor'} 👋
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  fetchData();
                  toast.success("Syncing... 🔄");
                }}
                className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/10 flex items-center justify-center text-primary-foreground hover:bg-white/20 transition-all active:scale-95"
              >
                <Eye size={18} />
              </button>
              <button
                onClick={() => navigate("/notifications")}
                className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/10 flex items-center justify-center text-primary-foreground relative hover:bg-white/20 transition-all active:scale-95"
              >
                <Bell size={18} />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-destructive text-[10px] font-black flex items-center justify-center border-2 border-[#10b981] text-white animate-pulse shadow-lg">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Statistics Grid */}
          <div className="relative z-10 grid grid-cols-3 gap-2 mb-4">
            {[
              { value: stats.total.toString(), label: "Posts 🔥", color: "text-white" },
              { value: stats.delivered.toString(), label: "Impact ⭐", color: "text-white" },
              { value: (stats.delivered > 5 ? "Elite" : "Pro"), label: "Rank 🏆", color: "text-white" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl p-3 text-center shadow-sm"
              >
                <p className={`text-xl font-black ${stat.color} leading-none mb-1`}>
                  {stat.value}
                </p>
                <p className="text-[8px] font-bold uppercase tracking-widest text-white/70 leading-none">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>

          {/* New Power Feature: Impact Explorer */}
          <div className="relative z-10 grid grid-cols-2 gap-2 mt-4">
            <div className="bg-orange-500/20 backdrop-blur-md rounded-2xl p-4 border border-white/20 flex flex-col justify-center shadow-inner relative overflow-hidden group">
              <div className="absolute inset-0 bg-gradient-to-r from-orange-400/0 via-orange-400/10 to-orange-400/0 opacity-0 group-hover:opacity-100 transition-opacity translate-x-[-100%] group-hover:animate-shimmer" />
              <div className="w-8 h-8 rounded-lg bg-orange-400/20 flex items-center justify-center mb-2">
                <Sparkles size={16} className="text-orange-300" />
              </div>
              <p className="text-lg font-black text-white leading-none mb-1">
                {(stats.delivered > 5 ? "Elite Badge" : "Next: Elite")}
              </p>
              <p className="text-[9px] font-black text-white/60 uppercase tracking-widest mt-1">
                Status Level 🛡️
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/20 flex flex-col justify-center shadow-inner relative overflow-hidden group" onClick={() => navigate("/donor/post")}>
              <div className="absolute inset-0 bg-gradient-to-r from-blue-400/0 via-blue-400/10 to-blue-400/0 opacity-0 group-hover:opacity-100 transition-opacity translate-x-[-100%] group-hover:animate-shimmer" />
              <div className="w-8 h-8 rounded-lg bg-blue-400/20 flex items-center justify-center mb-2">
                <PlusCircle size={16} className="text-blue-300" />
              </div>
              <p className="text-lg font-black text-white leading-none mb-1">
                New Post
              </p>
              <p className="text-[9px] font-black text-white/60 uppercase tracking-widest mt-1">
                Quick Action ⚡
              </p>
            </div>
          </div>
        </div>

        <div className="page-padding -mt-4 relative z-10">
          <h2 className="text-lg font-bold text-foreground mb-3">
            Active Donations
          </h2>

          {loading ? (
            <div className="flex flex-col gap-3 mb-6">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="w-full h-20 bg-muted animate-pulse rounded-2xl"
                />
              ))}
            </div>
          ) : donations.filter((d) =>
              ["posted", "accepted", "picked_up"].includes(d.status),
            ).length === 0 ? (
            <div className="bg-muted/30 rounded-2xl p-6 text-center border border-dashed border-border mb-6">
              <Package
                size={30}
                className="text-muted-foreground/30 mx-auto mb-2"
              />
              <p className="text-xs text-muted-foreground font-body">
                No pending collections at the moment
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 mb-6">
              {donations
                .filter((d) =>
                  ["posted", "accepted", "picked_up"].includes(d.status),
                )
                .map((d) => {
                  const imgUrl = getImageUrl(d.image_url);
                  return (
                    <div
                      key={d.id}
                      className="food-card flex items-center gap-3 p-3 border-l-4 border-l-orange-400"
                    >
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={d.title}
                          className="w-16 h-16 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-orange-50 flex items-center justify-center">
                          <Package size={24} className="text-orange-200" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <h4 className="font-semibold text-foreground text-sm truncate">
                          {d.title}
                        </h4>
                        <div className="flex flex-col gap-0.5 mt-0.5">
                          <p className="text-[10px] text-muted-foreground font-body flex items-center gap-1">
                            📍 {d.location}
                          </p>
                          <p className="text-[9px] font-bold uppercase tracking-wider text-orange-600 flex items-center gap-1 mt-0.5">
                            🗓️ Pickup: {d.pickup_day}
                          </p>
                        </div>
                        {d.volunteer && (
                          <div className="flex items-center gap-2 mt-1 px-2 py-0.5 bg-primary/5 rounded-lg w-fit">
                            <span className="text-[9px] text-primary font-bold">
                              Rider: {d.volunteer.full_name}
                            </span>
                            <div className="flex gap-1.5 ml-1">
                              <button
                                onClick={() => handleCall(d.volunteer.phone)}
                                className="text-primary hover:scale-110 transition-all"
                              >
                                <Phone size={10} />
                              </button>
                              <button
                                onClick={() =>
                                  handleWhatsApp(d.volunteer.phone)
                                }
                                className="text-[#25D366] hover:scale-110 transition-all"
                              >
                                <MessageCircle size={10} />
                              </button>
                            </div>
                          </div>
                        )}
                        {d.ngo && !d.volunteer && (
                          <div className="flex items-center gap-2 mt-1 px-2 py-0.5 bg-secondary/5 rounded-lg w-fit">
                            <span className="text-[9px] text-secondary font-bold">
                              NGO: {d.ngo.full_name}
                            </span>
                            <div className="flex gap-1.5 ml-1">
                              <button
                                onClick={() => handleCall(d.ngo.phone)}
                                className="text-secondary hover:scale-110 transition-all"
                              >
                                <Phone size={10} />
                              </button>
                              <button
                                onClick={() => handleWhatsApp(d.ngo.phone)}
                                className="text-[#25D366] hover:scale-110 transition-all"
                              >
                                <MessageCircle size={10} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={getStatusBadge(d.status)}>
                          {getStatusLabel(d.status)}
                        </span>
                        <p className="text-[8px] text-muted-foreground font-medium">
                          #{String(d.id || "").slice(0, 4)}
                        </p>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <BottomNav items={donorNav} />

        <ContactVerification
          isOpen={verification.open}
          phoneNumber={verification.phone}
          onClose={() => setVerification({ ...verification, open: false })}
          onVerified={executeContact}
        />

        {/* Side Menu Drawer */}
        {isMenuOpen && (
          <div className="fixed inset-0 z-[100] animate-in fade-in duration-300">
            <div 
              className="absolute inset-0 bg-black/40 backdrop-blur-sm" 
              onClick={() => setIsMenuOpen(false)}
            />
            <div className="absolute top-0 right-0 bottom-0 w-72 bg-background shadow-2xl animate-in slide-in-from-right duration-300 flex flex-col">
              <div className="p-6 border-b border-border">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 rounded-full gradient-primary flex items-center justify-center text-white font-black text-xl">
                    {profile?.full_name?.charAt(0) || 'D'}
                  </div>
                  <div>
                    <h2 className="font-bold text-foreground">{profile?.full_name || 'SafeBiter'}</h2>
                    <p className="text-[10px] text-muted-foreground uppercase font-black tracking-widest leading-none">SafeBite Donor</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-muted/50 rounded-xl p-3 text-center">
                    <p className="text-lg font-black text-foreground leading-none">{stats.total}</p>
                    <p className="text-[8px] text-muted-foreground uppercase font-bold mt-1">Posts</p>
                  </div>
                  <div className="bg-muted/50 rounded-xl p-3 text-center">
                    <p className="text-lg font-black text-foreground leading-none">{stats.delivered}</p>
                    <p className="text-[8px] text-muted-foreground uppercase font-bold mt-1">Impact</p>
                  </div>
                </div>
              </div>

              <div className="flex-1 p-4 flex flex-col gap-2 overflow-y-auto">
                <button 
                  onClick={() => { navigate("/donor"); setIsMenuOpen(false); }}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
                >
                  <Home size={20} className="text-muted-foreground" />
                  <span className="font-semibold text-foreground">Dashboard</span>
                </button>
                <button 
                  onClick={() => { navigate("/donor/profile"); setIsMenuOpen(false); }}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
                >
                  <User size={20} className="text-muted-foreground" />
                  <span className="font-semibold text-foreground">My Profile</span>
                </button>
                <button 
                  onClick={() => { navigate("/donor/chat"); setIsMenuOpen(false); }}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
                >
                  <MessageCircle size={20} className="text-muted-foreground" />
                  <span className="font-semibold text-foreground">Recent Chats</span>
                </button>
                <button 
                  onClick={() => { navigate("/donor/history"); setIsMenuOpen(false); }}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
                >
                  <Clock size={20} className="text-muted-foreground" />
                  <span className="font-semibold text-foreground">My History</span>
                </button>
                
                <div className="h-px bg-border my-2" />

                <button 
                  onClick={() => { navigate("/donor/settings"); setIsMenuOpen(false); }}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
                >
                  <PlusCircle size={20} className="text-muted-foreground rotate-45" />
                  <span className="font-semibold text-foreground">Account Settings</span>
                </button>
              </div>

              <div className="p-4 border-t border-border">
                <button 
                  onClick={() => { signOut(); setIsMenuOpen(false); }}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl bg-destructive/10 text-destructive font-black uppercase tracking-widest text-[10px] hover:bg-destructive/20 transition-colors"
                >
                  <LogOut size={16} />
                  Log Out Securely
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DonorDashboard;
