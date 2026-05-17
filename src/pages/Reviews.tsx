import { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { ArrowLeft, Star, MessageSquare, Calendar, User, Loader2 } from "lucide-react";

const Reviews = () => {
  const [searchParams] = useSearchParams();
  const userId = searchParams.get("userId");
  const navigate = useNavigate();
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [targetUser, setTargetUser] = useState<any>(null);

  useEffect(() => {
    const fetchReviews = async () => {
      if (!userId) {
        setLoading(false);
        return;
      }

      try {
        const [reviewsRes, userRes] = await Promise.all([
          supabase
            .from("donation_ratings")
            .select("*, rated_by:profiles!rated_by_user_id(full_name, avatar_url), donation:food_donations(title)")
            .eq("rated_user_id", userId)
            .order("created_at", { ascending: false }),
          supabase
            .from("profiles")
            .select("full_name, role, avatar_url")
            .eq("id", userId)
            .single()
        ]);

        setReviews(reviewsRes.data || []);
        setTargetUser(userRes.data);
      } catch (err) {
        console.error("Error fetching reviews:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchReviews();
  }, [userId]);

  if (loading) {
    return (
      <div className="mobile-container min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin text-primary" size={40} />
      </div>
    );
  }

  return (
    <div className="mobile-container min-h-screen bg-background">
      <div className="flex items-center gap-3 px-5 pt-5 pb-3 border-b border-border bg-background sticky top-0 z-50">
        <button onClick={() => navigate(-1)} className="w-9 h-9 rounded-full bg-muted flex items-center justify-center transition-all active:scale-90">
          <ArrowLeft size={18} className="text-foreground" />
        </button>
        <h1 className="text-lg font-bold">Reviews & Ratings</h1>
      </div>

      <div className="p-5">
        {targetUser && (
          <div className="flex items-center gap-4 mb-8 bg-card p-5 rounded-[2rem] border border-border/50 shadow-sm">
            <div className="w-16 h-16 rounded-3xl bg-primary/10 flex items-center justify-center text-primary text-xl font-bold border border-primary/20">
              {targetUser.avatar_url ? (
                <img src={targetUser.avatar_url} alt="" className="w-full h-full rounded-3xl object-cover" />
              ) : (
                (targetUser.full_name || "U").charAt(0)
              )}
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">{targetUser.full_name || "User"}</h2>
              <p className="text-sm text-muted-foreground capitalize">{targetUser.role || "Member"}</p>
              <div className="flex items-center gap-1 mt-1 text-yellow-500">
                <Star size={14} fill="currentColor" />
                <span className="text-sm font-bold">
                  {reviews.length > 0 
                    ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
                    : "0.0"}
                </span>
                <span className="text-xs text-muted-foreground font-normal ml-1">({reviews.length} reviews)</span>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {reviews.length === 0 ? (
            <div className="text-center py-20 bg-muted/20 rounded-[2.5rem] border border-dashed border-border/50">
              <MessageSquare size={48} className="text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No reviews yet</p>
              <p className="text-xs text-muted-foreground/60 mt-1">When this user completes tasks, ratings will appear here.</p>
            </div>
          ) : (
            reviews.map((review) => (
              <div key={review.id} className="glass-card p-5 space-y-3">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground border border-border">
                      {review.rated_by?.full_name?.charAt(0) || "U"}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-foreground">{review.rated_by?.full_name || "Anonymous"}</p>
                      <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                        <Calendar size={10} /> {new Date(review.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 text-yellow-500">
                    {[...Array(5)].map((_, i) => (
                      <Star 
                        key={i} 
                        size={12} 
                        fill={i < review.rating ? "currentColor" : "none"} 
                        className={i < review.rating ? "text-yellow-500" : "text-muted-foreground/30"}
                      />
                    ))}
                  </div>
                </div>

                {review.comment && (
                  <p className="text-sm text-foreground/80 font-body leading-relaxed bg-muted/50 p-3 rounded-2xl border border-border/20 italic">
                    "{review.comment}"
                  </p>
                )}

                {review.donation && (
                  <div className="flex items-center gap-2 text-[10px] text-primary font-bold bg-primary/5 px-2 py-1 rounded-md border border-primary/10 inline-block">
                    Donation: {review.donation.title}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default Reviews;
