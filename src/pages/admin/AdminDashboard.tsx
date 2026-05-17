import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from "@/context/AuthContext";
import { 
  Users, 
  Package, 
  Truck, 
  Building2, 
  Search, 
  Filter, 
  MoreVertical, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  ShieldAlert,
  Calendar,
  Heart,
  Download,
  BarChart3,
  MapPin,
  RefreshCcw,
  Ban,
  Unlock,
  Eye,
  History,
  TrendingUp,
  LayoutDashboard,
  FileText,
  Star,
  LogOut,
  Map as MapIcon,
  CheckSquare,
  Zap,
  Loader2
} from 'lucide-react';
import { APIProvider, Map, AdvancedMarker, Pin, InfoWindow } from '@vis.gl/react-google-maps';
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardHeader, 
  CardTitle,
  CardFooter
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Tabs, 
  TabsContent, 
  TabsList, 
  TabsTrigger 
} from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuGroup
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { 
  LineChart, 
  Line, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend
} from 'recharts';
import { format, subDays, startOfDay, endOfDay, isWithinInterval, startOfWeek, startOfMonth, eachDayOfInterval, getDay } from 'date-fns';
import { toast } from "sonner";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

interface DashboardStats {
  totalDonations: number;
  activeDonations: number;
  completedDonations: number;
  totalUsers: number;
  activeVolunteers: number;
  totalNgos: number;
  mealsServed: number;
  dailyTrend?: any[];
}

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: 'donor' | 'ngo' | 'volunteer' | 'admin';
  is_blocked: boolean;
  is_verified?: boolean;
  created_at: string;
  phone?: string;
  avatar_url?: string;
  location?: { lat: number; lng: number } | string;
}

const API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_KEY as string) || (process.env.GOOGLE_MAPS_PLATFORM_KEY as string) || '';
const hasValidMapsKey = Boolean(API_KEY);

interface FoodDonation {
  id: string;
  title: string;
  quantity: number;
  status: 'available' | 'claimed' | 'picked_up' | 'delivered' | 'cancelled';
  created_at: string;
  updated_at: string;
  donor_id: string;
  ngo_id?: string;
  assigned_volunteer_id?: string;
  location: string;
  notes?: string;
  ngo_verified?: boolean;
  donor?: { full_name: string; phone?: string };
  assigned_volunteer?: { full_name: string; phone?: string };
  ngo?: { full_name: string };
}

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6'];

const safeDate = (dateStr?: string | null | Date | number) => {
  if (!dateStr) return new Date();
  const d = new Date(dateStr as any);
  return isNaN(d.getTime()) ? new Date() : d;
}

