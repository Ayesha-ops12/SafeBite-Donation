import { useState } from "react";
import { Star, MessageSquare, Loader2, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { toast } from "sonner";

interface RatingModalProps {
  donationId: string;
  targetUserId: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const RatingModal = ({ donationId, targetUserId, onClose, onSuccess }: RatingModalProps) => {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [hoveredRating, setHoveredRating] = useState(0);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (rating === 0) {
      toast.error("Please select a rating!");
      return;
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { error } = await supabase.from("donation_ratings").insert({
        donation_id: donationId,
        rated_user_id: targetUserId,
        rated_by_user_id: user.id,
        rating,
        comment: comment.trim() || null
      });

      if (error) throw error;

      toast.success("Thank you for your feedback!");
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error("error adding rating:", err);
      toast.error("Failed to submit rating.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="w-full max-w-sm bg-background rounded-[2.5rem] p-6 shadow-2xl border border-border/50 animate-in zoom-in-95 duration-200">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-xl font-bold text-foreground">Rate your experience</h3>
          <button onClick={onClose} className="p-2 bg-muted rounded-full hover:bg-muted/80 transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="text-center space-y-6">
          <div className="flex justify-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                onMouseEnter={() => setHoveredRating(star)}
                onMouseLeave={() => setHoveredRating(0)}
                onClick={() => setRating(star)}
                className="transition-all transform hover:scale-125 active:scale-95"
              >
                <Star
                  size={40}
                  fill={star <= (hoveredRating || rating) ? "currentColor" : "none"}
                  className={star <= (hoveredRating || rating) ? "text-yellow-500 shadow-yellow-500/50" : "text-muted-foreground/30"}
                />
              </button>
            ))}
          </div>

          <div className="relative">
            <MessageSquare size={16} className="absolute left-4 top-4 text-muted-foreground" />
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell us about the interaction... (optional)"
              className="w-full h-32 pl-11 pr-4 py-3 bg-muted rounded-2xl text-sm border border-transparent focus:border-primary/30 focus:shadow-sm focus:outline-none transition-all resize-none"
            />
          </div>

          <button
            onClick={handleSubmit}
            disabled={loading || rating === 0}
            className="w-full py-4 rounded-2xl gradient-primary text-white font-bold shadow-xl shadow-primary/30 active:scale-95 transition-all disabled:opacity-50 disabled:grayscale disabled:scale-100 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : "Submit Review"}
          </button>
        </div>
      </div>
    </div>
  );
};
