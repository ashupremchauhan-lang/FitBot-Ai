import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

const FREE_DAILY_LIMIT = 5;

export const useChatUsage = (user: User | null, plan: string) => {
  const [messageCount, setMessageCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const isUnlimited = plan === "premium" || plan === "pro";
  const remaining = isUnlimited ? Infinity : Math.max(0, FREE_DAILY_LIMIT - messageCount);
  const canSend = isUnlimited || messageCount < FREE_DAILY_LIMIT;

  useEffect(() => {
    if (!user || isUnlimited) {
      setLoading(false);
      return;
    }

    const fetchUsage = async () => {
      const today = new Date().toISOString().split("T")[0];
      const { data } = await supabase
        .from("chat_usage")
        .select("message_count")
        .eq("user_id", user.id)
        .eq("usage_date", today)
        .maybeSingle();

      setMessageCount(data?.message_count ?? 0);
      setLoading(false);
    };

    fetchUsage();
  }, [user, isUnlimited]);

  const incrementUsage = useCallback(async () => {
    if (!user || isUnlimited) return;

    const today = new Date().toISOString().split("T")[0];
    const newCount = messageCount + 1;

    const { data: existing } = await supabase
      .from("chat_usage")
      .select("id, message_count")
      .eq("user_id", user.id)
      .eq("usage_date", today)
      .maybeSingle();

    if (existing) {
      await supabase
        .from("chat_usage")
        .update({ message_count: existing.message_count + 1 })
        .eq("id", existing.id);
    } else {
      await supabase
        .from("chat_usage")
        .insert({ user_id: user.id, usage_date: today, message_count: 1 });
    }

    setMessageCount(newCount);
  }, [user, isUnlimited, messageCount]);

  return { messageCount, remaining, canSend, loading, incrementUsage, FREE_DAILY_LIMIT };
};
