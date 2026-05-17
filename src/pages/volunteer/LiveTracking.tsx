import { useState, useEffect, useRef } from "react";
import { MapPin, Package, CheckCircle, Clock, ShieldCheck, MessageCircle, AlertCircle, ArrowLeft, Camera, Loader2, Navigation, X, Edit3, Trash2 } from "lucide-react";
import LeafletMap from "@/components/LeafletMap";
import { supabase } from "@/lib/supabaseClient";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import SignatureCanvas from "react-signature-canvas";

const LiveTracking = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const donationId = searchParams.get("donation");
  const { user } = useAuth();
  
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [donation, setDonation] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isFinishing, setIsFinishing] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sigPad = useRef<SignatureCanvas>(null);
  const [showSignature, setShowSignature] = useState(false);
  const [stats, setStats] = useState({ distance: "150.75 Km", eta: "362 min", statusText: "En Route" });

  // Target Location (Fixed for NGO distribution hub in Lahore for demo context)
  const targetLocation = { lat: 31.4804, lng: 74.3187 };

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const [isSimulating, setIsSimulating] = useState(false);
  const simulationInterval = useRef<any>(null);

  useEffect(() => {
    const fetchData = async () => {
      if (!donationId) {
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("food_donations")
        .select("*, donor:profiles!donor_id(full_name, phone, address), ngo:profiles!ngo_id(full_name, phone, address)")
        .eq("id", donationId)
        .single();
      setDonation(data);
      setLoading(false);
    };

    fetchData();

    // Start Real-time Geolocation if not simulating
    let watchId: number | null = null;
    if ("geolocation" in navigator && !isSimulating) {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          const currentPos = { lat: latitude, lng: longitude };
          setLocation(currentPos);

          // Update tracking table
          if (user && donationId) {
            supabase.from("volunteer_tracking").upsert({
              donation_id: donationId,
              volunteer_id: user.id,
              latitude,
              longitude,
              updated_at: new Date().toISOString(),
              status: "active"
            }).then(() => {});
          }

          const dist = calculateDistance(latitude, longitude, targetLocation.lat, targetLocation.lng);
          const eta = Math.round(dist * 5);
          
          setStats({
            distance: `${dist.toFixed(2)} Km`,
            eta: `${eta} min`,
            statusText: "En Route"
          });
        },
        (error) => {
          console.error("Geolocation error:", error);
          if (error.code === 1) {
            toast.error("Location Permission Denied. Please enable GPS for tracking.");
          }
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    }

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (simulationInterval.current) clearInterval(simulationInterval.current);
    };
  }, [donationId, user, isSimulating]);

  const startSimulation = () => {
    if (isSimulating) {
      setIsSimulating(false);
      return;
    }

    setIsSimulating(true);
    toast.info("📍 Route Simulation Started (Demo Mode)");
    
    // Start from a point near the current or a fixed start
    let currentLat = 31.5204;
    let currentLng = 74.3587;
    
    simulationInterval.current = setInterval(() => {
      // Slowly move towards targetLocation
      const latDiff = (targetLocation.lat - currentLat) * 0.05;
      const lngDiff = (targetLocation.lng - currentLng) * 0.05;
      
      currentLat += latDiff;
      currentLng += lngDiff;
      
      const currentPos = { lat: currentLat, lng: currentLng };
      setLocation(currentPos);

      if (user && donationId) {
        supabase.from("volunteer_tracking").upsert({
          donation_id: donationId,
          volunteer_id: user.id,
          latitude: currentLat,
          longitude: currentLng,
          updated_at: new Date().toISOString(),
          status: "active"
        }).then(() => {});
      }

      const dist = calculateDistance(currentLat, currentLng, targetLocation.lat, targetLocation.lng);
      const eta = Math.round(dist * 5);
      
      setStats({
        distance: `${dist.toFixed(2)} Km`,
        eta: `${eta} min`,
        statusText: dist < 0.1 ? "Arrived" : "En Route"
      });

      if (dist < 0.01) {
        clearInterval(simulationInterval.current);
        setIsSimulating(false);
        toast.success("🏁 Simulation Reached Destination!");
      }
    }, 3000);
  };

  const handleCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setCapturedImage(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const compressImage = async (file: File): Promise<Blob> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = URL.createObjectURL(file);
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 600;
        const scale = MAX_WIDTH / img.width;
        canvas.width = MAX_WIDTH;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          resolve(blob || file);
          URL.revokeObjectURL(img.src);
        }, "image/jpeg", 0.6);
      };
    });
  };

  const handleCompleteDelivery = async () => {
    if (!capturedImage || !imageFile) {
      toast.error("Please take a photo proof of delivery first!");
      fileInputRef.current?.click();
      return;
    }

    if (!sigPad.current || sigPad.current.isEmpty()) {
      toast.error("Handover Signature is required for NGO verification!");
      setShowSignature(true);
      return;
    }

    const correctCode = donationId ? (Array.from(donationId).reduce((acc, char) => acc + char.charCodeAt(0), 0) % 9000 + 1000).toString() : "0000";
    const userCode = prompt("Enter the 4-digit Handover PIN provided by the NGO hub:");
    
    if (userCode !== correctCode) {
      toast.error("Invalid Handover PIN! Please ask the NGO hub for the correct code shown on their screen.");
      return;
    }

    setIsFinishing(true);
    try {
      const signatureData = sigPad.current.getTrimmedCanvas().toDataURL("image/png");
      const compressedBlob = await compressImage(imageFile);
      
      const photoName = `${user?.id}/delivery-${donationId}-${Date.now()}.jpg`;
      const sigName = `${user?.id}/sig-${donationId}-${Date.now()}.png`;

      // Parallel uploads
      const [uploadPhoto, uploadSig] = await Promise.all([
        supabase.storage.from("delivery-photos").upload(photoName, compressedBlob),
        supabase.storage.from("delivery-photos").upload(sigName, await (await fetch(signatureData)).blob())
      ]);
      
      if (uploadPhoto.error) throw uploadPhoto.error;
      if (uploadSig.error) throw uploadSig.error;

      const { error: updateError } = await supabase
        .from("food_donations")
        .update({
          status: "delivered",
          delivery_photo_url: photoName,
          delivery_signature_url: sigName,
          delivered_at: new Date().toISOString()
        })
        .eq("id", donationId);

      if (updateError) throw updateError;
      
      localStorage.removeItem("cache_d_stats");
      localStorage.removeItem("cache_d_donations");

      toast.success("Delivery Handed Over Successfully! 🏆");
      navigate("/volunteer/pickups");
    } catch (err: any) {
      toast.error(err.message || "Failed to finalize delivery");
    } finally {
      setIsFinishing(false);
    }
  };

  if (loading) return (
    <div className="mobile-container min-h-screen bg-background flex flex-col items-center justify-center">
      <Loader2 className="animate-spin text-primary mb-2" size={32} />
      <p className="text-sm text-muted-foreground font-body tracking-tight">Initializing Satellites...</p>
    </div>
  );

  return (
    <div className="mobile-container min-h-screen bg-white pb-20 font-sans overflow-x-hidden">
      {/* Header Bar */}
      <div className="bg-white px-5 py-4 flex items-center justify-between sticky top-0 z-[100] border-b border-gray-50">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => navigate("/volunteer")} 
            className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center text-gray-900 shadow-sm border border-gray-100 active:scale-90 transition-transform"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-xl font-black text-gray-900 tracking-tight">Live GPS Tracking</h1>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1abc9c]/5 border border-[#1abc9c]/10">
          <Navigation size={12} className="text-[#1abc9c] animate-pulse" fill="currentColor" fillOpacity={0.2} />
          <span className="text-[10px] font-black text-[#1abc9c] uppercase tracking-widest leading-none">LIVE</span>
        </div>
      </div>

      {/* Map Area */}
      <div className="relative h-[32vh] w-full px-5 pt-4">
        <div className="w-full h-full rounded-[2rem] overflow-hidden shadow-[0_15px_40px_rgba(0,0,0,0.08)] border border-gray-100 relative">
          {location ? (
            <LeafletMap
              latitude={location.lat}
              longitude={location.lng}
              dropoffLat={targetLocation.lat} 
              dropoffLng={targetLocation.lng}
              className="w-full h-full grayscale-[0.2]"
            />
          ) : (
            <div className="w-full h-full bg-gray-50 flex flex-col items-center justify-center gap-3">
              <Loader2 className="animate-spin text-gray-300" size={32} />
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Searching Satellites...</p>
            </div>
          )}
          
          {/* Map Overlay Badge */}
          <div className="absolute top-6 left-4 z-[50]">
            <button 
              onClick={startSimulation}
              className={`backdrop-blur-md px-3 py-2 rounded-xl shadow-lg border flex items-center gap-2 transition-all active:scale-95 ${isSimulating ? 'bg-primary/90 text-white border-primary/20 animate-pulse' : 'bg-white/90 text-gray-800 border-white/50'}`}
            >
              <Navigation size={14} className={isSimulating ? 'text-white' : 'text-primary'} fill="currentColor" fillOpacity={0.2} />
              <span className="text-[10px] font-black uppercase tracking-tight">
                {isSimulating ? "Simulating GPS..." : "Demo Simulation"}
              </span>
            </button>
          </div>

          <div className="absolute top-6 right-4 z-[50]">
            <div className="bg-white/90 backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-xl border border-white/50 flex items-center gap-2.5 whitespace-nowrap">
              <div className="w-2 h-2 rounded-full bg-[#e74c3c] animate-pulse" />
              <p className="text-[11px] font-black text-gray-800 tracking-tight flex items-center gap-2">
                <MapPin size={12} className="text-[#e74c3c]" fill="currentColor" fillOpacity={0.2} />
                Location Box
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 mt-8 relative z-20">
        {/* Stats Card */}
        <div className="bg-white rounded-[1.75rem] py-6 px-4 shadow-[0_8px_30px_rgba(0,0,0,0.06)] border border-gray-50 flex items-center justify-between mb-8">
          <div className="text-center flex-1 border-r border-gray-100">
            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1.5 tracking-wider">Distance</p>
            <p className="text-xl font-black text-gray-900">{stats.distance}</p>
          </div>
          <div className="text-center flex-1 border-r border-gray-100 px-2">
            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1.5 tracking-wider">ETA</p>
            <p className="text-xl font-black text-gray-900">{stats.eta}</p>
          </div>
          <div className="text-center flex-1 pl-2">
            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1.5 tracking-wider">Status</p>
            <p className="text-[12px] font-black text-[#1abc9c] flex items-center justify-center gap-1.5 leading-none">
              {stats.statusText} <span className="text-base">🏎️</span>
            </p>
          </div>
        </div>

        {/* Pickup Details */}
        <div className="bg-white rounded-[1.75rem] p-7 mb-8 shadow-[0_8px_30px_rgba(0,0,0,0.03)] border border-gray-50">
          <div className="flex items-center justify-between mb-8">
            <h3 className="font-black text-xl text-gray-900 leading-none">
              Pickup Details
            </h3>
            {donation?.donor?.phone && (
              <a 
                href={`https://wa.me/${donation.donor.phone.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20 transition-all font-bold text-[11px] uppercase tracking-widest border border-[#25D366]/20"
              >
                <MessageCircle size={14} className="fill-[#25D366]/20" />
                WhatsApp
              </a>
            )}
          </div>
          
          <div className="space-y-10 relative">
            {/* The dotted line connectors */}
            <div className="absolute left-[9px] top-4 bottom-4 w-[1px] bg-gray-100" />
            
            <div className="flex gap-4 items-start relative z-10">
              <div className="w-4.5 h-4.5 rounded-full bg-[#1abc9c] flex items-center justify-center ring-4 ring-white shadow-sm flex-shrink-0 mt-1" />
              <div className="flex-1">
                <p className="text-base font-bold text-gray-900">Pickup Point</p>
                <p className="text-[11px] text-gray-400 font-bold leading-tight mt-1 uppercase tracking-tight">
                  {donation?.donor?.full_name || "Loading donor..."}
                </p>
                {donation?.donor?.address && (
                  <p className="text-[10px] text-primary font-medium mt-1 normal-case italic line-clamp-2">
                    📍 {donation.donor.address}
                  </p>
                )}
              </div>
            </div>

            <div className="flex gap-4 items-start relative z-10">
              <div className="w-4.5 h-4.5 rounded-full bg-[#e74c3c] flex items-center justify-center ring-4 ring-white shadow-sm flex-shrink-0 mt-1" />
              <div className="flex-1 flex items-center justify-between">
                <div>
                  <p className="text-base font-bold text-gray-900">Drop-off Point (NGO)</p>
                  <p className="text-[11px] text-gray-400 font-bold leading-tight mt-1 uppercase tracking-tight">
                    {donation?.ngo?.full_name || "NGO HUB - Lahore Central"}
                  </p>
                  {donation?.ngo?.address && (
                    <p className="text-[10px] text-primary font-medium mt-1 normal-case italic line-clamp-2">
                      🏁 {donation.ngo.address}
                    </p>
                  )}
                </div>
                {donation?.ngo?.phone && (
                  <a 
                    href={`https://wa.me/${donation.ngo.phone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#25D366]/5 text-[#128C7E] border border-[#25D366]/10 text-[9px] font-black uppercase tracking-widest"
                  >
                    <MessageCircle size={10} className="fill-[#25D366]/20" />
                    Contact NGO
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Action Button */}
        <input 
          type="file" 
          accept="image/*" 
          capture="environment" 
          className="hidden" 
          ref={fileInputRef} 
          onChange={handleCapture} 
        />

        {capturedImage && (
          <div className="mb-6 relative rounded-[2.25rem] overflow-hidden border-2 border-[#1abc9c]/20 shadow-2xl h-56 group">
            <img src={capturedImage} alt="Delivery proof" className="w-full h-full object-cover" />
            <button 
              onClick={() => setCapturedImage(null)}
              className="absolute top-4 right-4 w-11 h-11 rounded-full bg-rose-500/90 text-white flex items-center justify-center shadow-lg backdrop-blur-sm active:scale-90 transition-transform"
            >
              <X size={22} />
            </button>
            <div className="absolute bottom-5 left-5 right-5 bg-[#1abc9c]/90 backdrop-blur-md text-white text-[11px] font-black py-4 rounded-2xl text-center shadow-lg uppercase tracking-widest">
              Photo Verified Successfully
            </div>
          </div>
        )}

        <button
          onClick={() => {
            if (!capturedImage) fileInputRef.current?.click();
            else setShowSignature(true);
          }}
          disabled={isFinishing}
          className="w-full py-5 rounded-[1.25rem] font-bold text-lg text-gray-900 bg-[#f39c12] hover:bg-[#e67e22] shadow-[0_10px_30px_rgba(243,156,18,0.3)] transition-all active:scale-[0.97] flex items-center justify-center gap-3 disabled:opacity-70 mb-10"
        >
          {isFinishing ? (
            <Loader2 size={24} className="animate-spin" />
          ) : (
            <>
              <Camera size={22} className="text-gray-900" />
              {capturedImage ? "Sign & Finalize Handover" : "Deliver — Take Photo & Signature"}
            </>
          )}
        </button>

        {/* Signature Modal */}
        {showSignature && (
          <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-300">
            <div className="bg-white w-full rounded-[2.5rem] p-8 space-y-6 shadow-2xl animate-in slide-in-from-bottom-full duration-500">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-2xl font-black text-gray-900 tracking-tight">Official Handover</h3>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mt-1">Please Sign below to confirm</p>
                </div>
                <button onClick={() => setShowSignature(false)} className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center text-gray-400">
                  <X size={20} />
                </button>
              </div>

              <div className="border-2 border-dashed border-gray-100 rounded-3xl bg-gray-50/50 relative overflow-hidden">
                <SignatureCanvas 
                  ref={sigPad}
                  canvasProps={{ className: "w-full h-48 cursor-crosshair" }}
                  dotSize={2}
                  minWidth={1.5}
                />
                <button 
                  onClick={() => sigPad.current?.clear()}
                  className="absolute bottom-4 right-4 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 text-rose-500 text-[10px] font-black uppercase tracking-widest border border-rose-100"
                >
                  <Trash2 size={12} /> Clear
                </button>
              </div>

              <button
                onClick={handleCompleteDelivery}
                disabled={isFinishing}
                className="w-full py-5 rounded-2xl bg-gray-900 text-white font-black text-lg tracking-tight shadow-xl shadow-gray-200 flex items-center justify-center gap-3 active:scale-95 transition-all"
              >
                {isFinishing ? <Loader2 className="animate-spin" /> : <>Finalize Delivery <CheckCircle size={20} /></>}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveTracking;
