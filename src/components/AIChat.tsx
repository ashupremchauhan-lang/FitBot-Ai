import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Bot, Send, Loader2, Crown } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useSubscription } from "@/hooks/useSubscription";
import { useChatUsage } from "@/hooks/useChatUsage";
import type { User } from "@supabase/supabase-js";

interface Message {
  role: "user" | "assistant";
  content: string;
}

export const AIChat = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "Hey! I'm FitBot. Ask me about workouts, nutrition, or fitness goals."
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const { subscription } = useSubscription(user);
  const { canSend, remaining, incrementUsage, FREE_DAILY_LIMIT } = useChatUsage(user, subscription.plan);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;

    if (!user) {
      toast({
        title: "Sign in required",
        description: "Please sign in to chat with FitBot.",
        variant: "destructive",
      });
      navigate("/auth");
      return;
    }

    if (!canSend) {
      toast({
        title: "Daily limit reached",
        description: "Upgrade to Premium for unlimited chats!",
        variant: "destructive",
      });
      return;
    }

    const userMessage: Message = { role: "user", content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    try {
      const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/fitness-chat`;
      
      const response = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ messages: [...messages, userMessage] }),
      });

      if (!response.ok) {
        throw new Error("Failed to get response");
      }

      // Increment usage after successful send
      await incrementUsage();

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantContent = "";

      if (reader) {
        let textBuffer = "";
        let streamDone = false;

        setMessages(prev => [...prev, { role: "assistant", content: "" }]);

        while (!streamDone) {
          const { done, value } = await reader.read();
          if (done) break;

          textBuffer += decoder.decode(value, { stream: true });

          let newlineIndex: number;
          while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
            let line = textBuffer.slice(0, newlineIndex);
            textBuffer = textBuffer.slice(newlineIndex + 1);

            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (line.startsWith(":") || line.trim() === "") continue;
            if (!line.startsWith("data: ")) continue;

            const jsonStr = line.slice(6).trim();
            if (jsonStr === "[DONE]") {
              streamDone = true;
              break;
            }

            try {
              const parsed = JSON.parse(jsonStr);
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) {
                assistantContent += content;
                setMessages(prev => {
                  const newMessages = [...prev];
                  newMessages[newMessages.length - 1] = {
                    role: "assistant",
                    content: assistantContent
                  };
                  return newMessages;
                });
              }
            } catch {
              textBuffer = line + "\n" + textBuffer;
              break;
            }
          }
        }
      }
    } catch (error) {
      console.error("Chat error:", error);
      toast({
        title: "Error",
        description: "Failed to get response from AI",
        variant: "destructive",
      });
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const isUnlimited = subscription.plan === "premium" || subscription.plan === "pro";

  return (
    <Card className="h-[600px] flex flex-col shadow-card">
      <div className="p-6 border-b bg-card">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl gradient-energy flex items-center justify-center shadow-glow">
            <Bot className="w-6 h-6 text-primary-foreground" />
          </div>
          <div className="flex-1">
            <h2 className="text-2xl font-bold">FitBot AI</h2>
            <p className="text-sm text-muted-foreground">Your personal fitness assistant</p>
          </div>
          {!isUnlimited && user && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">
                {remaining}/{FREE_DAILY_LIMIT} left today
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-primary h-auto p-0"
                onClick={() => navigate("/pricing")}
              >
                <Crown className="w-3 h-3 mr-1" />
                Upgrade
              </Button>
            </div>
          )}
        </div>
      </div>

      <ScrollArea className="flex-1 p-6" ref={scrollRef}>
        <div className="space-y-4">
          {messages.map((message, index) => (
            <div
              key={index}
              className={`flex ${message.role === "user" ? "justify-end" : "justify-start"} animate-in fade-in slide-in-from-bottom-2 duration-300`}
            >
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                  message.role === "user"
                    ? "gradient-energy text-primary-foreground shadow-energy"
                    : "bg-muted text-foreground"
                }`}
              >
                <p className="text-sm whitespace-pre-wrap">{message.content}</p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-muted rounded-2xl px-4 py-3 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-sm text-muted-foreground">Thinking...</span>
              </div>
            </div>
          )}
          {!canSend && !loading && (
            <div className="flex justify-center">
              <div className="bg-primary/5 border border-primary/20 rounded-2xl px-6 py-4 text-center">
                <Crown className="w-6 h-6 text-primary mx-auto mb-2" />
                <p className="text-sm font-medium">Daily limit reached</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Upgrade to Premium for unlimited AI chats
                </p>
                <Button
                  size="sm"
                  variant="energy"
                  className="mt-3"
                  onClick={() => navigate("/pricing")}
                >
                  View Plans
                </Button>
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="p-6 border-t bg-card">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            placeholder={canSend ? "Ask about workouts, diet, or fitness goals..." : "Daily limit reached – upgrade to continue"}
            disabled={loading || !canSend}
            className="flex-1"
          />
          <Button
            onClick={sendMessage}
            disabled={loading || !input.trim() || !canSend}
            className="gradient-energy hover:opacity-90 transition-opacity"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2 text-center">
          {isUnlimited ? "Unlimited AI fitness coaching ✨" : "Get personalized fitness advice powered by AI"}
        </p>
      </div>
    </Card>
  );
};
