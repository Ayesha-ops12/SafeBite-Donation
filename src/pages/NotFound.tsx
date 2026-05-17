import React from 'react';
import { Home, Search, ArrowLeft, Ghost } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { useNavigate } from 'react-router-dom';

const NotFound: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="mobile-container min-h-screen bg-white flex flex-col items-center justify-center p-8 text-center">
      <div className="relative mb-12">
        <div className="text-[120px] font-black text-gray-100 leading-none select-none">404</div>
        <div className="absolute inset-0 flex items-center justify-center">
          <Ghost className="h-20 w-20 text-primary animate-bounce" />
        </div>
      </div>
      
      <h1 className="text-3xl font-extrabold text-gray-900 mb-4 tracking-tight">Oops! Page Missing</h1>
      <p className="text-gray-500 mb-10 max-w-[280px] leading-relaxed">
        We couldn't find the page you're looking for. It might have been moved or doesn't exist anymore.
      </p>

      <div className="flex flex-col w-full gap-3">
        <Button 
          className="w-full py-6 h-auto text-lg font-bold rounded-2xl shadow-lg shadow-primary/20"
          onClick={() => navigate('/')}
        >
          <Home className="mr-3 h-6 w-6" />
          Back to Home
        </Button>
        
        <Button 
          variant="outline" 
          className="w-full py-6 h-auto text-lg font-bold rounded-2xl border-gray-200"
          onClick={() => navigate(-1)}
        >
          <ArrowLeft className="mr-3 h-6 w-6 text-muted-foreground" />
          Go Back
        </Button>
      </div>

      <div className="mt-16 flex items-center justify-center gap-4 py-6 border-t border-gray-50 w-full opacity-50 grayscale">
         <div className="text-sm font-semibold flex items-center gap-2">
           🔏 SAFE<span className="text-primary">BITE</span>
         </div>
      </div>
    </div>
  );
};

export default NotFound;
