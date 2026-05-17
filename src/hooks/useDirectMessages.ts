import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabaseClient';

export interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string;
  read: boolean;
}

export interface Conversation {
  id: string;
  recipient_id: string;
  recipient_name: string;
  last_message?: string;
  last_message_time?: string;
  unread_count: number;
}

export function useConversations(userId?: string) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;

    const fetchConversations = async () => {
      try {
        // This is a simplified fetch logic. 
        // In a real app, you'd probably have a 'conversations' view or table.
        // For demo, we'll fetch unique peers the user has messaged.
        const { data: messages, error } = await supabase
          .from('messages')
          .select('*')
          .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
          .order('created_at', { ascending: false });

        if (error) throw error;

        const peerMap = new Map<string, Conversation>();
        
        messages?.forEach(msg => {
          const peerId = msg.sender_id === userId ? msg.recipient_id : msg.sender_id;
          if (!peerMap.has(peerId)) {
            peerMap.set(peerId, {
              id: peerId, // using peerId as conversation id for simplicity
              recipient_id: peerId,
              recipient_name: 'Loading...', // will fetch profile later or use inner join if supported
              last_message: msg.content,
              last_message_time: msg.created_at,
              unread_count: (!msg.read && msg.recipient_id === userId) ? 1 : 0
            });
          } else if (!msg.read && msg.recipient_id === userId) {
            const current = peerMap.get(peerId)!;
            current.unread_count += 1;
          }
        });

        const convList = Array.from(peerMap.values());
        
        // Fetch profiles for recipient names
        if (convList.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', convList.map(c => c.recipient_id));
          
          profiles?.forEach(p => {
            const conv = peerMap.get(p.id);
            if (conv) conv.recipient_name = p.full_name;
          });
        }

        setConversations(Array.from(peerMap.values()));
      } catch (err) {
        console.error('Error fetching conversations:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchConversations();

    // Subscribe to new messages
    const channel = supabase
      .channel('chat-conversations')
      .on('postgres_changes', { 
        event: 'INSERT', 
        table: 'messages',
        filter: `recipient_id=eq.${userId}`
      }, () => {
        fetchConversations();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return { conversations, loading };
}

export function useChatMessages(peerId?: string, userId?: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!peerId || !userId) return;

    const fetchMessages = async () => {
      try {
        const { data, error } = await supabase
          .from('messages')
          .select('*')
          .or(`and(sender_id.eq.${userId},recipient_id.eq.${peerId}),and(sender_id.eq.${peerId},recipient_id.eq.${userId})`)
          .order('created_at', { ascending: true });

        if (error) throw error;
        setMessages(data || []);
        
        // Mark as read
        await supabase
          .from('messages')
          .update({ read: true })
          .eq('sender_id', peerId)
          .eq('recipient_id', userId)
          .eq('read', false);
      } catch (err) {
        console.error('Error fetching messages:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchMessages();

    const channel = supabase
      .channel(`chat-thread-${peerId}`)
      .on('postgres_changes', { 
        event: 'INSERT', 
        table: 'messages',
        filter: `recipient_id=eq.${userId}`
      }, (payload) => {
        if (payload.new.sender_id === peerId) {
          setMessages(prev => [...prev, payload.new as Message]);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [peerId, userId]);

  const sendMessage = async (content: string) => {
    if (!userId || !peerId || !content.trim()) return;

    try {
      const { data, error } = await supabase
        .from('messages')
        .insert({
          sender_id: userId,
          recipient_id: peerId,
          content: content.trim(),
        })
        .select()
        .single();

      if (error) throw error;
      setMessages(prev => [...prev, data]);
      return data;
    } catch (err) {
      console.error('Error sending message:', err);
      throw err;
    }
  };

  return { messages, loading, sendMessage };
}
