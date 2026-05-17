import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import {
  Eye,
  EyeOff,
  Utensils,
  Loader2,
  ChevronDown,
  MessageCircle,
  CheckCircle,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

import { useAuth } from "@/context/AuthContext";

const rolePathMap: Record<string, string> = {
  donor: "/donor",
  ngo: "/ngo",
  volunteer: "/volunteer",
  admin: "/admin",
};

const Auth = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "" as "" | "donor" | "volunteer" | "ngo",
  });

  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState("");
  const [currentPhone, setCurrentPhone] = useState("");
  const [tempRoles, setTempRoles] = useState<string[]>([]);
  const [timer, setTimer] = useState(120);

  useEffect(() => {
    let interval: any;
    if (otpStep && timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    } else if (timer === 0) {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [otpStep, timer]);

  const triggerOtp = async (phone: string, roles: string[]) => {
    setCurrentPhone(phone);
    setTempRoles(roles);
    setTimer(120);
    setOtpStep(true);
    setLoadingStatus("Connecting to WhatsApp security service...");
    console.log(`[Auth] Triggering WhatsApp OTP for ${phone}`);
    try {
      const response = await fetch("/api/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server error: ${response.status}`);
      }

      const result = await response.json();

      if (result.success) {
        toast({
          title: "WhatsApp Verification",
          description: result.demoCode
            ? `[TEST MODE] Your code is ${result.demoCode}. In production, this goes to WhatsApp.`
            : result.message ||
              "A 6-digit code has been sent to your WhatsApp.",
        });
      } else {
        const errorDesc =
          result.details || result.error || "Failed to send OTP";
        throw new Error(errorDesc);
      }
    } catch (err: any) {
      console.error("[Auth] triggerOtp error:", err);
      toast({
        title: "Communication Error",
        description: err.message || "Could not send code. Please try again.",
        variant: "destructive",
      });
      setOtpStep(false);
    } finally {
      setLoadingStatus("");
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp || otp.length < 6) return;
    if (timer === 0) {
      toast({
        title: "Code Expired",
        description: "Verification code is no longer valid. Please resend.",
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    setLoadingStatus("Verifying code...");

    try {
      const verifyPromise = fetch("/api/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: currentPhone, otp }),
      });

      const verifyTimeout = new Promise((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error("Verification service timed out. Please try again."),
            ),
          12000,
        ),
      );

      const response = (await Promise.race([
        verifyPromise,
        verifyTimeout,
      ])) as Response;
      const result = await response.json();

      if (result.success) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          await Promise.all([
            supabase
              .from("profiles")
              .update({ phone_verified: true })
              .eq("id", user.id),
            supabase.auth.updateUser({
              data: { phone_verified: true }
            })
          ]);
          localStorage.setItem(`verified_${user.id}`, "true");
        }
        toast({
          title: "Verified! ✅",
          description: "WhatsApp identity confirmed.",
        });
        if (tempRoles.length === 1) {
          navigate(rolePathMap[tempRoles[0]] || "/select-role", {
            replace: true,
          });
        } else {
          navigate("/select-role");
        }
      } else {
        toast({
          title: "Invalid Code",
          description: result.error || "The code you entered is incorrect.",
          variant: "destructive",
        });
      }
    } catch (err: any) {
      console.error("[Auth] verification error", err);
      toast({
        title: "Error",
        description: "Verification failed. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setLoadingStatus("");
    }
  };

  // Consolidated post-auth/init redirect effect
  useEffect(() => {
    if (!user || otpStep) return;

    const isSpecialAdmin =
      user?.email === "ayeshaziz0002@gmail.com" ||
      user?.email === "ayheshaziz0002@gmail.com";
    const isVerified = localStorage.getItem(`verified_${user.id}`) === "true" || profile?.phone_verified === true || isSpecialAdmin;
    const cachedRole =
      localStorage.getItem(`sb_role_${user.id}`) ||
      profile?.role ||
      user.user_metadata?.role;

    if (isVerified && cachedRole) {
      const targetPath = rolePathMap[cachedRole] || "/select-role";
      console.log("[Auth] Auto-Redirecting to:", targetPath);
      navigate(targetPath, { replace: true });
    } else if (!isVerified && profile?.phone && !loading) {
      console.log("[Auth] Auto-Triggering OTP for:", profile.phone);
      triggerOtp(profile.phone, [cachedRole]);
    }
  }, [user, profile, otpStep, loading, navigate]);

  // When already authenticated but waiting for profile/verification
  if (user && !otpStep && (loading || !profile)) {
    const cachedRole =
      localStorage.getItem(`sb_role_${user.id}`) || profile?.role;
    const isVerified = localStorage.getItem(`verified_${user.id}`) === "true" || profile?.phone_verified === true || isSpecialAdmin;

    return (
      <div className="mobile-container min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <Utensils size={32} className="text-primary" />
          </div>
          <h2 className="text-xl font-bold text-foreground">
            {isVerified ? "Welcome Back!" : "Verifying Identity..."}
          </h2>
          <p className="text-sm text-muted-foreground mt-2">
            {isVerified
              ? `Taking you to your ${cachedRole || "dashboard"}...`
              : "Checking your WhatsApp authorization..."}
          </p>

          <div className="mt-8 flex flex-col gap-3 min-h-[40px]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 text-primary font-bold text-[10px] uppercase tracking-widest">
                <Loader2 size={12} className="animate-spin" /> Syncing session
              </div>
            ) : (
              <button
                onClick={() => refreshProfile()}
                className="text-primary font-bold text-xs uppercase tracking-widest hover:underline"
              >
                Sync Account
              </button>
            )}

            <button
              onClick={() => signOut()}
              className="text-destructive font-bold text-[10px] uppercase tracking-widest mt-4 opacity-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const [resetLoading, setResetLoading] = useState(false);

  const handleForgotPassword = async () => {
    if (!form.email.trim()) {
      toast({
        title: "Email Required",
        description: "Please enter your email address first.",
        variant: "destructive",
      });
      return;
    }
    setResetLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        form.email.trim(),
        {
          redirectTo: window.location.origin + "/reset-password",
        },
      );
      if (error) throw error;
      toast({
        title: "Reset Link Sent! 📧",
        description: "Check your email for the password reset link.",
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Failed to send reset link.",
        variant: "destructive",
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handleChange = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    let stuckTimer: any;
    if (loading) {
      setStuck(false);
      stuckTimer = setTimeout(() => setStuck(true), 12000);
    } else {
      setStuck(false);
    }
    return () => clearTimeout(stuckTimer);
  }, [loading]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLoadingStatus(
      isLogin
        ? "Authenticating with security protocols..."
        : "Creating secure account...",
    );

    try {
      if (isLogin) {
        console.time("SupabaseLogin");
        const {
          data: { user },
          error,
        } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        });
        console.timeEnd("SupabaseLogin");

        if (error) {
          console.error("Supabase login error:", error);
          throw error;
        }

        if (user) {
          console.log("[Auth] User logged in successfully:", user.id);
          setLoadingStatus("Retrieving user profile and permissions...");

          const specialAdminEmail = "ayeshaziz0002@gmail.com";
          const isSpecialAdmin =
            user.email === specialAdminEmail ||
            user.email === "ayheshaziz0002@gmail.com";

          if (isSpecialAdmin) {
            console.log("[Auth] Admin bypass triggered");
            localStorage.setItem(`verified_${user.id}`, "true");
            localStorage.setItem(`sb_role_${user.id}`, "admin");
            toast({ title: "Admin Access 🛡️", description: "Welcome back." });
            navigate("/admin", { replace: true });
            return;
          }

          // Background fetch for profile/roles - proceed with navigation once done
          console.time("AuthDataFetch");
          try {
            const fetchPromise = Promise.all([
              supabase.from("user_roles").select("role").eq("user_id", user.id),
              supabase
                .from("profiles")
                .select("phone, role")
                .eq("id", user.id)
                .maybeSingle(),
            ]);

            // Add a timeout to profile fetching
            const timeoutPromise = new Promise((_, reject) =>
              setTimeout(
                () =>
                  reject(
                    new Error(
                      "Database response timeout. Please try again or check your internet.",
                    ),
                  ),
                8000,
              ),
            );

            const [rolesRes, profileRes] = (await Promise.race([
              fetchPromise,
              timeoutPromise,
            ])) as [any, any];
            console.timeEnd("AuthDataFetch");

            const userRoles = (rolesRes?.data || []).map((r: any) => r.role);
            const profile = profileRes?.data;
            const metadataRole = user.user_metadata?.role;
            const finalRoles =
              userRoles.length > 0
                ? userRoles
                : metadataRole
                  ? [metadataRole]
                  : [];
            const firstRole = finalRoles[0] || profile?.role || metadataRole;
            const isVerified = localStorage.getItem(`verified_${user.id}`) === "true" || profile?.phone_verified === true || isSpecialAdmin;

            console.log("[Auth] Computed session:", {
              finalRoles,
              firstRole,
              isVerified,
            });

            if (firstRole) {
              localStorage.setItem(`sb_role_${user.id}`, firstRole);
            }

            if (!isVerified && profile?.phone) {
              await triggerOtp(profile.phone, finalRoles);
              setLoading(false);
              return;
            }

            toast({
              title: "Authorized! 🔒",
              description: "Welcome back to SafeBite.",
            });

            if (finalRoles.includes("admin")) {
              navigate("/admin", { replace: true });
              return;
            }

            const targetPath = rolePathMap[firstRole] || "/select-role";
            console.log("[Auth] Navigating to:", targetPath);
            navigate(targetPath, { replace: true });
            return;
          } catch (fetchErr: any) {
            console.error(
              "[Auth] Background fetch failed or timed out:",
              fetchErr,
            );
            // On fetch failure, try to fall back to metadata role if possible
            const fallbackRole = user.user_metadata?.role;
            if (fallbackRole) {
              localStorage.setItem(`sb_role_${user.id}`, fallbackRole);
              navigate(rolePathMap[fallbackRole] || "/select-role", {
                replace: true,
              });
              return;
            }
            throw new Error(
              fetchErr.message ||
                "Could not sync user profile. Please check your connection.",
            );
          }
        }
      } else {
        setLoadingStatus("Hashing credentials and establishing identity...");
        const normalizedRole = form.role.trim() as
          | ""
          | "donor"
          | "volunteer"
          | "ngo";
        const signupMetadata = {
          full_name: form.name.trim(),
          phone: form.phone.trim() || null,
          role: normalizedRole,
        };

        if (!signupMetadata.full_name) {
          throw new Error("Full name is required.");
        }

        if (
          !signupMetadata.role ||
          !["donor", "ngo", "volunteer"].includes(signupMetadata.role)
        ) {
          throw new Error("Please select a valid role before signing up.");
        }

        try {
          const signUpPromise = supabase.auth.signUp({
            email: form.email.trim(),
            password: form.password,
            options: {
              data: signupMetadata,
              emailRedirectTo: window.location.origin,
            },
          });

          const signupTimeout = new Promise((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    "Signup taking too long. Your account might still be created, please try logging in or checking your email.",
                  ),
                ),
              15000,
            ),
          );

          const { data, error } = (await Promise.race([
            signUpPromise,
            signupTimeout,
          ])) as any;

          if (error) {
            console.error("Supabase signup error:", error);
            throw error;
          }

          if (!data.user) {
            throw new Error("Signup could not be completed.");
          }

          setLoadingStatus("Finalizing profile synchronization...");
          // Force update the profiles table
          const { error: profileError } = await supabase
            .from("profiles")
            .upsert({
              id: data.user.id,
              full_name: signupMetadata.full_name,
              phone: signupMetadata.phone,
              role: signupMetadata.role,
              updated_at: new Date().toISOString(),
            });

          if (profileError) {
            console.warn("Profile table sync warn:", profileError.message);
          }

          if (data.session) {
            if (signupMetadata.phone) {
              await triggerOtp(signupMetadata.phone, [normalizedRole]);
              setLoading(false);
              return;
            }
            localStorage.setItem(`verified_${data.user.id}`, "true");
            toast({
              title: "Account created! ✅",
              description: "Welcome to SafeBite!",
            });
            navigate(rolePathMap[normalizedRole] || "/select-role", {
              replace: true,
            });
            return;
          }

          toast({
            title: "Account created! ✅",
            description: "Please check your email to verify your account.",
          });
          setIsLogin(true);
        } catch (signupError: any) {
          console.error("Supabase signup request failed:", signupError);
          throw signupError;
        }
      }
    } catch (err: any) {
      console.error("[Auth] Fatal error:", err);
      const description =
        err?.message ||
        "Something went wrong. Please check your internet and try again.";

      toast({
        title: "Process Interrupted",
        description,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setLoadingStatus("");
    }
  };

  const [supabaseReady, setSupabaseReady] = useState<boolean | null>(null);

  useEffect(() => {
    const checkSupabase = async () => {
      try {
        const { error } = await supabase
          .from("profiles")
          .select("count")
          .limit(1);
        setSupabaseReady(!error || error.code !== "PGRST301"); // Simple table check
      } catch {
        setSupabaseReady(false);
      }
    };
    checkSupabase();
  }, []);

  return (
    <div className="mobile-container min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="gradient-primary pt-12 pb-16 px-6 text-center rounded-b-[2rem] relative">
        <div className="absolute top-4 right-4 group">
          <div
            className={`w-2 h-2 rounded-full ${supabaseReady === null ? "bg-amber-400" : supabaseReady ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]" : "bg-destructive shadow-[0_0_8px_rgba(239,68,68,0.5)]"}`}
          />
          <div className="absolute top-4 right-0 bg-popover text-popover-foreground text-[8px] px-2 py-1 rounded border border-border opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-50">
            Supabase:{" "}
            {supabaseReady === null
              ? "Checking..."
              : supabaseReady
                ? "Connected"
                : "Disconnected"}
          </div>
        </div>
        <div className="w-16 h-16 rounded-2xl bg-primary-foreground/20 flex items-center justify-center mx-auto mb-4">
          <Utensils size={32} className="text-primary-foreground" />
        </div>
        <h1 className="text-2xl font-bold text-primary-foreground">SafeBite</h1>
        <p className="text-primary-foreground/70 text-sm font-body mt-1">
          Smart Food Redistribution Platform
        </p>
      </div>

      {/* Toggle */}
      {!otpStep && (
        <div className="px-6 -mt-6 relative z-10">
          <div className="bg-card rounded-2xl border border-border p-1.5 flex gap-1 shadow-sm">
            <button
              onClick={() => setIsLogin(true)}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                isLogin
                  ? "gradient-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Log In
            </button>
            <button
              onClick={() => setIsLogin(false)}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                !isLogin
                  ? "gradient-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>
      )}

      {/* Form */}
      <div className="px-6 pt-6 pb-8 flex-1">
        {otpStep ? (
          <div className="animate-fade-in text-center">
            <div className="w-20 h-20 bg-[#25D366]/10 rounded-full flex items-center justify-center mx-auto mb-6 border-2 border-[#25D366]/20">
              <MessageCircle
                size={40}
                className="text-[#128C7E] fill-[#25D366]/20"
              />
            </div>
            <h2 className="text-2xl font-black text-foreground mb-1 tracking-tight">
              WhatsApp Security
            </h2>
            <p className="text-muted-foreground text-sm font-body mb-6 px-4">
              We've sent a 6-digit verification code to{" "}
              <span className="font-bold text-foreground">{currentPhone}</span>{" "}
              via WhatsApp.
            </p>

            <div className="flex items-center justify-center gap-2 mb-8">
              <div
                className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${timer === 0 ? "bg-destructive/10 text-destructive border border-destructive/20" : "bg-[#25D366]/10 text-[#128C7E] border border-[#25D366]/20"}`}
              >
                {timer === 0
                  ? "Expired"
                  : `RESEND IN ${Math.floor(timer / 60)}:${(timer % 60).toString().padStart(2, "0")}`}
              </div>
            </div>

            <div className="flex flex-col gap-5">
              <div className="flex justify-between gap-2 mb-2">
                {[0, 1, 2, 3, 4, 5].map((index) => (
                  <input
                    key={index}
                    id={`otp-${index}`}
                    type="text"
                    maxLength={1}
                    value={otp[index] || ""}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, "");
                      if (!val && otp[index]) {
                        // Backspace handle
                        const newOtp = otp.split("");
                        newOtp[index] = "";
                        setOtp(newOtp.join(""));
                        return;
                      }
                      if (val) {
                        const newOtp = otp.split("");
                        newOtp[index] = val;
                        const finalOtp = newOtp.join("").slice(0, 6);
                        setOtp(finalOtp);
                        // Focus next
                        if (index < 5) {
                          document.getElementById(`otp-${index + 1}`)?.focus();
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" && !otp[index] && index > 0) {
                        document.getElementById(`otp-${index - 1}`)?.focus();
                      }
                    }}
                    className="w-12 h-14 rounded-xl border-2 border-[#25D366]/20 bg-white text-foreground text-center text-2xl font-black focus:outline-none focus:ring-4 focus:ring-[#25D366]/10 focus:border-[#25D366] transition-all shadow-sm"
                  />
                ))}
              </div>

              <button
                onClick={handleVerifyOtp}
                disabled={timer === 0 || loading || otp.length < 6}
                className="w-full py-5 rounded-[1.25rem] font-bold text-lg text-white bg-[#25D366] hover:bg-[#128C7E] shadow-[0_10px_30px_rgba(37,211,102,0.3)] transition-all active:scale-[0.97] disabled:opacity-50 flex flex-col items-center justify-center gap-1"
              >
                {loading ? (
                  <>
                    <Loader2 size={24} className="animate-spin" />
                    {loadingStatus && (
                      <span className="text-[10px] font-normal animate-pulse">
                        {loadingStatus}
                      </span>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-3">
                    Verify WhatsApp <CheckCircle size={20} />
                  </div>
                )}
              </button>

              {timer === 0 && (
                <button
                  type="button"
                  onClick={() => triggerOtp(currentPhone, tempRoles)}
                  className="w-full py-4 rounded-[1.25rem] font-bold border-2 border-[#25D366] text-[#128C7E] hover:bg-[#25D366]/5 transition-all active:scale-95"
                >
                  Resend on WhatsApp
                </button>
              )}

              <div className="flex flex-col gap-2 pt-4">
                <button
                  onClick={() => {
                    setOtpStep(false);
                    setOtp("");
                  }}
                  className="text-center text-sm text-primary font-bold hover:underline"
                >
                  Change Phone Number
                </button>

                <button
                  onClick={() => {
                    supabase.auth.signOut();
                    setOtpStep(false);
                    setOtp("");
                    window.location.reload();
                  }}
                  className="text-center text-[10px] text-muted-foreground font-bold border-t border-border mt-4 pt-4 uppercase tracking-[0.2em]"
                >
                  Logout & Register Again
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <h2 className="text-xl font-bold text-foreground mb-1">
              {isLogin ? "Welcome Back" : "Create Account"}
            </h2>
            <p className="text-muted-foreground text-sm font-body mb-6">
              {isLogin
                ? "Sign in to continue helping redistribute food."
                : "Join SafeBite and start making a difference."}
            </p>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {!isLogin && (
                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => handleChange("name", e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-4 py-3 rounded-xl border border-input bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring font-body text-sm"
                  />
                </div>
              )}

              {/* Email (Always visible) */}
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => handleChange("email", e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-4 py-3 rounded-xl border border-input bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring font-body text-sm"
                />
              </div>

              {/* WhatsApp (Only for signup) */}
              {!isLogin && (
                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block flex items-center justify-between">
                    WhatsApp No.
                    <span className="text-[10px] bg-[#25D366]/10 text-[#128C7E] px-2 py-0.5 rounded-full font-bold border border-[#25D366]/20 flex items-center gap-1">
                      <MessageCircle size={10} className="fill-[#25D366]/20" />{" "}
                      WHATSAPP ONLY
                    </span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => handleChange("phone", e.target.value)}
                    placeholder="e.g. 0300 1234567"
                    className="w-full px-4 py-3 rounded-xl border border-input bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring font-body text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1 ml-1 italic">
                    * You will receive your verification code on this number
                  </p>
                </div>
              )}

              {/* Role Select (Only for signup) */}
              {!isLogin && (
                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">
                    Select Role
                  </label>
                  <div className="relative">
                    <select
                      required
                      value={form.role}
                      onChange={(e) => handleChange("role", e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-input bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring font-body text-sm appearance-none pr-10"
                    >
                      <option value="" disabled>
                        Choose your role
                      </option>
                      <option value="donor">
                        💳 Donor — Donate food to the needy
                      </option>
                      <option value="ngo">
                        🏗️ NGO / Organization — Receive & manage food
                      </option>
                      <option value="volunteer">
                        🚚 Volunteer — Pickup & deliver food
                      </option>
                    </select>
                    <ChevronDown
                      size={18}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={form.password}
                    onChange={(e) => handleChange("password", e.target.value)}
                    placeholder={
                      isLogin
                        ? "Enter your password"
                        : "Create a password (min 6 chars)"
                    }
                    minLength={6}
                    className="w-full px-4 py-3 rounded-xl border border-input bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring font-body text-sm pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {isLogin && (
                  <div className="flex justify-end mt-1.5">
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={resetLoading}
                      className="text-xs text-primary hover:underline font-medium"
                    >
                      {resetLoading ? "Sending..." : "Forgot Password?"}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-xl font-semibold text-primary-foreground gradient-primary transition-all hover:opacity-90 active:scale-[0.98] mt-2 flex items-center justify-center gap-2 disabled:opacity-60 relative overflow-hidden"
              >
                {loading ? (
                  <div className="flex flex-col items-center">
                    <Loader2 size={18} className="animate-spin mb-0.5" />
                    {loadingStatus && (
                      <span className="text-[10px] font-normal animate-pulse">
                        {loadingStatus}
                      </span>
                    )}
                    {stuck && (
                      <button
                        onClick={() => window.location.reload()}
                        className="text-[9px] underline mt-1 text-primary-foreground/80 hover:text-primary-foreground"
                      >
                        Seems stuck? Click to refresh
                      </button>
                    )}
                  </div>
                ) : isLogin ? (
                  "Log In"
                ) : (
                  "Sign Up"
                )}
              </button>

              <p className="text-center text-sm text-muted-foreground font-body mt-2">
                {isLogin
                  ? "Don't have an account? "
                  : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => setIsLogin(!isLogin)}
                  className="text-primary font-medium"
                >
                  {isLogin ? "Sign Up" : "Log In"}
                </button>
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export default Auth;
