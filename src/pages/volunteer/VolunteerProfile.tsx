import React, { useState, useEffect } from 'react';
import { 
  User, 
  Settings, 
  Truck, 
  Star, 
  MapPin, 
  Building2, 
  LogOut, 
  ChevronRight,
  ShieldCheck,
  Calendar,
  Award,
  Clock,
  ExternalLink
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const VolunteerProfile: React.FC = () => {
  const { user, profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalDeliveries: 0,
    activeTasks: 0,
    avgRating: 4.8,
    joinedDate: 'Mar 2024'
  });
  const [ngo, setNgo] = useState<any>(null);

  useEffect(() => {
    if (user) {
      fetchVolunteerStats();
      if (profile?.organization_id) {
        fetchNgoInfo(profile.organization_id);
      } else {
        setNgo(null);
      }
    }
  }, [user, profile?.organization_id]);

  const fetchNgoInfo = async (ngoId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, created_at')
        .eq('id', ngoId)
        .single();
      if (data) setNgo(data);
    } catch (err) {
      console.error("NGO fetch error:", err);
      setNgo(null);
    }
  };

  const fetchVolunteerStats = async () => {
    try {
      const [deliveriesRes, ratingsRes] = await Promise.all([
        supabase
          .from('food_donations')
          .select('*', { count: 'exact', head: true })
          .eq('assigned_volunteer_id', user?.id)
          .eq('status', 'delivered'),
        supabase
          .from('donation_ratings')
          .select('rating')
          .eq('rated_user_id', user?.id)
      ]);

      const ratings = ratingsRes.data || [];
      const avg = ratings.length > 0 
        ? (ratings.reduce((acc, r: any) => acc + r.rating, 0) / ratings.length).toFixed(1)
        : "4.8";

      setStats(prev => ({
        ...prev,
        totalDeliveries: deliveriesRes.count || 0,
        avgRating: Number(avg)
      }));
    } catch (error) {
      console.error('Error fetching stats:', error);
    }
  };

  const handleLogout = async () => {
    toast.success('Logging out safely...');
    await signOut();
  };

  return (
    <div className="mobile-container min-h-screen bg-gray-50 pb-24">
      {/* Header Profile Section */}
      <div className="bg-white px-6 pt-12 pb-8 rounded-b-[40px] shadow-sm border-b relative">
        <Button 
          variant="ghost" 
          size="icon" 
          className="absolute top-12 right-6 rounded-full"
          onClick={() => navigate('/volunteer/settings')}
        >
          <Settings className="h-6 w-6 text-gray-400" />
        </Button>

        <div className="flex flex-col items-center">
          <div className="relative group cursor-pointer" onClick={() => navigate('/volunteer/settings')}>
            <div className="w-24 h-24 rounded-full bg-primary/10 border-4 border-white shadow-xl flex items-center justify-center text-3xl font-bold text-primary overflow-hidden relative">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <span>{profile?.full_name?.charAt(0) || 'V'}</span>
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 bg-green-500 border-4 border-white h-8 w-8 rounded-full flex items-center justify-center z-10 transition-transform group-hover:scale-110">
              <ShieldCheck className="h-4 w-4 text-white" />
            </div>
          </div>
          
          <h2 className="text-2xl font-bold text-gray-900 mt-4">{profile?.full_name || 'Volunteer'}</h2>
          
          {ngo && (
            <div className="mt-1 mb-2 px-3 py-1 bg-primary/10 border border-primary/20 rounded-full flex items-center gap-1.5 animate-in fade-in zoom-in duration-500">
              <Building2 className="h-3 w-3 text-primary" />
              <span className="text-[10px] font-black text-primary uppercase tracking-wider">
                Team: {ngo.full_name}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="bg-primary/5 text-primary border-none font-semibold">
              Certified Rider
            </Badge>
            <span className="text-gray-300">•</span>
            <span className="text-sm text-muted-foreground flex items-center">
              <MapPin className="h-3 w-3 mr-1" /> {profile?.address || 'Lahore'}
            </span>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-3 gap-4 mt-8">
          <div className="text-center p-3 rounded-2xl bg-gray-50 border border-gray-100">
            <p className="text-xl font-bold text-gray-900">{stats.totalDeliveries}</p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold">Deliveries</p>
          </div>
          <button 
            onClick={() => navigate(`/reviews?userId=${user?.id}`)}
            className="text-center p-3 rounded-2xl bg-gray-50 border border-gray-100 active:scale-95 transition-all"
          >
            <p className="text-xl font-bold text-gray-900">{stats.avgRating}</p>
            <div className="flex justify-center mb-0.5">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            </div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold">Rating</p>
          </button>
          <div className="text-center p-3 rounded-2xl bg-gray-50 border border-gray-100">
            <div className="flex justify-center mb-0.5 text-primary">
              <Award className="h-5 w-5" />
            </div>
            <p className="text-xs font-bold text-gray-900">Lvl 3</p>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold">Rank</p>
          </div>
        </div>
      </div>

      <div className="px-6 py-8 space-y-6">
        {/* NGO Card */}
        {ngo ? (
          <div className="bg-primary text-white rounded-3xl p-6 shadow-xl shadow-primary/20 relative overflow-hidden group">
            <Building2 className="absolute -right-4 -bottom-4 h-32 w-32 opacity-10 group-hover:scale-110 transition-transform" />
            <div className="relative z-10">
              <Badge className="bg-white/20 text-white border-none mb-3">Partner Organization</Badge>
              <h3 className="text-xl font-bold mb-1">{ngo.full_name || "Official Partner"}</h3>
              <p className="text-sm text-primary-foreground/80 mb-4 flex items-center">
                <Calendar className="h-3 w-3 mr-2" /> Member since {new Date(ngo.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
              </p>
              <Button variant="secondary" className="w-full font-bold group" onClick={() => navigate('/ngo/profile')}>
                View Organization <ChevronRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="bg-muted text-muted-foreground rounded-3xl p-6 border border-dashed border-border text-center">
            <Building2 className="h-10 w-10 mx-auto mb-3 opacity-20" />
            <h3 className="text-sm font-bold mb-1">No Active Team</h3>
            <p className="text-[10px] mb-4">Enter a Team Join Code in Settings to link with an NGO.</p>
            <Button variant="outline" size="sm" className="rounded-full px-6" onClick={() => navigate('/volunteer/settings')}>
              Join Team
            </Button>
          </div>
        )}

        {/* Menu Sections */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest pl-2">General</h3>
          <div className="bg-white rounded-3xl border shadow-sm divide-y overflow-hidden">
            <button className="w-full flex items-center justify-between p-5 hover:bg-gray-50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                  <Clock className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <p className="font-bold text-gray-900">Availability</p>
                  <p className="text-xs text-muted-foreground">Mon, Wed, Fri • 4PM - 9PM</p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-300" />
            </button>
            <button className="w-full flex items-center justify-between p-5 hover:bg-gray-50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-2.5 rounded-xl bg-orange-50 text-orange-600">
                  <Truck className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <p className="font-bold text-gray-900">Vehicle Info</p>
                  <p className="text-xs text-muted-foreground">Suzuki GS150 • LES-8821</p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-300" />
            </button>
            <button className="w-full flex items-center justify-between p-5 hover:bg-gray-50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600">
                  <ExternalLink className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <p className="font-bold text-gray-900">Driver Documents</p>
                  <p className="text-xs text-muted-foreground">License, CNIC, Vehicle Reg.</p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-300" />
            </button>
          </div>
        </div>

        <Button 
          variant="outline" 
          className="w-full py-6 h-auto rounded-2xl border-gray-200 text-destructive hover:bg-destructive/5 font-bold"
          onClick={handleLogout}
        >
          <LogOut className="mr-3 h-5 w-5" />
          Sign Out of Account
        </Button>
      </div>
    </div>
  );
};

export default VolunteerProfile;
