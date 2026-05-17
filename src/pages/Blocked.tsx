import React from 'react';
import { Ban, Mail, Phone, ArrowLeft } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';

const Blocked: React.FC = () => {
  const navigate = useNavigate();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  return (
    <div className="mobile-container min-h-screen bg-gray-50/50 flex flex-col items-center justify-center p-6">
      <Card className="w-full max-w-md border-destructive/20 shadow-xl overflow-hidden">
        <div className="h-2 bg-destructive w-full" />
        <CardHeader className="text-center pt-8">
          <div className="mx-auto w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mb-4">
            <Ban className="h-8 w-8 text-destructive" />
          </div>
          <CardTitle className="text-2xl font-bold text-gray-900">Account Restricted</CardTitle>
          <CardDescription className="text-base mt-2">
            Your access to SafeBite has been temporarily suspended due to a violation of our community guidelines.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 py-6">
          <div className="bg-muted/50 rounded-xl p-4 space-y-3">
            <h3 className="font-semibold text-sm text-gray-700 flex items-center gap-2">
              <Mail className="h-4 w-4" /> Why is my account blocked?
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Common reasons include reporting fraudulent donations, consistent non-delivery of items, or inappropriate communication with other users.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-gray-700 text-center">To appeal this decision, contact support:</p>
            <div className="flex flex-col gap-2">
              <Button variant="outline" className="w-full justify-start gap-3 py-6 h-auto">
                <div className="bg-primary/10 p-2 rounded-lg">
                  <Mail className="h-4 w-4 text-primary" />
                </div>
                <div className="text-left">
                  <p className="text-sm font-semibold">Email Support</p>
                  <p className="text-xs text-muted-foreground">appeals@safebite.org</p>
                </div>
              </Button>
              <Button variant="outline" className="w-full justify-start gap-3 py-6 h-auto">
                <div className="bg-green-500/10 p-2 rounded-lg">
                  <Phone className="h-4 w-4 text-green-600" />
                </div>
                <div className="text-left">
                  <p className="text-sm font-semibold">Call Helpline</p>
                  <p className="text-xs text-muted-foreground">+91 (800) SAFE-BITE</p>
                </div>
              </Button>
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-3 bg-muted/20 border-t p-6">
          <Button variant="ghost" className="w-full" onClick={handleLogout}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Login
          </Button>
          <p className="text-center text-[10px] text-muted-foreground uppercase tracking-widest">
            SafeBite Impact Foundation © 2024
          </p>
        </CardFooter>
      </Card>
    </div>
  );
};

export default Blocked;
