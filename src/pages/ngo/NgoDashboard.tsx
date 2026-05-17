import { useState, useEffect } from "react";
import { Home, Package, CheckCircle, Bell, Loader2, Truck, User, MessageCircle, UserPlus, MapPin, Utensils, LogOut, Phone, Clock, ShieldCheck, Sparkles, Eye } from "lucide-react";
import BottomNav from "@/components/BottomNav";
import { useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { toast } from "sonner";
import { ContactVerification } from "@/components/ContactVerification";
import { useAuth } from "@/context/AuthContext";
import { RatingModal } from "@/components/RatingModal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { startOfDay, startOfWeek, startOfMonth, isAfter, format } from "date-fns";

const ngoNav = [
  { icon: Home, label: "Home", path: "/ngo" },
  { icon: Package, label: "Requests", path: "/ngo/requests" },
  { icon: Clock, label: "History", path: "/ngo/history" },
  { icon: User, label: "Profile", path: "/ngo/profile" },
];

const NgoDashboard = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const [donations, setDonations] = useState<any[]>(() => {
    try {
      const cached = localStorage.getItem("cache_n_donations");
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [volunteers, setVolunteers] = useState<any[]>(() => {
    try {
      const cached = localStorage.getItem("cache_n_volunteers");
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [loading, setLoading] = useState(donations.length === 0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [selectedVolunteer, setSelectedVolunteer] = useState<string>("");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [ratingDonation, setRatingDonation] = useState<any>(null);
  const [stats, setStats] = useState({ received: 0, inProgress: 0, available: 0 });
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const { profile } = useAuth();
  
  const location = useLocation();
  const isRequestsTab = location.pathname === "/ngo/requests" || location.pathname === "/ngo/requests/";
  const isHistoryTab = location.pathname === "/ngo/history" || location.pathname === "/ngo/history/";
  const isMainTab = !isRequestsTab && !isHistoryTab;

  const fetchData = async (showLoading = false) => {
    if (!user) return;
    console.log("NGO: Fetching data...");
    // We only set loading if we don't have cached data to show
    if (showLoading && donations.length === 0) setLoading(true);

    try {
      const { data: donationsRes, error } = await supabase
        .from("food_donations")
        .select("*, donor:profiles(phone, full_name)")
        .in("status", ["posted", "accepted", "picked_up", "delivered"])
        .order("created_at", { ascending: false });

      if (error) throw error;
      console.log("NGO: Fetched donations:", donationsRes?.length || 0);

      const [volunteersRes, notificationsRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, email, phone, organization_id")
          .eq("organization_id", user.id),

        supabase
          .from("notifications")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("read", false)
      ]);

      const allDonations = donationsRes || [];
      const myVolunteers = volunteersRes.data || [];

      setDonations(allDonations);
      setVolunteers(myVolunteers);
      setUnreadNotifications(notificationsRes.count || 0);

      const periodDate = reportPeriod === 'daily' 
        ? startOfDay(new Date()) 
        : reportPeriod === 'weekly' 
        ? startOfWeek(new Date()) 
        : startOfMonth(new Date());

      const filteredByPeriod = allDonations.filter(d => isAfter(new Date(d.created_at), periodDate));

      localStorage.setItem("cache_n_donations", JSON.stringify(allDonations));
      localStorage.setItem("cache_n_volunteers", JSON.stringify(myVolunteers));
      setStats({
        available: filteredByPeriod.filter(d => d.status === "posted").length,
        inProgress: filteredByPeriod.filter(d => d.status === "accepted" || d.status === "picked_up").length,
        received: filteredByPeriod.filter(d => d.status === "delivered").length,
      });
    } catch (err) {
      console.error("Fetch Data Error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    signOut();
  };

  useEffect(() => {
    if (user) fetchData(false);
  }, [reportPeriod, user]);

  useEffect(() => {
    if (authLoading || !user) return;

    fetchData(donations.length === 0);

    const channel = supabase
      .channel("ngo-donations-updates")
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
                description: `${newDonation.title} is now available for pickup at ${newDonation.location}.`,
                action: {
                  label: "View",
                  onClick: () => navigate("/ngo")
                },
              });
            }
          }
          fetchData(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, authLoading]);

  const getImageUrl = (url: string | null) => {
    if (!url) return null;
    if (url.startsWith("http")) return url;
    return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/food-images/${url}`;
  };

  const handleCall = (phone: string | null) => {
    if (!phone) return;
    window.location.href = `tel:${phone}`;
  };

  const handleWhatsApp = (phone: string | null) => {
    if (!phone) return;
    const cleanPhone = phone.replace(/\D/g, "");
    const message = encodeURIComponent(`Assalam o Alaikum, this is the SafeBite coordinator. I want to discuss the food donation logistics.`);
    window.open(`https://wa.me/${cleanPhone}/?text=${message}`, "_blank");
  };

  const handleAcceptDonation = async (donationId: string) => {
    if (!user) return;
    await supabase.from("food_donations").update({
      status: "accepted",
      ngo_verified_by: user.id,
      ngo_verified_at: new Date().toISOString(),
    }).eq("id", donationId);

    // Background notify
    supabase.from("food_donations").select("title, donor_id").eq("id", donationId).single().then(({ data: donation }) => {
      if (donation) {
        supabase.from("notifications").insert({
          user_id: donation.donor_id,
          title: "Food Accepted!",
          message: `An NGO has accepted your donation: ${donation.title}.`,
          type: "info",
          related_donation_id: donationId,
        }).then(() => {});
      }
    });

    toast.success("Food donation accepted! Now assign a rider.");
    setAssigningId(donationId);
    fetchData();
  };

  const handleAssignVolunteer = async (donationId: string) => {
    if (!selectedVolunteer) {
      toast.error("Please select a rider first!");
      return;
    }
    await supabase.from("food_donations").update({
      assigned_volunteer_id: selectedVolunteer,
      status: "picked_up",
    }).eq("id", donationId);
    toast.success("Rider assigned! They will pick up the food now.");
    setAssigningId(null);
    setSelectedVolunteer("");
    fetchData();
  };

  return (
    <div className="mobile-container min-h-screen bg-background pb-20">
      <div className="flex-1 overflow-y-auto no-scrollbar">
        {/* Header */}
        <div className="bg-foreground px-5 pt-8 pb-12 rounded-b-[3rem] shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-primary/20 rounded-full blur-[100px] -translate-y-1/2 translate-x-1/3 animate-pulse"></div>
          <div className="absolute bottom-0 left-0 w-40 h-40 bg-secondary/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2"></div>
          
          <div className="relative z-10 flex items-center justify-between mb-8">
            <div className="flex items-center gap-4">
              <div 
                onClick={() => setIsMenuOpen(true)}
                className="w-14 h-14 rounded-[1.8rem] bg-white/10 backdrop-blur-xl flex items-center justify-center text-white border border-white/10 shadow-2xl active:scale-90 transition-all cursor-pointer group"
              >
                <Utensils size={24} className="group-hover:rotate-12 transition-transform" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-black text-white tracking-tighter leading-none italic uppercase">SafeBite</h1>
                  <Badge className="bg-primary/20 text-primary border-primary/20 text-[8px] h-4 font-black">NGO PRO</Badge>
                </div>
                <p className="text-[10px] font-bold text-white/40 uppercase tracking-[0.2em] mt-1 flex items-center gap-1.5">
                   <div className="h-1.5 w-1.5 rounded-full bg-success" /> Active Session
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => navigate("/notifications")} className="w-12 h-12 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white relative hover:bg-white/10 transition-all active:scale-95">
                <Bell size={20} />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-primary text-[10px] font-black flex items-center justify-center border-2 border-[#020617] text-white shadow-lg">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="relative z-10 space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <h1 className="text-3xl font-black text-white px-1">Overview</h1>
              </div>
            </div>
          </div>
        </div>

      <div className="page-padding -mt-4 relative z-10">
        {isMainTab && (
          <>
            <div className="flex items-center justify-between mb-4 px-1">
              <h2 className="text-xl font-black text-foreground tracking-tight">Marketplace <span className="text-muted-foreground font-medium">Feed</span></h2>
              <div className="bg-primary/10 px-3 py-1 rounded-full text-[10px] font-black text-primary uppercase tracking-widest flex items-center gap-1.5 ring-1 ring-primary/20">
                <div className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                {donations.filter(d => d.status === "posted").length} Available
              </div>
            </div>

            {loading && donations.length === 0 ? (
              <div className="space-y-4">
                {[1, 2, 3].map(i => (
                  <div key={i} className="w-full h-48 bg-muted/40 animate-pulse rounded-[2.5rem] border border-border/50" />
                ))}
              </div>
            ) : donations.filter(d => d.status === "posted").length === 0 ? (
              <div className="text-center py-20 bg-muted/10 rounded-[3rem] border-2 border-dashed border-border/30 flex flex-col items-center justify-center">
                <div className="w-24 h-24 rounded-full bg-muted/40 flex items-center justify-center mb-4 border border-border/50">
                  <Package size={44} className="text-muted-foreground/20" />
                </div>
                <p className="text-base font-black text-foreground/60 uppercase tracking-[0.1em]">Scanning Marketplace...</p>
                <p className="text-[11px] text-muted-foreground font-bold px-12 mt-2 leading-relaxed opacity-60 italic">No new donations yet. You will get an instant notification when food is available.</p>
                <button 
                  onClick={() => fetchData(true)}
                  className="mt-8 px-8 py-3 rounded-2xl bg-white border border-border shadow-sm text-[10px] font-black uppercase tracking-widest hover:bg-muted transition-all active:scale-95"
                >
                  Force Radar Sync
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Featured Highlight for latest posting */}
                {(() => {
                  const availableDonations = donations.filter(d => d.status === "posted");
                  if (availableDonations.length === 0) return null;
                  const latest = availableDonations[0];
                  return (
                    <div 
                      className="relative overflow-hidden bg-foreground rounded-[2.5rem] p-7 text-white shadow-2xl transition-all active:scale-[0.98] group cursor-pointer"
                      onClick={() => handleAcceptDonation(latest.id)}
                    >
                      <div className="absolute top-0 right-0 w-64 h-64 bg-primary/20 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 group-hover:scale-150 transition-transform duration-700" />
                      <div className="relative z-10">
                        <div className="flex items-center justify-between mb-5">
                          <div className="flex items-center gap-2">
                            <span className="bg-primary text-white font-black text-[9px] px-3 py-1 rounded-full uppercase tracking-widest shadow-lg shadow-primary/20 animate-pulse">New Arrival</span>
                            <span className="text-[9px] font-black text-white/40 uppercase tracking-widest flex items-center gap-1.5 ml-2">
                               <div className="h-1.5 w-1.5 rounded-full bg-success" /> Live Radar
                            </span>
                          </div>
                          <div className="bg-white/10 backdrop-blur-md px-2 py-1 rounded-lg border border-white/10 text-[10px] font-bold text-white/60">
                             #{latest.id.slice(0,4)}
                          </div>
                        </div>
                        <div className="flex gap-5">
                          <div className="flex-1">
                            <h3 className="text-2xl font-black leading-[1.1] mb-2 group-hover:text-primary transition-colors duration-300">"{latest.title}"</h3>
                            <p className="text-xs text-white/60 font-medium mb-5 flex items-center gap-1.5">
                              <MapPin size={14} className="text-primary" /> {latest.location}
                            </p>
                            <div className="flex items-center gap-4">
                              <div className="bg-white/5 rounded-2xl px-4 py-2.5 border border-white/10 backdrop-blur-sm">
                                <p className="text-[8px] font-black text-white/30 uppercase tracking-widest mb-0.5">Servings</p>
                                <p className="text-base font-black text-primary">{latest.quantity}</p>
                              </div>
                              <div className="bg-white/5 rounded-2xl px-4 py-2.5 border border-white/10 backdrop-blur-sm">
                                <p className="text-[8px] font-black text-white/30 uppercase tracking-widest mb-0.5">Trust Score</p>
                                <div className="flex items-center gap-1.5">
                                  <ShieldCheck size={12} className="text-emerald-400" />
                                  <p className="text-base font-black text-white">{latest.ai_quality_score || 95}%</p>
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="relative">
                            <div className="h-28 w-28 rounded-3xl bg-white/5 backdrop-blur-md flex items-center justify-center border border-white/10 overflow-hidden shadow-2xl ring-1 ring-white/10">
                              {getImageUrl(latest.image_url) ? (
                                <img src={getImageUrl(latest.image_url)!} alt="" className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                              ) : (
                                <div className="flex flex-col items-center gap-1 opacity-20">
                                  <Utensils size={32} />
                                  <span className="text-[8px] font-bold uppercase">No Photo</span>
                                </div>
                              )}
                            </div>
                            <div className="absolute -bottom-2 -left-2 bg-primary px-2 py-1 rounded-lg text-[10px] font-black text-white shadow-xl">
                              HOT 🔥
                            </div>
                          </div>
                        </div>
                        <button className="w-full mt-7 py-4.5 rounded-2xl bg-white text-foreground font-black text-[11px] uppercase tracking-[0.25em] shadow-2xl group-hover:bg-primary group-hover:text-white transition-all transform group-active:scale-95 flex items-center justify-center gap-2">
                          CLAIM INSTANTLY <Sparkles size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 gap-5 pt-4">
                  <div className="flex items-center justify-between mb-1 px-1">
                    <h3 className="text-[11px] font-black text-muted-foreground uppercase tracking-[0.2em]">Nearby Listings</h3>
                    <div className="h-px bg-border flex-1 ml-4 opacity-30" />
                  </div>
                  {donations.filter(d => d.status === "posted").slice(1).map((d) => {
                    const imgUrl = getImageUrl(d.image_url);
                    return (
                      <div key={d.id} className="group relative bg-[#020617] rounded-[2.5rem] p-6 border border-white/5 hover:border-primary/20 transition-all hover:shadow-2xl hover:shadow-primary/10 cursor-pointer overflow-hidden">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
                        
                        <div className="flex gap-6 relative z-10">
                          <div className="relative flex-shrink-0">
                            {imgUrl ? (
                              <img src={imgUrl} alt={d.title} className="w-28 h-28 rounded-[2.2rem] object-cover shadow-2xl ring-4 ring-white/5 transition-transform group-hover:scale-105 duration-500" />
                            ) : (
                              <div className="w-28 h-28 rounded-[2.2rem] bg-white/5 flex items-center justify-center border border-white/5 shadow-inner">
                                <Utensils size={44} className="text-white/10" />
                              </div>
                            )}
                            <div className="absolute -top-1 -right-1 bg-primary px-2.5 py-1 rounded-xl shadow-2xl text-[10px] font-black text-white ring-2 ring-[#020617]">
                              {d.quantity}
                            </div>
                          </div>
                          <div className="flex-1 min-w-0 py-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-start justify-between">
                                <h4 className="font-black text-white text-xl leading-tight truncate pr-2 group-hover:text-primary transition-colors">{d.title}</h4>
                              </div>
                              <div className="flex items-center gap-2 mt-2">
                                <div className="h-6 w-6 rounded-lg bg-primary/20 flex items-center justify-center text-[10px] font-black text-primary border border-primary/20">
                                  {String(d.donor?.full_name || 'U').charAt(0)}
                                </div>
                                <span className="text-[10px] font-bold text-white/40 uppercase tracking-tighter">By: {d.donor?.full_name || "Partner"}</span>
                              </div>
                            </div>
                            
                            <div className="space-y-3 mt-4">
                              <div className="flex items-center gap-2 text-[10px] font-bold text-white/60 bg-white/5 px-4 py-3 rounded-2xl group-hover:bg-primary/10 group-hover:text-primary transition-all border border-white/5">
                                <MapPin size={16} className="text-primary/50 group-hover:rotate-12 transition-transform" />
                                <span className="truncate">{d.location}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="mt-6 flex gap-3 relative z-10">
                          <button
                            onClick={(e) => { e.stopPropagation(); handleAcceptDonation(d.id); }}
                            className="flex-1 py-4.5 rounded-[1.8rem] bg-white text-[#020617] font-black text-[11px] uppercase tracking-[0.2em] hover:bg-primary hover:text-white transition-all active:scale-[0.98] shadow-2xl flex items-center justify-center gap-2 group/btn"
                          >
                            CLAIM NOW <Sparkles size={16} className="group-hover/btn:animate-spin-slow" />
                          </button>
                          <div className="flex gap-2">
                            <button
                              onClick={(e) => { e.stopPropagation(); handleCall(d.donor?.phone); }}
                              className="w-12 h-12 rounded-[1.8rem] bg-white/5 text-white/40 flex items-center justify-center hover:bg-primary/20 hover:text-primary transition-all active:scale-95 border border-white/5"
                            >
                              <Phone size={20} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {isRequestsTab && (
          <>
            {/* Accepted — Assign Rider */}
            <h2 className="text-lg font-bold text-foreground mb-3">Your Active Requests</h2>
            
            {donations.filter(d => (d.status === "accepted" || d.status === "picked_up") && d.ngo_verified_by === user?.id).length === 0 ? (
              <div className="text-center py-12 bg-muted/30 rounded-3xl border border-dashed border-border mt-2">
                <Truck size={48} className="text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground font-medium">No active pickup requests</p>
                <button 
                  onClick={() => navigate("/ngo")}
                  className="mt-4 text-xs font-bold text-primary underline"
                >
                  View Available Food
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {donations.filter(d => d.status === "accepted" && d.ngo_verified_by === user?.id).length > 0 && (
                  <div>
                    <h3 className="text-xs font-black uppercase text-muted-foreground mb-3 tracking-widest">Pending Assignment</h3>
                    <div className="flex flex-col gap-3">
                      {donations.filter(d => d.status === "accepted" && d.ngo_verified_by === user?.id).map((d) => (
                        <div key={d.id} className="glass-card-elevated p-4">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-10 h-10 rounded-xl bg-secondary/10 flex items-center justify-center">
                              <Truck size={20} className="text-secondary" />
                            </div>
                            <div>
                              <h4 className="font-semibold text-foreground text-sm">{d.title}</h4>
                              <p className="text-[10px] text-muted-foreground mt-0.5">📍 {d.location}</p>
                              <p className="text-[10px] text-muted-foreground">⏰ Posted: {new Date(d.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</p>
                              <div className="flex items-center gap-2 mt-1.5">
                                <span className="text-[10px] text-primary font-bold">Donor: {d.donor?.full_name}</span>
                                <div className="flex gap-2 ml-1">
                                  <button onClick={() => handleCall(d.donor?.phone)} className="text-muted-foreground hover:text-primary transition-colors"><Phone size={10} /></button>
                                  <button onClick={() => handleWhatsApp(d.donor?.phone)} className="text-[#25D366] hover:scale-110 transition-transform"><MessageCircle size={10} /></button>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {volunteers.length > 0 ? (
                              <>
                                <select
                                  value={selectedVolunteer}
                                  onChange={(e) => setSelectedVolunteer(e.target.value)}
                                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                                >
                                  <option value="">— Select Rider / Volunteer —</option>
                                  {volunteers.map((v) => (
                                    <option key={v.id} value={v.id}>{v.full_name || v.email}</option>
                                  ))}
                                </select>
                                <button
                                  onClick={() => handleAssignVolunteer(d.id)}
                                  className="w-full py-2.5 rounded-xl font-semibold text-secondary-foreground gradient-warm text-sm flex items-center justify-center gap-2"
                                >
                                  <UserPlus size={16} /> Assign Rider
                                </button>
                              </>
                            ) : (
                              <div className="bg-muted rounded-xl p-4 text-center">
                                <Truck size={24} className="text-muted-foreground mx-auto mb-2 opacity-50" />
                                <p className="text-xs text-muted-foreground">No riders joined yet. Share your Team Code from Profile.</p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {donations.filter(d => d.status === "picked_up" && d.ngo_verified_by === user?.id).length > 0 && (
                  <div>
                    <h3 className="text-xs font-black uppercase text-muted-foreground mb-3 tracking-widest">In Progress</h3>
                    <div className="flex flex-col gap-3">
                      {donations.filter(d => d.status === "picked_up" && d.ngo_verified_by === user?.id).map((d) => {
                        const volunteer = volunteers.find(v => v.id === d.assigned_volunteer_id);
                        return (
                          <div key={d.id} className="glass-card p-3 flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                              <Truck size={20} className="text-primary" />
                            </div>
                            <div className="flex-1">
                              <h4 className="font-semibold text-foreground text-sm">{d.title}</h4>
                              <p className="text-xs text-muted-foreground">Rider: {volunteer?.full_name || "Assigned"}</p>
                            </div>
                            <div className="flex gap-1.5 px-2">
                              <button onClick={() => handleCall(volunteer?.phone)} className="text-primary hover:scale-110"><Phone size={14} /></button>
                              <button onClick={() => handleWhatsApp(volunteer?.phone)} className="text-[#25D366] hover:scale-110"><MessageCircle size={14} /></button>
                            </div>
                            <button
                              onClick={() => navigate(`/ngo/track?donation=${d.id}`)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold"
                            >
                              <MapPin size={12} /> Track
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {isHistoryTab && (
          <>
            <h2 className="text-lg font-bold text-foreground mb-3 px-1">Donation History</h2>
            {donations.filter(d => d.status === "delivered").length === 0 ? (
              <div className="text-center py-16 bg-muted/20 rounded-[2rem] border border-dashed border-border/50">
                <Clock size={44} className="text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">No completed donations yet</p>
                <p className="text-[10px] text-muted-foreground/60 px-8 mt-1">Donations will appear here once they are successfully delivered.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {donations.filter(d => d.status === "delivered").map((d) => (
                  <div key={d.id} className="glass-card p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-success/10 flex items-center justify-center text-success">
                        <CheckCircle size={20} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-foreground text-sm truncate">{d.title}</h4>
                        <p className="text-[10px] text-muted-foreground">
                          {new Date(d.updated_at || d.created_at).toLocaleDateString()} at {new Date(d.updated_at || d.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {d.quantity} servings
                        </p>
                      </div>
                      <button 
                        onClick={() => setRatingDonation({ id: d.id, volunteerId: d.assigned_volunteer_id })}
                        className="text-xs font-bold text-primary px-3 py-1.5 rounded-full border border-primary/20 bg-primary/5 active:scale-95 transition-all"
                      >
                        Rate Experience
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {ratingDonation && (
        <RatingModal 
          donationId={ratingDonation.id}
          targetUserId={ratingDonation.volunteerId}
          onClose={() => setRatingDonation(null)}
          onSuccess={() => fetchData()}
        />
      )}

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
                <div className="w-12 h-12 rounded-full gradient-primary flex items-center justify-center text-white font-black text-xl text-center">
                  {profile?.full_name?.charAt(0) || 'N'}
                </div>
                <div>
                  <h2 className="font-bold text-foreground truncate max-w-[160px]">{profile?.full_name || 'NGO Partner'}</h2>
                  <p className="text-[10px] text-muted-foreground uppercase font-black tracking-widest leading-none">Verified NGO</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-muted/50 rounded-xl p-3 text-center">
                  <p className="text-lg font-black text-foreground leading-none">{stats.received}</p>
                  <p className="text-[8px] text-muted-foreground uppercase font-bold mt-1">Delivered</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-3 text-center">
                  <p className="text-lg font-black text-foreground leading-none">{volunteers.length}</p>
                  <p className="text-[8px] text-muted-foreground uppercase font-bold mt-1">Riders</p>
                </div>
              </div>
            </div>

            <div className="flex-1 p-4 flex flex-col gap-2 overflow-y-auto no-scrollbar">
              <button 
                onClick={() => { navigate("/ngo"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Home size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Marketplace</span>
              </button>
              <button 
                onClick={() => { navigate("/ngo/requests"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Package size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Pickup Requests</span>
              </button>
              <button 
                onClick={() => { navigate("/ngo/history"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Clock size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Donation History</span>
              </button>
              <button 
                onClick={() => { navigate("/ngo/track"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <Truck size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Live Tracking</span>
              </button>
              
              <div className="h-px bg-border my-2" />

              <button 
                onClick={() => { navigate("/ngo/profile"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <User size={20} className="text-muted-foreground" />
                <span className="font-semibold text-foreground">Organization Profile</span>
              </button>
              <button 
                onClick={() => { navigate("/ngo/settings"); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl hover:bg-muted transition-colors text-left"
              >
                <UserPlus size={20} className="text-muted-foreground rotate-45" />
                <span className="font-semibold text-foreground">Settings</span>
              </button>
            </div>

            <div className="p-4 border-t border-border">
              <button 
                onClick={() => { signOut(); setIsMenuOpen(false); }}
                className="w-full flex items-center gap-3 p-4 rounded-2xl bg-destructive/10 text-destructive font-black uppercase tracking-widest text-[10px] hover:bg-destructive/20 transition-colors"
              >
                <LogOut size={16} />
                Sign Out Partner
              </button>
            </div>
          </div>
        </div>
      )}

      <BottomNav items={ngoNav} />
      </div>
    </div>
  );
};

export default NgoDashboard;