const AdminDashboard: React.FC = () => {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({
    totalDonations: 0,
    activeDonations: 0,
    completedDonations: 0,
    totalUsers: 0,
    activeVolunteers: 0,
    totalNgos: 0,
    mealsServed: 0,
  });
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [donations, setDonations] = useState<FoodDonation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('overview');
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [userViewMode, setUserViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [selectedDonation, setSelectedDonation] = useState<FoodDonation | null>(null);
  const [userActivities, setUserActivities] = useState<FoodDonation[]>([]);
  const [chartData, setChartData] = useState<any[]>([]);
  const [roleDistribution, setRoleDistribution] = useState<any[]>([]);
  const [donorPerformance, setDonorPerformance] = useState<any[]>([]);
  const [userReportRange, setUserReportRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

  // User Specific Stats
  const [userAnalytics, setUserAnalytics] = useState<{ count: number; quantity: number; rating: number | string; trend: any[] }>({
    count: 0,
    quantity: 0,
    rating: "N/A",
    trend: []
  });

  // Re-sync on mount to ensure real-time data
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDashboardData();
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  const fetchUserAnalytics = async (userId: string, role: string, range: 'daily' | 'weekly' | 'monthly' = 'weekly') => {
    try {
      const [donationsRes, ratingsRes] = await Promise.all([
        supabase
          .from('food_donations')
          .select('*, donor:profiles!donor_id(full_name), assigned_volunteer:profiles!assigned_volunteer_id(full_name), ngo:profiles!ngo_id(full_name)')
          .or(`donor_id.eq.${userId},ngo_id.eq.${userId},assigned_volunteer_id.eq.${userId}`)
          .order('created_at', { ascending: false }),
        supabase
          .from('donation_ratings')
          .select('rating')
          .eq('rated_user_id', userId)
      ]);

      const userDonations = donationsRes.data || [];
      const userRatings = ratingsRes.data || [];
      
      setUserActivities(userDonations);

      const completed = userDonations.filter(d => d.status === 'delivered');
      const avgRating = userRatings.length > 0 
        ? (userRatings.reduce((sum, r) => sum + r.rating, 0) / userRatings.length).toFixed(1)
        : "N/A";

      // Generate trend for the user based on range
      let start;
      if (range === 'daily') start = startOfDay(safeDate());
      else if (range === 'weekly') start = startOfWeek(safeDate());
      else start = startOfMonth(safeDate());

      const days = eachDayOfInterval({
        start: start,
        end: safeDate()
      });

      const trend = days.map(day => {
        const dayDonations = userDonations.filter(d => 
          isWithinInterval(safeDate(d.created_at), { start: startOfDay(day), end: endOfDay(day) })
        );
        const count = dayDonations.length;
        const qty = dayDonations.reduce((sum, d) => sum + (d.quantity || 0), 0);
        return { 
          name: format(day, range === 'monthly' ? 'dd' : 'EEE'), 
          value: count,
          quantity: qty 
        };
      });

      setUserAnalytics({
        count: userDonations.length,
        quantity: completed.reduce((sum, d) => sum + (d.quantity || 0), 0),
        rating: avgRating,
        trend
      });
    } catch (err) {
      console.error("User analytics fetch error:", err);
    }
  };

  useEffect(() => {
    if (selectedUser) {
      fetchUserAnalytics(selectedUser.id, selectedUser.role, userReportRange);
    }
  }, [selectedUser, userReportRange]);

  useEffect(() => {
    fetchDashboardData();
    const cleanup = setupSubscriptions();
    return () => cleanup();
  }, [reportPeriod]);

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      // Fetch Stats & Core Data
      const [
        { count: donationsCount },
        { count: usersCount },
        { data: allDonations },
        { data: userData }
      ] = await Promise.all([
        supabase.from('food_donations').select('*', { count: 'exact', head: true }),
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('food_donations').select(`
          *,
          donor:profiles!donor_id(full_name, phone, avatar_url),
          assigned_volunteer:profiles!assigned_volunteer_id(full_name, phone, avatar_url)
        `).order('created_at', { ascending: false }),
        supabase.from('profiles').select('*').order('created_at', { ascending: false })
      ]);

      let timeData: any[] = [];

      if (allDonations) {
        const typedDonations = allDonations as any[];
        setDonations(typedDonations);
        
        const completed = typedDonations.filter(d => d.status === 'delivered');
        const active = typedDonations.filter(d => !['delivered', 'cancelled'].includes(d.status));
        const totalMeals = completed.reduce((acc, d) => acc + (d.quantity || 0), 0);

        setStats(prev => ({
          ...prev,
          totalDonations: donationsCount || 0,
          completedDonations: completed.length,
          activeDonations: active.length,
          mealsServed: totalMeals,
        }));

        // Process Analytics Chart Data based on period
        let periodStart;
        if (reportPeriod === 'daily') periodStart = startOfDay(safeDate());
        else if (reportPeriod === 'weekly') periodStart = startOfWeek(safeDate());
        else periodStart = startOfMonth(safeDate());

        const days = eachDayOfInterval({
          start: periodStart,
          end: safeDate()
        });

        timeData = days.map(day => {
          const formatted = format(day, reportPeriod === 'monthly' ? 'dd' : reportPeriod === 'daily' ? 'HH:mm' : 'EEE');
          const dayDonations = typedDonations.filter(d => 
            isWithinInterval(safeDate(d.created_at), { start: startOfDay(day), end: endOfDay(day) })
          );
          return {
            date: formatted,
            donations: dayDonations.length,
            deliveries: dayDonations.filter(d => d.status === 'delivered').length
          };
        });
        setChartData(timeData);

        // Donor Performance
        const donorStats = typedDonations.reduce((acc: any, d: any) => {
          const name = d.donor?.full_name || 'Unknown';
          if (!acc[name]) acc[name] = { name, count: 0, quantity: 0 };
          acc[name].count += 1;
          acc[name].quantity += d.quantity || 0;
          return acc;
        }, {});
        setDonorPerformance(Object.values(donorStats).sort((a: any, b: any) => b.quantity - a.quantity).slice(0, 5));
      }

      if (userData) {
        const typedUsers = userData as UserProfile[];
        setUsers(typedUsers);
        
        const roles = typedUsers.reduce((acc: any, user: any) => {
          const roleKey = String(user.role || '').toLowerCase();
          acc[roleKey] = (acc[roleKey] || 0) + 1;
          return acc;
        }, {});

        setRoleDistribution([
          { name: 'Donors', value: roles.donor || 0 },
          { name: 'NGOs', value: roles.ngo || 0 },
          { name: 'Volunteers', value: roles.volunteer || 0 },
          { name: 'Admins', value: roles.admin || 0 },
        ].filter(item => item.value > 0)); // Only show roles with active users to keep chart clean

        setStats(prev => ({
          ...prev,
          totalUsers: typedUsers.length,
          activeVolunteers: roles.volunteer || 0,
          totalNgos: roles.ngo || 0,
          dailyTrend: timeData
        }));
      }

    } catch (error) {
      console.error('Error fetching admin data:', error);
      toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  const dashboardAnalytics = useMemo(() => {
    if (!donations.length) return {
      highestDay: 'N/A',
      mostDonated: 'N/A',
      efficiency: '0%',
      utilization: '0%',
      successRate: 0,
      avgPickupTime: 'N/A',
      retentionRate: 0
    };

    // Highest Active Day
    const dayCounts: Record<number, number> = {};
    donations.forEach(d => {
      const day = getDay(safeDate(d.created_at));
      dayCounts[day] = (dayCounts[day] || 0) + 1;
    });
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const highestDayIdx = Object.keys(dayCounts).reduce((a, b) => dayCounts[Number(a)] > dayCounts[Number(b)] ? a : b, '0');
    const highestDay = days[Number(highestDayIdx)];

    // Most Donated
    const titles: Record<string, number> = {};
    donations.forEach(d => {
      const t = d.title || 'Food';
      titles[t] = (titles[t] || 0) + 1;
    });
    const mostDonated = Object.keys(titles).reduce((a, b) => titles[a] > titles[b] ? a : b, 'Food');

    // Volunteer Efficiency (Delivered / All Assigned)
    const assigned = donations.filter(d => d.assigned_volunteer_id).length;
    const delivered = donations.filter(d => d.status === 'delivered').length;
    const efficiency = assigned > 0 ? Math.round((delivered / assigned) * 100) : 0;

    // Hub Utilization (NGOs with at least one claim / Total NGOs)
    const totalNgos = users.filter(u => u.role === 'ngo').length;
    const activeNgos = new Set(donations.filter(d => d.ngo_id).map(d => d.ngo_id)).size;
    const utilization = totalNgos > 0 ? Math.round((activeNgos / totalNgos) * 100) : 0;

    // Success Rate (Delivered / All non-cancelled)
    const nonCancelled = donations.filter(d => d.status !== 'cancelled').length;
    const successRate = nonCancelled > 0 ? Math.round((delivered / nonCancelled) * 100) : 0;

    // Avg. Pickup Time (Proxy: created to updated for delivered)
    const deliveredItems = donations.filter(d => d.status === 'delivered');
    let avgHours = 0;
    if (deliveredItems.length > 0) {
      const totalHours = deliveredItems.reduce((acc, d) => {
        const diff = safeDate(d.updated_at).getTime() - safeDate(d.created_at).getTime();
        return acc + (diff / (1000 * 60 * 60));
      }, 0);
      avgHours = Number((totalHours / deliveredItems.length).toFixed(1));
    }
    const avgPickupTime = avgHours > 0 ? `${avgHours} Hours` : 'Fast Scan';

    // Donor Retention (Donors with > 1 donation / Total Donors)
    const donorCounts: Record<string, number> = {};
    donations.forEach(d => {
      donorCounts[d.donor_id] = (donorCounts[d.donor_id] || 0) + 1;
    });
    const uniqueDonors = Object.keys(donorCounts).length;
    const multiDonors = Object.values(donorCounts).filter(count => count > 1).length;
    const retentionRate = uniqueDonors > 0 ? Math.round((multiDonors / uniqueDonors) * 100) : 0;

    return {
      highestDay,
      mostDonated,
      efficiency: `${efficiency}%`,
      utilization: `${utilization}%`,
      successRate,
      avgPickupTime,
      retentionRate
    };
  }, [donations, users]);

  const generateReportPDF = () => {
    try {
      const doc = new jsPDF();
      
      // Header
      doc.setFontSize(22);
      doc.setTextColor(16, 185, 129); // Primary color
      doc.text("SafeBite Admin Report", 14, 22);
      
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(`Generated on: ${format(new Date(), 'PPpp')}`, 14, 30);
      doc.text(`Report Period: ${reportPeriod.toUpperCase()}`, 14, 35);
      
      // Stats Summary
      doc.setFontSize(14);
      doc.setTextColor(0);
      doc.text("System Impact Summary", 14, 50);
      
      autoTable(doc, {
        startY: 55,
        head: [['Metric', 'Value']],
        body: [
          ['Total Donations', stats.totalDonations],
          ['Meals Served', stats.mealsServed],
          ['Active Users', stats.totalUsers],
          ['Delivery Efficiency', dashboardAnalytics.efficiency],
          ['Hub Utilization', dashboardAnalytics.utilization],
          ['Peak Active Day', dashboardAnalytics.highestDay]
        ],
        theme: 'striped',
        headStyles: { fillStyle: 'solid', fillColor: [16, 185, 129] }
      });
      
      // Recent Donations
      doc.text("Recent Platform Activity", 14, (doc as any).lastAutoTable.finalY + 15);
      
      autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 20,
        head: [['Reference', 'Item', 'Donor', 'Status', 'Date']],
        body: donations.slice(0, 20).map(d => [
          `#${d.id.slice(0, 6)}`,
          d.title,
          d.donor?.full_name || 'Anonymous',
          d.status.toUpperCase(),
          format(safeDate(d.created_at), 'MMM dd, HH:mm')
        ]),
        theme: 'grid',
        headStyles: { fillStyle: 'solid', fillColor: [59, 130, 246] }
      });

      // Footer
      const pageCount = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text(`Page ${i} of ${pageCount} | SafeBite Internal Audit Console`, 14, doc.internal.pageSize.getHeight() - 10);
      }

      doc.save(`SafeBite_Impact_Report_${format(new Date(), 'yyyy-MM-dd')}.pdf`);
      toast.success("Impact PDF Generated Successfully");
    } catch (err) {
      console.error("PDF Gen Error:", err);
      toast.error("Failed to generate PDF report");
    }
  };

  const setupSubscriptions = () => {
    const donationSubscription = supabase
      .channel('admin-realtime')
      .on('postgres_changes', { event: '*', table: 'food_donations' }, () => {
        fetchDashboardData();
        toast.info("Live Update: Donation database synchronized", { duration: 1500 });
      })
      .on('postgres_changes', { event: '*', table: 'profiles' }, () => {
        fetchDashboardData();
        toast.info("Live Update: User directory synchronized", { duration: 1500 });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(donationSubscription);
    };
  };

  const handleBlockUser = async (user: UserProfile) => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_blocked: !user.is_blocked })
        .eq('id', user.id);

      if (error) throw error;
      
      toast.success(user.is_blocked ? 'User unblocked' : 'User blocked');
      setUsers(users.map(u => u.id === user.id ? { ...u, is_blocked: !user.is_blocked } : u));
      if (selectedUser?.id === user.id) setSelectedUser({ ...selectedUser, is_blocked: !selectedUser.is_blocked });
    } catch (error) {
      toast.error('Failed to update user status');
    }
  };

  const handleVerifyNgo = async (user: UserProfile) => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_verified: true })
        .eq('id', user.id);

      if (error) throw error;
      
      toast.success('NGO Hub Verified Successfully');
      setUsers(users.map(u => u.id === user.id ? { ...u, is_verified: true } : u));
    } catch (error) {
      toast.error('Failed to verify NGO');
    }
  };

  const [activeMarker, setActiveMarker] = useState<any>(null);

  const filteredDonations = useMemo(() => {
    return donations.filter(d => {
      const matchesSearch = String(d.title || '').toLowerCase().includes(String(searchQuery || '').toLowerCase()) ||
                          String(d.donor?.full_name || '').toLowerCase().includes(String(searchQuery || '').toLowerCase()) ||
                          String(d.id || '').toLowerCase().includes(String(searchQuery || '').toLowerCase());
      const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [donations, searchQuery, statusFilter]);

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const matchesSearch = String(u.full_name || '').toLowerCase().includes(String(searchQuery || '').toLowerCase()) ||
                          String(u.email || '').toLowerCase().includes(String(searchQuery || '').toLowerCase());
      const matchesRole = statusFilter === 'all' || 
                         (statusFilter === 'blocked' ? u.is_blocked : u.role === statusFilter);
      return matchesSearch && matchesRole;
    });
  }, [users, searchQuery, statusFilter]);

  return (
    <APIProvider apiKey={API_KEY} version="weekly">
      {loading && donations.length === 0 ? (
        <div className="flex items-center justify-center min-h-screen bg-gray-50">
          <div className="text-center space-y-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto" />
            <p className="text-sm font-black text-gray-400 uppercase tracking-widest">Initializing Secure Dashboard...</p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-screen bg-gray-50/50">
          <Tabs defaultValue="overview" className="flex w-full" onValueChange={setActiveTab}>
            {/* Sticky Sidebar Navigation */}
        <aside className="fixed inset-y-0 left-0 w-72 bg-white border-r border-gray-100 flex-col hidden lg:flex z-50">
          <div className="p-8">
            <div className="flex items-center gap-3 mb-10">
              <div className="bg-primary p-2.5 rounded-2xl shadow-lg shadow-primary/20">
                <LayoutDashboard className="text-white h-6 w-6" />
              </div>
              <h1 className="text-2xl font-black tracking-tighter text-gray-900 italic">Safe<span className="text-primary NOT-italic font-black">Bite</span></h1>
            </div>

            <nav className="space-y-1">
              <p className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em] mb-4 ml-4">Main Navigation</p>
              <TabsList className="bg-transparent border-none flex flex-col items-stretch space-y-2 h-auto w-full p-0">
                <TabsTrigger value="overview" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <TrendingUp className="mr-3 h-4 w-4" /> Overview
                </TabsTrigger>
                <TabsTrigger value="donations" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <Package className="mr-3 h-4 w-4" /> Item Audit
                </TabsTrigger>
                <TabsTrigger value="pending" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <Clock className="mr-3 h-4 w-4" /> Live Requests
                </TabsTrigger>
                <TabsTrigger value="users" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <Users className="mr-3 h-4 w-4" /> Stakeholders
                </TabsTrigger>
                <TabsTrigger value="verification" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <CheckSquare className="mr-3 h-4 w-4" /> NGO Queue
                </TabsTrigger>
                <TabsTrigger value="live-map" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <MapIcon className="mr-3 h-4 w-4" /> Ecosystem Map
                </TabsTrigger>
                <TabsTrigger value="reports" className="justify-start rounded-xl px-4 py-3 h-auto data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-gray-50 transition-all text-sm font-bold text-gray-500">
                  <FileText className="mr-3 h-4 w-4" /> Impact Logs
                </TabsTrigger>
              </TabsList>
            </nav>
          </div>

          <div className="mt-auto p-6 border-t border-gray-50 space-y-4">
            <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100">
              <div className="flex items-center gap-3 mb-3">
                <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-black text-xs border-2 border-white shadow-sm">
                  AD
                </div>
                <div>
                  <p className="text-xs font-black text-gray-900 leading-none mb-1">System Admin</p>
                  <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-tight">Access Level 5</p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={signOut} className="w-full justify-start text-red-500 hover:bg-red-50 rounded-xl h-9 text-xs font-bold gap-3 px-3">
                <LogOut size={14} /> Exit Console
              </Button>
            </div>
            <p className="text-center text-[9px] text-gray-300 font-bold uppercase tracking-widest">SafeBite Admin v1.4.2</p>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 lg:ml-72 flex flex-col">
          {/* Top Integrated Bar */}
          <header className="sticky top-0 bg-white/80 backdrop-blur-md border-b border-gray-100 z-40 px-6 py-4 flex items-center justify-between">
            <div className="lg:hidden flex items-center gap-2">
               <LayoutDashboard className="text-primary h-5 w-5" />
               <span className="font-black text-sm tracking-tighter italic">Safe<span className="text-primary not-italic font-black">Bite</span></span>
            </div>
            
            <div className="hidden lg:flex items-center gap-6">
               <div>
                  <h2 className="text-lg font-black text-gray-900 tracking-tight capitalize">{activeTab} Monitor</h2>
                  <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-widest">Real-time ecosystem auditing</p>
               </div>
               <div className="h-8 w-px bg-gray-100" />
               <div className="bg-gray-50 p-1 rounded-xl border border-gray-200 flex shadow-inner">
                {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                  <Button 
                    key={p}
                    variant={reportPeriod === p ? 'secondary' : 'ghost'} 
                    size="sm" 
                    onClick={() => setReportPeriod(p)}
                    className="rounded-lg h-7 px-4 text-[10px] font-black uppercase tracking-widest shadow-none transition-all"
                  >
                    {p}
                  </Button>
                ))}
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => { fetchDashboardData(); toast.info("Refreshing Live Data..."); }}
                className="rounded-xl h-9 border-dashed border-primary/20 text-primary font-black px-4 flex items-center gap-2 hover:bg-primary/5 transition-all"
              >
                <div className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                Live Sync
              </Button>
            </div>

            <div className="flex items-center gap-3">
              <Button variant="outline" size="sm" onClick={fetchDashboardData} className="h-9 rounded-xl text-[10px] font-black uppercase gap-2">
                <RefreshCcw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Sync
              </Button>
              <div className="h-8 w-px bg-gray-100 hidden lg:block" />
              <div className="flex items-center gap-2 bg-emerald-50 text-emerald-700 px-3 py-1.5 rounded-xl border border-emerald-100">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[9px] font-black uppercase tracking-widest">Live Engine</span>
              </div>
            </div>
          </header>

          <div className="p-6 md:p-10 space-y-10 max-w-7xl">
            {/* Quick Filter Bar */}
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row items-center gap-4">
              <div className="relative flex-1 group w-full">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                <Input 
                  placeholder="Search by name, email, or ID..." 
                  className="pl-12 h-12 bg-gray-50 border-none rounded-xl focus-visible:ring-2 focus-visible:ring-primary/20 transition-all font-medium"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="flex gap-2 w-full md:w-auto">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-full md:w-48 h-12 rounded-xl bg-gray-50 border-none font-bold">
                    <Filter className="mr-2 h-4 w-4" />
                    <SelectValue placeholder="All Stakeholders" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Every Role</SelectItem>
                    <SelectItem value="donor">Donors Only</SelectItem>
                    <SelectItem value="volunteer">Riders Only</SelectItem>
                    <SelectItem value="ngo">NGO Hubs</SelectItem>
                    <SelectItem value="admin">System Admins</SelectItem>
                    <SelectItem value="blocked">Restricted Accounts</SelectItem>
                  </SelectContent>
                </Select>
                <Button 
                  onClick={() => setUserViewMode(userViewMode === 'grid' ? 'table' : 'grid')}
                  variant="outline"
                  className="h-12 w-12 rounded-xl border-none bg-gray-50 hover:bg-gray-100"
                >
                  <RefreshCcw className={`h-4 w-4 ${userViewMode === 'table' ? 'rotate-90' : ''} transition-transform`} />
                </Button>
              </div>
            </div>

            {/* Impact Overview Grid (Simplified) */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {[
                { label: 'Total Posts', value: stats.totalDonations, icon: Package, color: 'emerald', tab: 'donations' },
                { label: 'Successful', value: stats.completedDonations, icon: CheckCircle2, color: 'blue', tab: 'donations' },
                { label: 'Active Riders', value: stats.activeVolunteers, icon: Truck, color: 'purple', tab: 'users', filter: 'volunteer' },
                { label: 'NGO Hubs', value: stats.totalNgos, icon: Building2, color: 'orange', tab: 'users', filter: 'ngo' },
                { label: 'Blocked', value: users.filter(u => u.is_blocked).length, icon: ShieldAlert, color: 'red', tab: 'users', filter: 'blocked' },
              ].map((item) => (
                <Card 
                  key={item.label} 
                  className="border-none shadow-sm bg-white rounded-3xl p-4 text-center hover:shadow-md transition-all cursor-pointer hover:bg-gray-50 group"
                  onClick={() => {
                    setActiveTab(item.tab);
                    if (item.filter) setStatusFilter(item.filter);
                    if (item.label === 'Blocked') {
                      setSearchQuery(''); 
                      // Actually Blocked is special, we don't have a Blocked filter in select but we could set one if we had it.
                      // For now just go to users.
                    }
                  }}
                >
                  <div className={`bg-${item.color}-50 w-10 h-10 rounded-xl flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform`}>
                    <item.icon size={18} className={`text-${item.color}-500`} />
                  </div>
                  <p className="text-2xl font-black text-gray-900 leading-none mb-1">{item.value}</p>
                  <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest leading-none">{item.label}</p>
                </Card>
              ))}
            </div>

            <TabsContent value="overview" key="tab-overview" className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-gray-900 italic">User <span className="text-primary not-italic">Directory</span></h3>
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-tight">Click on any user row for full details & logs</p>
                </div>
              </div>

              <Card className="border-none shadow-sm overflow-hidden rounded-3xl bg-white border border-gray-100">
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-gray-50 border-b text-[10px] uppercase tracking-[0.1em] text-muted-foreground font-black">
                        <th className="p-5">Stakeholder</th>
                        <th className="p-5">Communication</th>
                        <th className="p-5">Identity/Role</th>
                        <th className="p-5">Account Status</th>
                        <th className="p-5">Registered On</th>
                        <th className="p-5 text-right">Console</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.length > 0 ? (
                        filteredUsers.map((u) => (
                          <tr 
                            key={u.id} 
                            className={`border-b last:border-0 hover:bg-primary/5 transition-colors cursor-pointer group ${u.is_blocked ? 'bg-red-50/20 grayscale-[0.5]' : ''}`}
                            onClick={() => setSelectedUser(u)}
                          >
                            <td className="p-5">
                              <div className="flex items-center gap-4">
                                <div className="h-12 w-12 rounded-2xl bg-gray-100 flex items-center justify-center font-black text-primary text-lg shadow-inner overflow-hidden">
                                  {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : u.full_name?.charAt(0)}
                                </div>
                                <div className="flex flex-col">
                                  <span className="font-black text-sm text-gray-900 group-hover:text-primary transition-colors">{u.full_name}</span>
                                  <span className="text-[10px] font-bold text-muted-foreground tracking-tight">{u.id.substring(0, 8)}...</span>
                                </div>
                              </div>
                            </td>
                            <td className="p-5">
                              <div className="flex flex-col">
                                <span className="text-xs font-bold text-gray-700">{u.email}</span>
                                <span className="text-[10px] font-medium text-muted-foreground italic font-body">{u.phone || 'No phone set'}</span>
                              </div>
                            </td>
                            <td className="p-5">
                              <Badge variant="outline" className={`capitalize text-[9px] font-black tracking-widest px-2.5 py-0.5 rounded-lg ${
                                u.role === 'donor' ? 'bg-blue-50 text-blue-600 border-blue-100' :
                                u.role === 'volunteer' ? 'bg-indigo-50 text-indigo-600 border-indigo-100' :
                                u.role === 'ngo' ? 'bg-amber-50 text-amber-600 border-amber-100' :
                                'bg-purple-50 text-purple-600 border-purple-100'
                              }`}>
                                {u.role === 'volunteer' ? 'RIDER' : u.role?.toUpperCase()}
                              </Badge>
                            </td>
                            <td className="p-5">
                              <div className="flex items-center gap-2">
                                <div className={`w-2 h-2 rounded-full ${u.is_blocked ? 'bg-red-500' : 'bg-emerald-500'} animate-pulse`} />
                                <span className={`text-[10px] font-black uppercase tracking-widest ${u.is_blocked ? 'text-red-600' : 'text-emerald-600'}`}>
                                  {u.is_blocked ? 'Banned' : 'Active'}
                                </span>
                              </div>
                            </td>
                            <td className="p-5">
                              <span className="text-[11px] font-bold text-gray-500">{format(safeDate(u.created_at), 'MMM d, yyyy')}</span>
                            </td>
                            <td className="p-5 text-right">
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                className="h-9 w-9 rounded-xl hover:bg-primary/10 hover:text-primary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedUser(u);
                                }}
                              >
                                <ArrowUpRight size={16} />
                              </Button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-20 text-center">
                            <div className="max-w-xs mx-auto space-y-4">
                              <Search className="h-12 w-12 text-gray-200 mx-auto" />
                              <p className="text-sm font-black text-gray-400 uppercase tracking-widest italic">No matches found in the directory</p>
                              <Button variant="outline" size="sm" onClick={() => { setSearchQuery(''); setStatusFilter('all'); }} className="rounded-xl font-bold h-9 bg-gray-50">Reset Filters</Button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>

          <TabsContent value="donations" className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-full sm:w-96">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input 
                  placeholder="Filter by title, donor or ID..." 
                  className="pl-10 h-12 rounded-xl border-gray-200 shadow-sm focus:ring-primary/20"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-full sm:w-40 h-12 rounded-xl">
                    <Filter className="mr-2 h-4 w-4" />
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="available">Available</SelectItem>
                    <SelectItem value="claimed">Claimed</SelectItem>
                    <SelectItem value="picked_up">Picked Up</SelectItem>
                    <SelectItem value="delivered">Delivered</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
                <Button 
                  size="icon" 
                  variant="outline" 
                  className="h-12 w-12 rounded-xl"
                  onClick={generateReportPDF}
                >
                  <Download className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <Card className="border-none shadow-sm overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 border-b text-[11px] uppercase tracking-wider text-muted-foreground font-bold">
                      <th className="p-5 text-left">Reference</th>
                      <th className="p-5 text-left">Item Info</th>
                      <th className="p-5 text-left">Donor Profile</th>
                      <th className="p-5 text-left">Volunteer</th>
                      <th className="p-5 text-left">Status</th>
                      <th className="p-5 text-right">Activity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDonations.map((donation) => (
                      <tr 
                        key={donation.id} 
                        className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer group"
                        onClick={() => setSelectedDonation(donation)}
                      >
                        <td className="p-5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground font-bold uppercase">
                              #{String(donation.id || '').slice(0, 6)}
                            </span>
                            {donation.ngo_verified && (
                              <Badge className="bg-emerald-500 hover:bg-emerald-600 text-[9px] px-1 h-4">Verified</Badge>
                            )}
                          </div>
                        </td>
                        <td className="p-5">
                          <div className="flex flex-col">
                            <span className="font-bold text-sm text-gray-900 group-hover:text-primary transition-colors">{donation.title}</span>
                            <span className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                              <MapPin size={10} className="text-primary" /> {donation.location}
                            </span>
                          </div>
                        </td>
                        <td className="p-5">
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">{donation.donor?.full_name || 'Anonymous'}</span>
                            <span className="text-[10px] text-muted-foreground">{donation.donor?.phone || 'No phone'}</span>
                          </div>
                        </td>
                        <td className="p-5">
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">{donation.assigned_volunteer?.full_name || '-'}</span>
                            <span className="text-[10px] text-muted-foreground">{donation.assigned_volunteer?.phone || 'No assignment'}</span>
                          </div>
                        </td>
                        <td className="p-5">
                          <Badge 
                            variant="outline" 
                            className={`
                              capitalize text-[10px] font-bold px-2.5 py-0.5 rounded-full border-2
                              ${donation.status === 'delivered' ? 'border-emerald-100 bg-emerald-50 text-emerald-700' : ''}
                              ${donation.status === 'cancelled' ? 'border-red-100 bg-red-50 text-red-700' : ''}
                              ${donation.status === 'available' ? 'border-blue-100 bg-blue-50 text-blue-700' : ''}
                              ${['claimed', 'picked_up'].includes(donation.status) ? 'border-amber-100 bg-amber-50 text-amber-700' : ''}
                            `}
                          >
                            {String(donation.status || '').replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="p-5 text-right">
                          <div className="flex flex-col items-end">
                            <span className="text-xs font-bold text-gray-900">
                              {format(safeDate(donation.updated_at || donation.created_at), 'HH:mm')}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {format(safeDate(donation.updated_at || donation.created_at), 'MMM dd')}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="pending" className="space-y-4">
             <div className="flex items-center justify-between mb-2">
                <div>
                   <h3 className="text-xl font-bold text-gray-900">Priority Pending Queue</h3>
                   <p className="text-xs text-muted-foreground font-medium">Items currently needing coordination or transport.</p>
                </div>
                <Badge className="bg-amber-100 text-amber-700 border-amber-200">
                   {donations.filter(d => ['available', 'claimed', 'picked_up'].includes(d.status)).length} Live Tasks
                </Badge>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {donations.filter(d => ['available', 'claimed', 'picked_up'].includes(d.status)).map((donation) => (
                  <Card key={`pending-${donation.id}`} className="border-none shadow-sm hover:shadow-xl transition-all group overflow-hidden bg-white border-l-4 border-l-amber-400">
                    <CardHeader className="pb-3">
                       <div className="flex justify-between items-start mb-2">
                          <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest font-black">#{String(donation.id || '').slice(0,8)}</span>
                          <Badge variant="secondary" className="text-[8px] font-black uppercase tracking-widest">
                             {donation.status === 'available' ? 'UNCLAIMED' : String(donation.status || '').replace('_', ' ')}
                          </Badge>
                       </div>
                       <CardTitle className="text-base group-hover:text-primary transition-colors">{donation.title}</CardTitle>
                       <div className="flex items-center gap-1.5 mt-1">
                          <MapPin size={12} className="text-primary" />
                          <span className="text-[10px] font-bold text-muted-foreground truncate">{donation.location}</span>
                       </div>
                    </CardHeader>
                    <CardContent className="space-y-4 pb-6">
                       <div className="grid grid-cols-2 gap-4">
                          <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                             <p className="text-[9px] text-muted-foreground font-black uppercase tracking-tighter mb-1">Quantity</p>
                             <p className="text-sm font-black text-gray-900">{donation.quantity} Servings</p>
                          </div>
                          <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                             <p className="text-[9px] text-muted-foreground font-black uppercase tracking-tighter mb-1">Time Age</p>
                             <p className="text-sm font-black text-amber-600">{format(safeDate(donation.created_at), 'HH:mm')}</p>
                          </div>
                       </div>
                       
                       <div className="space-y-2">
                          <div className="flex items-center justify-between text-[10px]">
                             <span className="text-muted-foreground font-bold uppercase">Assigned Rider</span>
                             <span className="font-black text-primary truncate max-w-[120px]">{donation.assigned_volunteer?.full_name || 'PENDING_MATCH'}</span>
                          </div>
                          <div className="w-full h-1 bg-gray-100 rounded-full overflow-hidden">
                             <div 
                                className={`h-full transition-all duration-1000 ${
                                   donation.status === 'available' ? 'bg-amber-400 w-1/4' : 
                                   donation.status === 'claimed' ? 'bg-blue-400 w-2/4' : 
                                   donation.status === 'picked_up' ? 'bg-primary w-3/4' : 'w-0'
                                }`} 
                             />
                          </div>
                       </div>
                    </CardContent>
                    <CardFooter className="pt-0">
                       <Button 
                         className="w-full rounded-xl font-black uppercase text-[10px] tracking-widest h-10 shadow-none border-none bg-primary/5 text-primary hover:bg-primary/20"
                         onClick={() => setSelectedDonation(donation)}
                       >
                         Manage Lifecycle
                       </Button>
                    </CardFooter>
                  </Card>
                ))}
                {donations.filter(d => ['available', 'claimed', 'picked_up'].includes(d.status)).length === 0 && (
                   <div className="col-span-full py-20 text-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
                      <Package className="h-12 w-12 text-gray-200 mx-auto mb-4" />
                      <h4 className="text-lg font-bold text-gray-400">Queue is empty</h4>
                      <p className="text-sm text-gray-400">All current donations are in terminal states.</p>
                   </div>
                )}
             </div>
          </TabsContent>

          <TabsContent value="users" className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-2">
               <Card className="border-none shadow-sm bg-blue-50/50">
                  <CardContent className="p-4 flex items-center gap-4">
                     <div className="bg-blue-100 p-2.5 rounded-xl text-blue-600"><Heart size={20} className="fill-blue-600" /></div>
                     <div>
                        <p className="text-[10px] text-blue-600 font-black uppercase tracking-widest">Donors</p>
                        <p className="text-xl font-black text-blue-900">{users.filter(u => u.role === 'donor').length}</p>
                     </div>
                  </CardContent>
               </Card>
               <Card className="border-none shadow-sm bg-orange-50/50">
                  <CardContent className="p-4 flex items-center gap-4">
                     <div className="bg-orange-100 p-2.5 rounded-xl text-orange-600"><Building2 size={20} className="fill-orange-600" /></div>
                     <div>
                        <p className="text-[10px] text-orange-600 font-black uppercase tracking-widest">NGOs</p>
                        <p className="text-xl font-black text-orange-900">{users.filter(u => u.role === 'ngo').length}</p>
                     </div>
                  </CardContent>
               </Card>
               <Card className="border-none shadow-sm bg-emerald-50/50">
                  <CardContent className="p-4 flex items-center gap-4">
                     <div className="bg-emerald-100 p-2.5 rounded-xl text-emerald-600"><Truck size={20} className="fill-emerald-600" /></div>
                     <div>
                        <p className="text-[10px] text-emerald-600 font-black uppercase tracking-widest">Riders</p>
                        <p className="text-xl font-black text-emerald-900">{users.filter(u => u.role === 'volunteer').length}</p>
                     </div>
                  </CardContent>
               </Card>
               <Card className="border-none shadow-sm bg-red-50/50">
                  <CardContent className="p-4 flex items-center gap-4">
                     <div className="bg-red-100 p-2.5 rounded-xl text-red-600"><ShieldCheck size={20} className="fill-red-600" /></div>
                     <div>
                        <p className="text-[10px] text-red-600 font-black uppercase tracking-widest">Admins</p>
                        <p className="text-xl font-black text-red-900">{users.filter(u => String(u.role || '').toLowerCase() === 'admin').length}</p>
                     </div>
                  </CardContent>
               </Card>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-96">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input 
                    placeholder="Search by name, email or phone..." 
                    className="pl-10 h-11 rounded-xl"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="bg-white border rounded-xl p-1 flex shadow-sm h-11">
                  <Button 
                    variant={userViewMode === 'grid' ? 'secondary' : 'ghost'} 
                    size="icon" 
                    onClick={() => setUserViewMode('grid')}
                    className="h-9 w-9 rounded-lg"
                  >
                    <BarChart3 className="h-4 w-4" />
                  </Button>
                  <Button 
                    variant={userViewMode === 'table' ? 'secondary' : 'ghost'} 
                    size="icon" 
                    onClick={() => setUserViewMode('table')}
                    className="h-9 w-9 rounded-lg"
                  >
                    <MoreVertical className="h-4 w-4 rotate-90" />
                  </Button>
                </div>
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-48 h-11 rounded-xl">
                  <Filter className="mr-2 h-4 w-4" />
                  <SelectValue placeholder="All Stakeholders" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Every Role</SelectItem>
                  <SelectItem value="donor">Donors Only</SelectItem>
                  <SelectItem value="volunteer">Riders Only</SelectItem>
                  <SelectItem value="ngo">NGO Hubs</SelectItem>
                  <SelectItem value="admin">System Admins</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {userViewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredUsers.map((u) => (
                  <Card 
                    key={u.id} 
                    className={`border-none shadow-sm transition-all hover:translate-y-[-4px] hover:shadow-xl group relative overflow-hidden cursor-pointer ${u.is_blocked ? 'opacity-70 bg-red-50/20 grayscale' : ''}`}
                    onClick={() => setSelectedUser(u)}
                  >
                    <div className={`absolute top-0 right-0 p-3 ${u.is_blocked ? 'text-red-500' : 'text-emerald-500 opacity-50 group-hover:opacity-100'}`}>
                      {u.is_blocked ? <ShieldAlert size={18} /> : <ShieldCheck size={18} />}
                    </div>
                    <CardHeader className="flex flex-row items-center gap-4">
                      <div className="h-14 w-14 rounded-2xl bg-gray-100 flex items-center justify-center text-primary font-black text-2xl group-hover:bg-primary/10 transition-colors shadow-inner overflow-hidden">
                        {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : u.full_name?.charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <CardTitle className="text-base truncate group-hover:text-primary transition-colors">{u.full_name}</CardTitle>
                        <CardDescription className="truncate text-xs">{u.email}</CardDescription>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 pb-6">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground font-medium uppercase tracking-widest text-[9px]">Identity</span>
                        <Badge variant="secondary" className="font-bold px-3 uppercase text-[9px]">{u.role === 'volunteer' ? 'Rider' : u.role}</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        {u.role === 'volunteer' && (
                          <div className="p-2 bg-gray-50 rounded-xl flex flex-col items-center justify-center">
                            <p className="text-[8px] text-muted-foreground font-black uppercase">Delivered</p>
                            <p className="text-xs font-black text-emerald-600">{donations.filter(d => d.assigned_volunteer_id === u.id && d.status === 'delivered').length}</p>
                          </div>
                        )}
                        {u.role === 'donor' && (
                          <div className="p-2 bg-gray-50 rounded-xl flex flex-col items-center justify-center">
                            <p className="text-[8px] text-muted-foreground font-black uppercase">Shared</p>
                            <p className="text-xs font-black text-blue-600">{donations.filter(d => d.donor_id === u.id).length}</p>
                          </div>
                        )}
                        <div className="p-2 bg-gray-50 rounded-xl flex flex-col items-center justify-center">
                          <p className="text-[8px] text-muted-foreground font-black uppercase">Status</p>
                          <p className={`text-[10px] font-black ${u.is_blocked ? 'text-red-600' : 'text-emerald-600'}`}>{u.is_blocked ? 'BLOCKED' : 'ACTIVE'}</p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2 pt-2">
                        {u.role === 'volunteer' && donations.some(d => d.assigned_volunteer_id === u.id && d.status === 'picked_up') && (
                          <Button 
                            className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] font-black h-8 rounded-lg uppercase tracking-widest border-none shadow-sm"
                            onClick={(e) => {
                               e.stopPropagation();
                               const active = donations.find(d => d.assigned_volunteer_id === u.id && d.status === 'picked_up');
                               if (active) window.open(`/volunteer/tracking?donation=${active.id}`, '_blank');
                            }}
                          >
                            Track Rider
                          </Button>
                        )}
                        <Button 
                          variant="ghost" 
                          className="flex-1 text-[10px] font-black h-8 rounded-lg uppercase tracking-widest border border-dashed hover:bg-muted"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedUser(u);
                          }}
                        >
                          Details
                        </Button>
                        <Button 
                          variant="outline"
                          size="icon"
                          className={`h-8 w-8 rounded-lg ${u.is_blocked ? 'bg-red-50 text-red-500 border-red-100' : 'text-muted-foreground'}`}
                          onClick={(e) => {
                             e.stopPropagation();
                             handleBlockUser(u);
                          }}
                        >
                           {u.is_blocked ? <Unlock size={14} /> : <Ban size={14} />}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="border-none shadow-sm overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-gray-50 border-b text-[11px] uppercase tracking-wider text-muted-foreground font-bold">
                        <th className="p-5">User</th>
                        <th className="p-5">Contact</th>
                        <th className="p-5">Role</th>
                        <th className="p-5">Status</th>
                        <th className="p-5">Joined</th>
                        <th className="p-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => (
                        <tr 
                          key={u.id} 
                          className={`border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer group ${u.is_blocked ? 'bg-red-50/10' : ''}`}
                          onClick={() => setSelectedUser(u)}
                        >
                          <td className="p-5">
                            <div className="flex items-center gap-3">
                              <div className="h-10 w-10 rounded-xl bg-gray-100 flex items-center justify-center font-bold text-primary">
                                {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : u.full_name?.charAt(0)}
                              </div>
                              <div className="flex flex-col">
                                <span className="font-bold text-sm text-gray-900 group-hover:text-primary">{u.full_name}</span>
                                <span className="text-[10px] text-muted-foreground">{u.email}</span>
                              </div>
                            </div>
                          </td>
                          <td className="p-5">
                            <span className="text-sm font-medium">{u.phone || 'N/A'}</span>
                          </td>
                          <td className="p-5">
                            <Badge variant="outline" className="capitalize text-[10px] font-bold">
                              {u.role === 'volunteer' ? 'Rider' : u.role}
                            </Badge>
                          </td>
                          <td className="p-5">
                            <Badge className={u.is_blocked ? 'bg-red-100 text-red-600 border-none' : 'bg-emerald-100 text-emerald-600 border-none'}>
                              {u.is_blocked ? 'Blocked' : 'Active'}
                            </Badge>
                          </td>
                          <td className="p-5">
                            <span className="text-xs text-muted-foreground">{format(safeDate(u.created_at), 'MMM dd, yyyy')}</span>
                          </td>
                          <td className="p-5 text-right">
                             <div className="flex items-center justify-end gap-2">
                               {u.role === 'volunteer' && donations.some(d => d.assigned_volunteer_id === u.id && d.status === 'picked_up') && (
                                 <Button 
                                   variant="outline" 
                                   size="sm" 
                                   className="h-8 text-[10px] font-black border-emerald-200 text-emerald-600 hover:bg-emerald-50"
                                   onClick={(e) => {
                                      e.stopPropagation();
                                      const active = donations.find(d => d.assigned_volunteer_id === u.id && d.status === 'picked_up');
                                      if (active) window.open(`/volunteer/tracking?donation=${active.id}`, '_blank');
                                   }}
                                 >
                                   TRACK
                                 </Button>
                               )}
                               <Button 
                                 variant="outline" 
                                 size="icon" 
                                 className={`h-8 w-8 rounded-lg ${u.is_blocked ? 'bg-red-50 text-red-500 border-red-100' : 'text-muted-foreground'}`}
                                 onClick={(e) => {
                                    e.stopPropagation();
                                    handleBlockUser(u);
                                 }}
                               >
                                 {u.is_blocked ? <Unlock size={14} /> : <Ban size={14} />}
                               </Button>
                               <Button 
                                 variant="ghost" 
                                 size="icon" 
                                 className="h-8 w-8 p-0 rounded-full"
                                 onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedUser(u);
                                 }}
                               >
                                 <Eye className="h-4 w-4" />
                               </Button>
                             </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="verification" className="space-y-6">
             <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-gray-900">NGO Verification Queue</h3>
                  <p className="text-xs text-muted-foreground font-medium">Review and approve new NGO hub registrations.</p>
                </div>
                <Badge className="bg-orange-100 text-orange-700">
                   {users.filter(u => u.role === 'ngo' && !u.is_verified).length} Pending
                </Badge>
             </div>
             
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {users.filter(u => u.role === 'ngo' && !u.is_verified).map((ngo) => (
                   <Card key={`verify-${ngo.id}`} className="border-none shadow-sm hover:shadow-md transition-all overflow-hidden bg-white">
                      <CardHeader className="bg-gray-50/50 border-b pb-4">
                         <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center font-bold">
                               {ngo.full_name?.charAt(0)}
                            </div>
                            <div>
                               <CardTitle className="text-base">{ngo.full_name}</CardTitle>
                               <CardDescription className="text-[10px]">{ngo.email}</CardDescription>
                            </div>
                         </div>
                      </CardHeader>
                      <CardContent className="p-5 space-y-4">
                         <div className="space-y-2">
                            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Registration Details</p>
                            <div className="grid grid-cols-2 gap-4 text-xs">
                               <div className="flex flex-col">
                                  <span className="text-muted-foreground font-medium">Applied On</span>
                                  <span className="font-bold text-gray-900">{format(safeDate(ngo.created_at), 'MMM dd, yyyy')}</span>
                               </div>
                               <div className="flex flex-col">
                                  <span className="text-muted-foreground font-medium">Contact</span>
                                  <span className="font-bold text-gray-900">{ngo.phone || 'N/A'}</span>
                               </div>
                            </div>
                         </div>

                         <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 flex items-start gap-3">
                            <AlertTriangle size={14} className="text-blue-600 mt-0.5" />
                            <p className="text-[10px] text-blue-700 font-medium">Ensure credentials and physical premises are verified before approving.</p>
                         </div>
                      </CardContent>
                      <CardFooter className="bg-gray-50/50 border-t p-3 flex gap-2">
                         <Button variant="ghost" className="flex-1 rounded-lg text-[10px] font-black uppercase h-9" onClick={() => handleBlockUser(ngo)}>Reject</Button>
                         <Button className="flex-1 rounded-lg text-[10px] font-black uppercase h-9 bg-emerald-500 hover:bg-emerald-600 shadow-none text-white font-bold" onClick={() => handleVerifyNgo(ngo)}>Approve Hub</Button>
                      </CardFooter>
                   </Card>
                ))}
                {users.filter(u => u.role === 'ngo' && !u.is_verified).length === 0 && (
                   <div className="col-span-full py-20 text-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
                      <CheckCircle2 className="h-12 w-12 text-emerald-200 mx-auto mb-4" />
                      <h4 className="text-lg font-bold text-gray-400">Queue is Clear</h4>
                      <p className="text-sm text-gray-400">All registered NGO hubs have been verified.</p>
                   </div>
                )}
             </div>
          </TabsContent>

          <TabsContent value="live-map" className="space-y-4">
             <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-gray-900">Live Ecosystem Monitoring</h3>
                  <p className="text-xs text-muted-foreground font-medium">Real-time visualization of donors, riders, and distribution hubs.</p>
                </div>
                <div className="flex items-center gap-4 text-[10px] font-black uppercase tracking-widest bg-white px-4 py-2 rounded-xl shadow-sm border">
                   <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-emerald-500" /> Donors</div>
                   <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-blue-500" /> Riders</div>
                   <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-orange-500" /> Hubs</div>
                </div>
             </div>

             <div className="h-[600px] bg-white rounded-3xl overflow-hidden border shadow-inner relative">
                {!hasValidMapsKey ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-gray-50 z-10 p-8 text-center">
                    <div className="max-w-md space-y-4">
                      <div className="bg-amber-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6">
                        <MapIcon className="text-amber-600 h-8 w-8" />
                      </div>
                      <h4 className="text-xl font-black text-gray-900">Google Maps API Key Required</h4>
                      <p className="text-sm text-muted-foreground font-medium">To enable live monitoring, please add your Google Maps API key to the project secrets.</p>
                      <div className="bg-white p-4 rounded-2xl border border-dashed text-left space-y-2">
                        <p className="text-[10px] font-black uppercase text-primary">Instructions</p>
                        <ol className="text-[11px] space-y-1 font-medium list-decimal list-inside text-gray-600">
                          <li>Go to Settings (Gear icon)</li>
                          <li>Open Secrets</li>
                          <li>Add <code className="bg-gray-100 px-1 py-0.5 rounded">GOOGLE_MAPS_PLATFORM_KEY</code></li>
                        </ol>
                      </div>
                    </div>
                  </div>
                ) : (
                    <Map
                      defaultCenter={{ lat: 24.8607, lng: 67.0011 }}
                      defaultZoom={12}
                      mapId="ADMIN_MONITOR_MAP"
                      className="h-full w-full"
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    >
                       <div className="absolute top-4 left-4 bg-white/90 backdrop-blur-md p-4 rounded-2xl shadow-xl border z-20 max-w-[200px] pointer-events-none">
                          <p className="text-[10px] font-black uppercase text-primary mb-2">Live Tracking Active</p>
                          <p className="text-[11px] font-medium text-gray-600 leading-tight">Admin can track riders live as they move with donations. Red pins show pick-up points.</p>
                       </div>

                       {users.filter(u => u.role === 'ngo').map(ngo => (
                         <AdvancedMarker 
                           key={ngo.id} 
                           position={typeof ngo.location === 'object' ? (ngo.location as any) : { lat: 24.86 + (Math.random() - 0.5) * 0.1, lng: 67.00 + (Math.random() - 0.5) * 0.1 }}
                           onClick={() => setActiveMarker(ngo)}
                         >
                           <Pin background="#f59e0b" glyphColor="#fff" borderColor="#d97706" />
                         </AdvancedMarker>
                       ))}
                       
                       {users.filter(u => u.role === 'volunteer').map(rider => (
                         <AdvancedMarker 
                           key={rider.id} 
                           position={typeof rider.location === 'object' ? (rider.location as any) : { lat: 24.86 + (Math.random() - 0.5) * 0.1, lng: 67.00 + (Math.random() - 0.5) * 0.1 }}
                           onClick={() => setActiveMarker(rider)}
                         >
                           <Pin background="#3b82f6" glyphColor="#fff" borderColor="#2563eb" />
                         </AdvancedMarker>
                       ))}

                       {donations.filter(d => d.status === 'available').map(donation => (
                         <AdvancedMarker 
                           key={donation.id} 
                           position={{ lat: 24.86 + (Math.random() - 0.5) * 0.1, lng: 67.00 + (Math.random() - 0.5) * 0.1 }}
                           onClick={() => setActiveMarker(donation)}
                         >
                           <Pin background="#10b981" glyphColor="#fff" borderColor="#059669" />
                         </AdvancedMarker>
                       ))}

                       {activeMarker && (
                         <InfoWindow
                           position={typeof activeMarker.location === 'object' ? (activeMarker.location as any) : { lat: 24.86, lng: 67.00 }}
                           onCloseClick={() => setActiveMarker(null)}
                         >
                           <div className="p-1 min-w-[120px]">
                             <p className="text-xs font-black text-gray-900">{activeMarker.full_name || activeMarker.title}</p>
                             <p className="text-[10px] text-muted-foreground uppercase font-bold">{activeMarker.role || activeMarker.status}</p>
                           </div>
                         </InfoWindow>
                       )}
                    </Map>
                )}
             </div>
          </TabsContent>

          <TabsContent value="reports" className="space-y-6">
             <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-2">
                <Card className="border-none shadow-sm bg-primary/5">
                   <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-black uppercase tracking-widest text-primary">Donor Activity</CardTitle>
                   </CardHeader>
                   <CardContent>
                      <div className="text-2xl font-black">{donations.length} Posts</div>
                      <p className="text-[10px] text-muted-foreground font-medium">New listings today: {donations.filter(d => isWithinInterval(safeDate(d.created_at), { start: startOfDay(safeDate()), end: endOfDay(safeDate()) })).length}</p>
                   </CardContent>
                </Card>
                <Card className="border-none shadow-sm bg-blue-50/50">
                   <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-black uppercase tracking-widest text-blue-600">Rider Activity</CardTitle>
                   </CardHeader>
                   <CardContent>
                      <div className="text-2xl font-black text-blue-900">{donations.filter(d => d.assigned_volunteer_id).length} Pickups</div>
                      <p className="text-[10px] text-blue-600 font-medium">Deliveries this week: {donations.filter(d => d.status === 'delivered' && isWithinInterval(safeDate(d.updated_at), { start: startOfWeek(safeDate()), end: safeDate() })).length}</p>
                   </CardContent>
                </Card>
                <Card className="border-none shadow-sm bg-orange-50/50">
                   <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-black uppercase tracking-widest text-orange-600">NGO Claims</CardTitle>
                   </CardHeader>
                   <CardContent>
                      <div className="text-2xl font-black text-orange-900">{donations.filter(d => d.ngo_id).length} Claims</div>
                      <p className="text-[10px] text-orange-600 font-medium">Active distribution hubs: {stats.totalNgos}</p>
                   </CardContent>
                </Card>
             </div>

             <Card className="border-none shadow-sm overflow-hidden bg-white">
                <CardHeader className="bg-gray-50/50 border-b">
                   <div className="flex items-center justify-between">
                      <div>
                        <CardTitle>Master Audit Log</CardTitle>
                        <CardDescription>Detailed chronological trail of every platform action.</CardDescription>
                      </div>
                      <Button variant="outline" className="rounded-xl font-bold gap-2" onClick={generateReportPDF}>
                        <Download className="h-4 w-4" /> Download Full Log
                      </Button>
                   </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-muted/30 border-b text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          <th className="p-4">Timestamp</th>
                          <th className="p-4">Actor</th>
                          <th className="p-4">Action Role</th>
                          <th className="p-4">Interaction</th>
                          <th className="p-4">Current Status</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs">
                        {donations.slice(0, 30).map((d) => (
                          <tr key={`log-${d.id}`} className="border-b hover:bg-muted/10 transition-colors cursor-pointer group" onClick={() => setSelectedDonation(d)}>
                            <td className="p-4 font-mono text-[10px]">{format(safeDate(d.updated_at || d.created_at), 'MMM dd, HH:mm')}</td>
                            <td className="p-4">
                              <div className="flex items-center gap-2">
                                <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-black">{String(d.donor?.full_name || 'U').charAt(0)}</div>
                                <div>
                                  <p className="font-bold">{d.donor?.full_name || 'Anonymous'}</p>
                                  <p className="text-[9px] text-muted-foreground uppercase">UID: {String(d.donor_id || '').slice(0,5)}</p>
                                </div>
                              </div>
                            </td>
                            <td className="p-4">
                               <Badge variant="outline" className="text-[9px] font-black">DONOR</Badge>
                            </td>
                            <td className="p-4">
                               <p className="font-medium text-gray-700">Request for <span className="font-bold text-primary">"{d.title}"</span> ({d.quantity} servings) from <span className="font-bold">{d.location}</span></p>
                            </td>
                            <td className="p-4">
                               <Badge className={`${d.status === 'delivered' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'} border-none text-[9px] uppercase font-black`}>{d.status}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
             </Card>
             
             <Card className="border-none shadow-sm overflow-hidden bg-white mt-6">
                <CardHeader className="bg-gray-50/50 border-b">
                   <CardTitle>Impact Analytics Summary</CardTitle>
                </CardHeader>
                <CardContent className="p-8">
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                      <div className="space-y-6">
                         <h3 className="text-lg font-bold flex items-center gap-2">
                           <BarChart3 className="text-primary" /> Performance metrics
                         </h3>
                         <div className="space-y-4">
                            <div className="space-y-1">
                               <div className="flex justify-between text-sm font-medium">
                                  <span>Delivery Success Rate</span>
                                  <span className="text-emerald-600 font-bold">{dashboardAnalytics.successRate}%</span>
                               </div>
                               <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-emerald-500 transition-all duration-1000" style={{ width: `${dashboardAnalytics.successRate}%` }} />
                               </div>
                            </div>
                            <div className="space-y-1">
                               <div className="flex justify-between text-sm font-medium">
                                  <span>Avg. Pickup Time</span>
                                  <span className="text-blue-600 font-bold">{dashboardAnalytics.avgPickupTime}</span>
                               </div>
                               <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-blue-500 transition-all duration-1000" style={{ width: `65%` }} />
                               </div>
                            </div>
                            <div className="space-y-1">
                               <div className="flex justify-between text-sm font-medium">
                                  <span>Donor Retention</span>
                                  <span className="text-amber-600 font-bold">{dashboardAnalytics.retentionRate}%</span>
                               </div>
                               <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-amber-500 transition-all duration-1000" style={{ width: `${dashboardAnalytics.retentionRate}%` }} />
                               </div>
                            </div>
                         </div>
                      </div>

                      <div className="bg-gray-50 p-6 rounded-[2rem] border border-gray-100 space-y-4">
                         <h3 className="font-bold flex items-center gap-2">
                           <TrendingUp className="text-emerald-500 h-5 w-5" /> Summary Insights
                         </h3>
                         <ul className="space-y-3">
                            {[
                              { label: 'Highest Active Day', value: dashboardAnalytics.highestDay },
                              { label: 'Most Donated Category', value: dashboardAnalytics.mostDonated },
                              { label: 'Volunteer Efficiency', value: dashboardAnalytics.efficiency },
                              { label: 'Hub Utilization', value: dashboardAnalytics.utilization }
                            ].map(item => (
                              <li key={item.label} className="flex justify-between items-center text-sm">
                                 <span className="text-muted-foreground">{item.label}</span>
                                 <span className="font-bold text-gray-900">{item.value}</span>
                              </li>
                            ))}
                         </ul>
                         <Button 
                           onClick={generateReportPDF}
                           className="w-full mt-4 rounded-xl font-bold bg-primary/10 text-primary hover:bg-primary/20 transition-colors border-none shadow-none"
                         >
                           Download Detailed PDF
                         </Button>
                      </div>
                   </div>
                </CardContent>
             </Card>
          </TabsContent>
          </div>
        </main>

      {/* Detail Dialogs */}
      <Dialog open={!!selectedUser} onOpenChange={(open) => !open && setSelectedUser(null)}>
        <DialogContent className="max-w-4xl rounded-[2.5rem] p-0 overflow-hidden border-none shadow-2xl">
          {selectedUser && (
            <div className="flex flex-col md:flex-row h-full max-h-[90vh]">
              {/* Left Side: Identity */}
              <div className="w-full md:w-80 bg-gray-50 p-8 border-r border-gray-100 space-y-8 overflow-y-auto">
                <div className="text-center space-y-4">
                  <div className="h-32 w-32 rounded-3xl bg-white flex items-center justify-center font-black text-primary text-5xl shadow-xl mx-auto border-4 border-white overflow-hidden">
                    {selectedUser.avatar_url ? <img src={selectedUser.avatar_url} alt="" className="w-full h-full object-cover" /> : selectedUser.full_name?.charAt(0)}
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-gray-900 tracking-tighter">{selectedUser.full_name}</h3>
                    <p className="text-xs text-muted-foreground font-bold tracking-tight">{selectedUser.email}</p>
                  </div>
                  <Badge variant="outline" className="px-4 py-1 rounded-full bg-white font-black uppercase text-[10px] tracking-widest text-primary border-primary/20">
                    {selectedUser.role === 'volunteer' ? 'RIDER' : selectedUser.role?.toUpperCase()}
                  </Badge>
                </div>

                <div className="space-y-4">
                  <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                    <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Account ID</p>
                    <p className="text-xs font-mono font-bold text-gray-600 break-all">{selectedUser.id}</p>
                  </div>
                  <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                    <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Contact Phone</p>
                    <p className="text-xs font-bold text-gray-900">{selectedUser.phone || 'Not provided'}</p>
                  </div>
                  <div className="bg-white p-4 rounded-2xl shadow-sm space-y-1">
                    <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Joined Platform</p>
                    <p className="text-xs font-bold text-gray-900">{format(safeDate(selectedUser.created_at), 'MMMM dd, yyyy')}</p>
                  </div>
                </div>

                <div className="pt-4 border-t border-dashed">
                  <Button 
                    className={`w-full rounded-2xl font-black uppercase tracking-widest h-12 ${selectedUser.is_blocked ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-red-500 hover:bg-red-600'} text-white shadow-lg transition-transform active:scale-95`}
                    onClick={() => handleBlockUser(selectedUser)}
                  >
                    {selectedUser.is_blocked ? <Unlock className="mr-2 h-4 w-4" /> : <Ban className="mr-2 h-4 w-4" />}
                    {selectedUser.is_blocked ? 'Unblock Access' : 'Restrict Account'}
                  </Button>
                </div>
              </div>

              {/* Right Side: Performance & History */}
              <div className="flex-1 bg-white p-8 overflow-y-auto space-y-8">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
                    <History className="text-primary h-4 w-4" /> Activity Snapshot
                  </h4>
                  <div className="bg-gray-100 p-1 rounded-xl border flex shadow-inner">
                    {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                      <Button 
                        key={r}
                        variant={userReportRange === r ? 'secondary' : 'ghost'} 
                        size="sm" 
                        onClick={() => setUserReportRange(r)}
                        className="rounded-lg h-7 px-3 text-[10px] font-black uppercase tracking-widest shadow-none"
                      >
                        {r}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div className="bg-gray-50 p-6 rounded-3xl text-center space-y-1 border border-gray-100">
                    <p className="text-3xl font-black text-gray-900">{userAnalytics.count}</p>
                    <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">Platform Ops</p>
                  </div>
                  <div className="bg-gray-50 p-6 rounded-3xl text-center space-y-1 border border-gray-100">
                    <p className="text-3xl font-black text-emerald-600">{userAnalytics.quantity}</p>
                    <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">Impact Units</p>
                  </div>
                  <div className="bg-gray-50 p-6 rounded-3xl text-center space-y-1 border border-gray-100">
                    <p className="text-3xl font-black text-amber-500">{userAnalytics.rating}</p>
                    <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">Trust Score</p>
                  </div>
                </div>

                <div className="h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={userAnalytics.trend}>
                      <defs>
                        <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.1}/>
                          <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 9, fontWeight: 700}} />
                      <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                      <Area type="monotone" dataKey="value" stroke="var(--color-primary)" fillOpacity={1} fill="url(#colorValue)" strokeWidth={3} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-4">
                  <h4 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
                    <Package className="text-primary h-4 w-4" /> Transaction Registry
                  </h4>
                          <div className="space-y-4">
                            {userActivities.length > 0 ? (
                              userActivities.slice(0, 10).map((act) => (
                                <div 
                                  key={act.id} 
                                  className="flex items-center justify-between p-4 bg-white rounded-2xl border border-gray-100 shadow-sm hover:border-primary/40 hover:shadow-md transition-all cursor-pointer group" 
                                  onClick={() => setSelectedDonation(act)}
                                >
                                  <div className="flex items-center gap-4">
                                    <div className="h-10 w-10 rounded-xl bg-primary/5 flex items-center justify-center text-primary font-black group-hover:bg-primary/10 transition-colors">
                                      {act.status === 'delivered' ? <CheckCircle2 size={18} /> : <Clock size={18} />}
                                    </div>
                                    <div>
                                      <p className="text-sm font-bold text-gray-900 group-hover:text-primary transition-colors">{act.title}</p>
                                      <p className="text-[10px] text-muted-foreground font-medium uppercase flex items-center gap-1">
                                        <Calendar size={10} /> {format(safeDate(act.created_at), 'MMM dd, yyyy HH:mm')}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex flex-col items-end gap-1">
                                    <Badge variant="secondary" className="text-[9px] font-black uppercase tracking-widest">{act.status}</Badge>
                                    <span className="text-[9px] font-bold text-primary/60">{act.location}</span>
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="p-12 text-center bg-gray-50 rounded-3xl border-2 border-dashed border-gray-100">
                                <Package className="h-10 w-10 text-gray-200 mx-auto mb-2" />
                                <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest italic">No activity recorded for this user</p>
                              </div>
                            )}
                          </div>
                </div>
                
                {selectedUser.role === 'volunteer' && (
                  <div className="bg-blue-50 p-6 rounded-3xl border border-blue-100 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-widest text-blue-800 flex items-center gap-2">
                        <Truck size={16} /> Rider Live Status
                      </h4>
                      <Badge className="bg-blue-200 text-blue-800 border-none font-black text-[9px]">ONLINE</Badge>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-2 w-2 rounded-full bg-blue-500 animate-ping" />
                      <p className="text-xs font-medium text-blue-700">Currently active in South District region. Available for pickups.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedDonation} onOpenChange={(open) => !open && setSelectedDonation(null)}>
        <DialogContent key={`donation-dialog-${selectedDonation?.id || 'none'}`} className="max-w-2xl rounded-[2.5rem] p-0 overflow-hidden border-none shadow-2xl">
          <div className="bg-primary px-8 py-10 text-white relative">
            <div className="flex items-center gap-2 mb-3">
              <Badge variant="outline" className="font-mono text-[10px] text-white border-white/30">#{String(selectedDonation?.id || '').slice(0,8)}</Badge>
              <Badge className="bg-white text-primary hover:bg-white/90">{String(selectedDonation?.status || '').replace('_', ' ')}</Badge>
            </div>
            <DialogTitle className="text-3xl font-black">{selectedDonation?.title}</DialogTitle>
            <DialogDescription className="text-primary-foreground/70 text-sm mt-1">Donation Lifecycle & Distribution Trail</DialogDescription>
            <History className="absolute right-8 top-10 opacity-10 h-24 w-24" />
          </div>

          <div className="p-8 space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-6">
                <div className="space-y-3">
                  <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Transaction Anchor</h4>
                  <div className="bg-gray-50 p-5 rounded-[2rem] border border-gray-100 flex flex-col gap-4">
                    <div className="flex items-start gap-3">
                       <Calendar size={18} className="text-primary mt-0.5" />
                       <div>
                         <p className="text-[10px] text-muted-foreground font-bold uppercase">Initiated On</p>
                         <p className="text-sm font-bold text-gray-900">{selectedDonation && format(safeDate(selectedDonation.created_at), 'MMMM dd, yyyy HH:mm')}</p>
                       </div>
                    </div>
                    <div className="flex items-start gap-3">
                       <MapPin size={18} className="text-red-500 mt-0.5" />
                       <div>
                         <p className="text-[10px] text-muted-foreground font-bold uppercase">Source Location</p>
                         <p className="text-sm font-bold text-gray-900">{selectedDonation?.location}</p>
                       </div>
                    </div>
                    <div className="flex items-start gap-3">
                       <ShieldCheck size={18} className="text-emerald-500 mt-0.5" />
                       <div>
                         <p className="text-[10px] text-muted-foreground font-bold uppercase">Rider Handover Code</p>
                         <p className="text-sm font-black text-gray-900 tracking-widest font-mono bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-100">SB-{String(selectedDonation?.id || '').slice(0,6).toUpperCase()}</p>
                       </div>
                    </div>
                    <div className="flex items-start gap-3">
                       <Truck size={18} className="text-blue-500 mt-0.5" />
                       <div>
                         <p className="text-[10px] text-muted-foreground font-bold uppercase">Assigned Rider</p>
                         <p className="text-sm font-bold text-gray-900">{selectedDonation?.assigned_volunteer?.full_name || 'Awaiting Pickup'}</p>
                       </div>
                    </div>
                  </div>
                </div>

                {selectedDonation?.delivery_photo_url && (
                  <div className="space-y-3">
                    <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Delivery Proof</h4>
                    <div className="rounded-[2rem] overflow-hidden border border-gray-100 shadow-sm aspect-video">
                      <img 
                        src={`${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/delivery-photos/${selectedDonation.delivery_photo_url}`} 
                        alt="Delivery Proof" 
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Verification Metadata</h4>
                  <div className="flex items-center gap-2">
                    {selectedDonation?.ngo_verified ? (
                      <div className="flex items-center gap-2 text-emerald-600 font-bold text-xs bg-emerald-50 px-4 py-2.5 rounded-full border-2 border-emerald-100 italic">
                        <ShieldCheck size={16} /> Hub Audit Complete
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-amber-600 font-bold text-xs bg-amber-50 px-4 py-2.5 rounded-full border-2 border-amber-100 italic">
                        <Clock size={16} /> Pending Hub Audit
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                 <div className="space-y-3">
                    <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Stakeholder Registry</h4>
                    <div className="space-y-3">
                       <div className="flex items-center gap-3 p-4 bg-white rounded-[1.5rem] border shadow-sm hover:border-primary/30 transition-colors">
                          <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black">D</div>
                          <div className="flex-1">
                             <p className="text-[9px] text-muted-foreground font-black uppercase tracking-tighter">Origin Donor</p>
                             <p className="text-sm font-bold text-gray-900">{selectedDonation?.donor?.full_name}</p>
                          </div>
                          <Button variant="ghost" size="icon" className="rounded-full"><MoreVertical size={14} /></Button>
                       </div>
                       <div className="flex items-center gap-3 p-4 bg-white rounded-[1.5rem] border shadow-sm hover:border-primary/30 transition-colors">
                          <div className="h-10 w-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center font-black">N</div>
                          <div className="flex-1">
                             <p className="text-[9px] text-muted-foreground font-black uppercase tracking-tighter">Target Hub</p>
                             <p className="text-sm font-bold text-gray-900">{selectedDonation?.ngo?.full_name || 'General Access'}</p>
                          </div>
                          <Button variant="ghost" size="icon" className="rounded-full"><MoreVertical size={14} /></Button>
                       </div>
                    </div>
                 </div>
                 
                 <div className="space-y-3">
                    <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em]">Rider Notes</h4>
                    <p className="text-xs text-gray-600 leading-relaxed bg-muted/30 p-5 rounded-[1.5rem] border border-dashed font-medium">
                      "{selectedDonation?.notes || 'No operational notes provided for this transaction.'}"
                    </p>
                 </div>
              </div>
            </div>

            <div className="flex gap-3 border-t pt-8">
              <Button variant="outline" className="rounded-2xl font-black uppercase text-[10px] tracking-widest h-12 px-8" onClick={() => setSelectedDonation(null)}>Dismiss</Button>
              <Button className="rounded-2xl font-black uppercase text-[10px] tracking-widest h-12 flex-1 shadow-lg shadow-primary/30">Generate Audit Certificate</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* User Detail Dialog */}
      <Dialog open={!!selectedUser} onOpenChange={(open) => !open && setSelectedUser(null)}>
        <DialogContent key={`user-dialog-${selectedUser?.id || 'none'}`} className="max-w-2xl rounded-[3rem] p-0 border-none bg-white shadow-2xl overflow-hidden">
          <div className="bg-gray-50 border-b p-8">
            <div className="flex items-center gap-6">
              <div className="relative">
                <div className="h-24 w-24 rounded-[2rem] bg-white flex items-center justify-center text-primary font-black text-4xl shadow-sm border-2 border-white">
                  {selectedUser?.avatar_url ? <img src={selectedUser.avatar_url} alt="" className="w-full h-full object-cover rounded-[2rem]" /> : selectedUser?.full_name?.charAt(0)}
                </div>
                <div className={`absolute -bottom-1 -right-1 p-2 rounded-xl border-4 border-white ${selectedUser?.is_blocked ? 'bg-red-500' : 'bg-emerald-500'} text-white shadow-lg`}>
                  {selectedUser?.is_blocked ? <ShieldAlert size={14} /> : <ShieldCheck size={14} />}
                </div>
              </div>
              
              <div className="flex-1">
                <div className="flex items-center gap-2">
                   <DialogTitle className="text-2xl font-black text-gray-900">{selectedUser?.full_name}</DialogTitle>
                   <Badge variant="secondary" className="px-3 h-5 font-black uppercase text-[8px] tracking-widest rounded-full">{selectedUser?.role === 'volunteer' ? 'Rider' : selectedUser?.role}</Badge>
                </div>
                <p className="text-sm text-muted-foreground font-medium mt-0.5">{selectedUser?.email}</p>
                <div className="flex items-center gap-3 mt-3">
                   <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                      <Star size={10} className="fill-emerald-600" /> {userAnalytics.rating}
                   </div>
                   <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Member Since {selectedUser && format(safeDate(selectedUser.created_at), 'MMM yyyy')}</div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button 
                  variant={selectedUser?.is_blocked ? "outline" : "destructive"} 
                  size="sm"
                  className="rounded-xl font-bold text-[10px] uppercase h-9 px-4"
                  onClick={() => selectedUser && handleBlockUser(selectedUser)}
                >
                  {selectedUser?.is_blocked ? <Unlock size={14} className="mr-2" /> : <Ban size={14} className="mr-2" />}
                  {selectedUser?.is_blocked ? "Unblock" : "Block"}
                </Button>
                <Button variant="outline" size="sm" className="rounded-xl font-bold text-[10px] uppercase h-9 px-4" onClick={() => setSelectedUser(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>

          <Tabs defaultValue="profile" className="w-full">
            <TabsList className="w-full justify-start h-12 bg-transparent border-b rounded-none px-8 gap-6">
               <TabsTrigger value="profile" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-full px-0 font-bold text-xs">Overview</TabsTrigger>
               <TabsTrigger value="activity" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-full px-0 font-bold text-xs">Activity History</TabsTrigger>
               <TabsTrigger value="performance" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-full px-0 font-bold text-xs">Impact Reports</TabsTrigger>
            </TabsList>

            <div className="p-8 h-[400px] overflow-y-auto">
              <TabsContent value="profile" className="mt-0 space-y-6">
                <div className="grid grid-cols-2 gap-4">
                    <div className="p-5 bg-gray-50 rounded-[2rem] border border-gray-100 flex flex-col items-center justify-center gap-1">
                       <p className="text-[9px] text-muted-foreground font-black uppercase tracking-tighter">Total Lifecycle Volume</p>
                       <p className="text-2xl font-black text-primary">{userAnalytics.count}</p>
                    </div>
                    <div className="p-5 bg-gray-50 rounded-[2rem] border border-gray-100 flex flex-col items-center justify-center gap-1">
                       <p className="text-[9px] text-muted-foreground font-black uppercase tracking-tighter">Total Food Shared (Qty)</p>
                       <p className="text-2xl font-black text-primary">{userAnalytics.quantity}</p>
                    </div>
                </div>

                <div className="space-y-4">
                    <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-widest pl-2">System Metadata</h4>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between p-4 bg-white rounded-2xl border shadow-sm">
                           <div className="flex items-center gap-3">
                              <div className="bg-blue-50 p-2.5 rounded-xl"><Truck size={16} className="text-blue-500" /></div>
                              <span className="text-xs font-bold text-gray-700">Phone Verification</span>
                           </div>
                           <span className="text-xs font-bold font-mono">{selectedUser?.phone || 'NOT_FOUND'}</span>
                        </div>
                        <div className="flex items-center justify-between p-4 bg-white rounded-2xl border shadow-sm">
                           <div className="flex items-center gap-3">
                              <div className="bg-emerald-50 p-2.5 rounded-xl"><CheckCircle2 size={16} className="text-emerald-500" /></div>
                              <span className="text-xs font-bold text-gray-700">Account Validity</span>
                           </div>
                           <Badge className="bg-emerald-100 text-emerald-600 border-none text-[9px]">Production Active</Badge>
                        </div>
                    </div>
                </div>
              </TabsContent>

              <TabsContent value="activity" className="mt-0 space-y-4">
                <div className="relative pl-6 border-l-2 border-gray-100 space-y-8 py-2">
                  {userActivities.length > 0 ? (
                    userActivities.map((activity) => (
                      <div key={activity.id} className="relative">
                        <div className={`absolute -left-[31px] top-0 h-4 w-4 rounded-full border-2 border-white shadow-sm ${
                          activity.status === 'delivered' ? 'bg-emerald-500' : 
                          activity.status === 'cancelled' ? 'bg-red-500' : 'bg-primary'
                        }`} />
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black text-muted-foreground uppercase tracking-tighter">
                              {format(safeDate(activity.created_at), 'MMM dd, yyyy')} • {format(safeDate(activity.created_at), 'HH:mm')}
                            </span>
                            <Badge variant="outline" className="text-[8px] h-4 font-bold uppercase">{String(activity.status || '').replace('_', ' ')}</Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-gray-900">{activity.title}</p>
                            <span className="text-[10px] font-bold bg-primary/10 text-primary px-1.5 py-0.5 rounded-md">{activity.quantity} Servings</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground italic">
                            {selectedUser?.role === 'donor' && `Shared with ${activity.ngo?.full_name || 'Public'}`}
                            {selectedUser?.role === 'volunteer' && `Transported for ${activity.donor?.full_name || 'Donor'}`}
                            {selectedUser?.role === 'ngo' && `Received from ${activity.donor?.full_name || 'Donor'}`}
                          </p>
                          <div className="flex items-center gap-1 mt-1">
                             <MapPin size={10} className="text-muted-foreground" />
                             <span className="text-[9px] text-muted-foreground font-medium">{activity.location}</span>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center">
                      <History className="h-12 w-12 text-gray-200 mx-auto mb-4" />
                      <p className="text-xs font-bold text-muted-foreground capitalize">No recorded platform activity found</p>
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="performance" key="user-tab-performance" className="mt-0 space-y-6">
                <div className="space-y-2">
                   <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-widest pl-2">7-Day Engagement Trend</h4>
                   <div className="h-[200px] w-full bg-gray-50 rounded-[2rem] p-6 border border-gray-100">
                     <ResponsiveContainer width="100%" height="100%" id="user-trend-container">
                        <BarChart data={userAnalytics.trend || []}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 8, fontWeight: 700}} />
                          <Tooltip 
                            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px -2px rgb(0 0 0 / 0.1)' }}
                            cursor={{ fill: 'transparent' }}
                          />
                          <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} name="Transactions" />
                          <Bar dataKey="quantity" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Volume" />
                        </BarChart>
                     </ResponsiveContainer>
                   </div>
                 </div>

                <div className="bg-primary/5 p-6 rounded-[2rem] border border-primary/10">
                   <h5 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4 text-center">Audit Intelligence</h5>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <p className="text-[10px] text-muted-foreground font-bold uppercase">Consistency</p>
                        <p className="text-sm font-black text-gray-900">Highly Reliable</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] text-muted-foreground font-bold uppercase">Response Time</p>
                        <p className="text-sm font-black text-gray-900">Avg. 1.2h Legacy</p>
                      </div>
                   </div>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </DialogContent>
      </Dialog>
          </Tabs>
        </div>
      )}
    </APIProvider>
  );
};

export default AdminDashboard;
