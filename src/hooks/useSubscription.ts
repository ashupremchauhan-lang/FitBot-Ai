import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

export interface Subscription {
  plan: "free" | "premium" | "pro";
  status: string;
  expires_at: string | null;
}

export const useSubscription = (user: User | null) => {
  const [subscription, setSubscription] = useState<Subscription>({
    plan: "free",
    status: "active",
    expires_at: null,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setSubscription({ plan: "free", status: "active", expires_at: null });
      setLoading(false);
      return;
    }

    const fetchSubscription = async () => {
      const { data, error } = await supabase
        .from("subscriptions")
        .select("plan, status, expires_at")
        .eq("user_id", user.id)
        .maybeSingle();

      if (data && !error) {
        // Check if subscription has expired
        const isExpired = data.expires_at && new Date(data.expires_at) < new Date();
        setSubscription({
          plan: isExpired ? "free" : (data.plan as Subscription["plan"]),
          status: isExpired ? "expired" : data.status,
          expires_at: data.expires_at,
        });
      }
      setLoading(false);
    };

    fetchSubscription();
  }, [user]);

  const isPremiumOrAbove = subscription.plan === "premium" || subscription.plan === "pro";
  const isPro = subscription.plan === "pro";

  return { subscription, loading, isPremiumOrAbove, isPro };
};
