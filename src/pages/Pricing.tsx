import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useSubscription } from "@/hooks/useSubscription";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Check, Zap, Crown, ArrowLeft, Loader2 } from "lucide-react";
import type { User } from "@supabase/supabase-js";

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => { open: () => void };
  }
}

const plans = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    period: "forever",
    description: "Get started with AI fitness coaching",
    features: [
      "5 AI chats per day",
      "Basic workout plans",
      "BMI calculator",
      "Community access",
    ],
    icon: Zap,
    gradient: "bg-muted",
    buttonVariant: "outline" as const,
  },
  {
    id: "premium",
    name: "Premium",
    price: "₹199",
    period: "/month",
    description: "Unlimited AI coaching & custom plans",
    features: [
      "Unlimited AI fitness chats",
      "Custom workout plans",
      "Diet recommendations",
      "Workout history & tracking",
      "Priority support",
    ],
    icon: Zap,
    gradient: "gradient-energy",
    buttonVariant: "energy" as const,
    popular: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: "₹499",
    period: "/month",
    description: "Complete AI coaching experience",
    features: [
      "Everything in Premium",
      "AI nutrition planning",
      "Advanced analytics",
      "Medical record analysis",
      "1-on-1 AI coach sessions",
      "Export reports",
    ],
    icon: Crown,
    gradient: "gradient-calm",
    buttonVariant: "default" as const,
  },
];

const Pricing = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const { subscription, loading: subLoading } = useSubscription(user);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange((_, session) => {
      setUser(session?.user ?? null);
    });
    return () => authSub.unsubscribe();
  }, []);

  // Load Razorpay script
  useEffect(() => {
    if (!document.getElementById("razorpay-script")) {
      const script = document.createElement("script");
      script.id = "razorpay-script";
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      document.body.appendChild(script);
    }
  }, []);

  const handleSubscribe = async (planId: string) => {
    if (!user) {
      navigate("/auth");
      return;
    }

    if (planId === "free" || planId === subscription.plan) return;

    setProcessingPlan(planId);

    try {
      // Step 1: Create order
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;

      const orderRes = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-razorpay-order`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ plan: planId }),
        }
      );

      if (!orderRes.ok) {
        const err = await orderRes.json();
        throw new Error(err.error || "Failed to create order");
      }

      const { order_id, amount, currency, key } = await orderRes.json();

      // Step 2: Open Razorpay checkout
      const options = {
        key,
        amount,
        currency,
        name: "FitBot AI",
        description: `${planId === "premium" ? "Premium" : "Pro"} Plan - Monthly`,
        order_id,
        prefill: {
          email: user.email,
        },
        theme: {
          color: "#22c55e",
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          // Step 3: Verify payment
          try {
            const verifyRes = await fetch(
              `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-razorpay-payment`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                  apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
                },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  plan: planId,
                }),
              }
            );

            if (!verifyRes.ok) {
              throw new Error("Payment verification failed");
            }

            toast({
              title: "Payment Successful! 🎉",
              description: `You're now on the ${planId === "premium" ? "Premium" : "Pro"} plan!`,
            });

            // Refresh page to update subscription state
            window.location.reload();
          } catch {
            toast({
              title: "Verification Failed",
              description: "Payment received but verification failed. Contact support.",
              variant: "destructive",
            });
          }
        },
        modal: {
          ondismiss: () => {
            setProcessingPlan(null);
          },
        },
      };

      if (!window.Razorpay) {
        throw new Error("Payment system not loaded. Please refresh the page.");
      }

      const razorpay = new window.Razorpay(options);
      razorpay.open();
    } catch (error) {
      console.error("Payment error:", error);
      toast({
        title: "Payment Error",
        description: error instanceof Error ? error.message : "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setProcessingPlan(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        <Button
          variant="ghost"
          onClick={() => navigate("/")}
          className="mb-8 gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </Button>

        <div className="text-center space-y-4 mb-12">
          <h1 className="text-4xl md:text-5xl font-bold">
            Choose Your <span className="text-gradient">Fitness Plan</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Unlock unlimited AI coaching, custom workout plans, and nutrition guidance
          </p>
          {subscription.plan !== "free" && (
            <Badge variant="secondary" className="text-sm px-4 py-1">
              Current Plan: {subscription.plan.charAt(0).toUpperCase() + subscription.plan.slice(1)}
            </Badge>
          )}
        </div>

        <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
          {plans.map((plan) => {
            const isCurrentPlan = subscription.plan === plan.id;
            const Icon = plan.icon;

            return (
              <Card
                key={plan.id}
                className={`relative flex flex-col transition-all duration-300 hover:scale-[1.02] ${
                  plan.popular ? "border-primary shadow-energy ring-2 ring-primary/20" : "shadow-card"
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge className="gradient-energy border-0 text-primary-foreground px-4 py-1">
                      Most Popular
                    </Badge>
                  </div>
                )}

                <CardHeader className="text-center pb-2">
                  <div
                    className={`w-14 h-14 rounded-2xl ${plan.gradient} flex items-center justify-center mx-auto mb-4 ${
                      plan.id !== "free" ? "shadow-glow" : ""
                    }`}
                  >
                    <Icon className={`w-7 h-7 ${plan.id === "free" ? "text-muted-foreground" : "text-primary-foreground"}`} />
                  </div>
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  <div className="mt-2">
                    <span className="text-4xl font-bold">{plan.price}</span>
                    <span className="text-muted-foreground">{plan.period}</span>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">{plan.description}</p>
                </CardHeader>

                <CardContent className="flex-1">
                  <ul className="space-y-3">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-3">
                        <Check className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                        <span className="text-sm">{feature}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>

                <CardFooter>
                  <Button
                    variant={plan.buttonVariant}
                    className="w-full"
                    disabled={isCurrentPlan || subLoading || processingPlan === plan.id}
                    onClick={() => handleSubscribe(plan.id)}
                  >
                    {processingPlan === plan.id ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : null}
                    {isCurrentPlan
                      ? "Current Plan"
                      : plan.id === "free"
                        ? "Free Forever"
                        : `Subscribe`}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>

        <div className="text-center mt-12 text-sm text-muted-foreground space-y-2">
          <p>🔒 Secure payments powered by Razorpay</p>
          <p>Cancel anytime • No hidden fees • 100% satisfaction guaranteed</p>
        </div>
      </div>
    </div>
  );
};

export default Pricing;
