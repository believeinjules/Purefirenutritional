import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { fetchMyOrders, EMAIL_NOT_VERIFIED_MESSAGE, type CustomerOrder } from "@/lib/ordersApi";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { Package, User, LogOut } from "lucide-react";
import { toast } from "sonner";
import EmailVerificationBanner from "@/components/EmailVerificationBanner";
import { SUPPORT_EMAIL, mailto } from "@shared/contact-emails";
import { formatUSD } from "@shared/format-price";

export default function Dashboard() {
  const { user, signOut, loading, refreshUser, resendVerificationEmail } = useAuth();
  const [resending, setResending] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [, setLocation] = useLocation();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [needsVerification, setNeedsVerification] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      setLocation("/login");
    }
  }, [user, loading, setLocation]);

  useEffect(() => {
    if (user) {
      fetchOrders();
    }
  }, [user]);

  const fetchOrders = async () => {
    if (!user) return;

    // The cached user can be stale right after the verification link was
    // opened in another tab, so reload before deciding.
    let current = user;
    if (!current.emailVerified) {
      try {
        current = (await refreshUser()) || current;
      } catch {
        // keep the cached user; the server check below is the source of truth
      }
    }

    if (!current.emailVerified) {
      setNeedsVerification(true);
      setOrders([]);
      setLoadingOrders(false);
      return;
    }

    try {
      // Force a fresh token when the account just became verified, so the
      // server sees email_verified: true.
      const result = await fetchMyOrders(await current.getIdToken(!user.emailVerified));
      if (result.ok) {
        setNeedsVerification(false);
        setOrders(result.orders);
      } else if (result.needsVerification) {
        setNeedsVerification(true);
        setOrders([]);
      } else {
        setNeedsVerification(false);
        toast.error(result.error);
      }
    } catch (error) {
      console.error("Error fetching orders:", error);
      toast.error("We couldn't load your orders. Please refresh to try again.");
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleResendVerification = async () => {
    setResending(true);
    const { error, sent } = await resendVerificationEmail();
    setResending(false);
    if (error) {
      toast.error(error.message || "Couldn't send the verification email. Try again in a moment.");
      return;
    }
    if (sent) toast.success("Verification email sent. Check your inbox (and spam folder).");
    else toast.message("Your email is already verified.");
  };

  const handleRecheck = async () => {
    setRechecking(true);
    try {
      const refreshed = await refreshUser();
      if (refreshed?.emailVerified) {
        setLoadingOrders(true);
        const result = await fetchMyOrders(await refreshed.getIdToken(true));
        if (result.ok) {
          setNeedsVerification(false);
          setOrders(result.orders);
        } else if (!result.needsVerification) {
          toast.error(result.error);
        }
        setLoadingOrders(false);
      } else {
        toast.message("Your email isn't verified yet. Open the link in the email we sent, then try again.");
      }
    } catch {
      setLoadingOrders(false);
      toast.error("We couldn't check right now. Please refresh the page.");
    } finally {
      setRechecking(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    toast.success("Signed out successfully");
    setLocation("/");
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'processing':
        return 'bg-blue-100 text-blue-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navigation />
      
      <main className="flex-1 bg-gray-50 py-12">
        <div className="max-w-7xl mx-auto px-4">
          <EmailVerificationBanner />

          {/* Header */}
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold">My Orders</h1>
              <p className="text-gray-600 mt-1">Welcome back, {user.displayName || user.email}!</p>
            </div>
            <Button onClick={handleSignOut} variant="outline">
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Account Info */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <User className="w-5 h-5" />
                  Account Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <p className="text-sm text-gray-600">Name</p>
                  <p className="font-medium">{user.displayName || "Not set"}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Email</p>
                  <p className="font-medium">{user.email}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Member Since</p>
                  <p className="font-medium">
                    {user.metadata?.creationTime
                      ? new Date(user.metadata.creationTime).toLocaleDateString()
                      : "N/A"}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Order History */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="w-5 h-5" />
                  Order History
                </CardTitle>
                <CardDescription>
                  Track your past and current orders
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loadingOrders ? (
                  <p className="text-gray-600">Loading orders...</p>
                ) : needsVerification ? (
                  <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-4 text-orange-950">
                    <p className="font-medium">{EMAIL_NOT_VERIFIED_MESSAGE}</p>
                    <p className="text-sm text-orange-900/80 mt-1">
                      Confirm {user.email} with the verification link, then come back here.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <Button
                        type="button"
                        variant="outline"
                        className="border-orange-300 bg-white text-orange-800 hover:bg-orange-100"
                        disabled={resending}
                        onClick={handleResendVerification}
                      >
                        {resending ? "Sending…" : "Resend verification email"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="border-orange-300 bg-white text-orange-800 hover:bg-orange-100"
                        disabled={rechecking}
                        onClick={handleRecheck}
                      >
                        {rechecking ? "Checking…" : "I've verified, show my orders"}
                      </Button>
                    </div>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="text-center py-8">
                    <Package className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                    <p className="text-gray-600 mb-4">No orders yet</p>
                    <Button onClick={() => setLocation("/products")}>
                      Start Shopping
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {orders.map((order) => (
                      <div key={order.id} className="border rounded-lg p-4 hover:shadow-md transition-shadow">
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <p className="font-medium">Order #{order.order_number || order.id.slice(0, 8)}</p>
                            <p className="text-sm text-gray-600">
                              {order.created_at ? new Date(order.created_at).toLocaleDateString() : ""}
                            </p>
                          </div>
                          <Badge className={getStatusColor(order.status)}>
                            {order.status}
                          </Badge>
                        </div>
                        {order.tracking_number && (
                          <div className="mt-3 text-sm text-gray-700" data-testid="order-tracking">
                            <span className="text-gray-600">Tracking: </span>
                            {order.tracking_url ? (
                              <a
                                href={order.tracking_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-orange-600 hover:underline break-all"
                              >
                                {order.tracking_number}
                              </a>
                            ) : (
                              <span className="font-mono break-all">{order.tracking_number}</span>
                            )}
                            {order.carrier && <span className="text-gray-600"> ({order.carrier})</span>}
                          </div>
                        )}
                        <div className="flex justify-between items-center mt-3">
                          <p className="text-sm text-gray-600">
                            {order.items?.length || 0} item(s)
                          </p>
                          <p className="font-bold text-orange-600">
                            {formatUSD((order as any).total_amount ?? order.total ?? 0)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-6 text-sm text-gray-600">
                  Questions about an order? Email{" "}
                  <a href={mailto(SUPPORT_EMAIL)} className="text-orange-600 hover:underline">
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  with your order number.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
