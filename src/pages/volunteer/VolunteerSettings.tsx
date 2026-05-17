import React, { useState, useRef, useEffect } from 'react';
import { 
  ArrowLeft, 
  User, 
  Mail, 
  Phone, 
  Shield, 
  Bell, 
  CircleUser,
  Camera,
  Save,
  CheckCircle2,
  Lock,
  Loader2,
  LogOut,
  MapPin
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'sonner';

const VolunteerSettings: React.FC = () => {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [formData, setFormData] = useState({
    full_name: '',
    phone: '',
    email: '',
    address: 'Lahore',
    teamCode: '', 
    notifications: true,
    locationTracking: true,
    avatar_url: ''
  });

  useEffect(() => {
    if (profile || user) {
      setFormData(prev => ({
        ...prev,
        full_name: profile?.full_name || prev.full_name,
        phone: profile?.phone || prev.phone,
        email: user?.email || prev.email,
        address: profile?.address || prev.address,
        avatar_url: profile?.avatar_url || prev.avatar_url,
        teamCode: profile?.organization_id || ''
      }));
    }
  }, [profile, user]);

  // Load current organization if any (this is tricky because organization_id is usually a UUID, not a code)
  // But for the sake of the form, we'll keep it empty unless they want to CHANGE it.

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setAvatarLoading(true);
    try {
      console.log("[SafeBite Profile] Initializing avatar upload...");
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}-${Math.random()}.${fileExt}`;
      const filePath = `avatars/${fileName}`;

      // Upload to 'avatars' bucket
      const { error: uploadError, data } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      setFormData(prev => ({ ...prev, avatar_url: publicUrl }));
      
      // Immediately update profile to persist
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
        .eq('id', user.id);

      if (updateError) throw updateError;
      
      await refreshProfile();
      toast.success('Profile picture updated');
    } catch (error: any) {
      console.error('[SafeBite Profile] Upload failed:', error.message || error);
      toast.error('Failed to upload image');
    } finally {
      setAvatarLoading(false);
    }
  };

  const handlePasswordChange = async () => {
    const newPassword = prompt("Enter your new password (min. 6 characters):");
    if (!newPassword) return;
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success("Password changed successfully");
    } catch (error: any) {
      console.error("[SafeBite Security] Password update error:", error.message || error);
      toast.error("Failed to change password: " + (error.message || "Unknown error"));
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user) return;
    setLoading(true);
    try {
      console.log("[SafeBite Settings] Processing update sequence for user:", user.id);
      
      let organizationId = profile?.organization_id;

      // 1. Team Join Code Verification (only if code changed)
      if (formData.teamCode && formData.teamCode.trim() !== (profile?.organization_id || '')) {
        console.log("[SafeBite Settings] Verifying NEW Team Join Code (NGO ID):", formData.teamCode);
        
        const { data: ngoData, error: ngoError } = await supabase
          .from('profiles') 
          .select('id, full_name, role')
          .eq('id', formData.teamCode.trim())
          .eq('role', 'ngo')
          .maybeSingle();

        if (ngoError) throw ngoError;

        if (!ngoData) {
          toast.error("Invalid Team Join Code. No matching NGO found.");
          setLoading(false);
          return;
        }

        organizationId = ngoData.id;
        toast.success(`Joining team ${ngoData.full_name}...`);
      } else if (!formData.teamCode && profile?.organization_id) {
        // User cleared the team code field - interpreted as leaving the team
        organizationId = null;
        toast.info("Leaving current team...");
      }

      // 2. Profile Record Update
      const updatePayload: any = {
        full_name: formData.full_name,
        phone: formData.phone,
        address: formData.address,
        avatar_url: formData.avatar_url,
        organization_id: organizationId,
        updated_at: new Date().toISOString()
      };

      const { error: profileError } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', user.id);

      if (profileError) throw profileError;

      await refreshProfile();
      toast.success('Settings updated successfully');
      setTimeout(() => navigate('/volunteer/profile'), 1000);
      
    } catch (error: any) {
      console.error('[SafeBite Settings] Save Error:', error);
      toast.error(error.message || 'Failed to update settings');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mobile-container min-h-screen bg-white">
      {/* Header */}
      <header className="p-6 flex items-center justify-between border-b bg-white sticky top-0 z-10">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="rounded-full">
            <ArrowLeft className="h-6 w-6" />
          </Button>
          <h1 className="text-xl font-bold">Profile Settings</h1>
        </div>
        <Button 
          variant="ghost" 
          size="sm" 
          className="text-primary font-bold" 
          onClick={handleSave}
          disabled={loading}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
        </Button>
      </header>

      <div className="p-6 space-y-8 pb-20">
        {/* Avatar Section */}
        <div className="flex flex-col items-center">
          <label className="relative group cursor-pointer">
            <input 
              type="file" 
              className="sr-only" 
              accept="image/*" 
              onChange={handleFileChange}
            />
            <div className="h-28 w-28 rounded-full bg-primary/5 flex items-center justify-center text-primary border-2 border-primary/20 overflow-hidden relative transition-all group-hover:border-primary/40">
              {avatarLoading ? (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-20">
                  <Loader2 className="h-8 w-8 animate-spin text-white" />
                </div>
              ) : null}
              {formData.avatar_url ? (
                <img src={formData.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
              ) : (
                <CircleUser className="h-16 w-16" />
              )}
              {/* Overlay on hover */}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                <Camera className="text-white opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6" />
              </div>
            </div>
            <div 
              className="absolute bottom-0 right-0 p-2.5 bg-primary text-white rounded-full border-4 border-white shadow-lg active:scale-90 transition-all hover:bg-primary/90 z-30"
            >
              <Camera className="h-4 w-4" />
            </div>
          </label>
          <p className="text-[10px] text-primary mt-4 font-black uppercase tracking-widest text-center cursor-pointer hover:underline">
            Tap to change profile photo
          </p>
        </div>

        {/* Form Sections */}
        <div className="space-y-6">
          <div className="space-y-4">
             <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest pl-1">Personal Info</h3>
             <div className="space-y-3">
               <div className="space-y-2">
                 <Label htmlFor="name" className="text-xs font-bold pl-1">Full Name</Label>
                 <div className="relative">
                   <User className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                   <Input 
                     id="name" 
                     value={formData.full_name} 
                     onChange={(e) => setFormData({...formData, full_name: e.target.value})}
                     className="bg-gray-50 border-none h-12 pl-10 rounded-xl"
                   />
                 </div>
               </div>
               
               <div className="space-y-2">
                 <Label htmlFor="phone" className="text-xs font-bold pl-1">Phone Number</Label>
                 <div className="relative">
                   <Phone className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                   <Input 
                     id="phone" 
                     value={formData.phone} 
                     onChange={(e) => setFormData({...formData, phone: e.target.value})}
                     className="bg-gray-50 border-none h-12 pl-10 rounded-xl"
                   />
                 </div>
               </div>

               <div className="space-y-2">
                 <Label htmlFor="address" className="text-xs font-bold pl-1">City / Address</Label>
                 <div className="relative">
                   <MapPin className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                   <Input 
                     id="address" 
                     value={formData.address} 
                     onChange={(e) => setFormData({...formData, address: e.target.value})}
                     className="bg-gray-50 border-none h-12 pl-10 rounded-xl"
                     placeholder="Enter city or address"
                   />
                 </div>
               </div>
             </div>
          </div>

          <div className="space-y-4">
             <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest pl-1">Preferences</h3>
             <div className="bg-gray-50 rounded-[24px] p-2">
                <div className="flex items-center justify-between p-4 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white rounded-lg shadow-sm">
                      <Bell className="h-4 w-4 text-primary" />
                    </div>
                    <span className="text-sm font-semibold">Push Notifications</span>
                  </div>
                  <Switch 
                    checked={formData.notifications} 
                    onCheckedChange={(checked) => setFormData({...formData, notifications: checked})} 
                  />
                </div>
                <div className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white rounded-lg shadow-sm">
                      <Shield className="h-4 w-4 text-emerald-500" />
                    </div>
                    <span className="text-sm font-semibold">Location Tracking</span>
                  </div>
                  <Switch 
                    checked={formData.locationTracking} 
                    onCheckedChange={(checked) => setFormData({...formData, locationTracking: checked})} 
                  />
                </div>
             </div>
          </div>

          <div className="space-y-4">
             <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest pl-1">Organization Team</h3>
             <div className="space-y-2">
                <Label htmlFor="teamCode" className="text-xs font-bold pl-1">Team Join Code</Label>
                <div className="relative">
                  <div className="absolute left-3 top-3 h-4 w-4 text-gray-400 flex items-center justify-center">#</div>
                  <Input 
                    id="teamCode" 
                    placeholder="Enter NGO Team Code"
                    value={formData.teamCode || ''} 
                    onChange={(e) => setFormData({...formData, teamCode: e.target.value})}
                    className="bg-gray-50 border-none h-12 pl-10 rounded-xl"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground pl-1">Enter the ID/Join Code provided by your NGO (found in their Profile) to join their delivery team.</p>
             </div>
          </div>

          <div className="space-y-4">
             <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest pl-1">Security</h3>
             <div className="bg-gray-50 rounded-[24px] overflow-hidden">
                <button 
                  onClick={handlePasswordChange}
                  className="w-full flex items-center justify-between p-4 border-b border-gray-100 hover:bg-gray-100/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white rounded-lg shadow-sm">
                      <Lock className="h-4 w-4 text-amber-500" />
                    </div>
                    <span className="text-sm font-semibold">Change Password</span>
                  </div>
                  <ArrowLeft className="h-4 w-4 text-gray-300 rotate-180" />
                </button>
             </div>
          </div>
        </div>

        <div className="pt-4">
           <Button className="w-full py-6 h-auto rounded-xl shadow-lg font-bold" onClick={handleSave} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-5 w-5 mr-2" />}
              Save Changes
           </Button>
        </div>
      </div>
    </div>
  );
};

export default VolunteerSettings;
