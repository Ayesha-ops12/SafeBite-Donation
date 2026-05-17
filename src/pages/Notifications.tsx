import React, { useState, useEffect } from 'react';
import { 
  Bell, 
  CheckCircle2, 
  Clock, 
  Package, 
  Truck, 
  Search, 
  MoreHorizontal, 
  Circle,
  ArrowLeft,
  X
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { format } from 'date-fns';
import { toast } from 'sonner';

interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'delivery' | 'donation';
  read: boolean;
  created_at: string;
}

const Notifications: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (user) {
      fetchNotifications();
    }
  }, [user]);

  const fetchNotifications = async () => {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setNotifications(data || []);
    } catch (error) {
      console.error('Error fetching notifications:', error);
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('id', id);

      if (error) throw error;
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    } catch (error) {
      console.error('Error marking as read:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('user_id', user?.id)
        .eq('read', false);

      if (error) throw error;
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      toast.success('All notifications marked as read');
    } catch (error) {
      console.error('Error marking all as read:', error);
    }
  };

  const deleteNotification = async (id: string) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setNotifications(prev => prev.filter(n => n.id !== id));
      toast.success('Notification removed');
    } catch (error) {
      console.error('Error deleting notification:', error);
    }
  };

  const filteredNotifications = notifications.filter(n => 
    filter === 'all' ? true : !n.read
  );

  const getIcon = (type: string) => {
    switch (type) {
      case 'delivery': return <Truck className="h-5 w-5 text-blue-500" />;
      case 'donation': return <Package className="h-5 w-5 text-emerald-500" />;
      case 'success': return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      default: return <Bell className="h-5 w-5 text-gray-400" />;
    }
  };

  return (
    <div className="mobile-container min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b px-4 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="rounded-full">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Notifications</h1>
            <p className="text-xs text-muted-foreground">{notifications.filter(n => !n.read).length} unread messages</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" className="text-primary font-medium" onClick={markAllAsRead}>
          Mark all read
        </Button>
      </header>

      {/* Filter Tabs */}
      <div className="px-4 py-3 flex gap-2">
        <Button 
          variant={filter === 'all' ? 'default' : 'ghost'} 
          size="sm" 
          onClick={() => setFilter('all')}
          className="rounded-full px-5"
        >
          All
        </Button>
        <Button 
          variant={filter === 'unread' ? 'default' : 'ghost'} 
          size="sm" 
          onClick={() => setFilter('unread')}
          className="rounded-full px-5"
        >
          Unread
        </Button>
      </div>

      {/* Content */}
      <main className="flex-1 overflow-y-auto pb-20 px-4">
        {loading ? (
          <div className="flex flex-col gap-4 mt-4">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-24 w-full bg-white rounded-2xl animate-pulse border shadow-sm" />
            ))}
          </div>
        ) : filteredNotifications.length > 0 ? (
          <div className="space-y-3 mt-2">
            {filteredNotifications.map((notification) => (
              <div 
                key={notification.id}
                onClick={() => !notification.read && markAsRead(notification.id)}
                className={`group relative bg-white rounded-2xl p-4 border transition-all duration-300 hover:shadow-md cursor-pointer ${
                  !notification.read ? 'border-primary/20 bg-primary/5 ring-1 ring-primary/10' : 'border-gray-100'
                }`}
              >
                <div className="flex gap-4">
                  <div className={`mt-1 p-2.5 rounded-xl flex items-center justify-center ${
                    !notification.read ? 'bg-white shadow-sm' : 'bg-gray-50 text-gray-400'
                  }`}>
                    {getIcon(notification.type)}
                  </div>
                  <div className="flex-1 min-w-0 pr-8">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className={`text-sm font-semibold truncate ${!notification.read ? 'text-gray-900' : 'text-gray-600'}`}>
                        {notification.title}
                      </h3>
                      {!notification.read && <Circle className="h-2 w-2 fill-primary text-primary" />}
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {notification.message}
                    </p>
                    <div className="flex items-center gap-2 mt-3 text-[11px] font-medium text-gray-400">
                      <Clock className="h-3 w-3" />
                      {format(safeDate(notification.created_at), 'MMM dd, HH:mm')}
                    </div>
                  </div>
                </div>
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNotification(notification.id);
                  }}
                  className="absolute top-4 right-4 p-1 text-gray-300 hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center px-8">
            <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mb-6">
              <Bell className="h-10 w-10 text-gray-300" />
            </div>
            <h3 className="text-lg font-bold text-gray-900">All caught up!</h3>
            <p className="text-sm text-muted-foreground mt-2 max-w-[200px]">
              {filter === 'unread' 
                ? "No unread notifications at the moment." 
                : "You have no notifications yet. We'll let you know when something happens."}
            </p>
            <Button variant="outline" className="mt-8 rounded-full px-8" onClick={() => navigate(-1)}>
              Go Back
            </Button>
          </div>
        )}
      </main>
    </div>
  );
};

export default Notifications;
