import { useState, useEffect } from "react";
import { Home, MapPin, Package, MessageCircle, User, Navigation, Bell, Loader2, Utensils, LogOut, Phone, Eye, Settings, Star, Award, ShieldCheck } from "lucide-react";
import BottomNav from "@/components/BottomNav";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { toast } from "sonner";
import { ContactVerification } from "@/components/ContactVerification";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { startOfDay, startOfWeek, startOfMonth, isAfter } from "date-fns";

const VolunteerDashboard = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const [pickups, setPickups] = useState<any[]>(() => {
    try {
      const cached = localStorage.getItem("cache_v_pickups");
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [marketDonations, setMarketDonations] = useState<any[]>(() => {
    try {
      const cached = localStorage.getItem("cache_v_market");
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get("tab") as "assigned" | "market") || "assigned";
  const setActiveTab = (tab: "assigned" | "market") => setSearchParams({ tab }, { replace: true });

  const [loading, setLoading] = useState(pickups.length === 0 && marketDonations.length === 0);

  // Simplified BottomNav for better UX
  const volunteerNav = [
    { icon: Home, label: "Home", path: "/volunteer" },
    { icon: Bell, label: "Alerts", path: "/notifications" },
    { icon: User, label: "Profile", path: "/volunteer/profile" },
  ];
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [stats, setStats] = useState({ done: 0, active: 0, rating: "0" });
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const fetchData = async (showLoading = true) => {
    if (!user) return;
    if (showLoading) setLoading(true);

    try {
      const [assignedRes, marketRes, trackingRes, ratingsRes, notificationsRes] = await Promise.all([
        supabase
          .from("food_donations")
          .select("*, donor:profiles!donor_id(phone, full_name)")
          .eq("assigned_volunteer_id", user.id)
          .in("status", ["picked_up", "accepted"])
          .order("created_at", { ascending: false }),
        
        supabase
          .from("food_donations")
          .select("*, donor:profiles(phone, full_name)")
          .eq("status", "posted")
          .is("assigned_volunteer_id", null)
          .order("created_at", { ascending: false })
          .limit(20),

        supabase.from("volunteer_tracking").select("id, status").eq("volunteer_id", user.id),

        supabase
          .from("donation_ratings")
          .select("rating")
          .eq("rated_user_id", user.id),

        supabase
          .from("notifications")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("read", false)
      ]);
      
      setPickups(assignedRes.data || []);
      setMarketDonations(marketRes.data || []);
      setUnreadNotifications(notificationsRes.count || 0);

      // Silent cache update
      if (assignedRes.data) localStorage.setItem("cache_v_pickups", JSON.stringify(assignedRes.data));
      if (marketRes.data) localStorage.setItem("cache_v_market", JSON.stringify(marketRes.data));

      const tracking = trackingRes.data || [];
      const ratingsData = ratingsRes.data || [];
      
      const periodDate = reportPeriod === 'daily' 
        ? startOfDay(new Date()) 
        : reportPeriod === 'weekly' 
        ? startOfWeek(new Date()) 
        : startOfMonth(new Date());

      const filteredTracking = tracking.filter(t => isAfter(new Date(t.created_at), periodDate));

      const avgRating = ratingsData.length > 0
        ? (ratingsData.reduce((sum, r: any) => sum + r.rating, 0) / ratingsData.length).toFixed(1)
        : "N/A";

      setStats({
        done: filteredTracking.filter(t => t.status === "delivered").length,
        active: filteredTracking.filter(t => t.status !== "delivered").length,
        rating: avgRating
      });
    } catch (error) {
      console.error("Volunteer dashboard fetch error:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    toast.success("Logging out securely...");
    await signOut();
  };

  useEffect(() => {
    if (user) fetchData(false);
  }, [reportPeriod, user]);

  useEffect(() => {
    if (authLoading || !user) return;
    
    // Only show loading if we really have no data yet
    fetchData(pickups.length === 0 && marketDonations.length === 0);

    // Add real-time listener for market updates
    const channel = supabase
      .channel("volunteer-market-updates")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "food_donations",
        },
        (payload) => {
          console.log("Realtime update detected:", payload);
          if (payload.eventType === "INSERT") {
            const newDonation = payload.new;
            if (newDonation.status === "posted") {
              toast.info(`New Food Available! 🥙`, {
                description: `${newDonation.title} is available at ${newDonation.location}.`,
                action: {
                  label: "Order",
                  onClick: () => setActiveTab("market")
                },
              });
            }
          }
          fetchData(false); // Don't show loading skeletons for bg updates
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, authLoading]);

  const handleClaimDonation = async (donationId: string) => {
    if (!user) return;

    try {
      const { error } = await supabase
        .from("food_donations")
        .update({ 
          assigned_volunteer_id: user.id,
          status: "accepted" 
        })
        .eq("id", donationId)
        .is("assigned_volunteer_id", null);

      if (error) throw error;

      // Background notify
      supabase.from("food_donations").select("title, donor_id").eq("id", donationId).single().then(({ data: donation }) => {
        if (donation) {
          supabase.from("notifications").insert({
            user_id: donation.donor_id,
            title: "Food Claimed!",
            message: `A volunteer has claimed your donation: ${donation.title}.`,
            type: "pickup-assigned",
            related_donation_id: donationId,
          }).then(() => {});
        }
      });

      toast.success("Donation claimed! Go to Pickups to start.");
      fetchData();
    } catch (e: any) {
      toast.error("Could not claim. It might have been taken by someone else.");
    }
  };

  const handleGoogleMaps = (location: string) => {
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`, "_blank");
  };

  const handleCall = (phone: string | null) => {
    if (!phone) {
      toast.error("Donor's contact number is not available.");
      return;
    }
    window.location.href = `tel:${phone}`;
  };

  const handleWhatsAppChat = (phone: string | null) => {
    if (!phone) {
      toast.error("Donor's contact number is not available.");
      return;
    }
    const cleanPhone = phone.replace(/\D/g, "");
    const message = encodeURIComponent(`Assalam o Alaikum, I am the SafeBite volunteer. I am reaching out regarding the food pickup.`);
    window.open(`https://wa.me/${cleanPhone}?text=${message}`, "_blank");
  };

  const getImageUrl = (url: string | null) => {
    if (!url) return null;
    if (url.startsWith("http")) return url;
    return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/food-images/${url}`;
  };

  const handleStartPickup = async (donationId: string) => {
    navigate(`/volunteer/tracking?donation=${donationId}`);
  };

  return (
    <div className="mobile-container min-h-screen bg-gray-50/50 pb-20">
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="gradient-primary px-5 pt-8 pb-12 rounded-b-[2.5rem] shadow-xl relative overflow-hidden">
          {/* Abstract background shapes */}
          <div className="absolute top-[-10%] right-[-10%] w-40 h-40 bg-white/10 rounded-full blur-3xl text-white" />
          <div className="absolute bottom-[-20%] left-[-10%] w-32 h-32 bg-secondary/10 rounded-full blur-2xl text-white" />

          <div className="flex items-center justify-between mb-8 relative z-10">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setIsMenuOpen(true)}
                className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white border border-white/10 transition-all active:scale-95 shadow-lg"
              >
                <Utensils size={20} />
              </button>
              <div>
                <h1 className="text-xl font-black text-white tracking-tight leading-none mb-0.5">SafeBite</h1>
                <p className="text-[9px] uppercase font-bold text-white/60 tracking-widest leading-none">Volunteer Terminal</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => { fetchData(true); toast.success("Syncing... 🔄"); }}
                className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-all"
              >
                <Eye size={18} />
              </button>
              <button 
                onClick={() => navigate("/notifications")} 
                className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/10 flex items-center justify-center text-white relative hover:bg-white/20 transition-all"
              >
                <Bell size={20} />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-destructive text-[9px] font-black flex items-center justify-center border-2 border-primary text-white">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between mb-4 relative z-10 p-0.5">
            <h1 className="text-3xl font-black text-white px-1">Overview</h1>
          </div>
      </div>

      <div className="page-padding -mt-8 relative z-20">
        <button 
          onClick={() => {
            const activeTask = pickups.find(p => p.status === "picked_up" || p.status === "accepted");
            if (activeTask) navigate(`/volunteer/tracking?donation=${activeTask.id}`);
            else navigate("/volunteer/tracking");
          }} 
          className="w-full bg-white rounded-[2rem] p-6 flex items-center gap-5 mb-8 shadow-[0_15px_45px_rgba(0,0,0,0.1)] border border-gray-50 group active:scale-[0.98] transition-all"
        >
          <div className="w-14 h-14 rounded-[1.25rem] bg-[#f39c12]/10 flex items-center justify-center relative flex-shrink-0">
            <Navigation size={28} className="text-[#f39c12]" />
            {pickups.some(p => p.status === "picked_up" || p.status === "accepted") && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#2ecc71] border-4 border-white animate-pulse" />
            )}
          </div>
          <div className="flex-1 text-left">
            <h3 className="text-xl font-black text-gray-900 tracking-tight">Live GPS Tracking</h3>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-[0.15em] mt-0.5">
              {pickups.some(p => p.status === "picked_up" || p.status === "accepted") 
                ? "Active Trip In Progress" 
                : "No Active Deliveries"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center group-hover:bg-[#f39c12]/10 transition-colors">
            <Navigation size={18} className="text-gray-400 group-hover:text-[#f39c12] rotate-90" />
          </div>
        </button>

        <div className="flex gap-2 p-1.5 bg-gray-100 rounded-[1.5rem] mb-6">
          <button 
            onClick={() => setActiveTab("assigned")}
            className={`flex-1 py-3 rounded-[1.1rem] text-[11px] font-black uppercase tracking-wider transition-all ${activeTab === "assigned" ? "bg-white text-gray-900 shadow-sm" : "text-gray-400"}`}
          >
            My Assignments
          </button>
          <button 
            onClick={() => setActiveTab("market")}
            className={`flex-1 py-3 rounded-[1.1rem] text-[11px] font-black uppercase tracking-wider transition-all ${activeTab === "market" ? "bg-white text-gray-900 shadow-sm" : "text-gray-400"}`}
          >
            Marketplace
          </button>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="w-full h-24 bg-muted animate-pulse rounded-2xl" />
            ))}
          </div>
        ) : activeTab === "assigned" ? (
          <>
            <h2 className="text-lg font-black text-gray-900 mb-4 tracking-tight">Assigned Pickups</h2>
            {pickups.length === 0 ? (
              <div className="text-center py-10">
                <Package size={40} className="text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground font-body">No assigned pickups — NGO will assign you soon</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {pickups.map((p) => {
                  const imgUrl = getImageUrl(p.image_url);
                  return (
                    <div key={p.id} className="food-card p-3">
                      <div className="flex items-center gap-3">
                        {imgUrl ? (
                          <img src={imgUrl} alt={p.title} className="w-16 h-16 rounded-xl object-cover" />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-muted flex items-center justify-center">
                            <Package size={24} className="text-muted-foreground" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-semibold text-foreground text-sm truncate">{p.title}</h4>
                            <div className="flex gap-1">
                              <button 
                                onClick={() => handleCall(p.donor?.phone)}
                                className="flex items-center justify-center w-7 h-7 rounded-lg bg-primary/10 text-primary transition-all active:scale-90"
                                title="Call Donor"
                              >
                                <Phone size={14} />
                              </button>
                              <button 
                                onClick={() => handleWhatsAppChat(p.donor?.phone)}
                                className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#25D366]/10 text-[#25D366] transition-all active:scale-90"
                                title="WhatsApp Donor"
                              >
                                <MessageCircle size={16} />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground font-body">📍 {p.location}</p>
                          <div className="flex items-center gap-3 mt-1">
                            <span className="text-xs text-muted-foreground font-bold">🍟 {p.quantity} servings</span>
                            <span className="text-xs text-muted-foreground">📅 {p.pickup_day}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2 mt-3">
                        <button onClick={() => handleGoogleMaps(p.location)} className="flex-1 py-2.5 rounded-xl font-bold bg-secondary/10 text-secondary text-xs flex items-center justify-center gap-2">
                          <MapPin size={14} /> View Map
                        </button>
                        <button onClick={() => handleStartPickup(p.id)} className="flex-[2] py-2.5 rounded-xl font-bold text-primary-foreground gradient-primary text-xs transition-all hover:opacity-90 active:scale-[0.98]">
                          Start Tracking
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="text-lg font-bold text-foreground mb-3">Available for Pickup 🍱</h2>
            <p className="text-[10px] text-muted-foreground mb-4">Claim these unassigned donations to start delivering.</p>
            {marketDonations.length === 0 ? (
              <div className="text-center py-10">
                <Utensils size={40} className="text-muted-foreground mx-auto mb-2 opacity-50" />
                <p className="text-sm text-muted-foreground font-body">Marketplace is empty right now.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {marketDonations.map((p) => {
                  const imgUrl = getImageUrl(p.image_url);
                  return (
                    <div key={p.id} className="food-card p-3">
                      <div className="flex items-center gap-3 mb-3">
                        {imgUrl ? (
                          <img src={imgUrl} alt={p.title} className="w-14 h-14 rounded-xl object-cover" />
                        ) : (
                          <div className="w-14 h-14 rounded-xl bg-muted flex items-center justify-center">
                            <Utensils size={20} className="text-muted-foreground" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <h4 className="font-semibold text-foreground text-sm truncate">{p.title}</h4>
                          <p className="text-[10px] text-muted-foreground font-body">📍 {p.location}</p>
                          <p className="text-[10px] text-primary font-medium mt-0.5">{p.quantity} servings • {p.pickup_day}</p>
                        </div>
                        <button 
                          onClick={() => handleClaimDonation(p.id)}
                          className="px-4 py-2 rounded-xl text-[11px] font-bold gradient-primary text-white shadow-lg shadow-primary/20"
                        >
                          Claim
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
      </div>
      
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
                  {user?.email?.charAt(0).toUpperCase() || 'V'}
                </div>
                <div>
                  <h2 className="font-bold text-foreground truncate max-w-[160px]">{user?.email?.split('@')[0] || 'Volunteer'}</h2>
                  <p className="text-[10px] text-muted-foreground uppercase font-black tracking-widest leading-none">Verified Rider</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-muted/50 rounded-xl p-3 text-center">
                  <p className="text-lg font-black text-foreground leading-none">{stats.done}</p>
                  <p className="text-[8px] text-muted-foreground uppercase font-bold mt-1">Deliveries</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-3 text-center">
                  <p className="text-lg font-black text-foreground leading-none">{stats.rating}</p>
                  <p className="text-[8px] text-muted-foreground uppercase font-bold mt-1">Rating</p>
                </div>
              </div>
            </div>

            <div className="flex-1 p-4 flex flex-col gap-2 overflow-y-auto no-scrollbar">
              <button 
                onClick={() => { navigate("/volunteer"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Home size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Mission Hub</span>
              </button>
              <button 
                onClick={() => { navigate("/volunteer/tracking"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Navigation size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Active Delivery</span>
              </button>
              <button 
                onClick={() => { navigate("/notifications"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Bell size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Alert Center</span>
              </button>
              
              <div className="h-px bg-border my-2" />

              <button 
                onClick={() => { navigate("/volunteer/profile"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <User size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Rider Profile</span>
              </button>
              <button 
                onClick={() => { navigate("/volunteer/settings"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Settings size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Terminal Settings</span>
              </button>
            </div>

            <div className="p-4 border-t border-border">
              <button 
                onClick={() => { handleLogout(); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl bg-destructive/10 text-destructive font-black uppercase tracking-widest text-[10px] hover:bg-destructive/20 transition-colors"
              >
                <LogOut size={16} />
                Offline Mode
              </button>
            </div>
          </div>
        </div>
      )}

      <BottomNav items={volunteerNav} />
    </div>
  );
};

export default VolunteerDashboard;
